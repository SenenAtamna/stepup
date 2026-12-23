import { toast } from "sonner";
import { sanitizeTherapistError } from "./db-error";

type ToastOpts = {
  id?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
};

export const showSuccess = (message: string, opts?: ToastOpts) => {
  toast.success(message, {
    id: opts?.id,
    duration: opts?.duration ?? 4500,
    action: opts?.action,
  });
};

export const showError = (message: string, opts?: ToastOpts) => {
  toast.error(sanitizeTherapistError(message), {
    id: opts?.id,
    duration: opts?.duration ?? 6500,
    action: opts?.action,
  });
};

export const showInfo = (message: string, opts?: ToastOpts) => {
  toast(message, { icon: "ℹ️", id: opts?.id, duration: opts?.duration ?? 4000 });
};

export const showLoading = (message: string) => {
  return toast.loading(message);
};

export const dismissToast = (toastId: string) => {
  toast.dismiss(toastId);
};
