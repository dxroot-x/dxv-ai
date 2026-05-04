import { JSONFilePreset } from "lowdb/node";
import { join } from "path";
import { homedir } from "os";

const DATA_DIR = join(homedir(), ".hexos");

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  model: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface ChatDbSchema {
  sessions: ChatSession[];
}

/* ------------------------------------------------------------------ */
/*  Database                                                           */
/* ------------------------------------------------------------------ */

const defaultData: ChatDbSchema = { sessions: [] };
const db = await JSONFilePreset<ChatDbSchema>(join(DATA_DIR, "chat.json"), defaultData);

/* ------------------------------------------------------------------ */
/*  CRUD Operations                                                    */
/* ------------------------------------------------------------------ */

/** List all sessions (without messages for performance) */
export function listSessions(): Omit<ChatSession, "messages">[] {
  return db.data.sessions
    .map(({ messages, ...rest }) => ({ ...rest, messageCount: messages.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Get a single session with messages */
export function getSession(id: string): ChatSession | undefined {
  return db.data.sessions.find((s) => s.id === id);
}

/** Create a new session */
export async function createSession(session: ChatSession): Promise<ChatSession> {
  db.data.sessions.unshift(session);
  await db.write();
  return session;
}

/** Update session (title, model, etc.) */
export async function updateSession(id: string, updates: Partial<Pick<ChatSession, "title" | "model">>): Promise<ChatSession | null> {
  const session = db.data.sessions.find((s) => s.id === id);
  if (!session) return null;
  if (updates.title !== undefined) session.title = updates.title;
  if (updates.model !== undefined) session.model = updates.model;
  session.updatedAt = Date.now();
  await db.write();
  return session;
}

/** Delete a session */
export async function deleteSession(id: string): Promise<boolean> {
  const idx = db.data.sessions.findIndex((s) => s.id === id);
  if (idx === -1) return false;
  db.data.sessions.splice(idx, 1);
  await db.write();
  return true;
}

/** Delete all sessions */
export async function clearSessions(): Promise<void> {
  db.data.sessions = [];
  await db.write();
}

/** Add a message to a session */
export async function addMessage(sessionId: string, message: ChatMessage): Promise<boolean> {
  const session = db.data.sessions.find((s) => s.id === sessionId);
  if (!session) return false;
  session.messages.push(message);
  session.updatedAt = Date.now();
  await db.write();
  return true;
}

/** Update a message content (for streaming updates) */
export async function updateMessage(sessionId: string, messageId: string, content: string): Promise<boolean> {
  const session = db.data.sessions.find((s) => s.id === sessionId);
  if (!session) return false;
  const msg = session.messages.find((m) => m.id === messageId);
  if (!msg) return false;
  msg.content = content;
  session.updatedAt = Date.now();
  await db.write();
  return true;
}
