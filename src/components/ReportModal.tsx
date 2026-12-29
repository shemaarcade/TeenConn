import { useState } from 'react';
import { X, Flag } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';

const REASONS = [
  'Harassment or bullying',
  'Hate speech or discrimination',
  'Spam or scam',
  'Unsafe or harmful content',
  'Impersonation',
  'Privacy violation',
];

export function ReportModal() {
  const { reportTarget, setReportTarget, showToast } = useApp();
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  if (!reportTarget) return null;

  const submit = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: reportTarget.type,
          targetId: reportTarget.id,
          reason: details.trim() ? `${reason}: ${details.trim()}` : reason,
        }),
      });
      showToast('Report submitted. Thank you for keeping teenConn safe.', 'success');
      setDetails('');
      setReportTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Could not submit report.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="tc-card w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-red-400" />
            <h3 className="font-display font-bold text-base">Report {reportTarget.type}</h3>
          </div>
          <button
            onClick={() => setReportTarget(null)}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 mb-4">
          {REASONS.map((r) => (
            <label
              key={r}
              className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[var(--tc-border)] cursor-pointer hover:bg-[var(--tc-surface-muted)] text-xs"
            >
              <input
                type="radio"
                name="reportReason"
                checked={reason === r}
                onChange={() => setReason(r)}
                className="accent-[var(--tc-accent)]"
              />
              <span>{r}</span>
            </label>
          ))}
        </div>

        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={2}
          placeholder="Optional details..."
          className="tc-input w-full px-3 py-2 text-xs mb-4 resize-none"
        />

        <div className="flex justify-end gap-2">
          <button
            onClick={() => setReportTarget(null)}
            className="tc-btn-ghost px-4 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={submit}
            className="px-4 py-2 rounded-xl bg-red-500 text-white text-xs font-semibold hover:bg-red-600 disabled:opacity-60"
          >
            {busy ? 'Sending...' : 'Submit report'}
          </button>
        </div>
      </div>
    </div>
  );
}
