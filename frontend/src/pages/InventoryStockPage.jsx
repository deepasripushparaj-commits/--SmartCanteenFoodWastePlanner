import { useState } from "react";
import { AlertTriangle, BellRing, CheckCircle2, PackageCheck } from "lucide-react";
import {
  KpiCard,
  SectionCard,
  StatusBadge,
} from "../components/UiPrimitives.jsx";
import { generateAlerts, updateFoodStock } from "../services/api.js";

export default function InventoryStockPage({ foodItems, onDataUpdated }) {
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [qtyInput, setQtyInput] = useState("0");
  const [threshInput, setThreshInput] = useState("20");

  const inStockCount = foodItems.filter((f) => f.stock_status === "In Stock").length;
  const lowStockCount = foodItems.filter((f) => f.stock_status === "Low Stock").length;
  const outStockCount = foodItems.filter((f) => f.stock_status === "Out of Stock").length;
  const totalUnits = foodItems.reduce((acc, f) => acc + Number(f.available_qty || 0), 0);

  async function handleSaveStock(e) {
    e.preventDefault();
    if (!editingId) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await updateFoodStock(editingId, {
        available_qty: Number(qtyInput),
        reorder_threshold: Number(threshInput),
      });
      setBanner({
        type: "success",
        text: `Updated stock for ${res.food_item.name}: ${res.food_item.available_qty} ${res.food_item.unit} (${res.food_item.stock_status}).`,
      });
      setEditingId(null);
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickAdd(item, delta) {
    setBusy(true);
    setBanner(null);
    try {
      await updateFoodStock(item.id, { delta_qty: delta });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleScanLowStockAlerts() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await generateAlerts();
      setBanner({
        type: "success",
        text: `Stock alert scan completed: ${res.inserted_count} new alert(s) generated.`,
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

      <section aria-label="Inventory stock summary" className="kpi-grid">
        <KpiCard
          title="Total Stock Units"
          value={totalUnits}
          subtitle={`Across ${foodItems.length} active food items`}
          icon={PackageCheck}
          accent="orange"
        />
        <KpiCard
          title="In Stock"
          value={inStockCount}
          subtitle="Above reorder threshold"
          icon={CheckCircle2}
          accent="stone"
        />
        <KpiCard
          title="Low Stock"
          value={lowStockCount}
          subtitle="At or below threshold"
          icon={AlertTriangle}
          accent="amber"
        />
        <KpiCard
          title="Out of Stock"
          value={outStockCount}
          subtitle="Immediate restock needed"
          icon={AlertTriangle}
          accent="rose"
        />
      </section>

      <SectionCard
        title="Inventory & Stock Control"
        subtitle="Monitor live available quantities, shelf-life constraints (NFR-01), and low-stock thresholds."
        action={
          <button
            type="button"
            disabled={busy}
            onClick={handleScanLowStockAlerts}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            Check Low-Stock Alerts
          </button>
        }
      >
        {editingId ? (
          <form
            onSubmit={handleSaveStock}
            className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-orange-200 bg-cream-100 p-3"
          >
            <div>
              <label htmlFor="st-qty" className="block text-xs font-semibold text-stone-700">
                Available Quantity
              </label>
              <input
                id="st-qty"
                type="number"
                min="0"
                required
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="mt-1 w-28 rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-thr" className="block text-xs font-semibold text-stone-700">
                Reorder Threshold
              </label>
              <input
                id="st-thr"
                type="number"
                min="0"
                required
                value={threshInput}
                onChange={(e) => setThreshInput(e.target.value)}
                className="mt-1 w-28 rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Save Stock
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-700"
            >
              Cancel
            </button>
          </form>
        ) : null}

        <div tabIndex={0} role="region" aria-label="Inventory stock table" className="table-wrapper">
          <table className="text-left text-sm">
            <thead>
              <tr className="border-b border-orange-200 text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">Available Qty</th>
                <th className="px-3 py-2.5 text-right">Threshold</th>
                <th className="px-3 py-2.5 text-right">Shelf Life</th>
                <th className="px-3 py-2.5">Stock Status</th>
                <th className="px-3 py-2.5">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {foodItems.map((item) => (
                <tr key={item.id} className="hover:bg-cream-50">
                  <td className="px-3 py-2 font-mono text-xs text-stone-500">{item.item_code}</td>
                  <th scope="row" className="px-3 py-2 font-semibold text-stone-900">
                    {item.name}
                  </th>
                  <td className="px-3 py-2 text-stone-700">{item.category}</td>
                  <td className="px-3 py-2 text-right font-bold text-stone-900">
                    {item.available_qty} {item.unit}
                  </td>
                  <td className="px-3 py-2 text-right text-stone-600">{item.reorder_threshold}</td>
                  <td className="px-3 py-2 text-right text-stone-700">
                    {item.shelf_life_hours}h ({item.is_perishable ? "Perishable" : "Stable"})
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      variant={
                        item.stock_status === "In Stock"
                          ? "ok"
                          : item.stock_status === "Low Stock"
                          ? "warning"
                          : "danger"
                      }
                      label={item.stock_status}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickAdd(item, 20)}
                        className="rounded border border-orange-200 bg-cream-50 px-2 py-1 text-xs font-semibold text-brand-800 hover:bg-orange-100"
                      >
                        +20
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setQtyInput(String(item.available_qty));
                          setThreshInput(String(item.reorder_threshold));
                        }}
                        className="rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                      >
                        Edit
                      </button>
                    </div>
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
