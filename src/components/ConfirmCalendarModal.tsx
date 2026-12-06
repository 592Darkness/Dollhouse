import React from 'react';
import { Calendar, X } from 'lucide-react';

export interface PendingCalendarAction {
  type: 'create' | 'delete';
  title: string;
  dateTimeISO: string;
  notes?: string;
  eventId?: string;
  googleEventId?: string;
  syncToGoogle: boolean;
}

interface ConfirmCalendarModalProps {
  action: PendingCalendarAction | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmCalendarModal: React.FC<ConfirmCalendarModalProps> = ({
  action,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!action) return null;

  const formattedTime = (() => {
    try {
      return new Date(action.dateTimeISO).toLocaleString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return action.dateTimeISO;
    }
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm Calendar Action"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold">
                {action.type === 'create'
                  ? action.syncToGoogle
                    ? 'Add Event to Google Calendar?'
                    : 'Save Shared Schedule Event?'
                  : action.googleEventId
                    ? 'Remove Event from Google Calendar?'
                    : 'Delete Shared Schedule Event?'}
              </h3>
              <p className="text-xs text-[#9898A6]">
                {action.syncToGoogle || action.googleEventId
                  ? 'Explicit confirmation required before updating your Google Calendar.'
                  : 'Confirm changes to this shared schedule reminder.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel calendar action"
            className="p-1.5 rounded-lg text-[#9898A6] hover:text-[#F2F2F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-1 text-xs">
          <div className="font-semibold text-[#F2F2F5]">{action.title}</div>
          <div className="font-mono-tabular text-[#9898A6]">{formattedTime}</div>
          {action.notes && <div className="text-[#9898A6] pt-1">{action.notes}</div>}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[40px] px-4 rounded-xl border border-[#272730] bg-[#1C1C22] text-xs font-medium text-[#F2F2F5] hover:border-[#3A3A47]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="min-h-[40px] px-4 rounded-xl bg-[#D94A56] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50"
          >
            {busy
              ? 'Applying...'
              : action.type === 'create'
                ? 'Confirm & Add'
                : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};
