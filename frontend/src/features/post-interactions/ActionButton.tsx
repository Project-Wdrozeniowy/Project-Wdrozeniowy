import type { Ref } from 'react';

interface ActionButtonProps {
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  /** Tooltip, used to explain why the button is disabled. */
  title?: string;
  /** What the button belongs to; the accessible name is the label followed by this. */
  context?: string;
  /** Id of a visible explanation. */
  describedBy?: string;
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}

export default function ActionButton({
  icon,
  label,
  disabled = false,
  title,
  context,
  describedBy,
  onClick,
  ref,
}: ActionButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      title={title}
      aria-label={context ? `${label} ${context}` : undefined}
      aria-describedby={describedBy}
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-fg text-sm font-semibold transition-colors hover:bg-raised focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      {icon}
      {label}
    </button>
  );
}
