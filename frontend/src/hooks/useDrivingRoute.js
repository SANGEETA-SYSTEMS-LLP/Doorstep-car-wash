import { apiRequest } from "../api/apiClient";
import { useEffect, useMemo, useRef, useState } from "react";
import { coordinates } from "../services/locations/maps";

export default function useDrivingRoute(origin, destination) {
  const [routeState, setRouteState] = useState(null);
  const refreshRoute = useRef(null);
  const lastRequestAt = useRef(0);
  const start = useMemo(() => coordinates(origin), [origin]);
  const end = useMemo(() => coordinates(destination), [destination]);
  const accuracy = Number(origin?.accuracy);
  const enabled = Boolean(start && end);
  const routeKey = enabled ? `${start.lat},${start.lng}:${end.lat},${end.lng}:${accuracy}` : "";
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        if (!active) return;
        if (Number.isFinite(accuracy) && accuracy > 2000) {
          setRouteState({ key: routeKey, route: null, error: "GPS accuracy is too low to calculate a reliable route. Enable precise location and try again." });
          return;
        }
        if (Date.now() - lastRequestAt.current < 10000) return;
        lastRequestAt.current = Date.now();
        const route = await apiRequest("/locations/route?" + new URLSearchParams({fromLat:start.lat,fromLon:start.lng,toLat:end.lat,toLon:end.lng}));
        if (active) setRouteState({ key: routeKey, route, error: "" });
      } catch (err) {
        if (active) setRouteState({ key: routeKey, route: null, error: err.message || "Route unavailable." });
      } finally { pending = false; }
    }
    refreshRoute.current = refresh;
    const delay = lastRequestAt.current
      ? Math.max(1200, 10000 - (Date.now() - lastRequestAt.current))
      : 0;
    const initialRefresh = setTimeout(refresh, delay);
    return () => { active = false; clearTimeout(initialRefresh); };
  }, [enabled, start?.lat, start?.lng, accuracy, end?.lat, end?.lng, routeKey]);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => refreshRoute.current?.(), 30000);
    return () => clearInterval(timer);
  }, [enabled]);
  const current = routeState?.key === routeKey ? routeState : null;
  return {
    path: current?.route?.path,
    distance: current?.route?.distanceMeters != null ? (current.route.distanceMeters / 1000).toFixed(1) : "-",
    eta: current?.route?.durationMillis != null ? Math.ceil(current.route.durationMillis / 60000) : "-",
    error: current?.error || "",
  };
}
