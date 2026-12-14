import { useState } from "react";
import { BellRing, CheckCircle2 } from "lucide-react";
import { SectionCard, StatusBadge } from "../components/UiPrimitives.jsx";
import { generateAlerts, resolveAlert } from "../services/api.js";

export default function AlertsPage({ alerts, onDataUpdated }) {
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [showResolved, setShowResolved] = useState(true);

  async function handleGenerateAlerts() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await generateAlerts();
      setBanner({
        type: "success",
        text: `Smart alert scan complete: ${res.inserted_count} new alert(s) added (${res.alerts.length} total).`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleResolve(alert) {
    setBusy(true);
    try {
      await resolveAlert(alert.id, !alert.is_resolved);
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  const visibleAlerts = showResolved
    ? alerts
    : alerts.filter((a) => !a.is_resolved);

  return (
    <div className="flex flex-col gap-6">
      {banner ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === "success"
              ? "border-amber-300 bg-cream-100 text-stone-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      <SectionCard
        title={`Smart Stock Alerts Center (${visibleAlerts.length} shown)`}
        subtitle="Monitors low-stock thresholds, early stock-out risks, overproduction waste, reconciliation mismatches, and weather/event surges."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(e) => setShowResolved(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              Show resolved
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateAlerts}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {busy ? "Scanning..." : "Scan & Generate Alerts"}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {visibleAlerts.map((a) => (
            <div
              key={a.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                a.is_resolved
                  ? "border-stone-200 bg-stone-50 opacity-75"
                  : "border-orange-200 bg-cream-50"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    variant={
                      a.is_resolved
                        ? "neutral"
                        : a.severity === "critical" || a.severity === "high"
                        ? "danger"
                        : "warning"
                    }
                    label={
                      a.is_resolved
                        ? "Resolved"
                        : `${a.severity.toUpperCase()} · ${a.alert_type}`
                    }
                  />
                  <span className="font-semibold text-stone-900">
                    {a.item_name} ({a.item_code})
                  </span>
                  <span className="text-xs text-stone-600">
                    Stock: {a.available_qty} (Threshold: {a.reorder_threshold})
                  </span>
                  <span className="font-mono text-xs text-stone-500">{a.alert_date}</span>
                </div>
                <p className="mt-1.5 text-sm text-stone-800">{a.message}</p>
                {a.recommended_action ? (
                  <p className="mt-0.5 text-xs text-stone-600">
                    <strong>Recommended action:</strong> {a.recommended_action}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleToggleResolve(a)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  a.is_resolved
                    ? "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                    : "bg-brand-600 text-white hover:bg-brand-700"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {a.is_resolved ? "Reopen" : "Mark Resolved"}
              </button>
            </div>
          ))}
          {visibleAlerts.length === 0 ? (
            <p className="py-8 text-center text-sm text-stone-500">
              No active stock alerts. Click &ldquo;Scan &amp; Generate Alerts&rdquo; to evaluate current inventory and forecasts.
            </p>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
