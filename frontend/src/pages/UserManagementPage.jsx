import { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { SectionCard, StatusBadge } from "../components/UiPrimitives.jsx";
import {
  createUserAccount,
  deleteUserAccount,
  fetchUsers,
  issueResetCode,
  updateUserAccount,
} from "../services/api.js";

export default function UserManagementPage({ currentUser }) {
  const isManager = currentUser?.role === "manager";
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [issuedCodeInfo, setIssuedCodeInfo] = useState(null);

  const [newForm, setNewForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "staff",
  });

  const [editingUser, setEditingUser] = useState(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editPassword, setEditPassword] = useState("");

  const loadUsers = useCallback(async () => {
    if (!isManager) return;
    try {
      const res = await fetchUsers();
      setUsers(res.users || []);
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    }
  }, [isManager]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  if (!isManager) {
    return (
      <SectionCard
        title="User Management (Main Manager Only)"
        subtitle="Your account role is Canteen Staff. You have full access to all operational canteen modules, while creating or deleting staff accounts is restricted to the Main Manager."
        action={<ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />}
      >
        <p className="text-sm text-stone-700">
          Logged in as <strong>{currentUser?.full_name}</strong> ({currentUser?.email}). To update your own password, open <strong>Settings</strong>.
        </p>
      </SectionCard>
    );
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await createUserAccount({ ...newForm, role: "staff" });
      setBanner({
        type: "success",
        text: `Authorized Canteen Staff account for ${newForm.email}.`,
      });
      setNewForm({ full_name: "", email: "", password: "", role: "staff" });
      await loadUsers();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateUser(e) {
    e.preventDefault();
    if (!editingUser) return;
    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        full_name: editName,
        email: editEmail,
        is_active: editActive,
      };
      if (editPassword.trim()) payload.password = editPassword.trim();
      await updateUserAccount(editingUser.id, payload);
      setBanner({ type: "success", text: `Updated account for ${editEmail}.` });
      setEditingUser(null);
      await loadUsers();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleIssueResetCode(user) {
    setBusy(true);
    setIssuedCodeInfo(null);
    try {
      const res = await issueResetCode(user.id);
      setIssuedCodeInfo(res);
      await loadUsers();
    } catch (err) {
      setBanner({ type: "error", text: err?.response?.data?.error || err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(user) {
    if (!window.confirm(`Delete staff account "${user.full_name}" (${user.email})?`)) return;
    setBusy(true);
    setBanner(null);
    try {
      await deleteUserAccount(user.id);
      setBanner({ type: "success", text: `Deleted account ${user.email}.` });
      await loadUsers();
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

      {issuedCodeInfo ? (
        <div role="status" className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-stone-900">
          <strong>One-Time Recovery Code for {issuedCodeInfo.email}:</strong>{" "}
          <code className="rounded bg-white px-2 py-0.5 font-mono text-base font-bold text-brand-700 border border-orange-200">
            {issuedCodeInfo.reset_code}
          </code>{" "}
          (valid {issuedCodeInfo.expires_in_minutes} minutes — share securely with this staff member).
        </div>
      ) : null}

      <SectionCard
        title="Authorize New Canteen Staff Account"
        subtitle="Only the Main Manager can create and authorize Staff accounts. Email ID acts as username; passwords are stored securely hashed."
        action={<UserPlus className="h-5 w-5 text-brand-600" aria-hidden="true" />}
      >
        <form onSubmit={handleCreateStaff} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="u-name" className="block text-xs font-semibold text-stone-700">Full Name</label>
            <input
              id="u-name"
              type="text"
              required
              value={newForm.full_name}
              onChange={(e) => setNewForm({ ...newForm, full_name: e.target.value })}
              placeholder="Staff Name"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="u-email" className="block text-xs font-semibold text-stone-700">Email ID (Username)</label>
            <input
              id="u-email"
              type="email"
              required
              value={newForm.email}
              onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
              placeholder="staff@collegecanteen.edu"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="u-pw" className="block text-xs font-semibold text-stone-700">Permanent Password</label>
            <input
              id="u-pw"
              type="password"
              required
              minLength={6}
              value={newForm.password}
              onChange={(e) => setNewForm({ ...newForm, password: e.target.value })}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="u-role" className="block text-xs font-semibold text-stone-700">Role</label>
            <select
              id="u-role"
              value={newForm.role}
              onChange={(e) => setNewForm({ ...newForm, role: "staff" })}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="staff">Canteen Staff</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              Create Account
            </button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title={`Authorized Canteen Personnel (${users.length})`}
        subtitle="Edit staff details, issue one-time recovery codes, or delete staff accounts."
        action={<Users className="h-5 w-5 text-brand-600" aria-hidden="true" />}
      >
        {editingUser ? (
          <form onSubmit={handleUpdateUser} className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-orange-200 bg-cream-100 p-3 sm:grid-cols-5">
            <div>
              <label htmlFor="eu-name" className="block text-xs font-semibold text-stone-700">Full Name</label>
              <input id="eu-name" type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="eu-email" className="block text-xs font-semibold text-stone-700">Email</label>
              <input id="eu-email" type="email" required value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="eu-pw" className="block text-xs font-semibold text-stone-700">New Password (optional)</label>
              <input id="eu-pw" type="password" minLength={6} value={editPassword} onChange={(e) => setEditPassword(e.target.value)} placeholder="Leave blank to keep" className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm" />
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-800">
                <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} className="h-4 w-4 accent-brand-600" />
                Active
              </label>
            </div>
            <div className="flex items-end gap-2">
              <button type="submit" disabled={busy} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white">Save</button>
              <button type="button" onClick={() => setEditingUser(null)} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-700">Cancel</button>
            </div>
          </form>
        ) : null}

        <div tabIndex={0} role="region" aria-label="Users table" className="table-wrapper">
          <table className="text-left text-sm">
            <thead>
              <tr className="border-b border-orange-200 text-xs font-semibold uppercase text-stone-600">
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Email ID</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Reset Request</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-cream-50">
                  <th scope="row" className="px-3 py-2 font-semibold text-stone-900">{u.full_name}</th>
                  <td className="px-3 py-2 font-mono text-xs text-stone-700">{u.email}</td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      variant={u.role === "manager" ? "success" : "info"}
                      label={u.role === "manager" ? "Main Manager" : "Canteen Staff"}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge variant={u.is_active ? "ok" : "danger"} label={u.is_active ? "Active" : "Inactive"} />
                  </td>
                  <td className="px-3 py-2">
                    {u.has_pending_reset ? (
                      <StatusBadge variant="warning" label="Reset Requested" />
                    ) : (
                      <span className="text-xs text-stone-400">None</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUser(u);
                          setEditName(u.full_name);
                          setEditEmail(u.email);
                          setEditActive(Boolean(u.is_active));
                          setEditPassword("");
                        }}
                        className="rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-cream-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleIssueResetCode(u)}
                        className="inline-flex items-center gap-1 rounded border border-orange-200 bg-cream-50 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-orange-100"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        Reset Code
                      </button>
                      {u.id !== currentUser?.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          aria-label={`Delete ${u.email}`}
                          className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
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
