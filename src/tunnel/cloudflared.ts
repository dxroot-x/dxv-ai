/**
 * Cloudflare Tunnel (cloudflared) manager
 *
 * Supports two modes:
 * 1. Quick Tunnel (no account needed) — generates a random *.trycloudflare.com URL
 * 2. Named Tunnel (requires cloudflared login) — uses a custom domain
 *
 * Requires `cloudflared` binary in PATH.
 * Install: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
 */

import { spawn, type Subprocess } from "bun";
import { log } from "../utils/logger.ts";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const HEXOS_DIR = join(homedir(), ".hexos");
const TUNNEL_STATE_FILE = join(HEXOS_DIR, "tunnel.json");

export interface TunnelState {
  status: "stopped" | "starting" | "running" | "error";
  url: string | null;
  mode: "quick" | "named";
  hostname?: string; // custom domain for named tunnel
  tunnelName?: string;
  pid: number | null;
  startedAt: number | null;
  error: string | null;
}

let tunnelProcess: Subprocess | null = null;
let currentState: TunnelState = {
  status: "stopped",
  url: null,
  mode: "quick",
  pid: null,
  startedAt: null,
  error: null,
};

// Load persisted state on import
loadState();

function loadState() {
  try {
    if (existsSync(TUNNEL_STATE_FILE)) {
      const data = JSON.parse(readFileSync(TUNNEL_STATE_FILE, "utf-8"));
      // If there was a running tunnel from a previous process, mark it as stopped
      if (data.status === "running" || data.status === "starting") {
        data.status = "stopped";
        data.pid = null;
        data.url = null;
      }
      currentState = { ...currentState, ...data };
    }
  } catch {}
}

function saveState() {
  try {
    if (!existsSync(HEXOS_DIR)) mkdirSync(HEXOS_DIR, { recursive: true });
    writeFileSync(TUNNEL_STATE_FILE, JSON.stringify(currentState, null, 2));
  } catch {}
}

/**
 * Check if cloudflared is available in PATH
 */
export async function isCloudflaredInstalled(): Promise<boolean> {
  try {
    const proc = Bun.spawnSync(["cloudflared", "--version"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    return proc.exitCode === 0;
  } catch {
    return false;
  }
}

/**
 * Get cloudflared version string
 */
export async function getCloudflaredVersion(): Promise<string | null> {
  try {
    const proc = Bun.spawnSync(["cloudflared", "--version"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    if (proc.exitCode === 0) {
      const output = new TextDecoder().decode(proc.stdout).trim();
      // Output format: "cloudflared version 2024.x.x (built ...)"
      return output.split("\n")[0] || output;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Start a quick tunnel (no Cloudflare account needed)
 * Generates a random *.trycloudflare.com URL
 */
export async function startQuickTunnel(port: number = 7470): Promise<TunnelState> {
  if (tunnelProcess) {
    return currentState;
  }

  const installed = await isCloudflaredInstalled();
  if (!installed) {
    currentState = {
      ...currentState,
      status: "error",
      error: "cloudflared not found in PATH. Install from: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/",
    };
    saveState();
    return currentState;
  }

  currentState = {
    status: "starting",
    url: null,
    mode: "quick",
    pid: null,
    startedAt: null,
    error: null,
  };
  saveState();

  log.info(`Starting Cloudflare Quick Tunnel → localhost:${port}`);

  try {
    tunnelProcess = spawn(["cloudflared", "tunnel", "--url", `http://localhost:${port}`, "--no-autoupdate"], {
      stdout: "pipe",
      stderr: "pipe",
    });

    currentState.pid = tunnelProcess.pid;
    saveState();

    // cloudflared outputs the URL to stderr
    const stderrStream = tunnelProcess.stderr as ReadableStream<Uint8Array>;
    const reader = stderrStream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let urlFound = false;

    // Read stderr to find the tunnel URL (with timeout)
    const urlPromise = new Promise<string | null>((resolve) => {
      const timeout = setTimeout(() => resolve(null), 30000); // 30s timeout

      (async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              // Look for the tunnel URL in the output
              // Format: "... https://xxxxx.trycloudflare.com ..."
              const urlMatch = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
              if (urlMatch && !urlFound) {
                urlFound = true;
                clearTimeout(timeout);
                resolve(urlMatch[0]);
              }
            }
          }
        } catch {
          clearTimeout(timeout);
          resolve(null);
        }
      })();
    });

    const tunnelUrl = await urlPromise;

    if (tunnelUrl) {
      currentState = {
        status: "running",
        url: tunnelUrl,
        mode: "quick",
        pid: tunnelProcess.pid,
        startedAt: Date.now(),
        error: null,
      };
      saveState();
      log.ok(`Cloudflare Tunnel active: ${tunnelUrl}`);

      // Monitor process exit in background
      monitorProcess();
    } else {
      // Check if process already exited
      const exitCode = tunnelProcess.exitCode;
      if (exitCode !== null) {
        currentState = {
          status: "error",
          url: null,
          mode: "quick",
          pid: null,
          startedAt: null,
          error: `cloudflared exited with code ${exitCode}. Buffer: ${buffer.slice(0, 200)}`,
        };
      } else {
        currentState = {
          status: "error",
          url: null,
          mode: "quick",
          pid: null,
          startedAt: null,
          error: "Timeout waiting for tunnel URL (30s). Check cloudflared logs.",
        };
        // Kill the process since we couldn't get the URL
        tunnelProcess.kill();
        tunnelProcess = null;
      }
      saveState();
    }
  } catch (err: any) {
    currentState = {
      status: "error",
      url: null,
      mode: "quick",
      pid: null,
      startedAt: null,
      error: err.message,
    };
    saveState();
    tunnelProcess = null;
  }

  return currentState;
}

/**
 * Start a named tunnel with a custom hostname
 * Requires `cloudflared login` to have been run first
 */
export async function startNamedTunnel(
  port: number = 7470,
  hostname: string,
  tunnelName: string = "hexos"
): Promise<TunnelState> {
  if (tunnelProcess) {
    return currentState;
  }

  const installed = await isCloudflaredInstalled();
  if (!installed) {
    currentState = {
      ...currentState,
      status: "error",
      error: "cloudflared not found in PATH.",
    };
    saveState();
    return currentState;
  }

  currentState = {
    status: "starting",
    url: null,
    mode: "named",
    hostname,
    tunnelName,
    pid: null,
    startedAt: null,
    error: null,
  };
  saveState();

  log.info(`Starting Cloudflare Named Tunnel "${tunnelName}" → ${hostname}`);

  try {
    // For named tunnels, we need to:
    // 1. Create tunnel (if not exists): cloudflared tunnel create <name>
    // 2. Route DNS: cloudflared tunnel route dns <name> <hostname>
    // 3. Run: cloudflared tunnel --url http://localhost:<port> run <name>

    // Try to create tunnel (ignore error if already exists)
    const createProc = Bun.spawnSync(
      ["cloudflared", "tunnel", "create", tunnelName],
      { stdout: "pipe", stderr: "pipe" }
    );
    const createStderr = new TextDecoder().decode(createProc.stderr);
    if (createProc.exitCode !== 0 && !createStderr.includes("already exists")) {
      // If it's not "already exists" error, check if it's auth issue
      if (createStderr.includes("login") || createStderr.includes("certificate")) {
        currentState = {
          ...currentState,
          status: "error",
          error: "Not authenticated. Run 'cloudflared login' first to authenticate with Cloudflare.",
        };
        saveState();
        return currentState;
      }
    }

    // Route DNS (ignore error if already exists)
    Bun.spawnSync(
      ["cloudflared", "tunnel", "route", "dns", tunnelName, hostname],
      { stdout: "pipe", stderr: "pipe" }
    );

    // Run the tunnel
    tunnelProcess = spawn(
      ["cloudflared", "tunnel", "--url", `http://localhost:${port}`, "--no-autoupdate", "run", tunnelName],
      { stdout: "pipe", stderr: "pipe" }
    );

    currentState = {
      status: "running",
      url: `https://${hostname}`,
      mode: "named",
      hostname,
      tunnelName,
      pid: tunnelProcess.pid,
      startedAt: Date.now(),
      error: null,
    };
    saveState();
    log.ok(`Cloudflare Named Tunnel active: https://${hostname}`);

    // Monitor process exit
    monitorProcess();
  } catch (err: any) {
    currentState = {
      status: "error",
      url: null,
      mode: "named",
      hostname,
      tunnelName,
      pid: null,
      startedAt: null,
      error: err.message,
    };
    saveState();
    tunnelProcess = null;
  }

  return currentState;
}

/**
 * Stop the running tunnel
 */
export async function stopTunnel(): Promise<TunnelState> {
  if (tunnelProcess) {
    log.info("Stopping Cloudflare Tunnel...");
    tunnelProcess.kill();
    tunnelProcess = null;
  }

  currentState = {
    ...currentState,
    status: "stopped",
    url: null,
    pid: null,
    error: null,
  };
  saveState();
  log.ok("Cloudflare Tunnel stopped");
  return currentState;
}

/**
 * Get current tunnel state
 */
export function getTunnelState(): TunnelState {
  return { ...currentState };
}

/**
 * Monitor the tunnel process and update state on exit
 */
function monitorProcess() {
  if (!tunnelProcess) return;

  tunnelProcess.exited.then((exitCode) => {
    log.warn(`Cloudflare Tunnel process exited (code: ${exitCode})`);
    tunnelProcess = null;
    currentState = {
      ...currentState,
      status: "stopped",
      url: null,
      pid: null,
      error: exitCode !== 0 ? `Process exited with code ${exitCode}` : null,
    };
    saveState();
  });
}

/**
 * Get installation instructions for cloudflared
 */
export function getInstallInstructions(): string {
  const platform = process.platform;
  if (platform === "win32") {
    return `Install cloudflared on Windows:
  winget install --id Cloudflare.cloudflared
  # or download from: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/`;
  } else if (platform === "darwin") {
    return `Install cloudflared on macOS:
  brew install cloudflared`;
  } else {
    return `Install cloudflared on Linux:
  # Debian/Ubuntu:
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/cloudflared.list
  sudo apt update && sudo apt install cloudflared
  
  # Or download binary: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/`;
  }
}
