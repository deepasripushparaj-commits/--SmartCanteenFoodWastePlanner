import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  PlusCircle,
  Search,
  Upload,
} from "lucide-react";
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
import {
  createManualSale,
  importDefaultSales,
  importSalesCsvFile,
  reconcileSale,
} from "../services/api.js";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function SalesReconciliationPage({
  foodItems,
  salesData,
  onDataUpdated,
}) {
  const [statusBanner, setStatusBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  // Simple Manual Daily Sales Entry Form (always visible - no daily CSV required!)
  const [form, setForm] = useState({
    record_date: todayIso(),
    item_code: foodItems?.[0]?.item_code || "FOOD001",
    meal_session: "",
    prepared_qty: "100",
    sold_qty: "92",
    leftover_qty: "8",
    adjustment_qty: "0",
    adjustment_reason: "",
    is_stock_out: false,
    stock_out_time: "",
    is_closure_day: false,
    closure_reason: "",
    deduct_stock: true,
  });

  // Optional CSV import collapsible
  const [showCsvPanel, setShowCsvPanel] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [enforceZeroVar, setEnforceZeroVar] = useState(true);

  // Filter controls
  const [filterDate, setFilterDate] = useState("");
  const [filterItem, setFilterItem] = useState("");
  const [filterSession, setFilterSession] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [stockOutOnly, setStockOutOnly] = useState(false);

  // Inline reconciliation edit
  const [editingRow, setEditingRow] = useState(null);
  const [editLeftover, setEditLeftover] = useState("0");
  const [editAdjustment, setEditAdjustment] = useState("0");
  const [editReason, setEditReason] = useState("");
  const [editClosure, setEditClosure] = useState(false);
  const [editClosureReason, setEditClosureReason] = useState("");

  const records = salesData?.records || [];
  const summary = salesData?.summary || {};
  const itemBreakdown = salesData?.item_breakdown || [];

  const distinctDates = useMemo(() => {
    const s = new Set(records.map((r) => r.record_date));
    return Array.from(s).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterDate && r.record_date !== filterDate) return false;
      if (filterItem && r.item_code !== filterItem) return false;
      if (filterSession && r.meal_session !== filterSession) return false;
      if (filterStatus && r.reconciliation_status !== filterStatus) return false;
      if (stockOutOnly && !r.is_stock_out) return false;
      return true;
    });
  }, [records, filterDate, filterItem, filterSession, filterStatus, stockOutOnly]);

  const selectedFood = useMemo(
    () => foodItems.find((f) => f.item_code === form.item_code) || foodItems[0],
    [foodItems, form.item_code]
  );

  const liveCalc = useMemo(() => {
    const prep = Number(form.prepared_qty || 0);
    const sold = Number(form.sold_qty || 0);
    const left = Number(form.leftover_qty || 0);
    const adj = Number(form.adjustment_qty || 0);
    const variance = prep - (sold + left + adj);
    const wasteCost = left * Number(selectedFood?.prep_cost_per_unit || 0);
    const revenue = sold * Number(selectedFood?.selling_price_per_unit || 0);
    return { variance, wasteQty: left, wasteCost, revenue };
  }, [form, selectedFood]);

  async function handleCreateManual(e) {
    e.preventDefault();
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await createManualSale({
        ...form,
        prepared_qty: Number(form.prepared_qty),
        sold_qty: Number(form.sold_qty),
        leftover_qty: Number(form.leftover_qty),
        adjustment_qty: Number(form.adjustment_qty || 0),
        is_synthetic: false,
      });
      setStatusBanner({
        type: "success",
        text: `Recorded ${res.record.item_name} (${res.record.record_date}) — Waste: ${res.record.waste_qty}, Revenue: ₹${res.record.sales_revenue}, Reconciliation: ${res.record.reconciliation_status} (variance: ${res.record.reconciliation_variance}).`,
      });
      await onDataUpdated();
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err?.response?.data?.error || err.message,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportDefault() {
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await importDefaultSales();
      setStatusBanner({
        type: "success",
        text: `Synthetic CSV checked: ${res.inserted_count} inserted, ${res.skipped_duplicates_count} duplicates skipped.`,
      });
      await onDataUpdated();
    } catch (err) {
      setStatusBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadCsv(e) {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await importSalesCsvFile(selectedFile, enforceZeroVar);
      if (res.status === "validation_failed") {
        setStatusBanner({
          type: "error",
          text: `CSV validation failed (${res.error_count} errors): Row ${res.errors?.[0]?.row} - ${res.errors?.[0]?.error}`,
        });
      } else {
        setStatusBanner({
          type: "success",
          text: `Uploaded '${selectedFile.name}': ${res.inserted_count} inserted, ${res.skipped_duplicates_count} duplicates skipped.`,
        });
        setSelectedFile(null);
        await onDataUpdated();
      }
    } catch (err) {
      setStatusBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  function startEditReconcile(row) {
    setEditingRow(row);
    setEditLeftover(String(row.leftover_qty));
    setEditAdjustment(String(row.adjustment_qty));
    setEditReason(row.adjustment_reason || "");
    setEditClosure(Boolean(row.is_closure_day));
    setEditClosureReason(row.closure_reason || "");
  }

  async function submitReconcile(e) {
    e.preventDefault();
    if (!editingRow) return;
    setBusy(true);
    try {
      const res = await reconcileSale(editingRow.id, {
        leftover_qty: Number(editLeftover),
        adjustment_qty: Number(editAdjustment),
        adjustment_reason: editReason,
        is_closure_day: editClosure,
        closure_reason: editClosureReason,
      });
      setStatusBanner({
        type: "success",
        text: `Updated reconciliation for ${editingRow.item_name}: status=${res.reconciliation_status}, variance=${res.reconciliation_variance}.`,
      });
      setEditingRow(null);
      await onDataUpdated();
    } catch (err) {
      setStatusBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {statusBanner ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            statusBanner.type === "success"
              ? "border-amber-300 bg-cream-100 text-stone-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {statusBanner.text}
        </div>
      ) : null}

      {/* Simple Manual Daily Sales Entry Form */}
      <SectionCard
        title="Daily Sales Entry & Automatic Inventory Reconciliation"
        subtitle="Select a food item and enter Prepared, Sold, and Leftover quantities. Waste, revenue, stock deduction, and FR-01 reconciliation are calculated automatically."
        action={
          <button
            type="button"
            onClick={() => setShowCsvPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-cream-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Optional Bulk CSV Import
            {showCsvPanel ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        }
      >
        <form onSubmit={handleCreateManual} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="ds-item" className="block text-xs font-semibold text-stone-700">
                1. Food Item
              </label>
              <select
                id="ds-item"
                value={form.item_code}
                onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {foodItems.map((item) => (
                  <option key={item.item_code} value={item.item_code}>
                    {item.name} ({item.category} · ₹{item.selling_price_per_unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ds-prep" className="block text-xs font-semibold text-stone-700">
                2. Prepared Quantity
              </label>
              <input
                id="ds-prep"
                type="number"
                min="1"
                required
                value={form.prepared_qty}
                onChange={(e) => setForm({ ...form, prepared_qty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ds-sold" className="block text-xs font-semibold text-stone-700">
                3. Sold Quantity
              </label>
              <input
                id="ds-sold"
                type="number"
                min="0"
                required
                value={form.sold_qty}
                onChange={(e) => setForm({ ...form, sold_qty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ds-left" className="block text-xs font-semibold text-stone-700">
                4. Leftover Quantity (Waste)
              </label>
              <input
                id="ds-left"
                type="number"
                min="0"
                required
                value={form.leftover_qty}
                onChange={(e) => setForm({ ...form, leftover_qty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="ds-date" className="block text-xs font-medium text-stone-600">
                Date
              </label>
              <input
                id="ds-date"
                type="date"
                required
                value={form.record_date}
                onChange={(e) => setForm({ ...form, record_date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ds-sess" className="block text-xs font-medium text-stone-600">
                Session (auto if blank)
              </label>
              <select
                id="ds-sess"
                value={form.meal_session}
                onChange={(e) => setForm({ ...form, meal_session: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="">Auto ({selectedFood?.category || "Lunch"})</option>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="snacks">Snacks</option>
                <option value="dinner">Dinner</option>
              </select>
            </div>

            <div>
              <label htmlFor="ds-adj" className="block text-xs font-medium text-stone-600">
                Documented Adj. Qty
              </label>
              <input
                id="ds-adj"
                type="number"
                min="0"
                value={form.adjustment_qty}
                onChange={(e) => setForm({ ...form, adjustment_qty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="ds-reason" className="block text-xs font-medium text-stone-600">
                Adjustment / Closure Note
              </label>
              <input
                id="ds-reason"
                type="text"
                value={form.is_closure_day ? form.closure_reason : form.adjustment_reason}
                onChange={(e) =>
                  form.is_closure_day
                    ? setForm({ ...form, closure_reason: e.target.value })
                    : setForm({ ...form, adjustment_reason: e.target.value })
                }
                placeholder={
                  form.is_closure_day
                    ? "Reason for unusual closure day (NFR-03)"
                    : "Required if adjustment > 0 (e.g., staff meal)"
                }
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-cream-50 p-3.5">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={form.is_stock_out}
                  onChange={(e) => setForm({ ...form, is_stock_out: e.target.checked })}
                  className="h-4 w-4 accent-brand-600"
                />
                Stock-out occurred (early sellout)
              </label>
              <label className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={form.is_closure_day}
                  onChange={(e) => setForm({ ...form, is_closure_day: e.target.checked })}
                  className="h-4 w-4 accent-brand-600"
                />
                Unusual closure day (NFR-03)
              </label>
              <label className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={form.deduct_stock}
                  onChange={(e) => setForm({ ...form, deduct_stock: e.target.checked })}
                  className="h-4 w-4 accent-brand-600"
                />
                Sync available stock
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-stone-700">
                Waste: <strong>{liveCalc.wasteQty}</strong> ({formatCurrency(liveCalc.wasteCost)}) ·
                Revenue: <strong>{formatCurrency(liveCalc.revenue)}</strong>
              </span>
              <StatusBadge
                variant={liveCalc.variance === 0 ? "ok" : "danger"}
                label={
                  liveCalc.variance === 0
                    ? "Matched (var = 0)"
                    : `Mismatch (var = ${liveCalc.variance})`
                }
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {busy ? "Saving..." : "Save Daily Entry"}
              </button>
            </div>
          </div>
        </form>

        {showCsvPanel ? (
          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-stone-700">
                Optional Bulk CSV Import (not required for daily operation; prevents duplicate imports).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleImportDefault}
                className="rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-cream-100"
              >
                Verify / Sync 60-Record Synthetic CSV
              </button>
            </div>
            <form onSubmit={handleUploadCsv} className="flex flex-wrap items-end gap-3">
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Choose optional sales CSV file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={enforceZeroVar}
                  onChange={(e) => setEnforceZeroVar(e.target.checked)}
                  className="h-4 w-4 accent-brand-600"
                />
                Require zero variance
              </label>
              <button
                type="submit"
                disabled={busy || !selectedFile}
                className="inline-flex items-center gap-1.5 rounded-lg bg-espresso-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload CSV
              </button>
            </form>
          </div>
        ) : null}
      </SectionCard>

      <section aria-label="Reconciliation Summary KPIs" className="kpi-grid">
        <KpiCard
          title="Matched Records"
          value={summary.matched_count ?? 0}
          subtitle="Prepared = Sold + Leftover"
          icon={CheckCircle2}
          accent="orange"
        />
        <KpiCard
          title="Adjusted Records"
          value={summary.adjusted_count ?? 0}
          subtitle={`${summary.total_adjustments ?? 0} documented units`}
          accent="stone"
        />
        <KpiCard
          title="Discrepancies"
          value={summary.discrepancy_count ?? 0}
          subtitle="Variance != 0 requires audit"
          accent="rose"
        />
        <KpiCard
          title="Stock-Out Records"
          value={summary.stock_out_count ?? 0}
          subtitle="Censored demand handled in ML"
          accent="amber"
        />
        <KpiCard
          title="Leftover Waste Cost"
          value={formatCurrency(summary.total_waste_cost)}
          subtitle={`${summary.total_leftover ?? 0} units across ${
            summary.total_records ?? 0
          } entries`}
          accent="dark"
        />
      </section>

      {itemBreakdown.length > 0 ? (
        <SectionCard
          title="Prepared vs. Sold vs. Leftover by Menu Item"
          subtitle="Aggregated reconciliation quantities across logged canteen records."
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={itemBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 32 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis
                  dataKey="item_name"
                  tick={{ fontSize: 11 }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={56}
                />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar isAnimationActive={false} dataKey="sold_qty" name="Sold" stackId="a" fill="#ea580c" />
                <Bar isAnimationActive={false} dataKey="adjustment_qty" name="Adjusted" stackId="a" fill="#f59e0b" />
                <Bar isAnimationActive={false} dataKey="leftover_qty" name="Leftover (Waste)" stackId="a" fill="#b91c1c" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        title={`Inventory Reconciliation Ledger (${filteredRecords.length} of ${records.length} records)`}
        subtitle="Audit mismatches, document adjustments, or flag unusual closure days (NFR-03)."
      >
        <search>
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-orange-200 bg-cream-50 p-3">
            <Search className="h-4 w-4 text-stone-500" aria-hidden="true" />
            <select
              aria-label="Filter by date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="">All Dates</option>
              {distinctDates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by food item"
              value={filterItem}
              onChange={(e) => setFilterItem(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="">All Food Items</option>
              {foodItems.map((i) => (
                <option key={i.item_code} value={i.item_code}>
                  {i.item_code} — {i.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by meal session"
              value={filterSession}
              onChange={(e) => setFilterSession(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="">All Sessions</option>
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="snacks">Snacks</option>
              <option value="dinner">Dinner</option>
            </select>

            <select
              aria-label="Filter by reconciliation status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="matched">Matched</option>
              <option value="adjusted">Adjusted</option>
              <option value="discrepancy">Discrepancy</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-sm text-stone-700">
              <input
                type="checkbox"
                checked={stockOutOnly}
                onChange={(e) => setStockOutOnly(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              Stock-outs only
            </label>
          </div>
        </search>

        {editingRow ? (
          <form
            onSubmit={submitReconcile}
            className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-orange-300 bg-cream-100 p-3"
          >
            <div className="text-sm font-semibold text-stone-900">
              Audit #{editingRow.id}: {editingRow.item_name} ({editingRow.record_date})
            </div>
            <div>
              <label htmlFor="edit-left" className="block text-xs font-medium text-stone-700">
                Leftover
              </label>
              <input
                id="edit-left"
                type="number"
                min="0"
                value={editLeftover}
                onChange={(e) => setEditLeftover(e.target.value)}
                className="w-24 rounded border border-stone-300 bg-white px-2 py-1 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-adj" className="block text-xs font-medium text-stone-700">
                Adjustment
              </label>
              <input
                id="edit-adj"
                type="number"
                min="0"
                value={editAdjustment}
                onChange={(e) => setEditAdjustment(e.target.value)}
                className="w-24 rounded border border-stone-300 bg-white px-2 py-1 text-sm"
              />
            </div>
            <div className="min-w-[180px] flex-1">
              <label htmlFor="edit-reason" className="block text-xs font-medium text-stone-700">
                Adjustment Reason
              </label>
              <input
                id="edit-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                className="w-full rounded border border-stone-300 bg-white px-2 py-1 text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 pb-1.5 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={editClosure}
                onChange={(e) => setEditClosure(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              Closure Day
            </label>
            {editClosure ? (
              <input
                type="text"
                placeholder="Closure reason..."
                value={editClosureReason}
                onChange={(e) => setEditClosureReason(e.target.value)}
                className="rounded border border-stone-300 bg-white px-2 py-1 text-sm"
              />
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingRow(null)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-700"
            >
              Cancel
            </button>
          </form>
        ) : null}

        <div
          tabIndex={0}
          role="region"
          aria-label="Daily sales and inventory reconciliation table"
          className="table-wrapper"
        >
          <table className="text-left text-sm">
            <thead>
              <tr className="border-b border-orange-200 text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5">Session</th>
                <th className="px-3 py-2.5 text-right">Prepared</th>
                <th className="px-3 py-2.5 text-right">Sold</th>
                <th className="px-3 py-2.5 text-right">Leftover</th>
                <th className="px-3 py-2.5 text-right">Adj.</th>
                <th className="px-3 py-2.5 text-right">Variance</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Stock-Out</th>
                <th className="px-3 py-2.5">Notes / Closure</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredRecords.map((r) => (
                <tr key={r.id} className="hover:bg-cream-50">
                  <td className="px-3 py-2 font-mono text-xs text-stone-700">
                    {r.record_date}
                  </td>
                  <th scope="row" className="px-3 py-2 font-medium text-stone-900">
                    {r.item_name}{" "}
                    <span className="font-mono text-xs text-stone-500">
                      ({r.item_code})
                    </span>
                  </th>
                  <td className="px-3 py-2 capitalize text-stone-700">
                    {r.meal_session}
                  </td>
                  <td className="px-3 py-2 text-right font-medium">{r.prepared_qty}</td>
                  <td className="px-3 py-2 text-right font-semibold text-brand-700">
                    {r.sold_qty}
                  </td>
                  <td className="px-3 py-2 text-right text-rose-700">
                    {r.leftover_qty}
                  </td>
                  <td className="px-3 py-2 text-right text-amber-700">
                    {r.adjustment_qty}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-semibold ${
                      r.reconciliation_variance === 0
                        ? "text-stone-600"
                        : "text-rose-700"
                    }`}
                  >
                    {r.reconciliation_variance}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      variant={
                        r.reconciliation_status === "matched"
                          ? "ok"
                          : r.reconciliation_status === "adjusted"
                          ? "success"
                          : "danger"
                      }
                      label={r.reconciliation_status}
                    />
                  </td>
                  <td className="px-3 py-2">
                    {r.is_stock_out ? (
                      <StatusBadge
                        variant="warning"
                        label={`Stock-Out (${r.stock_out_time || "Early"})`}
                      />
                    ) : (
                      <span className="text-xs text-stone-400">No</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-stone-600">
                    {r.is_closure_day
                      ? `[Closure] ${r.closure_reason || "Excluded from normal ML"}`
                      : r.adjustment_reason || r.notes || "—"}
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => startEditReconcile(r)}
                      className="rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-cream-100"
                    >
                      Audit
                    </button>
                  </td>
                </tr>
              ))}
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-sm text-stone-500">
                    No matching sales records found.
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
