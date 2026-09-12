import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();
const MAX_SUBJECT_LENGTH = 120;
const MAX_CONTENT_LENGTH = 4000;
const MAX_REPLY_CONTENT_LENGTH = 4000;
const VALID_STATUSES = new Set(["open", "in_progress", "resolved"]);

function parseText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function authClients(authHeader?: string) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    throw new Error("missing supabase env");
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const caller = authHeader
    ? createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
  return { admin, caller };
}

async function getCaller(
  caller: SupabaseClient | null,
): Promise<{ id: string; email?: string } | null> {
  if (!caller) return null;
  const {
    data: { user },
  } = await caller.auth.getUser();
  return user ? { id: user.id, email: user.email } : null;
}

async function requireAdmin(
  admin: SupabaseClient,
  caller: SupabaseClient | null,
): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> {
  const user = await getCaller(caller);
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };

  const { data: profile, error } = await admin
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!profile?.is_admin) {
    return { ok: false, status: 403, error: "הפעולה מותרת למנהלים בלבד" };
  }
  return { ok: true, userId: user.id };
}

async function includeReplies(
  admin: SupabaseClient,
  messages: any[],
): Promise<any[]> {
  const messageIds = messages.map((message) => message.id).filter(Boolean);
  if (messageIds.length === 0) {
    return messages.map((message) => ({ ...message, replies: [] }));
  }

  const { data: replies, error: repliesError } = await admin
    .from("admin_support_message_replies")
    .select("*")
    .in("message_id", messageIds)
    .order("created_at", { ascending: true });
  if (repliesError) throw repliesError;

  const adminIds = [
    ...new Set((replies ?? []).map((reply: any) => reply.admin_id).filter(Boolean)),
  ];
  const adminNames = new Map<string, { full_name?: string }>();
  if (adminIds.length > 0) {
    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", adminIds);
    if (profilesError) throw profilesError;
    for (const profile of profiles ?? []) {
      adminNames.set(profile.id, profile);
    }
  }

  const repliesByMessage = new Map<string, any[]>();
  for (const reply of replies ?? []) {
    const messageReplies = repliesByMessage.get(reply.message_id) ?? [];
    messageReplies.push({
      ...reply,
      admin: reply.admin_id ? adminNames.get(reply.admin_id) ?? null : null,
    });
    repliesByMessage.set(reply.message_id, messageReplies);
  }

  return messages.map((message) => ({
    ...message,
    replies: repliesByMessage.get(message.id) ?? [],
  }));
}

router.post("/support-messages", async (req, res): Promise<void> => {
  try {
    const { admin, caller } = authClients(req.headers.authorization);
    const user = await getCaller(caller);
    if (!user) {
      res.status(401).json({ error: "יש להתחבר כדי לשלוח הודעה" });
      return;
    }

    const action = parseText(req.body?.action, 30) || "create";
    if (action === "list") {
      const { data: messages, error } = await admin
        .from("admin_support_messages")
        .select("*")
        .eq("therapist_id", user.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;

      res.status(200).set("Cache-Control", "no-store").json({
        messages: await includeReplies(admin, messages ?? []),
      });
      return;
    }
    if (action !== "create") {
      res.status(400).json({ error: "פעולה לא מוכרת" });
      return;
    }

    const subject = parseText(req.body?.subject, MAX_SUBJECT_LENGTH);
    const content = parseText(req.body?.content, MAX_CONTENT_LENGTH);
    if (!subject) {
      res.status(400).json({ error: "יש למלא נושא" });
      return;
    }
    if (!content) {
      res.status(400).json({ error: "יש למלא את תוכן ההודעה" });
      return;
    }

    const { data, error } = await admin
      .from("admin_support_messages")
      .insert({
        therapist_id: user.id,
        subject,
        content,
        status: "open",
      })
      .select("id, subject, status, created_at")
      .single();
    if (error) throw error;

    res.status(201).json({ message: data });
  } catch (err: any) {
    req.log.error({ err }, "[support-messages] request failed");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "שליחת ההודעה נכשלה. נסו שוב." });
  }
});

router.post("/admin/support-messages", async (req, res): Promise<void> => {
  try {
    const { admin, caller } = authClients(req.headers.authorization);
    const gate = await requireAdmin(admin, caller);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const action = parseText(req.body?.action, 30) || "list";
    if (action === "list") {
      const { data: messages, error } = await admin
        .from("admin_support_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;

      const therapistIds = [
        ...new Set((messages ?? []).map((message: any) => message.therapist_id).filter(Boolean)),
      ];
      const names = new Map<string, { full_name?: string; email?: string; phone?: string }>();
      if (therapistIds.length > 0) {
        const { data: profiles, error: profilesError } = await admin
          .from("profiles")
          .select("id, full_name, email, phone")
          .in("id", therapistIds);
        if (profilesError) throw profilesError;
        for (const profile of profiles ?? []) {
          names.set(profile.id, profile);
        }
      }

      res.status(200).set("Cache-Control", "no-store").json({
        messages: await includeReplies(
          admin,
          (messages ?? []).map((message: any) => ({
            ...message,
            therapist: names.get(message.therapist_id) ?? null,
          })),
        ),
      });
      return;
    }

    if (action === "reply") {
      const id = parseText(req.body?.id, 80);
      const content = parseText(req.body?.content, MAX_REPLY_CONTENT_LENGTH);
      if (!id || !content) {
        res.status(400).json({ error: "יש למלא את תוכן התשובה" });
        return;
      }

      const { data: parent, error: parentError } = await admin
        .from("admin_support_messages")
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (parentError) throw parentError;
      if (!parent) {
        res.status(404).json({ error: "הפנייה לא נמצאה" });
        return;
      }

      const { data: reply, error: replyError } = await admin
        .from("admin_support_message_replies")
        .insert({
          message_id: id,
          admin_id: gate.userId,
          content,
        })
        .select("*")
        .single();
      if (replyError) throw replyError;

      res.status(201).json({
        reply: {
          ...reply,
          admin: null,
        },
      });
      return;
    }

    if (action !== "update_status") {
      res.status(400).json({ error: "פעולה לא מוכרת" });
      return;
    }

    const id = parseText(req.body?.id, 80);
    const status = parseText(req.body?.status, 30);
    if (!id || !VALID_STATUSES.has(status)) {
      res.status(400).json({ error: "פרטי עדכון לא תקינים" });
      return;
    }

    const patch = {
      status,
      updated_at: new Date().toISOString(),
      read_at: new Date().toISOString(),
      resolved_at: status === "resolved" ? new Date().toISOString() : null,
      resolved_by: status === "resolved" ? gate.userId : null,
    };
    const { data, error } = await admin
      .from("admin_support_messages")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: "ההודעה לא נמצאה" });
      return;
    }
    res.status(200).json({ message: data });
  } catch (err: any) {
    req.log.error({ err }, "[admin/support-messages] request failed");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון או לעדכן את הודעות התמיכה." });
  }
});

export default router;