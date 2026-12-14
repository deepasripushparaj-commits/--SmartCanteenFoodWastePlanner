import { useState } from "react";
import { Database, Lock, Server, UserCheck } from "lucide-react";
import { SectionCard, StatusBadge } from "../components/UiPrimitives.jsx";
import { changeOwnPassword } from "../services/api.js";

export default function SettingsPage({ currentUser, health }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  async function handleChangePassword(e) {
    e.preventDefault();
    setBanner(null);
    if (newPassword !== confirmPassword) {
      setBanner({ type: "error", text: "New passwords do not match." });
      return;
    }
    setBusy(true);
    try {
      const res = await changeOwnPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setBanner({ type: "success", text: res.message });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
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
          title="My Profile"
          subtitle="Authenticated canteen personnel account."
          action={<UserCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />}
        >
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-stone-100 pb-2">
              <dt className="text-stone-600">Full Name</dt>
              <dd className="font-semibold text-stone-900">{currentUser?.full_name}</dd>
            </div>
            <div className="flex justify-between border-b border-stone-100 pb-2">
              <dt className="text-stone-600">Email ID (Username)</dt>
              <dd className="font-mono text-xs text-stone-800">{currentUser?.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-stone-600">Role</dt>
              <dd>
                <StatusBadge
                  variant={currentUser?.role === "manager" ? "success" : "info"}
                  label={currentUser?.role === "manager" ? "Main Manager" : "Canteen Staff"}
                />
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          title="Change Password"
          subtitle="Update your account password securely."
          action={<Lock className="h-5 w-5 text-brand-600" aria-hidden="true" />}
        >
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label htmlFor="cp-cur" className="block text-xs font-semibold text-stone-700">
                Current Password
              </label>
              <input
                id="cp-cur"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cp-new" className="block text-xs font-semibold text-stone-700">
                New Password (min 6 chars)
              </label>
              <input
                id="cp-new"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cp-conf" className="block text-xs font-semibold text-stone-700">
                Confirm New Password
              </label>
              <input
                id="cp-conf"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {busy ? "Updating..." : "Update Password"}
            </button>
          </form>
        </SectionCard>
      </div>

      <SectionCard
        title="Backend & MySQL Infrastructure Status"
        subtitle="Live connectivity diagnostics."
      >
        <div className="two-col-grid">
          <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-cream-50 p-3.5">
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <div>
                <p className="text-xs text-stone-600">Python Flask API</p>
                <p className="text-sm font-semibold text-stone-900">{health?.service || "API"}</p>
              </div>
            </div>
            <StatusBadge variant={health?.backend === "running" ? "ok" : "warning"} label={health?.backend || "checking"} />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-cream-50 p-3.5">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <div>
                <p className="text-xs text-stone-600">MySQL ({health?.database?.database})</p>
                <p className="text-sm font-semibold text-stone-900">
                  {health?.database?.existing_tables_count ?? 0} / {health?.database?.expected_tables_count ?? 9} Tables
                </p>
              </div>
            </div>
            <StatusBadge
              variant={health?.database?.status === "connected" ? "ok" : "danger"}
              label={health?.database?.status || "unknown"}
            />
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
