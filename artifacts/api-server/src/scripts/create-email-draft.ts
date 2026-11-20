import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const LIVE_SUPABASE_PROJECT_REF = "mdyoupycutjoxxcvyvnd";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type DraftCliOptions = {
  adminId: string;
  targetRef: string;
  subject: string;
  bodyFile: string;
  confirmWrite: boolean;
  allowLiveWrite: boolean;
};

export function parseDraftCliArgs(args: string[]): DraftCliOptions {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  const normalizedArgs = args[0] === "--" ? args.slice(1) : args;
  for (let index = 0; index < normalizedArgs.length; index += 1) {
    const arg = normalizedArgs[index];
    if (arg === "--confirm-write" || arg === "--allow-live-write") {
      flags.add(arg);
      continue;
    }
    if (
      !arg.startsWith("--") ||
      !normalizedArgs[index + 1] ||
      normalizedArgs[index + 1].startsWith("--")
    ) {
      throw new Error(`Invalid CLI argument: ${arg}`);
    }
    values.set(arg, normalizedArgs[index + 1]);
    index += 1;
  }

  const adminId = values.get("--admin-id")?.trim() ?? "";
  const targetRef = values.get("--target-ref")?.trim() ?? "";
  const subject = values.get("--subject")?.trim() ?? "";
  const bodyFile = values.get("--body-file")?.trim() ?? "";
  if (!UUID_PATTERN.test(adminId)) throw new Error("--admin-id must be a UUID");
  if (!/^[a-z0-9]{20}$/i.test(targetRef)) {
    throw new Error("--target-ref must be the exact Supabase project reference");
  }
  if (!subject || subject.length > 120) {
    throw new Error("--subject must contain 1 to 120 characters");
  }
  if (!bodyFile) throw new Error("--body-file is required");
  if (!flags.has("--confirm-write")) throw new Error("Pass --confirm-write to allow a database insert");
  if (targetRef === LIVE_SUPABASE_PROJECT_REF && !flags.has("--allow-live-write")) {
    throw new Error("Live writes require the additional --allow-live-write flag");
  }

  return {
    adminId,
    targetRef,
    subject,
    bodyFile,
    confirmWrite: flags.has("--confirm-write"),
    allowLiveWrite: flags.has("--allow-live-write"),
  };
}

export function validateDraftContent(subject: string, body: string): void {
  if (!subject.trim() || subject.length > 120) {
    throw new Error("Subject must contain 1 to 120 characters");
  }
  if (!body.trim() || body.length > 10_000) {
    throw new Error("Body must contain 1 to 10000 characters");
  }
  if (!/[\u0590-\u05ff]/u.test(body)) {
    throw new Error("Body must include Hebrew text for the RTL email");
  }
  const brandContent = `${subject}\n${body}`.replaceAll("https://stepupapp.co", "");
  if (!/STEPUP/.test(brandContent) || /StepUp|stepup/.test(brandContent)) {
    throw new Error("Use the brand name STEPUP in uppercase");
  }
  if (/<\/?[a-z][\s\S]*?>/i.test(body)) {
    throw new Error("Body must be plain text, not HTML");
  }
}

export async function createEmailDraftFromCli(
  options: DraftCliOptions,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ id: string; status: string; created_at: string }> {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  }

  let actualRef = "";
  try {
    actualRef = new URL(supabaseUrl).hostname.split(".")[0] ?? "";
  } catch {
    throw new Error("VITE_SUPABASE_URL is invalid");
  }
  if (actualRef !== options.targetRef) {
    throw new Error("The configured Supabase project does not match --target-ref");
  }

  const body = (await readFile(resolve(options.bodyFile), "utf8")).trim();
  validateDraftContent(options.subject, body);

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("is_admin")
    .eq("id", options.adminId)
    .maybeSingle();
  if (profileError || profile?.is_admin !== true) {
    throw new Error("The supplied account is not an administrator");
  }
  const { data: authData, error: authError } =
    await client.auth.admin.getUserById(options.adminId);
  const user = authData?.user;
  const isVerified = Boolean(user?.email_confirmed_at || user?.confirmed_at);
  const isDeleted = Boolean(user?.deleted_at);
  const bannedUntil = user?.banned_until ? Date.parse(user.banned_until) : 0;
  if (authError || !user || !isVerified || isDeleted || bannedUntil > Date.now()) {
    throw new Error("The administrator account must be active and verified");
  }

  const { data, error } = await client
    .from("admin_email_campaign_drafts")
    .insert({
      admin_id: options.adminId,
      subject: options.subject.trim(),
      body,
      status: "draft",
      created_via: "cli",
    })
    .select("id, status, created_at")
    .single();
  if (error || !data) {
    throw new Error(`Draft insert failed (${error?.code ?? "no_row_returned"})`);
  }
  return data;
}

async function main(): Promise<void> {
  try {
    const options = parseDraftCliArgs(process.argv.slice(2));
    if (!options.confirmWrite) throw new Error("Database write confirmation is required");
    const draft = await createEmailDraftFromCli(options);
    console.log(JSON.stringify({ created: true, id: draft.id, status: draft.status }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Draft creation failed");
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  void main();
}
