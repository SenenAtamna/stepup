// Signed download URLs for the child's uploaded documents.
//
// The child-documents storage bucket has NO storage policies for
// authenticated users (empirically verified — user-token signed-URL requests
// fail with "Object not found"). So the browser can never sign a download
// URL itself. This route verifies the caller can see the file through the
// RLS-scoped child_files row, then signs the URL with the storage-only
// service client (same privileged-island pattern as the IEP docx route).
import { checkSubscriptionAccess } from "../lib/subscription";
import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { signChildDocumentUrl } from "./smart-content/iep-docx";
import { buildChildDossierDocx } from "./smart-content/iep-docx";
import { respondInternalError } from "../lib/http-errors";

const router: IRouter = Router();
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const CHILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeSupabaseClient(authHeader: string) {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.VITE_SUPABASE_ANON_KEY ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

router.post("/child-dossier-docx", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const supabaseClient = makeSupabaseClient(authHeader);
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return res.status(401).json({ error: "User not found" });

    const subCheck = await checkSubscriptionAccess(supabaseClient, user.id);
    if (!subCheck.allowed) return res.status(subCheck.status).json(subCheck.payload);

    const childId = String(req.body?.childId || "").trim();
    if (!CHILD_ID_PATTERN.test(childId)) {
      return res.status(400).json({ error: "childId is invalid" });
    }

    // This export is intentionally limited to the private child record.
    // The user-scoped query both proves access and excludes organization records.
    const { data: child, error: childError } = await supabaseClient
      .from("children")
      .select("*")
      .eq("id", childId)
      .is("organization_id", null)
      .maybeSingle();
    if (childError || !child) return res.status(404).json({ error: "Child not found" });

    const [reportsResult, sessionsResult, filesResult, profileResult] = await Promise.all([
      supabaseClient.from("ai_reports")
        .select("id, title, type, content, created_at")
        .eq("child_id", childId)
        .order("created_at", { ascending: true }),
      supabaseClient.from("sessions")
        .select("date, observations, worksheet_name")
        .eq("child_id", childId)
        .order("date", { ascending: true }),
      supabaseClient.from("child_files")
        .select("file_name, file_type, extracted_text, created_at")
        .eq("child_id", childId)
        .order("created_at", { ascending: true }),
      supabaseClient.from("profiles")
        .select("profession")
        .eq("id", user.id)
        .maybeSingle(),
    ]);
    const queryError = reportsResult.error || sessionsResult.error || filesResult.error || profileResult.error;
    if (queryError) throw queryError;

    const buffer = await buildChildDossierDocx({
      child,
      reports: reportsResult.data || [],
      sessions: sessionsResult.data || [],
      files: filesResult.data || [],
      therapistProfession: profileResult.data?.profession || undefined,
    });
    const safeName = String(child.name || "ילד").replace(/[\\/:*?"<>|]/g, "-");
    const fileName = `תיק-מטופל-${safeName}.docx`;
    res.setHeader("Content-Type", DOCX_MIME);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    return res.status(200).send(buffer);
  } catch (error: any) {
    console.error(`[child-dossier-docx] Error: ${error.message}`);
    return respondInternalError(req, res, error);
  }
});

router.post("/child-file-url", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const supabaseClient = makeSupabaseClient(authHeader);
    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    // Blocked subscriptions cannot access stored documents (fails CLOSED on
    // unverifiable entitlement).
    const subCheck = await checkSubscriptionAccess(supabaseClient, user.id);
    if (!subCheck.allowed) {
      return res.status(subCheck.status).json(subCheck.payload);
    }

    const fileId = String(req.body?.fileId || "").trim();
    if (!fileId) {
      return res.status(400).json({ error: "fileId required" });
    }

    // RLS enforces access: a therapist without access to the child's files
    // gets no row back.
    const { data: fileRow, error: fileError } = await supabaseClient
      .from("child_files")
      .select("id, child_id, file_name, file_url, storage_path")
      .eq("id", fileId)
      .maybeSingle();

    if (fileError || !fileRow) {
      return res.status(404).json({ error: "File not found" });
    }

    // Older rows may miss storage_path — derive it from the public URL the
    // same way the legacy client-side download did.
    const storagePath =
      fileRow.storage_path ||
      (fileRow.file_url
        ? `${fileRow.child_id}/${String(fileRow.file_url).split("/").pop()}`
        : "");
    if (!storagePath) {
      return res.status(404).json({ error: "File has no storage path" });
    }

    // Defense in depth: the service-role client can sign ANY object key, so
    // never sign a path outside this row's child namespace (a tampered row
    // must not become a skeleton key for other children's documents).
    const normalizedPath = storagePath.replace(/^\/+/, "");
    if (
      normalizedPath.includes("..") ||
      !normalizedPath.startsWith(`${fileRow.child_id}/`)
    ) {
      console.error(
        `[child-file-url] Refused to sign out-of-namespace path for file ${fileId}`,
      );
      return res.status(404).json({ error: "File not found" });
    }

    const signedUrl = await signChildDocumentUrl(normalizedPath);

    return res.status(200).json({
      signedUrl,
      fileName: fileRow.file_name,
    });
  } catch (error: any) {
    console.error(`[child-file-url] Error: ${error.message}`);
    return respondInternalError(req, res, error);
  }
});

export default router;
