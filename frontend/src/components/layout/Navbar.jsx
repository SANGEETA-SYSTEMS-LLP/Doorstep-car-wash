import SignupDropdown from "./SignupDropdown";
import { Link } from "react-router-dom";
import { WashNowMark } from "./WashNowBrand";

export { WashNowMark } from "./WashNowBrand";

function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#f8faf9]">
      <div className="mx-auto flex min-h-[4.75rem] max-w-7xl items-center justify-between gap-2 px-3 sm:min-h-20 sm:px-8 lg:px-10">
        <Link to="/" className="group flex shrink-0 items-center gap-3 sm:gap-4" aria-label="WashNow home">
          <WashNowMark className="h-14 w-14 sm:h-16 sm:w-16" />

          <div className="flex -translate-y-0.5 flex-col justify-center sm:-translate-y-1">
            <p className="text-lg font-bold leading-6 tracking-tight text-slate-950 sm:text-xl">
              WashNow
            </p>
            <p className="mt-0 whitespace-nowrap text-[10px] font-medium leading-4 tracking-wide text-slate-500 sm:text-[11px]">
              CARE THAT COMES TO YOU
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-8 md:flex" aria-label="Main navigation">
          <a href="#about" className="text-sm font-medium text-slate-600 transition hover:text-green-800">
            Our approach
          </a>

          <a href="#how-it-works" className="text-sm font-medium text-slate-600 transition hover:text-green-800">
            For customers
          </a>
          <a href="#washer-partners" className="text-sm font-medium text-slate-600 transition hover:text-green-800">For washer partners</a>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <Link to="/login" className="min-h-11 rounded-lg px-2 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-green-800 sm:px-3">Log in</Link>
          <SignupDropdown />
        </div>
      </div>
    </header>
  );
}

export default Navbar;
