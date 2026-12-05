import type { DocxPreviewDocument } from "@/lib/docx-preview";

export const DOCX_PREVIEW_REQUEST_EVENT = "stepup:docx-preview-request";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DOWNLOAD_URL_REVOKE_DELAY_MS = 60_000;

export type DocxPlatformEnvironment = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
};

export type DocxPlatformInfo = {
  isIOS: boolean;
  isStandalone: boolean;
};

export function getDocxPlatformInfo(
  environment: DocxPlatformEnvironment = {},
): DocxPlatformInfo {
  const currentNavigator = typeof navigator === "undefined" ? null : navigator;
  const currentWindow = typeof window === "undefined" ? null : window;
  const userAgent = environment.userAgent ?? currentNavigator?.userAgent ?? "";
  const platform = environment.platform ?? currentNavigator?.platform ?? "";
  const maxTouchPoints = environment.maxTouchPoints ?? currentNavigator?.maxTouchPoints ?? 0;
  const navigatorStandalone = currentNavigator
    ? (currentNavigator as Navigator & { standalone?: boolean }).standalone === true
    : false;
  const displayModeStandalone = currentWindow && typeof currentWindow.matchMedia === "function"
    ? currentWindow.matchMedia("(display-mode: standalone)").matches
    : false;
  const isStandalone = environment.standalone ?? (navigatorStandalone || displayModeStandalone);
  const isIOS =
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);

  return { isIOS, isStandalone };
}

export function openDocxPreview(documentFile: DocxPreviewDocument): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<DocxPreviewDocument>(DOCX_PREVIEW_REQUEST_EVENT, {
      detail: documentFile,
    }),
  );
}

export function subscribeToDocxPreviewRequests(
  listener: (documentFile: DocxPreviewDocument) => void,
): () => void {
  const handleRequest = (event: Event) => {
    const detail = (event as CustomEvent<DocxPreviewDocument>).detail;
    if (detail?.blob instanceof Blob && detail.fileName && detail.title) {
      listener(detail);
    }
  };
  window.addEventListener(DOCX_PREVIEW_REQUEST_EVENT, handleRequest);
  return () => window.removeEventListener(DOCX_PREVIEW_REQUEST_EVENT, handleRequest);
}

export function downloadDocxBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_REVOKE_DELAY_MS);
}

export function deliverDocxDocument(documentFile: DocxPreviewDocument): "preview" | "download" {
  if (getDocxPlatformInfo().isIOS) {
    openDocxPreview(documentFile);
    return "preview";
  }
  downloadDocxBlob(documentFile.blob, documentFile.fileName);
  return "download";
}

export function isDocxFile(fileName: string, mimeType?: string | null): boolean {
  return fileName.toLowerCase().endsWith(".docx") || mimeType === DOCX_MIME;
}
