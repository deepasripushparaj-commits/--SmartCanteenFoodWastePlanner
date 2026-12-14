import { useState } from "react";
import { Info, Sliders } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  KpiCard,
  SectionCard,
  formatCurrency,
} from "../components/UiPrimitives.jsx";
import { simulatePolicies } from "../services/api.js";

export default function SimulatorPage({ simulationData, onSimulationChange }) {
  const [multiplier, setMultiplier] = useState(105);
  const [shortagePenalty, setShortagePenalty] = useState(1.0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const policies = simulationData?.policies || [];
  const items = simulationData?.item_simulations || [];
  const assumptions = simulationData?.assumptions || {};

  async function handleRunSimulation(nextMultiplier, nextPenalty) {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await simulatePolicies({
        prediction_date: simulationData?.prediction_date || undefined,
        custom_multiplier_pct: Number(nextMultiplier),
        shortage_penalty_factor: Number(nextPenalty),
      });
      onSimulationChange(res);
    } catch (err) {
      setErrorMsg(err?.response?.data?.error || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMsg ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {errorMsg}
        </div>
      ) : null}

      <SectionCard
        title="Waste & Lost-Sales Cost Simulator (3 Core Policies + Shortage Penalty AT-03)"
        subtitle={`Simulates ${
          simulationData?.prediction_date || "latest forecast"
        } under Conservative, Balanced ML, Aggressive, Baseline, and Custom policies.`}
        action={
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-col">
              <label htmlFor="penalty-slider" className="text-xs font-semibold text-stone-700">
                Shortage Penalty (AT-03): <span className="text-brand-700">{shortagePenalty.toFixed(1)}x</span>
              </label>
              <input
                id="penalty-slider"
                type="range"
                min="0.5"
                max="3.0"
                step="0.25"
                value={shortagePenalty}
                onChange={(e) => setShortagePenalty(Number(e.target.value))}
                className="w-36 accent-brand-600"
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="custom-mult" className="text-xs font-semibold text-stone-700">
                Custom Multiplier: <span className="text-brand-700">{multiplier}%</span>
              </label>
              <input
                id="custom-mult"
                type="range"
                min="75"
                max="130"
                step="5"
                value={multiplier}
                onChange={(e) => setMultiplier(Number(e.target.value))}
                className="w-36 accent-brand-600"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleRunSimulation(multiplier, shortagePenalty)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Sliders className="h-4 w-4" aria-hidden="true" />
              {busy ? "Simulating..." : "Run Cost Simulation"}
            </button>
          </div>
        }
      >
        {policies.length > 0 ? (
          <div className="kpi-grid">
            {policies.map((pol) => (
              <KpiCard
                key={pol.policy_key}
                title={pol.policy_label}
                value={formatCurrency(pol.expected_net_profit)}
                subtitle={`Waste: ${formatCurrency(
                  pol.expected_waste_cost
                )} | Lost Sales: ${formatCurrency(pol.expected_lost_margin_cost)} | Prep: ${
                  pol.total_prep_qty
                }`}
                accent={
                  pol.policy_key === "balanced"
                    ? "orange"
                    : pol.policy_key === "conservative"
                    ? "stone"
                    : pol.policy_key === "aggressive"
                    ? "amber"
                    : "dark"
                }
              />
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-stone-500">
            Generate AI Demand Forecasts first to simulate preparation policies.
          </p>
        )}

        {/* NFR-02 Declared Assumptions & Time Horizon */}
        {assumptions?.time_horizon ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-orange-200 bg-cream-50 p-3.5 text-xs text-stone-700">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-stone-900">
                Declared Cost Assumptions &amp; Time Horizon (NFR-02)
              </p>
              <p>
                <strong>Time Horizon:</strong> {assumptions.time_horizon} ·{" "}
                <strong>Overage Cost:</strong> {assumptions.overage_cost_basis} ·{" "}
                <strong>Shortage Cost:</strong> {assumptions.shortage_cost_basis}
              </p>
              <p>
                <strong>Food-Safety Guardrail (NFR-01):</strong> {assumptions.food_safety_constraint}
              </p>
            </div>
          </div>
        ) : null}
      </SectionCard>

      {policies.length > 0 ? (
        <div className="two-col-grid">
          <SectionCard
            title="Waste Cost vs. Lost-Sales Cost by Policy (₹)"
            subtitle="Shows the exact financial trade-off between leftover waste and stock-out penalties."
          >
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={policies} margin={{ top: 8, right: 12, left: 0, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="policy_label" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="expected_waste_cost" name="Expected Waste Cost (₹)" fill="#b91c1c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="expected_lost_margin_cost" name="Lost-Sales Penalty Cost (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard
            title="Expected Net Profit vs. Total Risk Cost (₹)"
            subtitle="Balanced ML optimizes profit while protecting against stock-outs."
          >
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={policies} margin={{ top: 8, right: 12, left: 0, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="policy_label" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="expected_net_profit" name="Expected Net Profit (₹)" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="total_risk_cost" name="Total Risk Cost (₹)" fill="#44403c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      ) : null}

      {items.length > 0 ? (
        <SectionCard
          title="Per-Item Policy Comparison Matrix"
          subtitle="Recommended quantities and expected waste vs. stock-out probability per menu item."
        >
          <div tabIndex={0} role="region" aria-label="Policy simulation matrix table" className="table-wrapper">
            <table className="text-left text-sm">
              <thead>
                <tr className="border-b border-orange-200 text-xs font-semibold uppercase tracking-wide text-stone-600">
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5">Session</th>
                  <th className="px-3 py-2.5 text-right">ML Demand</th>
                  <th className="px-3 py-2.5 text-right">Baseline Qty</th>
                  <th className="px-3 py-2.5 text-right">Conservative Qty</th>
                  <th className="px-3 py-2.5 text-right">Balanced Qty</th>
                  <th className="px-3 py-2.5 text-right">Aggressive Qty</th>
                  <th className="px-3 py-2.5 text-right">Balanced Risk Cost</th>
                  <th className="px-3 py-2.5 text-right">Stock-Out %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((item) => (
                  <tr key={item.prediction_id || `${item.item_code}-${item.meal_session}`} className="hover:bg-cream-50">
                    <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                      {item.item_name}{" "}
                      <span className="font-mono text-xs text-stone-500">({item.item_code})</span>
                    </th>
                    <td className="px-3 py-2 capitalize">{item.meal_session}</td>
                    <td className="px-3 py-2 text-right font-semibold">{item.predicted_demand_qty}</td>
                    <td className="px-3 py-2 text-right">{item.policies.baseline.prep_qty}</td>
                    <td className="px-3 py-2 text-right text-stone-700">{item.policies.conservative.prep_qty}</td>
                    <td className="px-3 py-2 text-right font-bold text-brand-700">{item.policies.balanced.prep_qty}</td>
                    <td className="px-3 py-2 text-right text-amber-800">{item.policies.aggressive.prep_qty}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(item.policies.balanced.total_risk_cost)}</td>
                    <td className="px-3 py-2 text-right">{item.policies.balanced.stock_out_probability_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
