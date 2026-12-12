import { useStore } from '@/store';
import {
  STORAGE_DIALOG_ID,
  STORAGE_SETTINGS_ID,
  STORAGE_SETTINGS_LABEL,
} from './consentBanner.const';
interface StorageSettingsButtonProps {
  /** For a second button on the same page as the footer's. */
  id?: string;
  label?: string;
}

export default function StorageSettingsButton({
  id = STORAGE_SETTINGS_ID,
  label = STORAGE_SETTINGS_LABEL,
}: StorageSettingsButtonProps) {
  const open = useStore((state) => state.consentDialogOpen);
  const reopen = useStore((state) => state.reopenConsentPrompt);
  return (
    <button
      id={id}
      type="button"
      onClick={reopen}
      aria-haspopup="dialog"
      aria-controls={STORAGE_DIALOG_ID}
      aria-expanded={open}
      className="text-sm text-fg-subtle hover:text-fg underline focus-visible:outline-2 focus-visible:outline-blue-500"
    >
      {label}
    </button>
  );
}
