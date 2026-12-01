import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.SUPABASE_URL;

const supabaseAnonKey =
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY;

const supabaseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY;

function assertConfiguredSecret(name, value) {
  if (process.env.NODE_ENV !== "production" || !value) return;
  if (/^(your[-_]|change[-_]?me|replace[-_]?me|example|placeholder|test[-_]?secret)/i.test(value)) {
    throw new Error(`${name} must be replaced with a production secret.`);
  }
}

// A Supabase request that never settles can leave the API request hanging until
// the browser or Vite proxy closes the socket, which surfaces as ERR_EMPTY_RESPONSE.
// Bound all backend Supabase calls so controllers and middleware can return a
// normal, logged 5xx response instead.
function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  const upstreamSignal = init.signal;
  const abortFromUpstream = () => controller.abort(upstreamSignal.reason);
  if (upstreamSignal?.aborted) abortFromUpstream();
  else upstreamSignal?.addEventListener("abort", abortFromUpstream, { once: true });

  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timeout);
    upstreamSignal?.removeEventListener("abort", abortFromUpstream);
  });
}

const supabaseGlobalOptions = { fetch: fetchWithTimeout };

if (
  !supabaseUrl ||
  !supabaseAnonKey ||
  !supabaseServiceRoleKey
) {
  throw new Error(
    "Missing Supabase backend environment variables."
  );
}

assertConfiguredSecret("SUPABASE_SERVICE_ROLE_KEY", supabaseServiceRoleKey);

export const supabaseAuth =
  createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      global: supabaseGlobalOptions,
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );

export const supabaseAdmin =
  createClient(
    supabaseUrl,
    supabaseServiceRoleKey,
    {
      global: supabaseGlobalOptions,
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
