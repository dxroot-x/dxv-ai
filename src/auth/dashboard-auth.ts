/**
 * Dashboard Authentication Module
 *
 * Provides password-based authentication for the dashboard when accessed
 * from public networks (via Cloudflare Tunnel).
 *
 * - Password is stored hashed in ~/.hexos/db.json
 * - Sessions are stored in-memory (cleared on restart)
 * - Localhost requests bypass auth (backward compatible)
 * - API key in Authorization header also bypasses dashboard auth
 */

import { randomBytes } from "crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const HEXOS_DIR = join(homedir(), ".hexos");
const AUTH_FILE = join(HEXOS_DIR, "auth.json");

interface AuthConfig {
  /** bcrypt-style hash of the dashboard password */
  passwordHash: string | null;
  /** Whether dashboard auth is enabled */
  enabled: boolean;
  /** Session timeout in hours (default: 24) */
  sessionTimeoutHours: number;
}

interface Session {
  id: string;
  createdAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
}

// In-memory session store
const sessions = new Map<string, Session>();

// Load auth config
function loadConfig(): AuthConfig {
  try {
    if (existsSync(AUTH_FILE)) {
      return JSON.parse(readFileSync(AUTH_FILE, "utf-8"));
    }
  } catch {}
  return { passwordHash: null, enabled: false, sessionTimeoutHours: 24 };
}

function saveConfig(config: AuthConfig) {
  if (!existsSync(HEXOS_DIR)) mkdirSync(HEXOS_DIR, { recursive: true });
  writeFileSync(AUTH_FILE, JSON.stringify(config, null, 2));
}

let config = loadConfig();

/**
 * Check if dashboard auth is enabled
 */
export function isDashboardAuthEnabled(): boolean {
  return config.enabled && config.passwordHash !== null;
}

/**
 * Get auth config (without exposing hash)
 */
export function getAuthStatus(): { enabled: boolean; hasPassword: boolean; sessionTimeoutHours: number; activeSessions: number } {
  return {
    enabled: config.enabled,
    hasPassword: config.passwordHash !== null,
    sessionTimeoutHours: config.sessionTimeoutHours,
    activeSessions: sessions.size,
  };
}

/**
 * Set dashboard password. Uses Bun's built-in bcrypt.
 */
export async function setPassword(password: string): Promise<void> {
  if (password.length < 4) {
    throw new Error("Password must be at least 4 characters");
  }
  config.passwordHash = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });
  config.enabled = true;
  saveConfig(config);
}

/**
 * Verify password against stored hash
 */
export async function verifyPassword(password: string): Promise<boolean> {
  if (!config.passwordHash) return false;
  return Bun.password.verify(password, config.passwordHash);
}

/**
 * Enable/disable dashboard auth
 */
export function setAuthEnabled(enabled: boolean): void {
  config.enabled = enabled;
  saveConfig(config);
}

/**
 * Set session timeout
 */
export function setSessionTimeout(hours: number): void {
  config.sessionTimeoutHours = Math.max(1, Math.min(720, hours)); // 1h to 30 days
  saveConfig(config);
}

/**
 * Create a new session after successful login
 */
export function createSession(ip: string, userAgent: string): string {
  // Clean expired sessions
  cleanExpiredSessions();

  const sessionId = randomBytes(32).toString("hex");
  const now = Date.now();
  const session: Session = {
    id: sessionId,
    createdAt: now,
    expiresAt: now + config.sessionTimeoutHours * 60 * 60 * 1000,
    ip,
    userAgent,
  };
  sessions.set(sessionId, session);
  return sessionId;
}

/**
 * Validate a session token
 */
export function validateSession(sessionId: string): boolean {
  const session = sessions.get(sessionId);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    sessions.delete(sessionId);
    return false;
  }
  return true;
}

/**
 * Destroy a session (logout)
 */
export function destroySession(sessionId: string): void {
  sessions.delete(sessionId);
}

/**
 * Destroy all sessions (force logout everywhere)
 */
export function destroyAllSessions(): void {
  sessions.clear();
}

/**
 * List active sessions (for admin view)
 */
export function listSessions(): Array<{ id: string; createdAt: number; expiresAt: number; ip: string; userAgent: string }> {
  cleanExpiredSessions();
  return Array.from(sessions.values()).map(s => ({
    id: s.id.slice(0, 8) + "...",
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    ip: s.ip,
    userAgent: s.userAgent,
  }));
}

/**
 * Remove password and disable auth
 */
export function removePassword(): void {
  config.passwordHash = null;
  config.enabled = false;
  saveConfig(config);
  sessions.clear();
}

/**
 * Check if a request is from localhost
 */
export function isLocalRequest(ip: string): boolean {
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "localhost" ||
    ip === "::ffff:127.0.0.1"
  );
}

/**
 * Reload config from disk (useful after CLI changes)
 */
export function reloadAuthConfig(): void {
  config = loadConfig();
}

function cleanExpiredSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now > session.expiresAt) {
      sessions.delete(id);
    }
  }
}
