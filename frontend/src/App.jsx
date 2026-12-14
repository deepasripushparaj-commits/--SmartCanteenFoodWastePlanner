import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  Boxes,
  Brain,
  ClipboardCheck,
  CloudSun,
  FileBarChart2,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sliders,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { StatusBadge, SyntheticNoticeBanner } from "./components/UiPrimitives.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import FoodItemsPage from "./pages/FoodItemsPage.jsx";
import InventoryStockPage from "./pages/InventoryStockPage.jsx";
import SalesReconciliationPage from "./pages/SalesReconciliationPage.jsx";
import ForecastPage from "./pages/ForecastPage.jsx";
import WeatherEventsPage from "./pages/WeatherEventsPage.jsx";
import AlertsPage from "./pages/AlertsPage.jsx";
import WasteAnalyzerPage from "./pages/WasteAnalyzerPage.jsx";
import SimulatorPage from "./pages/SimulatorPage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import UserManagementPage from "./pages/UserManagementPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import {
  clearAuth,
  fetchAlerts,
  fetchBootstrapStatus,
  fetchContextAnalytics,
  fetchCurrentUser,
  fetchDecisions,
  fetchFoodItems,
  fetchForecasts,
  fetchHealthStatus,
  fetchReportSummary,
  fetchSales,
  fetchWasteHotspots,
  getStoredAuth,
  simulatePolicies,
  storeAuth,
} from "./services/api.js";

const NAV_MODULES = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "food-items", label: "Food Items", icon: UtensilsCrossed },
  { id: "inventory", label: "Inventory & Stock", icon: Boxes },
  { id: "sales", label: "Sales & Reconciliation", icon: ClipboardCheck },
  { id: "forecast", label: "AI Demand Forecast", icon: Brain },
  { id: "weather-events", label: "Weather & Events", icon: CloudSun },
  { id: "alerts", label: "Smart Stock Alerts", icon: BellRing },
  { id: "waste-analyzer", label: "Food Waste Analyzer", icon: Flame },
  { id: "simulator", label: "Cost Simulator", icon: Sliders },
  { id: "reports", label: "Reports", icon: FileBarChart2 },
  { id: "users", label: "User Management", icon: Users },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [currentUser, setCurrentUser] = useState(() => getStoredAuth()?.user || null);

  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [globalError, setGlobalError] = useState("");

  const [health, setHealth] = useState(null);
  const [foodItems, setFoodItems] = useState([]);
  const [salesData, setSalesData] = useState(null);
  const [forecastData, setForecastData] = useState(null);
  const [simulationData, setSimulationData] = useState(null);
  const [contextData, setContextData] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [wasteHotspots, setWasteHotspots] = useState(null);
  const [report, setReport] = useState(null);

  useEffect(() => {
    async function initAuth() {
      try {
        const bs = await fetchBootstrapStatus();
        setNeedsSetup(Boolean(bs.needs_setup));
        const stored = getStoredAuth();
        if (stored?.token) {
          const me = await fetchCurrentUser();
          setCurrentUser(me.user);
        } else {
          setCurrentUser(null);
        }
      } catch {
        clearAuth();
        setCurrentUser(null);
      } finally {
        setAuthChecking(false);
      }
    }
    initAuth();
  }, []);

  const loadAllData = useCallback(async () => {
    if (!currentUser) return;
    setGlobalError("");
    try {
      const [
        h,
        itemsRes,
        salesRes,
        forecastRes,
        simRes,
        ctxRes,
        decRes,
        alertsRes,
        wasteRes,
        repRes,
      ] = await Promise.all([
        fetchHealthStatus(),
        fetchFoodItems(),
        fetchSales(),
        fetchForecasts(),
        simulatePolicies(),
        fetchContextAnalytics(),
        fetchDecisions(),
        fetchAlerts(true),
        fetchWasteHotspots(),
        fetchReportSummary(),
      ]);
      setHealth(h);
      setFoodItems(itemsRes.food_items || []);
      setSalesData(salesRes);
      setForecastData(forecastRes);
      setSimulationData(simRes);
      setContextData(ctxRes);
      setDecisions(decRes.decisions || []);
      setAlerts(alertsRes.alerts || []);
      setWasteHotspots(wasteRes);
      setReport(repRes);
    } catch (err) {
      if (err?.response?.status === 401) {
        clearAuth();
        setCurrentUser(null);
        return;
      }
      setGlobalError(
        err?.response?.data?.error ||
          err?.message ||
          "Unable to load data from Flask backend."
      );
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      loadAllData();
    }
  }, [currentUser, loadAllData]);

  function handleAuthSuccess(token, user) {
    storeAuth(token, user);
    setNeedsSetup(false);
    setCurrentUser(user);
    setActiveTab("dashboard");
  }

  function handleLogout() {
    clearAuth();
    setCurrentUser(null);
    setActiveTab("dashboard");
  }

  async function handleRefreshAll() {
    setBusyAction("refresh");
    await loadAllData();
    setBusyAction("");
  }

  if (authChecking) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-cream-50 text-stone-700">
        <p className="text-sm font-medium">Loading Smart Canteen Planner...</p>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage needsSetup={needsSetup} onAuthSuccess={handleAuthSuccess} />;
  }

  const openAlertsCount = alerts.filter((a) => !a.is_resolved).length;
  const activeNav = NAV_MODULES.find((m) => m.id === activeTab) || NAV_MODULES[0];

  return (
    <div className="min-h-dvh flex bg-cream-50 text-stone-900">
      {/* Dark Espresso Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-espresso-900 text-cream-100 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-stone-800 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow">
              <Utensils className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-white">
                Smart Canteen
              </p>
              <p className="text-[11px] text-amber-300">Food Waste Planner</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded p-1 text-stone-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Sidebar modules" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {NAV_MODULES.map((mod) => {
            const Icon = mod.icon;
            const active = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setActiveTab(mod.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                  active
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-stone-300 hover:bg-espresso-800 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{mod.label}</span>
                </span>
                {mod.id === "alerts" && openAlertsCount > 0 ? (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-espresso-950">
                    {openAlertsCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Bottom Logged-In User Profile & Logout */}
        <div className="border-t border-stone-800 bg-espresso-950 p-3.5">
          <div className="mb-2.5">
            <p className="truncate text-sm font-semibold text-white">
              {currentUser.full_name}
            </p>
            <p className="truncate font-mono text-[11px] text-stone-400">
              {currentUser.email}
            </p>
            <span className="mt-1 inline-block rounded-full bg-brand-700/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
              {currentUser.role === "manager" ? "Main Manager" : "Canteen Staff"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab("settings");
                setMobileMenuOpen(false);
              }}
              className="flex-1 rounded-lg border border-stone-700 bg-espresso-800 px-2.5 py-1.5 text-xs font-medium text-cream-100 hover:bg-stone-700"
            >
              Profile
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-900/70 px-2.5 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-800"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-orange-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-stone-300 p-1.5 text-stone-700 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="hero-heading truncate font-bold text-stone-900">
                {activeNav.label}
              </h1>
              <p className="text-xs text-stone-500">
                Smart Canteen Food Waste Planner · MySQL Connected
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              variant={health?.database?.status === "connected" ? "ok" : "warning"}
              label={
                health?.database?.status === "connected"
                  ? `MySQL (${health?.database?.existing_tables_count}/${health?.database?.expected_tables_count ?? 9})`
                  : "DB Check"
              }
            />
            <StatusBadge
              variant="success"
              label={`${salesData?.summary?.total_records ?? 0} Sales Rows`}
            />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
          <SyntheticNoticeBanner />

          {globalError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            >
              <strong>Error:</strong> {globalError}
            </div>
          ) : null}

          {activeTab === "dashboard" ? (
            <DashboardPage
              report={report}
              foodItems={foodItems}
              forecastData={forecastData}
              busyAction={busyAction}
              onRefreshAll={handleRefreshAll}
              onNavigate={setActiveTab}
            />
          ) : null}

          {activeTab === "food-items" ? (
            <FoodItemsPage foodItems={foodItems} onDataUpdated={loadAllData} />
          ) : null}

          {activeTab === "inventory" ? (
            <InventoryStockPage foodItems={foodItems} onDataUpdated={loadAllData} />
          ) : null}

          {activeTab === "sales" ? (
            <SalesReconciliationPage
              foodItems={foodItems}
              salesData={salesData}
              onDataUpdated={loadAllData}
            />
          ) : null}

          {activeTab === "forecast" ? (
            <ForecastPage
              forecastData={forecastData}
              decisions={decisions}
              onDataUpdated={loadAllData}
            />
          ) : null}

          {activeTab === "weather-events" ? (
            <WeatherEventsPage
              contextData={contextData}
              onDataUpdated={loadAllData}
            />
          ) : null}

          {activeTab === "alerts" ? (
            <AlertsPage alerts={alerts} onDataUpdated={loadAllData} />
          ) : null}

          {activeTab === "waste-analyzer" ? (
            <WasteAnalyzerPage wasteHotspots={wasteHotspots} />
          ) : null}

          {activeTab === "simulator" ? (
            <SimulatorPage
              simulationData={simulationData}
              onSimulationChange={setSimulationData}
            />
          ) : null}

          {activeTab === "reports" ? <ReportsPage report={report} /> : null}

          {activeTab === "users" ? (
            <UserManagementPage currentUser={currentUser} />
          ) : null}

          {activeTab === "settings" ? (
            <SettingsPage currentUser={currentUser} health={health} />
          ) : null}
        </main>
      </div>
    </div>
  );
}
