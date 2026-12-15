import { useState } from 'react';
import { Trash2 } from 'lucide-react';

interface ConfirmDeleteButtonProps {
  onConfirm: () => Promise<void> | void;
  label?: string;
  confirmLabel?: string;
  title?: string;
  disabled?: boolean;
}

export function ConfirmDeleteButton({
  onConfirm,
  label = 'Delete',
  confirmLabel = 'Confirm',
  title = 'Delete record',
  disabled = false,
}: ConfirmDeleteButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  if (confirming) {
    return (
      <span className="inline-flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={busy || disabled}
          onClick={handleConfirm}
          className="px-2.5 py-1 border border-[#C8102E] bg-[#C8102E] hover:bg-[#A60D26] text-white text-[11px] font-semibold rounded-sm whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
        >
          {busy ? 'Deleting...' : confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="px-2 py-1 border border-[#E2E5E9] bg-white hover:bg-[#F3F4F6] text-[#5C6470] hover:text-[#111317] text-[11px] rounded-sm whitespace-nowrap shrink-0 transition-colors"
        >
          Cancel
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={() => setConfirming(true)}
      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E2E5E9] bg-white hover:border-[#C8102E]/60 text-[#5C6470] hover:text-[#C8102E] text-[11px] font-medium rounded-sm whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
    >
      <Trash2 className="w-3 h-3" />
      <span>{label}</span>
    </button>
  );
}
