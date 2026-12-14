import { useState } from "react";
import { Brain, Check, Edit3, ShieldAlert, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  KpiCard,
  SectionCard,
  StatusBadge,
  formatCurrency,
} from "../components/UiPrimitives.jsx";
import {
  runForecast,
  saveDecision,
  trainForecastModels,
} from "../services/api.js";

export default function ForecastPage({
  forecastData,
  decisions,
  onDataUpdated,
}) {
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [predictionDate, setPredictionDate] = useState("2026-11-06");
  const [modelKey, setModelKey] = useState("");
  const [serviceLevel, setServiceLevel] = useState("85");

  const [useCustomScenario, setUseCustomScenario] = useState(false);
  const [weatherCondition, setWeatherCondition] = useState("Heavy Rain");
  const [temperatureC, setTemperatureC] = useState("24");
  const [rainfallMm, setRainfallMm] = useState("30");
  const [weatherSeverity, setWeatherSeverity] = useState("severe");
  const [eventImpact, setEventImpact] = useState("high");
  const [attendanceDelta, setAttendanceDelta] = useState("40");

  const [editingPred, setEditingPred] = useState(null);
  const [overrideQty, setOverrideQty] = useState("");
  const [overridePolicy, setOverridePolicy] = useState("custom");
  const [overrideReason, setOverrideReason] = useState("");

  const predictions = forecastData?.predictions || [];
  const metadata = forecastData?.metadata;
  const comparison = metadata?.model_comparison || [];
  const actualVsPred = (metadata?.actual_vs_predicted || []).slice(0, 15);

  const decisionsByItemId = {};
  (decisions || []).forEach((d) => {
    decisionsByItemId[`${d.decision_date}|${d.food_item_id}`] = d;
  });

  async function handleTrain() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await trainForecastModels();
      setBanner({
        type: "success",
        text: `Models trained via ${res.metadata.cv_method} on ${res.metadata.training_records} records (${res.metadata.stock_out_records_adjusted} stock-outs uncensored). Best model: ${res.metadata.best_model_label}.`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRunForecast(e) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        prediction_date: predictionDate,
        model_key: modelKey || undefined,
        service_level_pct: Number(serviceLevel),
        save_to_db: true,
      };
      if (useCustomScenario) {
        payload.scenario_overrides = {
          custom_scenario: true,
          weather_condition: weatherCondition,
          temperature_c: Number(temperatureC),
          rainfall_mm: Number(rainfallMm),
          weather_severity: weatherSeverity,
          event_impact_level: eventImpact,
          expected_attendance_delta_pct: Number(attendanceDelta),
          event_name: `What-If Scenario (+${attendanceDelta}%)`,
        };
      }
      const res = await runForecast(payload);
      setBanner({
        type: "success",
        text: `Generated ${res.predictions.length} safe preparation recommendations for ${res.prediction_date} (${res.context.weather_condition}, ${res.context.event_name}).`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickApprove(pred) {
    setBusy(true);
    try {
      await saveDecision({
        decision_date: pred.prediction_date,
        food_item_id: pred.food_item_id,
        prediction_id: pred.id,
        ai_recommended_qty: pred.safe_prep_qty,
        final_approved_qty: pred.safe_prep_qty,
        selected_policy: Number(serviceLevel) <= 80 ? "conservative" : Number(serviceLevel) >= 92 ? "aggressive" : "balanced",
        override_reason: "Approved AI safe preparation quantity",
      });
      setBanner({
        type: "success",
        text: `Approved AI safe prep (${pred.safe_prep_qty} ${pred.unit}) for ${pred.item_name}.`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOverride(e) {
    e.preventDefault();
    if (!editingPred) return;
    setBusy(true);
    try {
      const res = await saveDecision({
        decision_date: editingPred.prediction_date,
        food_item_id: editingPred.food_item_id,
        prediction_id: editingPred.id,
        ai_recommended_qty: editingPred.safe_prep_qty,
        final_approved_qty: Number(overrideQty),
        selected_policy: overridePolicy,
        override_reason: overrideReason || "Manual manager/staff override",
      });
      setBanner({
        type: "success",
        text: `Saved decision for ${res.item_name}: AI=${res.ai_recommended_qty}, Approved=${res.final_approved_qty}.`,
      });
      setEditingPred(null);
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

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
        title="AI Demand Forecasting & Safe Preparation Engine"
        subtitle="Compares Baseline Moving Average vs. Scikit-learn models with stock-out censoring (AT-01), weather/event features (AT-02), and food-safety shelf-life constraints (NFR-01)."
        action={
          <button
            type="button"
            onClick={handleTrain}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-espresso-900 px-4 py-2 text-sm font-semibold text-white hover:bg-espresso-800 disabled:opacity-50"
          >
            <Brain className="h-4 w-4 text-amber-300" aria-hidden="true" />
            {busy ? "Training..." : "Train / Retrain ML Models"}
          </button>
        }
      >
        {metadata ? (
          <div className="kpi-grid mb-5">
            <KpiCard
              title="Best ML Model"
              value={metadata.best_model_key}
              subtitle={metadata.best_model_label}
              accent="orange"
            />
            <KpiCard
              title="Training Records"
              value={metadata.training_records}
              subtitle={`Across ${metadata.unique_dates} synthetic days (closure days excluded)`}
              accent="stone"
            />
            <KpiCard
              title="Stock-Outs Uncensored"
              value={metadata.stock_out_records_adjusted}
              subtitle="AT-01: adjusted above raw sold_qty"
              accent="amber"
            />
            <KpiCard
              title="Validation Method"
              value="LODO CV"
              subtitle={metadata.cv_method}
              accent="dark"
            />
          </div>
        ) : null}

        <form
          onSubmit={handleRunForecast}
          className="rounded-xl border border-orange-200 bg-cream-50 p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="f-date" className="block text-xs font-semibold text-stone-700">
                Target Forecast Date
              </label>
              <input
                id="f-date"
                type="date"
                required
                value={predictionDate}
                onChange={(e) => setPredictionDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="f-model" className="block text-xs font-semibold text-stone-700">
                Forecasting Model
              </label>
              <select
                id="f-model"
                value={modelKey}
                onChange={(e) => setModelKey(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Auto-Select Best ML Model</option>
                <option value="gradient_boosting">Gradient Boosting Regressor</option>
                <option value="ridge">Ridge Regression</option>
                <option value="random_forest">Random Forest Regressor</option>
              </select>
            </div>

            <div>
              <label htmlFor="f-sl" className="block text-xs font-semibold text-stone-700">
                Safe Prep Service Level
              </label>
              <select
                id="f-sl"
                value={serviceLevel}
                onChange={(e) => setServiceLevel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="75">75% (Conservative Waste Focus)</option>
                <option value="85">85% (Balanced Risk)</option>
                <option value="90">90% (High Availability)</option>
                <option value="95">95% (Aggressive Zero Stock-Out)</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Generate Safe Prep Forecast
              </button>
            </div>
          </div>

          <div className="mt-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
              <input
                type="checkbox"
                checked={useCustomScenario}
                onChange={(e) => setUseCustomScenario(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              Test What-If Weather &amp; College Event Scenario
            </label>

            {useCustomScenario ? (
              <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-orange-200 bg-white p-3 sm:grid-cols-3 lg:grid-cols-6">
                <div>
                  <label htmlFor="sc-weather" className="block text-xs font-medium text-stone-600">
                    Weather
                  </label>
                  <select
                    id="sc-weather"
                    value={weatherCondition}
                    onChange={(e) => setWeatherCondition(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  >
                    <option value="Sunny">Sunny</option>
                    <option value="Cloudy">Cloudy</option>
                    <option value="Light Rain">Light Rain</option>
                    <option value="Heavy Rain">Heavy Rain</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sc-temp" className="block text-xs font-medium text-stone-600">
                    Temp (°C)
                  </label>
                  <input
                    id="sc-temp"
                    type="number"
                    value={temperatureC}
                    onChange={(e) => setTemperatureC(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sc-rain" className="block text-xs font-medium text-stone-600">
                    Rainfall (mm)
                  </label>
                  <input
                    id="sc-rain"
                    type="number"
                    value={rainfallMm}
                    onChange={(e) => setRainfallMm(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sc-sev" className="block text-xs font-medium text-stone-600">
                    Severity
                  </label>
                  <select
                    id="sc-sev"
                    value={weatherSeverity}
                    onChange={(e) => setWeatherSeverity(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  >
                    <option value="normal">normal</option>
                    <option value="moderate">moderate</option>
                    <option value="severe">severe</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sc-imp" className="block text-xs font-medium text-stone-600">
                    Event Impact
                  </label>
                  <select
                    id="sc-imp"
                    value={eventImpact}
                    onChange={(e) => setEventImpact(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  >
                    <option value="none">none</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sc-delta" className="block text-xs font-medium text-stone-600">
                    Attendance Delta (%)
                  </label>
                  <input
                    id="sc-delta"
                    type="number"
                    value={attendanceDelta}
                    onChange={(e) => setAttendanceDelta(e.target.value)}
                    className="mt-1 w-full rounded border border-stone-300 px-2 py-1.5 text-sm"
                  />
                </div>
              </div>
            ) : null}
          </div>
        </form>
      </SectionCard>

      {comparison.length > 0 ? (
        <div className="two-col-grid">
          <SectionCard
            title="Baseline vs. ML Models (MAE & RMSE)"
            subtitle="Lower error indicates better Leave-One-Day-Out cross-validation fit."
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparison} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="model_key" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="mae" name="MAE (units)" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="rmse" name="RMSE (units)" fill="#292524" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard
            title="Actual Sales vs. Predicted Demand (CV)"
            subtitle="Shows uncensored demand target vs. ML & Baseline predictions."
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={actualVsPred} margin={{ top: 8, right: 12, left: 0, bottom: 28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="item_name" tick={{ fontSize: 10 }} interval={0} angle={-22} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Line isAnimationActive={false} type="monotone" dataKey="actual_sold_qty" name="Actual Sold" stroke="#292524" strokeWidth={2} />
                  <Line isAnimationActive={false} type="monotone" dataKey="ml_pred" name="ML Predicted" stroke="#ea580c" strokeWidth={2} />
                  <Line isAnimationActive={false} type="monotone" dataKey="baseline_pred" name="Baseline" stroke="#a8a29e" strokeDasharray="4 4" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      ) : null}

      <SectionCard
        title={`Safe Preparation Recommendations & Manager Overrides (${predictions.length} slots)`}
        subtitle="Includes available stock deduction, prediction uncertainty (±σ & 90% CI), food-safety shelf-life constraints (NFR-01), and manual override logging."
      >
        {editingPred ? (
          <form
            onSubmit={handleSaveOverride}
            className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-orange-300 bg-cream-100 p-4"
          >
            <div className="min-w-[200px]">
              <p className="text-sm font-semibold text-stone-900">
                Override: {editingPred.item_name} ({editingPred.meal_session})
              </p>
              <p className="text-xs text-stone-700">
                AI Safe Prep: {editingPred.safe_prep_qty} {editingPred.unit} (Range:{" "}
                {editingPred.confidence_lower_qty}–{editingPred.confidence_upper_qty})
              </p>
            </div>
            <div>
              <label htmlFor="ov-qty" className="block text-xs font-medium text-stone-700">
                Final Approved Qty
              </label>
              <input
                id="ov-qty"
                type="number"
                min="0"
                required
                value={overrideQty}
                onChange={(e) => setOverrideQty(e.target.value)}
                className="w-28 rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ov-pol" className="block text-xs font-medium text-stone-700">
                Policy
              </label>
              <select
                id="ov-pol"
                value={overridePolicy}
                onChange={(e) => setOverridePolicy(e.target.value)}
                className="rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="custom">Custom Override</option>
                <option value="conservative">Conservative</option>
                <option value="balanced">Balanced</option>
                <option value="aggressive">Aggressive</option>
              </select>
            </div>
            <div className="min-w-[220px] flex-1">
              <label htmlFor="ov-reason" className="block text-xs font-medium text-stone-700">
                Override Reason
              </label>
              <input
                id="ov-reason"
                type="text"
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Expected hostel rush or rain dip"
                className="w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Save Decision
            </button>
            <button
              type="button"
              onClick={() => setEditingPred(null)}
              className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-700"
            >
              Cancel
            </button>
          </form>
        ) : null}

        <div
          tabIndex={0}
          role="region"
          aria-label="Forecast predictions and manager override table"
          className="table-wrapper"
        >
          <table className="text-left text-sm">
            <thead>
              <tr className="border-b border-orange-200 text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5">Session</th>
                <th className="px-3 py-2.5 text-right">Baseline</th>
                <th className="px-3 py-2.5 text-right">ML Demand</th>
                <th className="px-3 py-2.5">Uncertainty (±σ &amp; 90% CI)</th>
                <th className="px-3 py-2.5 text-right">Safe Prep</th>
                <th className="px-3 py-2.5 text-right">Avail Stock</th>
                <th className="px-3 py-2.5 text-right">Net to Prep</th>
                <th className="px-3 py-2.5">Food Safety (NFR-01)</th>
                <th className="px-3 py-2.5">Decision</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {predictions.map((p) => {
                const dec = decisionsByItemId[`${p.prediction_date}|${p.food_item_id}`];
                const avail = Number(p.available_qty ?? 0);
                const netToPrep = Math.max(0, Number(p.safe_prep_qty) - avail);
                const shelf = Number(p.shelf_life_hours ?? 6);
                return (
                  <tr key={p.id || `${p.item_code}-${p.meal_session}`} className="hover:bg-cream-50">
                    <td className="px-3 py-2 font-mono text-xs text-stone-700">
                      {p.prediction_date}
                    </td>
                    <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                      {p.item_name}{" "}
                      <span className="font-mono text-xs text-stone-500">({p.item_code})</span>
                    </th>
                    <td className="px-3 py-2 capitalize">{p.meal_session}</td>
                    <td className="px-3 py-2 text-right text-stone-600">
                      {p.baseline_predicted_qty}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-brand-700">
                      {p.predicted_demand_qty}
                    </td>
                    <td className="px-3 py-2 text-xs text-stone-700">
                      ±{p.uncertainty_std} [{p.confidence_lower_qty} – {p.confidence_upper_qty}]
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-stone-900">
                      {p.safe_prep_qty}
                    </td>
                    <td className="px-3 py-2 text-right text-stone-700">{avail}</td>
                    <td className="px-3 py-2 text-right font-semibold text-amber-800">
                      {netToPrep}
                    </td>
                    <td className="px-3 py-2 text-xs text-stone-700">
                      <span className="inline-flex items-center gap-1">
                        <ShieldAlert className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                        {shelf}h shelf life
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {dec ? (
                        <StatusBadge
                          variant={dec.is_overridden ? "warning" : "ok"}
                          label={
                            dec.is_overridden
                              ? `Override: ${dec.final_approved_qty}`
                              : `Approved: ${dec.final_approved_qty}`
                          }
                        />
                      ) : (
                        <span className="text-xs text-stone-400">Pending</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickApprove(p)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded bg-orange-100 px-2 py-1 text-xs font-semibold text-brand-800 hover:bg-orange-200"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPred(p);
                            setOverrideQty(String(p.safe_prep_qty));
                            setOverridePolicy("custom");
                            setOverrideReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-cream-50"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          Override
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {predictions.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-sm text-stone-500">
                    No forecasts generated yet. Train models and click &ldquo;Generate Safe Prep Forecast&rdquo;.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
