import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AdminDataErrorProps {
  message: string;
  onRetry: () => void;
}

export function AdminDataError({ message, onRetry }: AdminDataErrorProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-4" role="alert">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500">
        <AlertCircle className="h-6 w-6" />
      </div>
      <p className="text-sm text-slate-600">{message}</p>
      <Button variant="outline" size="sm" className="gap-2" onClick={onRetry}>
        <RefreshCw className="h-4 w-4" />
        נסו שוב
      </Button>
    </div>
  );
}