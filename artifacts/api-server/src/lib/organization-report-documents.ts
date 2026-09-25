import { createClient } from "@supabase/supabase-js";
import { buildProgressDocxBuffer } from "../routes/smart-content/iep-docx";

const ORGANIZATION_DOCUMENT_BUCKET = "school-clinic-documents";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let admin: any;

function storageAdmin() {
  if (admin) return admin;
  const url = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("organization document storage is not configured");
  admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

export async function buildAndStoreOrganizationReportDocument(input: {
  organizationId: string;
  childId: string;
  reportId: string;
  childName: string;
  therapistProfession: string;
  content: Record<string, any>;
  createdAt: string;
}) {
  const isParentUpdate = input.content.kind === "parent_snapshot";
  const fileName = `${isParentUpdate ? "עדכון להורים" : "סיכום טיפול"} - ${input.childName}.docx`;
  const storagePath = `${input.organizationId}/${input.childId}/reports/${input.reportId}.docx`;
  const buffer = await buildProgressDocxBuffer(input.content, {
    childName: input.childName,
    therapistProfession: input.therapistProfession,
    createdAt: input.createdAt,
  });
  const { error } = await storageAdmin().storage
    .from(ORGANIZATION_DOCUMENT_BUCKET)
    .upload(storagePath, buffer, { contentType: DOCX_MIME, upsert: false });
  if (error) throw new Error(`organization report document upload failed: ${error.message}`);
  return { storagePath, fileName };
}

export async function signOrganizationReportDocument(storagePath: string, expiresInSeconds = 600) {
  const { data, error } = await storageAdmin().storage
    .from(ORGANIZATION_DOCUMENT_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds, { download: false });
  if (error || !data?.signedUrl) throw new Error(error?.message || "organization report document unavailable");
  return data.signedUrl;
}

export async function removeOrganizationReportDocument(storagePath: string) {
  const { error } = await storageAdmin().storage
    .from(ORGANIZATION_DOCUMENT_BUCKET)
    .remove([storagePath]);
  if (error) throw new Error(error.message);
}