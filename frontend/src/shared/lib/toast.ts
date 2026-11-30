import { toast as sonnerToast } from 'sonner';

/** Shared id for API failure toasts: a new one replaces the previous instead of stacking. */
export const API_ERROR_TOAST_ID = 'api-error';

/**
 * What a success toast may add to its message: a second line, a button, and how long it stays. Only
 * the success notice has a button today; the others take a message, and can take options when a
 * caller needs them.
 */
export interface ToastOptions {
  description?: string;
  /** Milliseconds. Without it the toaster's own duration applies. */
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export const toast = {
  success: (message: string, options?: ToastOptions) => sonnerToast.success(message, options),
  error: (message: string, id?: string) => sonnerToast.error(message, { id }),
  info: (message: string) => sonnerToast.info(message),
  warning: (message: string) => sonnerToast.warning(message),
};
