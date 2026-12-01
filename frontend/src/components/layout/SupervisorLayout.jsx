import {
  Outlet,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useEffect, useState } from "react";

import SupervisorSidebar
  from "./SupervisorSidebar";

import {
  useAuth,
} from "../../context/AuthContext";
import { ShieldCheck } from "lucide-react";
import { apiRequest } from "../../api/apiClient";

export default function SupervisorLayout() {
  const { profile } =
    useAuth();
  const location = useLocation();
  const [areaState, setAreaState] = useState({ path: "", status: "checking" });
  useEffect(() => {
    if (profile?.role !== "supervisor" || location.pathname.endsWith("/profile")) return;
    let active = true;
    setAreaState({ path: location.pathname, status: "checking" });
    apiRequest("/supervisor/service-area")
      .then(result => {
        if (active) setAreaState({ path: location.pathname, status: result?.area ? "ready" : "missing" });
      })
      .catch(() => {
        if (active) setAreaState({ path: location.pathname, status: "missing" });
      });
    return () => { active = false; };
  }, [profile?.role, location.pathname]);

  if (profile?.role === "supervisor" && !location.pathname.endsWith("/profile")) {
    const status = areaState.path === location.pathname ? areaState.status : "checking";
    if (status === "checking") return <div className="grid min-h-screen place-items-center bg-slate-50 text-sm text-slate-600">Checking your service area…</div>;
    if (status === "missing") return <Navigate to="/supervisor/profile" replace state={{ areaSetupRequired: true }} />;
  }

  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip bg-[#f5f8fb] lg:flex-row">
      <SupervisorSidebar />

      <main className="min-w-0 flex-1 overflow-x-clip">
        <header className="sticky top-0 z-20 flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-[#f8faf9] px-3 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-800 ring-1 ring-green-100 sm:flex"><ShieldCheck size={20} /></span>
            <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">WashNow · Operations</p><h2 className="mt-0.5 text-sm font-bold text-slate-900 sm:text-base">Supervisor workspace</h2></div>
          </div>

          <div className="flex min-w-0 max-w-full items-center gap-3 rounded-full border border-slate-200/90 bg-white py-1.5 pl-1.5 pr-3 shadow-sm">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-green-900 text-sm font-bold text-white">{profile?.full_name?.trim()?.[0]?.toUpperCase() || "S"}</span>
            <div><p className="max-w-40 truncate text-sm font-semibold text-slate-900">{profile?.full_name || "Supervisor"}</p><p className="text-[11px] text-slate-500">{profile?.role === "accountant" ? "Accountant" : "Operations Supervisor"}</p></div>
          </div>
        </header>

        <div className="mx-auto min-w-0 w-full max-w-[1720px] p-3 sm:p-6 xl:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
