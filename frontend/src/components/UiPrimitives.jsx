import {
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
} from "lucide-react";

export function StatusBadge({ variant = "neutral", label }) {
  const styles = {
    success: "bg-amber-100 text-amber-900 border-amber-300",
    ok: "bg-emerald-100 text-emerald-800 border-emerald-200",
    warning: "bg-orange-100 text-orange-900 border-orange-300",
    danger: "bg-rose-100 text-rose-800 border-rose-200",
    info: "bg-stone-100 text-stone-800 border-stone-300",
    neutral: "bg-stone-100 text-stone-700 border-stone-200",
  };
  const Icon =
    variant === "success" || variant === "ok"
      ? CheckCircle2
      : variant === "danger"
      ? ShieldAlert
      : variant === "warning"
      ? AlertTriangle
      : Info;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        styles[variant] || styles.neutral
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

export function KpiCard({ title, value, subtitle, icon: Icon, accent = "orange" }) {
  const accentBg = {
    orange: "bg-orange-100 text-brand-700",
    amber: "bg-amber-100 text-amber-800",
    dark: "bg-stone-800 text-amber-300",
    rose: "bg-rose-100 text-rose-700",
    stone: "bg-cream-200 text-stone-800",
  };
  return (
    <article className="flex flex-col justify-between gap-2 rounded-xl border border-orange-200/70 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          {title}
        </span>
        {Icon ? (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              accentBg[accent] || accentBg.orange
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className="text-2xl font-bold tracking-tight text-stone-900">
        {value}
      </div>
      {subtitle ? <p className="text-xs text-stone-600">{subtitle}</p> : null}
    </article>
  );
}

export function SyntheticNoticeBanner() {
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-cream-100 px-4 py-2.5 text-xs sm:text-sm text-stone-800"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
      <p>
        <strong>Synthetic Dataset Notice:</strong> Historical baseline records
        (60 records) are labeled synthetic example data (
        <code className="rounded bg-orange-100 px-1 py-0.5 font-mono text-xs text-brand-800">
          is_synthetic = TRUE
        </code>
        ) and do not represent real-world canteen accuracy claims.
      </p>
    </div>
  );
}

export function SectionCard({ title, subtitle, action, children }) {
  return (
    <section className="rounded-xl border border-orange-200/70 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-stone-900">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 text-sm text-stone-600">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div>{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function formatCurrency(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
