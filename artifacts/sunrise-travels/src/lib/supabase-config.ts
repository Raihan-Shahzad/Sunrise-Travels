/**
 * Supabase connection details shared by the admin area and the public forms.
 *
 * The deployed project uses the publishable key; some local setups only define
 * the older anon key name. Either works as long as it is the public key — never
 * put a service-role/secret key in frontend code.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ??
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

export const SUPABASE_URL = url ?? "";
export const SUPABASE_KEY = key ?? "";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const MISSING_CONFIG_MESSAGE =
  "Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the environment variables and redeploy.";
