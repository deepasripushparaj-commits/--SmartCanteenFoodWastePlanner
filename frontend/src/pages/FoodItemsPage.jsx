import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Edit3, Plus, Search, Trash2, UtensilsCrossed, X } from "lucide-react";
import {
  SectionCard,
  StatusBadge,
  formatCurrency,
} from "../components/UiPrimitives.jsx";
import {
  createFoodItem,
  deleteFoodItem,
  resolveImageUrl,
  updateFoodItem,
  uploadFoodPhoto,
} from "../services/api.js";

const CATEGORIES = ["All", "Breakfast", "Lunch", "Snacks", "Beverages"];
const FOOD_CATEGORIES = ["Breakfast", "Lunch", "Snacks", "Beverages"];

const INITIAL_FORM = {
  name: "",
  category: "Breakfast",
  unit: "portions",
  prep_cost_per_unit: "10",
  selling_price_per_unit: "20",
  shelf_life_hours: "4",
  available_qty: "50",
  reorder_threshold: "15",
  image_url: "",
};

export default function FoodItemsPage({ foodItems, onDataUpdated }) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [modalError, setModalError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [photoFile, setPhotoFile] = useState(null);
  const [brokenImageKeys, setBrokenImageKeys] = useState({});

  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (showForm) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showForm]);

  const filteredItems = useMemo(() => {
    return foodItems.filter((item) => {
      if (activeCategory !== "All" && item.category !== activeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !item.item_code.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [foodItems, activeCategory, searchQuery]);

  function openAddForm() {
    setEditingItem(null);
    setForm(INITIAL_FORM);
    setPhotoFile(null);
    setModalError("");
    setShowForm(true);
  }

  function openEditForm(item) {
    setEditingItem(item);
    setForm({
      name: item.name ?? "",
      category: item.category ?? "Breakfast",
      unit: item.unit ?? "portions",
      prep_cost_per_unit: String(item.prep_cost_per_unit ?? 0),
      selling_price_per_unit: String(item.selling_price_per_unit ?? 0),
      shelf_life_hours: String(item.shelf_life_hours ?? 4),
      available_qty: String(item.available_qty ?? 0),
      reorder_threshold: String(item.reorder_threshold ?? 15),
      image_url: item.image_url || "",
    });
    setPhotoFile(null);
    setModalError("");
    setShowForm(true);
  }

  function closeModal() {
    setShowForm(false);
    setEditingItem(null);
    setPhotoFile(null);
    setModalError("");
  }

  function isPointerOutsideDialog(e, dialog) {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  }

  async function handleSubmitForm(e) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    setModalError("");
    try {
      const payload = {
        ...form,
        prep_cost_per_unit: Number(form.prep_cost_per_unit),
        selling_price_per_unit: Number(form.selling_price_per_unit),
        shelf_life_hours: Number(form.shelf_life_hours),
        available_qty: Number(form.available_qty),
        reorder_threshold: Number(form.reorder_threshold),
        is_perishable: Number(form.shelf_life_hours) < 24,
      };
      let savedId = editingItem?.id;
      if (editingItem) {
        await updateFoodItem(editingItem.id, payload);
      } else {
        const res = await createFoodItem(payload);
        savedId = res.food_item.id;
      }

      if (photoFile && savedId) {
        await uploadFoodPhoto(savedId, photoFile);
      }

      const updatedName = form.name;
      const wasEditing = Boolean(editingItem);
      await onDataUpdated();
      closeModal();
      setBanner({
        type: "success",
        text: wasEditing
          ? `Updated "${updatedName}" successfully.`
          : `Added new food item "${updatedName}" successfully.`,
      });
    } catch (err) {
      setModalError(err?.response?.data?.error || err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickPhotoChange(item, file) {
    if (!file) return;
    setBusy(true);
    setBanner(null);
    try {
      await uploadFoodPhoto(item.id, file);
      setBanner({ type: "success", text: `Uploaded new photo for ${item.name}.` });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.name}" (${item.item_code})?`)) return;
    setBusy(true);
    setBanner(null);
    try {
      await deleteFoodItem(item.id);
      setBanner({ type: "success", text: `Deleted "${item.name}".` });
      await onDataUpdated();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  const categoryOptions = useMemo(() => {
    if (form.category && !FOOD_CATEGORIES.includes(form.category)) {
      return [...FOOD_CATEGORIES, form.category];
    }
    return FOOD_CATEGORIES;
  }, [form.category]);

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
        title={`Food Items Catalog (${filteredItems.length} of ${foodItems.length} items)`}
        subtitle="Manage canteen menu items, individual food photographs, pricing, shelf life, and available stock without daily CSV uploads."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Food Item
          </button>
        }
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter food items by category">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeCategory === cat
                    ? "bg-brand-600 text-white shadow-sm"
                    : "border border-orange-200 bg-cream-50 text-stone-700 hover:bg-orange-100"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <search className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search food items"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or code..."
              className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </search>
        </div>

        <div className="food-cards-grid">
          {filteredItems.map((item) => {
            const imgSrc = resolveImageUrl(item.image_url);
            const imgKey = `${item.id}:${imgSrc}`;
            const imgUnavailable = !imgSrc || Boolean(brokenImageKeys[imgKey]);
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-orange-200/80 bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="relative h-44 w-full bg-cream-100">
                  {!imgUnavailable ? (
                    <img
                      src={imgSrc}
                      alt={item.name}
                      onError={() =>
                        setBrokenImageKeys((prev) =>
                          prev[imgKey] ? prev : { ...prev, [imgKey]: true }
                        )
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      aria-label={`${item.name} image fallback`}
                      className="flex h-full w-full items-center justify-center text-stone-400"
                    >
                      <UtensilsCrossed className="h-10 w-10" aria-hidden="true" />
                    </div>
                  )}
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-espresso-900/85 px-2.5 py-0.5 text-xs font-semibold text-cream-50">
                    {item.category}
                  </span>
                  <div className="absolute right-2.5 top-2.5">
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
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-stone-900">{item.name}</h3>
                      <span className="font-mono text-xs text-stone-500">{item.item_code}</span>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-y-1 text-xs text-stone-600">
                      <span>Selling Price:</span>
                      <span className="text-right font-bold text-brand-700">
                        {formatCurrency(item.selling_price_per_unit)}
                      </span>
                      <span>Prep Cost:</span>
                      <span className="text-right font-medium text-stone-800">
                        {formatCurrency(item.prep_cost_per_unit)}
                      </span>
                      <span>Available Stock:</span>
                      <span className="text-right font-semibold text-stone-900">
                        {item.available_qty} {item.unit}
                      </span>
                      <span>Shelf Life:</span>
                      <span className="text-right text-stone-700">{item.shelf_life_hours} hrs</span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-orange-100 pt-3">
                    <button
                      type="button"
                      aria-label={`Edit ${item.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditForm(item);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-cream-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </button>

                    <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-orange-200 bg-cream-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-orange-100">
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => handleQuickPhotoChange(item, e.target.files?.[0])}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.name}`}
                      className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </SectionCard>

      {/* Native top-layer modal dialog for Add / Edit Food Item */}
      <dialog
        ref={dialogRef}
        {...({ closedby: "any" })}
        aria-labelledby="food-dialog-title"
        onClose={() => closeModal()}
        onPointerDown={(e) => {
          const dialog = dialogRef.current;
          if (dialog && !("closedBy" in HTMLDialogElement.prototype)) {
            pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
          }
        }}
        onPointerUp={(e) => {
          const dialog = dialogRef.current;
          if (
            dialog &&
            !("closedBy" in HTMLDialogElement.prototype) &&
            pressedOutsideRef.current &&
            isPointerOutsideDialog(e, dialog)
          ) {
            closeModal();
          }
          pressedOutsideRef.current = false;
        }}
        className="m-auto w-[min(94vw,46rem)] rounded-2xl border border-orange-200 bg-cream-50 p-0 text-stone-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-orange-200 bg-white px-5 py-4">
          <div className="flex items-center gap-3">
            {(() => {
              const modalImgSrc = resolveImageUrl(editingItem?.image_url);
              const modalImgKey = editingItem ? `${editingItem.id}:${modalImgSrc}` : "";
              return modalImgSrc && !brokenImageKeys[modalImgKey] ? (
                <img
                  src={modalImgSrc}
                  alt={editingItem.name}
                  onError={() =>
                    setBrokenImageKeys((prev) =>
                      prev[modalImgKey] ? prev : { ...prev, [modalImgKey]: true }
                    )
                  }
                  className="h-10 w-10 rounded-lg border border-orange-200 object-cover"
                />
              ) : null;
            })()}
            <div>
              <h1 id="food-dialog-title" className="text-base font-bold text-stone-900">
                {editingItem
                  ? `Edit Food Item: ${editingItem.name} (${editingItem.item_code})`
                  : "Add New Food Item"}
              </h1>
              <p className="text-xs text-stone-500">
                Updates save directly to MySQL without affecting other items or historical sales.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="Close modal"
            className="rounded-lg border border-stone-200 p-1.5 text-stone-500 hover:bg-cream-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmitForm} className="p-5">
          {modalError ? (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900"
            >
              {modalError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fi-name" className="block text-xs font-semibold text-stone-700">
                Item Name
              </label>
              <input
                id="fi-name"
                type="text"
                required
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-cat" className="block text-xs font-semibold text-stone-700">
                Category
              </label>
              <select
                id="fi-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="fi-unit" className="block text-xs font-semibold text-stone-700">
                Unit
              </label>
              <input
                id="fi-unit"
                type="text"
                required
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-shelf" className="block text-xs font-semibold text-stone-700">
                Shelf Life (Hours)
              </label>
              <input
                id="fi-shelf"
                type="number"
                min="1"
                required
                value={form.shelf_life_hours}
                onChange={(e) => setForm({ ...form, shelf_life_hours: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-cost" className="block text-xs font-semibold text-stone-700">
                Prep Cost (₹)
              </label>
              <input
                id="fi-cost"
                type="number"
                min="0"
                step="0.01"
                required
                value={form.prep_cost_per_unit}
                onChange={(e) => setForm({ ...form, prep_cost_per_unit: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-price" className="block text-xs font-semibold text-stone-700">
                Selling Price (₹)
              </label>
              <input
                id="fi-price"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={form.selling_price_per_unit}
                onChange={(e) => setForm({ ...form, selling_price_per_unit: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-avail" className="block text-xs font-semibold text-stone-700">
                Available Quantity
              </label>
              <input
                id="fi-avail"
                type="number"
                min="0"
                required
                value={form.available_qty}
                onChange={(e) => setForm({ ...form, available_qty: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-thresh" className="block text-xs font-semibold text-stone-700">
                Low-Stock Threshold
              </label>
              <input
                id="fi-thresh"
                type="number"
                min="0"
                required
                value={form.reorder_threshold}
                onChange={(e) => setForm({ ...form, reorder_threshold: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-photo" className="block text-xs font-semibold text-stone-700">
                Upload New Photograph (PNG / JPG / WEBP)
              </label>
              <input
                id="fi-photo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="fi-imgurl" className="block text-xs font-semibold text-stone-700">
                Or Image Path / URL
              </label>
              <input
                id="fi-imgurl"
                type="text"
                value={form.image_url}
                onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                placeholder="/images/foods/idli.jpg"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-orange-200 pt-4">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {busy ? "Saving..." : editingItem ? "Save Changes" : "Create Food Item"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
