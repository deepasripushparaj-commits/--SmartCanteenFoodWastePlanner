import { CheckCircle2, ClipboardList } from "lucide-react";
import {
  KpiCard,
  SectionCard,
  StatusBadge,
  formatCurrency,
} from "../components/UiPrimitives.jsx";

export default function ReportsPage({ report }) {
  const sales = report?.sales_summary || {};
  const meta = report?.model_metadata;
  const comparison = meta?.model_comparison || [];
  const errorExamples = meta?.top_error_examples || [];
  const policies = report?.policy_comparison || [];
  const assumptions = report?.cost_assumptions || {};
  const decisions = report?.decisions || [];
  const predictions = report?.predictions || [];
  const acceptance = report?.acceptance_evidence || {};
  const hotspots = report?.waste_hotspots?.item_hotspots || [];

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Project Results & Performance Analysis Report (Mini Project 1.pdf)"
        subtitle="Consolidated evidence from live MySQL records covering reconciliation, ML evaluation, 3 error examples, cost assumptions, overrides, and acceptance tests."
        action={<ClipboardList className="h-5 w-5 text-brand-600" aria-hidden="true" />}
      >
        <div className="kpi-grid">
          <KpiCard
            title="Reconciliation Rate"
            value={`${sales.reconciliation_rate_pct ?? 0}%`}
            subtitle={`${sales.matched_count ?? 0} matched · ${
              sales.adjusted_count ?? 0
            } adjusted · ${sales.discrepancy_count ?? 0} discrepancy`}
            accent="orange"
          />
          <KpiCard
            title="Actual Sales & Waste"
            value={`${sales.total_sold ?? 0} sold`}
            subtitle={`${sales.total_leftover ?? 0} leftover (${formatCurrency(
              sales.total_waste_cost
            )})`}
            accent="rose"
          />
          <KpiCard
            title="Best Model (CV)"
            value={meta?.best_model_key || "—"}
            subtitle={meta?.cv_method || "Train model first"}
            accent="dark"
          />
          <KpiCard
            title="Manager Overrides"
            value={report?.overrides_count ?? 0}
            subtitle={`${report?.decisions_count ?? 0} total prep approvals logged`}
            accent="amber"
          />
        </div>
      </SectionCard>

      <div className="two-col-grid">
        <SectionCard
          title="1. Baseline vs. ML Model Evaluation Table"
          subtitle="Evaluated via Leave-One-Day-Out Cross-Validation on uncensored demand (excluding closure days)."
        >
          {comparison.length > 0 ? (
            <div tabIndex={0} role="region" aria-label="ML comparison table" className="table-wrapper">
              <table className="text-left text-sm">
                <thead>
                  <tr className="border-b border-orange-200 text-xs font-semibold uppercase text-stone-600">
                    <th className="px-3 py-2">Model</th>
                    <th className="px-3 py-2 text-right">MAE</th>
                    <th className="px-3 py-2 text-right">RMSE</th>
                    <th className="px-3 py-2 text-right">R²</th>
                    <th className="px-3 py-2">Stock-Out Aware</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {comparison.map((m) => (
                    <tr key={m.model_key}>
                      <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                        {m.model_label}
                      </th>
                      <td className="px-3 py-2 text-right font-semibold">{m.mae}</td>
                      <td className="px-3 py-2 text-right">{m.rmse}</td>
                      <td className="px-3 py-2 text-right">{m.r2}</td>
                      <td className="px-3 py-2">
                        <StatusBadge
                          variant={m.handles_stock_out ? "ok" : "warning"}
                          label={m.handles_stock_out ? "Uncensored" : "Raw Only"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-stone-500">Train ML models to populate performance metrics.</p>
          )}
        </SectionCard>

        <SectionCard
          title="2. Top 3 Prediction Error Examples (PDF Section 12)"
          subtitle="Highest out-of-fold validation residuals illustrating model limits on synthetic spike days."
        >
          {errorExamples.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {errorExamples.map((ex, i) => (
                <div key={i} className="rounded-lg border border-orange-200 bg-cream-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">
                      #{i + 1}: {ex.item_name} ({ex.meal_session}) on {ex.record_date}
                    </span>
                    <StatusBadge variant="danger" label={`Abs Error: ${ex.abs_error} units`} />
                  </div>
                  <p className="mt-1 text-stone-700">
                    Actual Sold: <strong>{ex.actual_sold_qty}</strong> · Uncensored Demand:{" "}
                    <strong>{ex.uncensored_demand}</strong> · ML Predicted:{" "}
                    <strong>{ex.ml_pred}</strong> · Context: {ex.weather_condition} / {ex.event_name}
                    {ex.is_stock_out ? " (Stock-out censored day)" : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-500">Train ML models to generate error examples.</p>
          )}
        </SectionCard>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title="3. Cost Simulation & Assumptions (NFR-02)"
          subtitle={`Horizon: ${assumptions.time_horizon || "Next service day"}`}
        >
          {policies.length > 0 ? (
            <div tabIndex={0} role="region" aria-label="Policy cost summary" className="table-wrapper">
              <table className="text-left text-sm">
                <thead>
                  <tr className="border-b border-orange-200 text-xs font-semibold uppercase text-stone-600">
                    <th className="px-3 py-2">Policy</th>
                    <th className="px-3 py-2 text-right">Prep Qty</th>
                    <th className="px-3 py-2 text-right">Waste Cost</th>
                    <th className="px-3 py-2 text-right">Lost Sales</th>
                    <th className="px-3 py-2 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {policies.map((p) => (
                    <tr key={p.policy_key}>
                      <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                        {p.policy_label}
                      </th>
                      <td className="px-3 py-2 text-right">{p.total_prep_qty}</td>
                      <td className="px-3 py-2 text-right text-rose-700">
                        {formatCurrency(p.expected_waste_cost)}
                      </td>
                      <td className="px-3 py-2 text-right text-amber-800">
                        {formatCurrency(p.expected_lost_margin_cost)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-brand-700">
                        {formatCurrency(p.expected_net_profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-stone-500">Run forecasting and cost simulation first.</p>
          )}
        </SectionCard>

        <SectionCard
          title="4. Acceptance Test Evidence (AT-01, AT-02, AT-03)"
          subtitle="Live verification status mapped to Mini Project 1.pdf Section 10."
        >
          <div className="space-y-2.5 text-xs">
            <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-cream-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
              <div>
                <p className="font-bold text-stone-900">
                  AT-01: Best-Selling Item Sells Out Early ({acceptance.at_01_censored_records ?? 0} stock-outs)
                </p>
                <p className="text-stone-700">{acceptance.at_01_status}</p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-cream-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
              <div>
                <p className="font-bold text-stone-900">
                  AT-02: Planned Event Cancelled ({acceptance.at_02_cancelled_events ?? 0} cancelled)
                </p>
                <p className="text-stone-700">{acceptance.at_02_status}</p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-cream-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
              <div>
                <p className="font-bold text-stone-900">
                  AT-03: Shortage Penalty Adjusted ({acceptance.at_03_penalty_factor ?? 1.0}x factor)
                </p>
                <p className="text-stone-700">{acceptance.at_03_status}</p>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title={`5. Top Waste Hotspots (${hotspots.slice(0, 5).length} items)`}
          subtitle="Items with highest recorded waste cost."
        >
          <div className="space-y-2 text-xs">
            {hotspots.slice(0, 5).map((h) => (
              <div key={h.item_code} className="flex items-center justify-between rounded-lg border border-stone-200 bg-white px-3 py-2">
                <span className="font-semibold text-stone-900">
                  {h.item_name} ({h.category})
                </span>
                <span className="text-rose-700 font-semibold">
                  {h.waste_qty} units ({h.waste_pct}%) · {formatCurrency(h.waste_cost)}
                </span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title={`6. Manager / Staff Overrides & Decisions (${decisions.length})`}
          subtitle={`Recorded approvals alongside ${predictions.length} stored predictions.`}
        >
          {decisions.length > 0 ? (
            <div className="space-y-2 text-xs">
              {decisions.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                  <div>
                    <span className="font-semibold text-stone-900">
                      {d.item_name} ({d.decision_date})
                    </span>
                    <p className="text-stone-600">
                      {d.override_reason || d.selected_policy} · by {d.decided_by_name || "Manager"}
                    </p>
                  </div>
                  <StatusBadge
                    variant={d.is_overridden ? "warning" : "ok"}
                    label={`AI: ${d.ai_recommended_qty} → Final: ${d.final_approved_qty}`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-500">No manager overrides logged yet.</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
