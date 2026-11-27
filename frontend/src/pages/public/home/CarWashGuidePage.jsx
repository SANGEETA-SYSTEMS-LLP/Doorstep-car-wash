import { Link } from "react-router-dom";
import Navbar from "../../../components/layout/Navbar";
import HomeHero from "./HomeHero";
import ServiceGuide from "./ServiceGuide";
import HowItWorks from "./HowItWorks";
import About from "./About";
import WasherPartnerCta from "./WasherPartnerCta";

export default function CarWashGuidePage() {
  return <div className="min-h-screen bg-white">
    <Navbar />
    <main>
      <HomeHero />
      <ServiceGuide />
      <HowItWorks />
      <About />
      <WasherPartnerCta />
    </main>
    <footer className="border-t border-slate-200 bg-white px-5 py-7 text-sm">
      <nav aria-label="WashNow links" className="mx-auto flex max-w-7xl flex-wrap gap-x-5 gap-y-3 font-semibold text-slate-700">
        <Link to="/" className="min-h-11 py-2">WashNow home</Link>
        <Link to="/terms" className="min-h-11 py-2">Terms</Link>
        <Link to="/privacy" className="min-h-11 py-2">Privacy</Link>
      </nav>
    </footer>
  </div>;
}
