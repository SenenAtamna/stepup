import React from "react";
import { Toaster } from "@/components/ui/sonner";

/** The app's one toast host; the mobile geometry check renders the same one. */
export function AppToaster() {
  return (
    <Toaster
      dir="rtl"
      position="top-center"
      offset={{ top: 16, right: 16, bottom: 16, left: 16 }}
      mobileOffset={{
        top: "calc(env(safe-area-inset-top) + 5rem)",
        right: 16,
        bottom: 16,
        left: 16,
      }}
      closeButton
      toastOptions={{ closeButtonAriaLabel: "סגירה" }}
      richColors
      visibleToasts={3}
    />
  );
}
