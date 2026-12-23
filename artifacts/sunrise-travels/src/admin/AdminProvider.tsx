import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, errorMessage, fetchAuthUser, requestAccessToken, rest, rpc } from "@/admin/api";
import type { StaffMember } from "@/admin/types";

const SESSION_KEY = "sunrise_admin_access_token";

type AdminContextValue = {
  token: string;
  staff: StaffMember | null;
  agents: StaffMember[];
  isAdmin: boolean;
  /** Whether this account may see internal costs and profit. */
  canViewCosts: boolean;
  /** True while the saved session is being checked on first load. */
  checking: boolean;
  error: string;
  /** True when the enquiry tables/functions have not been applied to the database yet. */
  setupRequired: boolean;
  signIn: (email: string, password: string) => Promise<boolean>;
  signOut: () => void;
  clearError: () => void;
  reloadDirectory: () => Promise<void>;
  /** Re-reads the signed-in account's own staff profile after it is edited. */
  refreshProfile: () => Promise<void>;
};

const AdminContext = createContext<AdminContextValue | null>(null);

type AdminRow = {
  user_id?: string;
  email?: string | null;
  full_name?: string | null;
  phone?: string | null;
  role?: string | null;
  can_view_costs?: boolean | null;
};

function toStaffMember(userId: string, email: string | undefined, row: AdminRow | undefined): StaffMember {
  return {
    user_id: userId,
    email: row?.email ?? email ?? null,
    full_name: row?.full_name?.trim() || row?.email || email || "Staff member",
    phone: row?.phone ?? null,
    role: row?.role === "agent" ? "agent" : "admin",
    can_view_costs: row?.can_view_costs !== false,
  };
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem(SESSION_KEY) || "");
  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [agents, setAgents] = useState<StaffMember[]>([]);
  const [checking, setChecking] = useState(() => Boolean(localStorage.getItem(SESSION_KEY)));
  const [error, setError] = useState("");
  const [setupRequired, setSetupRequired] = useState(false);

  const loadDirectory = useCallback(async (accessToken: string, self: StaffMember) => {
    try {
      const rows = await rpc<StaffMember[]>("list_staff", {}, accessToken);
      const list = Array.isArray(rows) ? rows.filter(row => row && row.user_id) : [];
      setAgents(list.length ? list : [self]);
      setSetupRequired(false);
    } catch {
      // The staff directory function is part of the enquiry migration; without it
      // the panel still works, but assignment lists only the signed-in account.
      setAgents([self]);
      setSetupRequired(true);
    }
  }, []);

  const verify = useCallback(async (accessToken: string) => {
    setChecking(true);
    try {
      const user = await fetchAuthUser(accessToken);
      const rows = await rest<AdminRow[]>(
        `admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=*`,
        accessToken,
      );
      if (!rows?.length) throw new ApiError("This account is not authorised as a Sunrise Travels administrator.");
      const self = toStaffMember(user.id, user.email, rows[0]);
      setToken(accessToken);
      setStaff(self);
      setError("");
      await loadDirectory(accessToken, self);
    } catch (e) {
      localStorage.removeItem(SESSION_KEY);
      setToken("");
      setStaff(null);
      setAgents([]);
      setError(errorMessage(e, "Could not verify admin access."));
    } finally {
      setChecking(false);
    }
  }, [loadDirectory]);

  useEffect(() => {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) void verify(saved);
    else setChecking(false);
  }, [verify]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError("");
    setChecking(true);
    try {
      const accessToken = await requestAccessToken(email, password);
      const user = await fetchAuthUser(accessToken);
      const rows = await rest<AdminRow[]>(
        `admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=*`,
        accessToken,
      );
      if (!rows?.length) throw new ApiError("This account is not listed in admin_users.");
      const self = toStaffMember(user.id, user.email, rows[0]);
      localStorage.setItem(SESSION_KEY, accessToken);
      setToken(accessToken);
      setStaff(self);
      await loadDirectory(accessToken, self);
      return true;
    } catch (e) {
      setError(errorMessage(e, "Sign in failed."));
      return false;
    } finally {
      setChecking(false);
    }
  }, [loadDirectory]);

  const signOut = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setToken("");
    setStaff(null);
    setAgents([]);
    setError("");
  }, []);

  const reloadDirectory = useCallback(async () => {
    if (!token || !staff) return;
    await loadDirectory(token, staff);
  }, [loadDirectory, staff, token]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const user = await fetchAuthUser(token);
    const rows = await rest<AdminRow[]>(
      `admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=*`,
      token,
    );
    if (!rows?.length) return;
    const self = toStaffMember(user.id, user.email, rows[0]);
    setStaff(self);
    await loadDirectory(token, self);
  }, [loadDirectory, token]);

  const value = useMemo<AdminContextValue>(() => ({
    token,
    staff,
    agents,
    isAdmin: staff?.role === "admin",
    canViewCosts: staff?.can_view_costs !== false,
    checking,
    error,
    setupRequired,
    signIn,
    signOut,
    clearError: () => setError(""),
    reloadDirectory,
    refreshProfile,
  }), [agents, checking, error, refreshProfile, reloadDirectory, setupRequired, signIn, signOut, staff, token]);

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("useAdmin must be used inside AdminProvider.");
  return context;
}
