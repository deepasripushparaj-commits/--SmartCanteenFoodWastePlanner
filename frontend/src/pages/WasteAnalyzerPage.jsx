import { Flame, Lightbulb, Trash2 } from "lucide-react";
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
  StatusBadge,
  formatCurrency,
} from "../components/UiPrimitives.jsx";
import { resolveImageUrl } from "../services/api.js";

export default function WasteAnalyzerPage({ wasteHotspots }) {
  const summary = wasteHotspots?.summary || {};
  const itemHotspots = wasteHotspots?.item_hotspots || [];
  const sessionHotspots = wasteHotspots?.session_hotspots || [];
  const dayHotspots = wasteHotspots?.day_hotspots || [];
  const insights = wasteHotspots?.insights || [];

  const topItem = itemHotspots[0];
  const topSession = sessionHotspots[0];
  const topDay = dayHotspots[0];

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Food Waste Hotspot Summary" className="kpi-grid">
        <KpiCard
          title="Top Cost Hotspot Item"
          value={topItem ? topItem.item_name : "—"}
          subtitle={
            topItem
              ? `${topItem.waste_qty} units (${topItem.waste_pct}%) · ${formatCurrency(topItem.waste_cost)}`
              : "No data"
          }
          icon={Flame}
          accent="rose"
        />
        <KpiCard
          title="Highest Waste Session"
          value={topSession ? topSession.meal_session.toUpperCase() : "—"}
          subtitle={
            topSession
              ? `${topSession.waste_qty} units (${topSession.waste_pct}%) · ${formatCurrency(topSession.waste_cost)}`
              : "No data"
          }
          icon={Trash2}
          accent="orange"
        />
        <KpiCard
          title="Peak Waste Day"
          value={topDay ? topDay.day_name : "—"}
          subtitle={
            topDay
              ? `${topDay.record_date}: ${topDay.waste_qty} units (${topDay.waste_pct}%)`
              : "No data"
          }
          accent="amber"
        />
        <KpiCard
          title="Overall Canteen Waste"
          value={`${summary.waste_pct ?? 0}%`}
          subtitle={`${summary.total_leftover ?? 0} wasted of ${summary.total_prepared ?? 0} prepared`}
          accent="dark"
        />
      </section>

      <SectionCard
        title="Actionable Food Waste Reduction Insights"
        subtitle="Automatically surfaced from actual sales and leftover records."
        action={<Lightbulb className="h-5 w-5 text-brand-600" aria-hidden="true" />}
      >
        <ul className="space-y-2 text-sm text-stone-800">
          {insights.map((msg, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-orange-200 bg-cream-50 px-3.5 py-2.5"
            >
              {msg}
            </li>
          ))}
        </ul>
      </SectionCard>

      <div className="two-col-grid">
        <SectionCard
          title="Waste Hotspots by Meal Session"
          subtitle="Compares leftover units and waste cost across Breakfast, Lunch, and Snacks."
        >
          {sessionHotspots.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sessionHotspots} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="meal_session" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="waste_cost" name="Waste Cost (₹)" fill="#b91c1c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="waste_qty" name="Waste Units" fill="#ea580c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-stone-500">No session waste data yet.</p>
          )}
        </SectionCard>

        <SectionCard
          title="Waste Hotspots by Date"
          subtitle="Identifies specific days with elevated leftover food waste."
        >
          {dayHotspots.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dayHotspots} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="record_date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="waste_cost" name="Waste Cost (₹)" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="waste_pct" name="Waste %" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-stone-500">No daily waste data yet.</p>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Item-by-Item Food Waste Hotspot Ranking"
        subtitle="Ranked from highest waste cost (₹) to lowest, paired with stock-out occurrences."
      >
        <div tabIndex={0} role="region" aria-label="Food waste hotspot ranking table" className="table-wrapper">
          <table className="text-left text-sm">
            <thead>
              <tr className="border-b border-orange-200 text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-3 py-2.5">Food Item</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">Prepared</th>
                <th className="px-3 py-2.5 text-right">Sold</th>
                <th className="px-3 py-2.5 text-right">Waste Qty</th>
                <th className="px-3 py-2.5 text-right">Waste %</th>
                <th className="px-3 py-2.5 text-right">Waste Cost (₹)</th>
                <th className="px-3 py-2.5">Risk Pattern</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {itemHotspots.map((item) => (
                <tr key={item.item_code} className="hover:bg-cream-50">
                  <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                    <div className="flex items-center gap-2.5">
                      {item.image_url ? (
                        <img
                          src={resolveImageUrl(item.image_url)}
                          alt={item.item_name}
                          className="h-8 w-8 rounded-md object-cover border border-orange-200"
                        />
                      ) : null}
                      <span>
                        {item.item_name}{" "}
                        <span className="font-mono text-xs text-stone-500">({item.item_code})</span>
                      </span>
                    </div>
                  </th>
                  <td className="px-3 py-2 text-stone-700">{item.category}</td>
                  <td className="px-3 py-2 text-right">{item.prepared_qty}</td>
                  <td className="px-3 py-2 text-right text-brand-700 font-medium">{item.sold_qty}</td>
                  <td className="px-3 py-2 text-right font-semibold text-rose-700">{item.waste_qty}</td>
                  <td className="px-3 py-2 text-right">{item.waste_pct}%</td>
                  <td className="px-3 py-2 text-right font-bold text-rose-800">
                    {formatCurrency(item.waste_cost)}
                  </td>
                  <td className="px-3 py-2">
                    {item.waste_pct >= 8 ? (
                      <StatusBadge variant="danger" label="High Waste Hotspot" />
                    ) : item.stock_out_count >= 2 ? (
                      <StatusBadge variant="warning" label={`Frequent Stock-Out (${item.stock_out_count}x)`} />
                    ) : (
                      <StatusBadge variant="ok" label="Balanced" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
