import React, { lazy, Suspense, useEffect, useState } from "react";
import type { DocxPreviewDocument } from "@/lib/docx-preview";
import { subscribeToDocxPreviewRequests } from "@/lib/docx-delivery";

const DocxPreviewDialog = lazy(() =>
  import("@/components/DocxPreviewDialog").then((module) => ({
    default: module.DocxPreviewDialog,
  })),
);

export function DocxPreviewProvider({ children }: { children: React.ReactNode }) {
  const [documentFile, setDocumentFile] = useState<DocxPreviewDocument | null>(null);

  useEffect(
    () => subscribeToDocxPreviewRequests(setDocumentFile),
    [],
  );

  return (
    <>
      {children}
      {documentFile && (
        <Suspense fallback={null}>
          <DocxPreviewDialog document={documentFile} onClose={() => setDocumentFile(null)} />
        </Suspense>
      )}
    </>
  );
}
