import { create } from "zustand";
import { apiFetch } from "@/lib/api";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface TunnelState {
  status: "stopped" | "starting" | "running" | "error";
  url: string | null;
  mode: "quick" | "named";
  hostname?: string;
  tunnelName?: string;
  pid: number | null;
  startedAt: number | null;
  error: string | null;
  installed: boolean;
  version: string | null;
  installInstructions?: string;
}

export interface TunnelStore {
  state: TunnelState | null;
  loading: boolean;
  actionLoading: boolean;

  fetch: () => Promise<void>;
  startQuick: (port?: number) => Promise<void>;
  startNamed: (hostname: string, tunnelName?: string, port?: number) => Promise<void>;
  stop: () => Promise<void>;
}

/* ------------------------------------------------------------------ */
/*  Store                                                              */
/* ------------------------------------------------------------------ */

export const useTunnelStore = create<TunnelStore>((set, get) => ({
  state: null,
  loading: false,
  actionLoading: false,

  fetch: async () => {
    set({ loading: true });
    try {
      const data = await apiFetch<TunnelState>("/api/tunnel");
      set({ state: data, loading: false });
    } catch (err: unknown) {
      set({ loading: false });
      console.error("Failed to fetch tunnel state:", err);
    }
  },

  startQuick: async (port = 7470) => {
    set({ actionLoading: true });
    try {
      const data = await apiFetch<TunnelState>("/api/tunnel/start", {
        method: "POST",
        body: JSON.stringify({ mode: "quick", port }),
      });
      set({ state: data, actionLoading: false });
    } catch (err: unknown) {
      set({ actionLoading: false });
      // Re-fetch to get latest state
      get().fetch();
      throw err;
    }
  },

  startNamed: async (hostname: string, tunnelName = "hexos", port = 7470) => {
    set({ actionLoading: true });
    try {
      const data = await apiFetch<TunnelState>("/api/tunnel/start", {
        method: "POST",
        body: JSON.stringify({ mode: "named", hostname, tunnelName, port }),
      });
      set({ state: data, actionLoading: false });
    } catch (err: unknown) {
      set({ actionLoading: false });
      get().fetch();
      throw err;
    }
  },

  stop: async () => {
    set({ actionLoading: true });
    try {
      const data = await apiFetch<TunnelState>("/api/tunnel/stop", {
        method: "POST",
      });
      set({ state: data, actionLoading: false });
    } catch (err: unknown) {
      set({ actionLoading: false });
      get().fetch();
      throw err;
    }
  },
}));
