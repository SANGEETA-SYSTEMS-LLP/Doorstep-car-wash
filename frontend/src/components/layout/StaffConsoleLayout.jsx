import ResponsiveNavigation from "./ResponsiveNavigation";
import { WashNowBrand } from "./WashNowBrand";
import {
  Banknote,
  BriefcaseBusiness,
  Building2,
  CarFront,
  CircleDollarSign,
  ClipboardList,
  Gauge,
  LogOut,
  MapPinned,
  Package,
  ReceiptText,
  Users,
  Wrench,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const adminLinks = [
  { label: "Dashboard", path: "/admin", icon: Gauge, end: true },
  { label: "Live operations map", path: "/admin/operations", icon: MapPinned },
  { label: "Customer Support", path: "/admin/support", icon: Users },
  { label: "Sub Admin", path: "/admin/sub-admin", icon: Users },
  { label: "Customers", path: "/admin/customers", icon: Users },
  { label: "Washers", path: "/admin/washers", icon: CarFront },
  { label: "Supervisors", path: "/admin/supervisors", icon: BriefcaseBusiness },
  { label: "Societies", path: "/admin/societies", icon: Building2 },
  { label: "Bookings", path: "/admin/bookings", icon: ClipboardList },
  { label: "Services", path: "/admin/services", icon: Wrench },
  { label: "Packages and pricing", path: "/admin/packages", icon: Package },
  { label: "Service areas", path: "/admin/zones", icon: MapPinned },
];
const accountLinks = [
  { label: "Payments", path: "/admin/payments", icon: Banknote },
  { label: "Earnings", path: "/admin/earnings", icon: CircleDollarSign },
  { label: "Payout Management", path: "/admin/payouts", icon: Banknote },
  { label: "Payout History", path: "/admin/payout-history", icon: ReceiptText },
  { label: "Settlements", path: "/admin/settlements", icon: Banknote },
  { label: "Invoices", path: "/admin/invoices", icon: ClipboardList },
  { label: "Reports", path: "/admin/reports", icon: Gauge },
];

export default function StaffConsoleLayout() {
  const { logout, profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isSupport = location.pathname.startsWith("/support");
  const isAccountant = profile?.role === "accountant";
  const title = isSupport ? "Support Console" : profile?.role === "accountant" ? "Admin · Accounts" : "Admin Console";

  async function handleLogout() {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Staff console logout:", error);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      <ResponsiveNavigation title={title}><aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-6">
          <WashNowBrand to={isSupport ? "/support" : "/admin"} subtitle={title} />
        </div>
        <nav aria-label={`${title} navigation`} className="flex-1 space-y-1 overflow-y-auto p-3">
          {!isSupport && isAccountant && <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Accounts and finance</p>}
          {(isSupport ? [{ label: "Support tickets", path: "/support", icon: Users }] : isAccountant ? accountLinks : adminLinks).map(({ label, path, icon: Icon, end }) => (
            <NavLink
              key={path}
              to={path}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${
                  isActive
                    ? "bg-green-50 text-green-700"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
          {!isSupport && !isAccountant && <>
            <p className="px-3 pb-1 pt-5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Accounts and finance</p>
            {accountLinks.map(({ label, path, icon: Icon }) => <NavLink key={path} to={path} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${isActive ? "bg-green-50 text-green-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
              <Icon size={18} />{label}
            </NavLink>)}
          </>}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <p className="mb-3 truncate text-sm font-semibold text-slate-800">
            {profile?.full_name || title}
          </p>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside></ResponsiveNavigation>
      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:p-10">
        <Outlet />
      </main>
    </div>
  );
}
