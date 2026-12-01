const cache=new Map(); let pending=false, nextRequest=0;
const DEFAULT_GEOCODING_BASE_URL="https://nominatim.openstreetmap.org";
const FALLBACK_GEOCODING_BASE_URL="https://photon.komoot.io";
// Public OSRM demo endpoint for low-volume development use. Production should
// configure OSRM_BASE_URL to a provider or OSRM instance it operates.
const DEFAULT_ROUTING_BASE_URL="https://router.project-osrm.org";
const DEFAULT_GEOCODING_USER_AGENT="DoorstepCarWash/1.0 (car-wash address search)";
function configuredProviderBase(value, name) {
 if (!value) return null;
 let url;
 try { url = new URL(value); } catch { throw new Error(`${name} must be a valid HTTPS provider URL.`); }
 if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
  throw new Error(`${name} must be an HTTPS URL without credentials, query, or fragment.`);
 }
 if (url.port && url.port !== "443") throw new Error(`${name} must use the standard HTTPS port.`);
 return url;
}
export function normalizeAddress(item) {
 const a=item.address || item.properties || {};
 const point=item.geometry?.coordinates;
 const latitude=Number(item.lat ?? point?.[1]),longitude=Number(item.lon ?? point?.[0]);
 const displayName=item.display_name || [a.name,a.street,a.housenumber,a.district,a.city||a.locality||a.town||a.village,a.state,a.postcode,a.country].filter(Boolean).join(", ");
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||!displayName)throw new Error("No address found. Enter your address manually.");
 return {latitude,longitude,address:displayName,name:item.namedetails?.name||item.name||a.name||displayName,city:a.city||a.locality||a.town||a.village||a.municipality||"",state:a.state||"",postalCode:a.postcode||""};
}
function getCachedGeocode(base,endpoint,params,provider) {
 const path=provider === "photon" ? endpoint === "search" ? "api/" : "reverse" : endpoint;
 const url=new URL(path,base.href.replace(/\/$/,"")+"/");
 const providerParams=provider === "nominatim" ? {...params,format:"jsonv2",addressdetails:1,namedetails:1} : params;
 for(const [key,value] of Object.entries(providerParams))url.searchParams.set(key,value);
 const hit=cache.get(url.href);
 return hit && hit.until>Date.now() ? hit.data : null;
}
async function geocodeFrom(base,endpoint,params,provider) {
 const path=provider === "photon" ? endpoint === "search" ? "api/" : "reverse" : endpoint;
 const url=new URL(path,base.href.replace(/\/$/,"")+"/");
 if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/$/, "") + "/")) throw new Error("Geocoding provider URL is invalid.");
 const providerParams=provider === "nominatim" ? {...params,format:"jsonv2",addressdetails:1,namedetails:1} : params;
 for(const [key,value] of Object.entries(providerParams))url.searchParams.set(key,value);
 const key=url.href, hit=cache.get(key);
 if(hit && hit.until>Date.now())return hit.data;
 const response=await fetch(url,{headers:{"User-Agent":process.env.GEOCODING_USER_AGENT || DEFAULT_GEOCODING_USER_AGENT},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error(`${provider} geocoding returned ${response.status}.`);
 const data=await response.json();
 if(cache.size>=500)cache.delete(cache.keys().next().value);
 cache.set(key,{data,until:Date.now()+86400000});return data;
}
async function geocode(endpoint,params) {
 const configured=configuredProviderBase(process.env.GEOCODING_BASE_URL, "GEOCODING_BASE_URL");
 const primary=configured || new URL(DEFAULT_GEOCODING_BASE_URL);
 const provider=primary.hostname.includes("nominatim") ? "nominatim" : "photon";
 const cached=getCachedGeocode(primary,endpoint,params,provider);
 if(cached !== null)return Array.isArray(cached) ? cached : cached.features || [];
 if(pending || Date.now()<nextRequest)throw Object.assign(new Error("Please wait a moment and try the address lookup again."),{status:429});
 pending=true;nextRequest=Date.now()+1100;
 try {
  try {
   const data=await geocodeFrom(primary,endpoint,params,provider);
   return Array.isArray(data) ? data : data.features || [];
  } catch(primaryError) {
   // Nominatim occasionally returns 5xx responses. A configured primary
   // provider should still be allowed to fail over to Photon; otherwise a
   // transient upstream outage reaches the customer as a 502.
   if(primary.origin === new URL(FALLBACK_GEOCODING_BASE_URL).origin)throw primaryError;
   const fallback=new URL(FALLBACK_GEOCODING_BASE_URL);
   try {
    const data=await geocodeFrom(fallback,endpoint,params,"photon");
    return Array.isArray(data) ? data : data.features || [];
   } catch {
    throw Object.assign(new Error("Address search is temporarily unavailable. Please retry or enter your address manually."),{status:503});
   }
  }
 } finally {pending=false;nextRequest=Date.now()+1100;}
}
export async function searchPlaces(q){return (await geocode("search",{q,limit:5})).map(normalizeAddress);}
export async function reversePlace(lat,lon){const result=await geocode("reverse",{lat,lon,query:`${lat},${lon}`});if(!result.length)throw Object.assign(new Error("No address found. Enter your address manually."),{status:404});return normalizeAddress(result[0]);}
export async function drivingRoute(fromLat,fromLon,toLat,toLon){
 const base=configuredProviderBase(process.env.OSRM_BASE_URL, "OSRM_BASE_URL") || new URL(DEFAULT_ROUTING_BASE_URL);
 const url=new URL("route/v1/driving/"+fromLon+","+fromLat+";"+toLon+","+toLat, base.href.replace(/\/$/,"")+"/");
 url.searchParams.set("overview", "full"); url.searchParams.set("geometries", "geojson");
 if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/$/, "") + "/")) throw new Error("Routing provider URL is invalid.");
 const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error("Driving route unavailable.");
 const data=await response.json(),route=data.routes?.[0];
 if(data.code!=="Ok" || !route)throw new Error("No driving route is available.");
 return {path:route.geometry.coordinates.map(([lng,lat])=>({lat,lng})),distanceMeters:route.distance,durationMillis:route.duration*1000};
}
