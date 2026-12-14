import { useState } from "react";
import { KeyRound, Lock, LogIn, ShieldCheck, Utensils } from "lucide-react";
import {
  bootstrapManager,
  forgotPasswordApi,
  loginApi,
  resetPasswordApi,
} from "../services/api.js";

export default function LoginPage({ needsSetup, onAuthSuccess }) {
  const [mode, setMode] = useState(needsSetup ? "setup" : "login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  async function handleLogin(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await loginApi({ email, password });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setErrorMsg(err?.response?.data?.error || "Login failed. Check your email and password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetup(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await bootstrapManager({ full_name: fullName, email, password });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setErrorMsg(err?.response?.data?.error || "Initial setup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReset(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await forgotPasswordApi(email);
      setInfoMsg(res.message);
      setMode("complete-reset");
    } catch (err) {
      setErrorMsg(err?.response?.data?.error || "Unable to submit reset request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteReset(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await resetPasswordApi({
        email,
        reset_code: resetCode,
        new_password: password,
      });
      setInfoMsg(res.message);
      setPassword("");
      setResetCode("");
      setMode("login");
    } catch (err) {
      setErrorMsg(err?.response?.data?.error || "Password reset failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-2 bg-cream-50">
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-espresso-900 text-cream-50">
        <img
          src="/images/canteen-hero.jpg"
          alt="Students dining inside the smart campus canteen"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(28,25,23,0.65) 0%, rgba(28,25,23,0.45) 45%, rgba(28,25,23,0.92) 100%)",
          }}
        />
        <div className="relative z-10 p-10">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-brand-600 px-4 py-1.5 text-sm font-semibold text-white shadow">
            <Utensils className="h-4 w-4" aria-hidden="true" />
            College Canteen Operations Portal
          </div>
        </div>
        <div className="relative z-10 p-10">
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Smart Canteen – Good Food • Smart Planning • Zero Waste
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-cream-100">
            Internal staff &amp; manager workspace for daily inventory
            reconciliation, ML demand forecasting, safe batch preparation,
            and cost policy simulation.
          </p>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-orange-200 bg-white p-7 shadow-lg">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              {mode === "setup" ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-xl font-bold text-stone-900">
                {mode === "setup"
                  ? "Initial Main Manager Setup"
                  : mode === "forgot"
                  ? "Forgot Password"
                  : mode === "complete-reset"
                  ? "Enter Recovery Code"
                  : "Canteen Staff & Manager Sign In"}
              </h2>
              <p className="text-xs text-stone-600">
                {mode === "setup"
                  ? "One-time setup to create the Main Manager account."
                  : "Authorized personnel only. No public registration."}
              </p>
            </div>
          </div>

          {errorMsg ? (
            <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900">
              {errorMsg}
            </div>
          ) : null}

          {infoMsg ? (
            <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-cream-100 px-3.5 py-2.5 text-sm text-stone-800">
              {infoMsg}
            </div>
          ) : null}

          {mode === "setup" ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label htmlFor="s-name" className="block text-xs font-semibold uppercase text-stone-600">
                  Main Manager Full Name
                </label>
                <input
                  id="s-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Canteen Manager"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="s-email" className="block text-xs font-semibold uppercase text-stone-600">
                  Manager Email ID (Username)
                </label>
                <input
                  id="s-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@collegecanteen.edu"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="s-pw" className="block text-xs font-semibold uppercase text-stone-600">
                  Permanent Password (min 6 chars)
                </label>
                <input
                  id="s-pw"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {busy ? "Creating Account..." : "Create Main Manager Account"}
              </button>
            </form>
          ) : null}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="l-email" className="block text-xs font-semibold uppercase text-stone-600">
                  Email ID
                </label>
                <input
                  id="l-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@collegecanteen.edu"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="l-pw" className="block text-xs font-semibold uppercase text-stone-600">
                  Password
                </label>
                <input
                  id="l-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {busy ? "Signing In..." : "Sign In"}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg("");
                    setInfoMsg("");
                    setMode("forgot");
                  }}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  Forgot Password?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg("");
                    setInfoMsg("");
                    setMode("complete-reset");
                  }}
                  className="font-medium text-stone-600 hover:underline"
                >
                  Have a recovery code?
                </button>
              </div>
            </form>
          ) : null}

          {mode === "forgot" ? (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <div>
                <label htmlFor="f-email" className="block text-xs font-semibold uppercase text-stone-600">
                  Registered Email ID
                </label>
                <input
                  id="f-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Request Password Reset
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="w-full rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700"
              >
                Back to Sign In
              </button>
            </form>
          ) : null}

          {mode === "complete-reset" ? (
            <form onSubmit={handleCompleteReset} className="space-y-4">
              <div>
                <label htmlFor="r-email" className="block text-xs font-semibold uppercase text-stone-600">
                  Email ID
                </label>
                <input
                  id="r-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="r-code" className="block text-xs font-semibold uppercase text-stone-600">
                  One-Time Recovery Code (from Main Manager)
                </label>
                <input
                  id="r-code"
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="e.g., A1B2C3D4"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label htmlFor="r-pw" className="block text-xs font-semibold uppercase text-stone-600">
                  New Password (min 6 chars)
                </label>
                <input
                  id="r-pw"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Reset Password
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="w-full rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700"
              >
                Back to Sign In
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
