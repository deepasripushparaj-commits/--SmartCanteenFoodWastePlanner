import {
  AlertTriangle,
  Brain,
  IndianRupee,
  RefreshCw,
  Trash2,
} from "lucide-react";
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
  formatCurrency,
} from "../components/UiPrimitives.jsx";

export default function DashboardPage({
  report,
  foodItems,
  forecastData,
  busyAction,
  onRefreshAll,
  onNavigate,
}) {
  const summary = report?.sales_summary || {};
  const dailyTrend = report?.daily_trend || [];
  const hotspots = report?.waste_hotspots?.item_hotspots || [];
  const actualVsPred = (forecastData?.metadata?.actual_vs_predicted || []).slice(0, 12);
  const predictions = forecastData?.predictions || [];

  const latestDay = dailyTrend.length > 0 ? dailyTrend[dailyTrend.length - 1] : null;
  const totalPredictedDemand = Math.round(
    predictions.reduce((acc, p) => acc + Number(p.predicted_demand_qty || 0), 0)
  );
  const totalSafePrep = predictions.reduce(
    (acc, p) => acc + Number(p.safe_prep_qty || 0),
    0
  );

  const stockCounts = [
    {
      status: "In Stock",
      count: foodItems.filter((f) => f.stock_status === "In Stock").length,
    },
    {
      status: "Low Stock",
      count: foodItems.filter((f) => f.stock_status === "Low Stock").length,
    },
    {
      status: "Out of Stock",
      count: foodItems.filter((f) => f.stock_status === "Out of Stock").length,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Full-width Campus Canteen Hero Banner (Warm dark scrim, no blue overlay box) */}
      <section
        aria-label="Campus canteen banner"
        className="relative overflow-hidden rounded-2xl border border-orange-200/80 shadow-md"
      >
        <img
          src="/images/canteen-hero.jpg"
          alt="Students sitting and eating together in the college canteen"
          className="h-56 w-full object-cover sm:h-64 md:h-72"
        />
        <div
          className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8"
          style={{
            background:
              "linear-gradient(180deg, rgba(28,25,23,0.12) 0%, rgba(28,25,23,0.55) 55%, rgba(28,25,23,0.90) 100%)",
          }}
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
                College Canteen Operations &amp; Waste Analytics
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl md:text-3xl">
                Smart Canteen – Good Food • Smart Planning • Zero Waste
              </h2>
            </div>
            <button
              type="button"
              onClick={onRefreshAll}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-brand-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${busyAction === "refresh" ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh Live Data
            </button>
          </div>
        </div>
      </section>

      {/* Required 4 Summary Cards */}
      <section aria-label="Dashboard summary metrics" className="kpi-grid">
        <KpiCard
          title="Today's / Latest Sales"
          value={latestDay ? formatCurrency(latestDay.revenue) : formatCurrency(summary.total_revenue)}
          subtitle={
            latestDay
              ? `${latestDay.sold_qty} units sold on ${latestDay.record_date} · Total: ${formatCurrency(summary.total_revenue)}`
              : "No daily sales logged yet"
          }
          icon={IndianRupee}
          accent="orange"
        />
        <KpiCard
          title="Predicted Food Demand"
          value={predictions.length > 0 ? `${totalPredictedDemand} units` : "Not run"}
          subtitle={
            predictions.length > 0
              ? `Safe prep target: ${totalSafePrep} units across ${predictions.length} slots`
              : "Run AI Demand Forecast to calculate"
          }
          icon={Brain}
          accent="dark"
        />
        <KpiCard
          title="Total Food Waste"
          value={`${summary.total_leftover ?? 0} units`}
          subtitle={`${formatCurrency(summary.total_waste_cost)} wasted (${
            summary.waste_pct ?? 0
          }% of prepared)`}
          icon={Trash2}
          accent="rose"
        />
        <KpiCard
          title="Stock Alerts"
          value={report?.alerts_open ?? 0}
          subtitle={`${report?.low_stock_items_count ?? 0} low/out-of-stock menu items`}
          icon={AlertTriangle}
          accent="amber"
        />
      </section>

      <div className="two-col-grid">
        <SectionCard
          title="Daily Sales & Waste Trends"
          subtitle="Prepared, Sold, and Leftover waste quantities across logged canteen dates."
          action={
            <button
              type="button"
              onClick={() => onNavigate("sales")}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Daily Entry →
            </button>
          }
        >
          {dailyTrend.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="record_date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="prepared_qty" name="Prepared" fill="#78716c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="sold_qty" name="Sold" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="leftover_qty" name="Waste" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-stone-500">
              No daily sales records logged yet.
            </p>
          )}
        </SectionCard>

        <SectionCard
          title="Food Waste Hotspot Chart"
          subtitle="Top menu items ranked by leftover waste cost (₹)."
          action={
            <button
              type="button"
              onClick={() => onNavigate("waste-analyzer")}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Waste Analyzer →
            </button>
          }
        >
          {hotspots.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hotspots.slice(0, 8)} margin={{ top: 8, right: 12, left: 0, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="item_name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={56} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar isAnimationActive={false} dataKey="waste_cost" name="Waste Cost (₹)" fill="#b91c1c" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="waste_qty" name="Waste Units" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-stone-500">
              No waste hotspot data available yet.
            </p>
          )}
        </SectionCard>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title="Predicted vs. Actual Demand (Out-of-Fold CV)"
          subtitle="ML model predictions compared with actual sold & stock-out uncensored demand."
          action={
            <button
              type="button"
              onClick={() => onNavigate("forecast")}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              AI Forecast →
            </button>
          }
        >
          {actualVsPred.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={actualVsPred} margin={{ top: 8, right: 12, left: 0, bottom: 28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="item_name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Line isAnimationActive={false} type="monotone" dataKey="actual_sold_qty" name="Actual Sold" stroke="#292524" strokeWidth={2} />
                  <Line isAnimationActive={false} type="monotone" dataKey="ml_pred" name="ML Predicted" stroke="#ea580c" strokeWidth={2} />
                  <Line isAnimationActive={false} type="monotone" dataKey="baseline_pred" name="Baseline Avg" stroke="#a8a29e" strokeDasharray="4 4" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-stone-500">
              Train the ML model inside AI Demand Forecast to compare Actual vs. Predicted.
            </p>
          )}
        </SectionCard>

        <SectionCard
          title="Stock Status Overview"
          subtitle={`Real-time stock health across all ${foodItems.length} canteen food items.`}
          action={
            <button
              type="button"
              onClick={() => onNavigate("inventory")}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Manage Stock →
            </button>
          }
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stockCounts} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar isAnimationActive={false} dataKey="count" name="Food Items Count" fill="#d97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
