import { Link } from "react-router-dom";

export function WashNowMark({ className = "" }) {
  return (
    <img
      src="/washnow-logo-transparent.png"
      alt="WashNow"
      className={`h-12 w-12 shrink-0 rounded-lg object-contain ${className}`}
    />
  );
}

export function WashNowBrand({
  to = "/",
  subtitle = "Doorstep Car Care",
  light = false,
  className = "",
  markClassName = "",
}) {
  return (
    <Link to={to} className={`inline-flex w-fit items-center gap-3 ${className}`} aria-label="WashNow home">
      <span className={`inline-flex shrink-0 items-center justify-center rounded-lg ${light ? "bg-white px-1 py-0.5" : ""}`}>
        <WashNowMark className={`h-auto w-10 sm:w-12 ${markClassName}`} />
      </span>
      {subtitle && <span className={`text-xs font-medium leading-5 ${light ? "text-green-100" : "text-slate-500"}`}>{subtitle}</span>}
    </Link>
  );
}
