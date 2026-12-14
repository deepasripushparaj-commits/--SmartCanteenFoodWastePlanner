import { useState } from "react";
import { Calendar, CloudRain, Plus, Trash2, XCircle } from "lucide-react";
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
import { SectionCard, StatusBadge } from "../components/UiPrimitives.jsx";
import {
  createCollegeEvent,
  deleteCollegeEvent,
  deleteWeatherRecord,
  saveWeatherRecord,
  toggleEventCancellation,
} from "../services/api.js";

export default function WeatherEventsPage({ contextData, onDataUpdated }) {
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [wForm, setWForm] = useState({
    record_date: "2026-11-06",
    condition_label: "Sunny",
    temperature_c: "30",
    humidity_pct: "60",
    rainfall_mm: "0",
    weather_severity: "normal",
  });

  const [eForm, setEForm] = useState({
    event_date: "2026-11-06",
    event_name: "Annual Tech Fest",
    event_type: "Fest",
    expected_attendance_delta_pct: "35",
    impact_level: "high",
    notes: "Campus-wide student turnout expected",
  });

  const weatherImpact = contextData?.weather_impact || [];
  const eventImpact = contextData?.event_impact || [];
  const weatherRecords = contextData?.weather_records || [];
  const collegeEvents = contextData?.college_events || [];

  async function handleSaveWeather(e) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await saveWeatherRecord(wForm);
      setBanner({
        type: "success",
        text: `Saved weather record for ${wForm.record_date} (${wForm.condition_label}).`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddEvent(e) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await createCollegeEvent({
        ...eForm,
        expected_attendance_delta_pct: Number(eForm.expected_attendance_delta_pct),
      });
      setBanner({
        type: "success",
        text: `Added college event "${eForm.event_name}" on ${eForm.event_date}.`,
      });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleCancel(ev) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await toggleEventCancellation(ev.id, !ev.is_cancelled);
      setBanner({
        type: "success",
        text: res.is_cancelled
          ? `AT-02: Cancelled "${ev.event_name}" (${ev.event_date}). Re-run AI Forecast to see prep quantities drop automatically.`
          : `Restored "${ev.event_name}" (${ev.event_date}).`,
      });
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

      <div className="two-col-grid">
        <SectionCard
          title="Weather-Based Demand Impact"
          subtitle="How temperature, rainfall, and weather conditions shift daily canteen demand."
          action={<CloudRain className="h-5 w-5 text-brand-600" aria-hidden="true" />}
        >
          {weatherImpact.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weatherImpact} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="weather_condition" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="avg_sold_qty" name="Avg Sold Qty" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="stock_out_count" name="Stock-Out Events" fill="#292524" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-stone-500">No weather impact data yet.</p>
          )}
        </SectionCard>

        <SectionCard
          title="College Event Impact Analyzer"
          subtitle="Average demand lift across campus events (Regular Days, Workshops, Symposiums, Sports Day)."
          action={<Calendar className="h-5 w-5 text-brand-600" aria-hidden="true" />}
        >
          {eventImpact.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={eventImpact} margin={{ top: 8, right: 12, left: 0, bottom: 28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="event_name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="avg_sold_qty" name="Avg Sold Qty" fill="#d97706" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="expected_attendance_delta_pct" name="Attendance Delta (%)" fill="#78716c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-stone-500">No college event impact data yet.</p>
          )}
        </SectionCard>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title={`Manage Weather Records (${weatherRecords.length})`}
          subtitle="Maintain daily weather conditions used by the ML demand predictor."
        >
          <form onSubmit={handleSaveWeather} className="mb-4 grid grid-cols-2 gap-2.5 rounded-lg border border-orange-200 bg-cream-50 p-3 sm:grid-cols-3">
            <div>
              <label htmlFor="w-date" className="block text-xs font-medium text-stone-700">Date</label>
              <input id="w-date" type="date" required value={wForm.record_date} onChange={(e) => setWForm({ ...wForm, record_date: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="w-cond" className="block text-xs font-medium text-stone-700">Condition</label>
              <select id="w-cond" value={wForm.condition_label} onChange={(e) => setWForm({ ...wForm, condition_label: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm">
                <option value="Sunny">Sunny</option>
                <option value="Cloudy">Cloudy</option>
                <option value="Light Rain">Light Rain</option>
                <option value="Heavy Rain">Heavy Rain</option>
              </select>
            </div>
            <div>
              <label htmlFor="w-sev" className="block text-xs font-medium text-stone-700">Severity</label>
              <select id="w-sev" value={wForm.weather_severity} onChange={(e) => setWForm({ ...wForm, weather_severity: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm">
                <option value="normal">normal</option>
                <option value="moderate">moderate</option>
                <option value="severe">severe</option>
              </select>
            </div>
            <div>
              <label htmlFor="w-temp" className="block text-xs font-medium text-stone-700">Temp (°C)</label>
              <input id="w-temp" type="number" step="0.5" value={wForm.temperature_c} onChange={(e) => setWForm({ ...wForm, temperature_c: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="w-rain" className="block text-xs font-medium text-stone-700">Rainfall (mm)</label>
              <input id="w-rain" type="number" min="0" step="0.5" value={wForm.rainfall_mm} onChange={(e) => setWForm({ ...wForm, rainfall_mm: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Save Weather
              </button>
            </div>
          </form>

          <div className="space-y-2 text-xs">
            {weatherRecords.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                <div>
                  <span className="font-mono font-semibold text-stone-900">{w.record_date}</span> ·{" "}
                  <span className="font-medium text-stone-800">{w.condition_label}</span>{" "}
                  <span className="text-stone-500">({w.temperature_c}°C, {w.rainfall_mm}mm)</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge variant={w.weather_severity === "severe" ? "danger" : w.weather_severity === "moderate" ? "warning" : "info"} label={w.weather_severity} />
                  {!w.is_synthetic ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteWeatherRecord(w.id);
                        await onDataUpdated();
                      }}
                      aria-label={`Delete weather ${w.record_date}`}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title={`Manage College Events (${collegeEvents.length})`}
          subtitle="Add campus events or test AT-02 by cancelling a planned event and re-running AI Demand Forecast."
        >
          <form onSubmit={handleAddEvent} className="mb-4 grid grid-cols-2 gap-2.5 rounded-lg border border-orange-200 bg-cream-50 p-3 sm:grid-cols-3">
            <div>
              <label htmlFor="e-date" className="block text-xs font-medium text-stone-700">Event Date</label>
              <input id="e-date" type="date" required value={eForm.event_date} onChange={(e) => setEForm({ ...eForm, event_date: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="e-name" className="block text-xs font-medium text-stone-700">Event Name</label>
              <input id="e-name" type="text" required value={eForm.event_name} onChange={(e) => setEForm({ ...eForm, event_name: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="e-type" className="block text-xs font-medium text-stone-700">Event Type</label>
              <input id="e-type" type="text" required value={eForm.event_type} onChange={(e) => setEForm({ ...eForm, event_type: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="e-delta" className="block text-xs font-medium text-stone-700">Attendance Δ (%)</label>
              <input id="e-delta" type="number" step="5" value={eForm.expected_attendance_delta_pct} onChange={(e) => setEForm({ ...eForm, expected_attendance_delta_pct: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="e-imp" className="block text-xs font-medium text-stone-700">Impact Level</label>
              <select id="e-imp" value={eForm.impact_level} onChange={(e) => setEForm({ ...eForm, impact_level: e.target.value })} className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm">
                <option value="none">none</option>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Event
              </button>
            </div>
          </form>

          <div className="space-y-2 text-xs">
            {collegeEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                <div>
                  <span className="font-mono font-semibold text-stone-900">{ev.event_date}</span> ·{" "}
                  <span className={`font-semibold ${ev.is_cancelled ? "line-through text-stone-400" : "text-stone-900"}`}>
                    {ev.event_name}
                  </span>{" "}
                  <span className="text-stone-500">
                    ({ev.event_type}, +{ev.expected_attendance_delta_pct}%)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    variant={ev.is_cancelled ? "danger" : ev.impact_level === "high" ? "warning" : "info"}
                    label={ev.is_cancelled ? "Cancelled (AT-02)" : ev.impact_level}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleCancel(ev)}
                    className="inline-flex items-center gap-1 rounded border border-stone-300 bg-cream-50 px-2 py-1 text-xs font-semibold text-stone-700 hover:bg-orange-100"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {ev.is_cancelled ? "Restore" : "Cancel Event"}
                  </button>
                  {!ev.is_synthetic ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCollegeEvent(ev.id);
                        await onDataUpdated();
                      }}
                      aria-label={`Delete event ${ev.event_name}`}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
