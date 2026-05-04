import { create } from "zustand";
import { apiFetch } from "@/lib/api";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface ChatAttachment {
  type: "image";
  name: string;
  /** base64 data URL (data:image/...;base64,...) */
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: ChatAttachment[];
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  model: string;
  messages: ChatMessage[];
  messageCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatState {
  sessions: Omit<ChatSession, "messages">[];
  activeSessionId: string | null;
  activeMessages: ChatMessage[];
  selectedModel: string;
  isGenerating: boolean;
  loading: boolean;

  // Actions
  fetchSessions: () => Promise<void>;
  loadSession: (id: string) => Promise<void>;
  createSession: () => Promise<string>;
  deleteSession: (id: string) => Promise<void>;
  setActiveSession: (id: string | null) => void;
  setSelectedModel: (model: string) => void;
  addMessage: (sessionId: string, message: Omit<ChatMessage, "id" | "createdAt">) => Promise<ChatMessage>;
  updateMessageLocal: (messageId: string, content: string) => void;
  saveMessage: (sessionId: string, messageId: string, content: string) => Promise<void>;
  updateSessionTitle: (sessionId: string, title: string) => Promise<void>;
  setIsGenerating: (v: boolean) => void;
  clearSessions: () => Promise<void>;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------------ */
/*  Store                                                              */
/* ------------------------------------------------------------------ */

const SELECTED_MODEL_KEY = "hexos-chat-model";

function getSavedModel(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(SELECTED_MODEL_KEY) || "";
}

export const useChatStore = create<ChatState>()((set, get) => ({
  sessions: [],
  activeSessionId: null,
  activeMessages: [],
  selectedModel: getSavedModel(),
  isGenerating: false,
  loading: false,

  fetchSessions: async () => {
    set({ loading: true });
    try {
      const sessions = await apiFetch<Omit<ChatSession, "messages">[]>("/api/chat/sessions");
      set({ sessions, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  loadSession: async (id: string) => {
    try {
      const session = await apiFetch<ChatSession>(`/api/chat/sessions/${id}`);
      set({ activeSessionId: id, activeMessages: session.messages });
    } catch {
      // Session might have been deleted
    }
  },

  createSession: async () => {
    const id = generateId();
    const session: ChatSession = {
      id,
      title: "New Chat",
      model: get().selectedModel,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await apiFetch("/api/chat/sessions", {
      method: "POST",
      body: JSON.stringify(session),
    });
    set((state) => ({
      sessions: [{ id, title: session.title, model: session.model, createdAt: session.createdAt, updatedAt: session.updatedAt, messageCount: 0 }, ...state.sessions],
      activeSessionId: id,
      activeMessages: [],
    }));
    return id;
  },

  deleteSession: async (id) => {
    await apiFetch(`/api/chat/sessions/${id}`, { method: "DELETE" });
    set((state) => {
      const sessions = state.sessions.filter((s) => s.id !== id);
      const activeSessionId = state.activeSessionId === id
        ? sessions[0]?.id ?? null
        : state.activeSessionId;
      const activeMessages = state.activeSessionId === id ? [] : state.activeMessages;
      return { sessions, activeSessionId, activeMessages };
    });
    // Load new active session if changed
    const newActive = get().activeSessionId;
    if (newActive && newActive !== id) {
      get().loadSession(newActive);
    }
  },

  setActiveSession: (id) => {
    set({ activeSessionId: id });
    if (id) get().loadSession(id);
    else set({ activeMessages: [] });
  },

  setSelectedModel: (model) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(SELECTED_MODEL_KEY, model);
    }
    set({ selectedModel: model });
  },

  addMessage: async (sessionId, message) => {
    const msg: ChatMessage = {
      ...message,
      id: generateId(),
      createdAt: Date.now(),
    };
    // Optimistic update — immediately reflect in UI
    set((state) => ({
      activeMessages: [...state.activeMessages, msg],
    }));
    // Persist to server (fire-and-forget, don't block UI)
    apiFetch(`/api/chat/sessions/${sessionId}/messages`, {
      method: "POST",
      body: JSON.stringify(msg),
    }).catch(() => {});
    return msg;
  },

  updateMessageLocal: (messageId, content) => {
    set((state) => ({
      activeMessages: state.activeMessages.map((m) =>
        m.id === messageId ? { ...m, content } : m
      ),
    }));
  },

  saveMessage: async (sessionId, messageId, content) => {
    await apiFetch(`/api/chat/sessions/${sessionId}/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ content }),
    });
  },

  updateSessionTitle: async (sessionId, title) => {
    await apiFetch(`/api/chat/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === sessionId ? { ...s, title } : s
      ),
    }));
  },

  setIsGenerating: (v) => set({ isGenerating: v }),

  clearSessions: async () => {
    await apiFetch("/api/chat/sessions", { method: "DELETE" });
    set({ sessions: [], activeSessionId: null, activeMessages: [] });
  },
}));
