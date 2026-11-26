import type { DocumentDeliveryStatus } from "@/lib/smartContent";

export const DOCUMENT_DOWNLOAD_TOKEN_KEY = "stepup_document_download_token";
export const ORGANIZATION_DOCUMENT_DOWNLOAD_TOKEN_KEY = "stepup_organization_document_download_token";
export const ECOLOGICAL_DOCUMENT_DOWNLOAD_TOKEN_KEY = "stepup_ecological_document_download_token";
export const SESSION_PREPARATION_DOCX_TOKEN_KEY = "stepup_session_preparation_docx_token";

export function deliveryStatusLabel(status: DocumentDeliveryStatus | string): string {
  switch (status) {
    case "pending":
    case "processing":
      return "המסמך בהכנה לשליחה";
    case "sent":
      return "המסמך נשלח";
    case "failed":
      return "השליחה נכשלה";
    case "expired":
      return "הקישור פג תוקף";
    case "revoked":
      return "הקישור בוטל";
    default:
      return "";
  }
}

export function canRetryDocumentDelivery(status: DocumentDeliveryStatus | string): boolean {
  return status === "failed" || status === "expired" || status === "revoked";
}

export function documentDownloadReturnPath(): string {
  return "/document-download";
}

export function organizationDocumentDownloadReturnPath(): string {
  return "/organization-document-download";
}

export function ecologicalDocumentDownloadReturnPath(): string {
  return "/organization-ecological-download";
}

export function sessionPreparationDocxDownloadReturnPath(): string {
  return "/session-preparation-docx-download";
}