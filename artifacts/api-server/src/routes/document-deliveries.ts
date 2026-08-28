import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { checkSubscriptionAccess } from "../lib/subscription";
import { signChildDocumentUrl } from "./smart-content/iep-docx";
import {
  consumeDocumentDelivery,
  findDocumentDeliveryByTokenHash,
  retryDocumentDelivery,
} from "../lib/document-deliveries";
import { hashDeliveryToken } from "../lib/document-delivery-security";

const router: IRouter = Router();
function client(authHeader: string) {
  return createClient(process.env.VITE_SUPABASE_URL ?? "", process.env.VITE_SUPABASE_ANON_KEY ?? "", {
    global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false },
  });
}
async function authenticated(req: any) {
  const auth = req.headers.authorization;
  if (!auth) return null;
  const supabase = client(auth);
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}
async function reportAccess(supabase: any, reportId: string, childId?: string) {
  let q = supabase.from("ai_reports").select("id, child_id").eq("id", reportId);
  if (childId) q = q.eq("child_id", childId);
  const { data } = await q.maybeSingle();
  return data || null;
}

router.get("/document-deliveries", async (req, res) => {
  const auth = await authenticated(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!childId) return res.status(400).json({ error: "childId required" });
  // Establish child access separately: outbox RLS only establishes ownership.
  const { data: child } = await auth.supabase.from("children").select("id").eq("id", childId).maybeSingle();
  if (!child) return res.status(404).json({ error: "Child not found" });
  const { data, error } = await auth.supabase.from("document_deliveries")
    .select("id, report_id, status, sent_at, token_expires_at, attempts").eq("child_id", childId).order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: "Unable to load deliveries" });
  return res.json({ deliveries: (data || []).map((row: any) => ({ id: row.id, reportId: row.report_id, status: row.status, sentAt: row.sent_at, expiresAt: row.token_expires_at, attemptCount: row.attempts })) });
});

router.post("/document-deliveries/:reportId/retry", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const access = await reportAccess(auth.supabase, req.params.reportId);
  if (!access) return res.status(404).json({ error: "Report not found" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const delivery = await retryDocumentDelivery(req.params.reportId, auth.user.id);
  if (!delivery) return res.status(404).json({ error: "Delivery not found" });
  return res.json(delivery);
});

router.post("/document-download/redeem", async (req, res) => {
  const auth = await authenticated(req);
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) {
    return res.status(subscription.status).json(subscription.payload);
  }
  const row = await findDocumentDeliveryByTokenHash(hashDeliveryToken(token));
  if (!row || row.therapist_id !== auth.user.id || row.redeemed_at || row.status === "revoked" || new Date(row.token_expires_at).getTime() <= Date.now() || !auth.user.email || auth.user.email.toLowerCase() !== String(row.recipient_email).toLowerCase()) {
    return res.status(404).json({ error: "Document not available" });
  }
  if (!(await reportAccess(auth.supabase, row.report_id, row.child_id))) return res.status(404).json({ error: "Document not available" });
  try {
    // Give the browser enough time to follow the redirect, especially when
    // the user opened the email on a phone and the app had to restore a
    // session first. The delivery token itself remains single-use.
    const signedUrl = await signChildDocumentUrl(row.storage_path, 600);
    if (!(await consumeDocumentDelivery(row.id))) {
      return res.status(404).json({ error: "Document not available" });
    }
    return res.json({ signedUrl, fileName: row.file_name });
  } catch {
    return res.status(500).json({ error: "Unable to prepare download" });
  }
});

export default router;