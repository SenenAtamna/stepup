import React from "react";
import { Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPwaEnvironment, requestPwaInstallGuide } from "@/lib/pwa-install";

type PwaInstallMenuItemProps = {
  onSelect: () => void;
};

export default function PwaInstallMenuItem({ onSelect }: PwaInstallMenuItemProps) {
  const environment = getPwaEnvironment();
  if (!environment.isMobileOrTablet || environment.isStandalone) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      className="w-full justify-start gap-2 text-sm text-[#146C64] hover:bg-[#E6F4F1] xl:hidden"
      onClick={() => {
        onSelect();
        requestPwaInstallGuide();
      }}
      data-testid="more-menu-install-app"
    >
      <Smartphone className="h-4 w-4" aria-hidden="true" />
      התקנת האפליקציה לנייד
    </Button>
  );
}
