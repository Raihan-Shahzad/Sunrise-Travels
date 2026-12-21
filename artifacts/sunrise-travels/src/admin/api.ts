import { SUPABASE_KEY, SUPABASE_URL, MISSING_CONFIG_MESSAGE } from "@/lib/supabase-config";

/** An error message safe to show to a member of staff. */
export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function parseError(body: string, status: number) {
  try {
    const data = JSON.parse(body) as { message?: string; details?: string; hint?: string };
    const parts = [data.message, data.details, data.hint].filter((part): part is string => Boolean(part));
    if (parts.length) return parts.join(" ");
  } catch {
    // Not JSON — fall through to the raw text.
  }
  return body.trim() || `The request failed (${status}).`;
}

function requestHeaders(token?: string, extra?: HeadersInit): HeadersInit {
  return {
    apikey: SUPABASE_KEY,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    "Content-Type": "application/json",
    ...(extra ?? {}),
  };
}

function assertConfigured() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new ApiError(MISSING_CONFIG_MESSAGE);
}

async function readBody<T>(response: Response): Promise<T> {
  const body = await response.text();
  if (!response.ok) throw new ApiError(parseError(body, response.status), response.status);
  return (body ? JSON.parse(body) : null) as T;
}

/** Calls the Supabase REST API (PostgREST) with the signed-in staff member's token. */
export async function rest<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  assertConfigured();
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: requestHeaders(token, init.headers),
  });
  return readBody<T>(response);
}

/** Calls a database function. `token` is omitted for public (anonymous) calls. */
export async function rpc<T>(name: string, payload: unknown, token?: string): Promise<T> {
  assertConfigured();
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: requestHeaders(token),
    body: JSON.stringify(payload ?? {}),
  });
  return readBody<T>(response);
}

export async function fetchAuthUser(token: string): Promise<{ id: string; email?: string }> {
  assertConfigured();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  const body = await response.text();
  if (!response.ok) throw new ApiError("Your session has expired. Please sign in again.", response.status);
  return JSON.parse(body) as { id: string; email?: string };
}

export async function requestAccessToken(email: string, password: string): Promise<string> {
  assertConfigured();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.text();
  if (!response.ok) {
    try {
      const data = JSON.parse(body) as { msg?: string; message?: string; error_description?: string };
      throw new ApiError(data.msg || data.message || data.error_description || "Incorrect email or password.");
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError("Incorrect email or password.");
    }
  }
  const data = JSON.parse(body) as { access_token?: string };
  if (!data.access_token) throw new ApiError("Sign in did not return a session. Please try again.");
  return data.access_token;
}

export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}
