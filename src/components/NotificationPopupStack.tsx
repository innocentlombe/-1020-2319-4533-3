import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  ShieldAlert,
  X,
} from 'lucide-react';

export interface PopupAlertItem {
  id: string;
  notificationId?: string;
  title: string;
  message: string;
  badgeLabel: string;
  severity: 'success' | 'pending' | 'info' | 'warning' | 'danger' | string;
  metaText?: string;
  createdAt: string;
}

interface NotificationPopupStackProps {
  popups: PopupAlertItem[];
  onDismiss: (id: string) => void;
  onMarkRead?: (notificationId: string, popupId: string) => void;
  onOpenCentre?: (notificationId?: string, popupId?: string) => void;
}

export function playNotificationChime(severity: string) {
  try {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = win.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const isAlert = severity === 'danger' || severity === 'warning';
    osc.frequency.setValueAtTime(isAlert ? 523.25 : 659.25, ctx.currentTime);
    osc.frequency.setValueAtTime(isAlert ? 440 : 880, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // ignore browser autoplay restriction
  }
}

function getSeverityVisuals(severity: string) {
  switch (severity) {
    case 'success':
      return {
        border: 'border-[#A7F3D0]',
        badge: 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]',
        iconBg: 'bg-[#ECFDF5] text-[#15803D]',
        Icon: CheckCircle2,
      };
    case 'pending':
      return {
        border: 'border-[#FDE68A]',
        badge: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
        iconBg: 'bg-[#FFFBEB] text-[#B45309]',
        Icon: Clock,
      };
    case 'warning':
      return {
        border: 'border-[#FED7AA]',
        badge: 'text-[#9A3412] bg-[#FFF7ED] border-[#FED7AA]',
        iconBg: 'bg-[#FFF7ED] text-[#9A3412]',
        Icon: AlertTriangle,
      };
    case 'danger':
      return {
        border: 'border-[#FECACA]',
        badge: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
        iconBg: 'bg-[#FEF2F2] text-[#B91C1C]',
        Icon: ShieldAlert,
      };
    default:
      return {
        border: 'border-[#BFDBFE]',
        badge: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
        iconBg: 'bg-[#EFF6FF] text-[#1D4ED8]',
        Icon: Bell,
      };
  }
}

export function NotificationPopupStack({
  popups,
  onDismiss,
  onMarkRead,
  onOpenCentre,
}: NotificationPopupStackProps) {
  if (popups.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Live notifications"
      className="no-print fixed top-20 right-5 z-[70] w-[calc(100vw-2.5rem)] max-w-sm space-y-2.5 pointer-events-none"
    >
      {popups.map((popup) => {
        const v = getSeverityVisuals(popup.severity);
        const Icon = v.Icon;
        return (
          <div
            key={popup.id}
            role="status"
            className={`pointer-events-auto animate-notif-pop bg-white border ${v.border} rounded-sm shadow-lg p-3.5 flex items-start gap-3`}
          >
            <div
              className={`w-8 h-8 rounded-sm flex items-center justify-center shrink-0 ${v.iconBg}`}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border rounded-sm shrink-0 ${v.badge}`}
                  >
                    {popup.badgeLabel}
                  </span>
                  <span className="text-[11px] font-semibold text-[#111317] truncate">
                    {popup.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(popup.id)}
                  aria-label="Dismiss notification"
                  className="p-0.5 text-[#5C6470] hover:text-[#111317] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-[#5C6470] mt-1 leading-relaxed break-words">
                {popup.message}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#6B7280] truncate">
                  {popup.metaText || 'Just now'}
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  {popup.notificationId && onMarkRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(popup.notificationId!, popup.id)}
                      className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline"
                    >
                      <Check className="w-3 h-3" />
                      Read
                    </button>
                  )}
                  {onOpenCentre && (
                    <button
                      type="button"
                      onClick={() => onOpenCentre(popup.notificationId, popup.id)}
                      className="font-semibold text-[#C8102E] hover:underline"
                    >
                      View
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
