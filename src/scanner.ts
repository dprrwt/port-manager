/**
 * Port Scanner — Cross-platform port detection
 *
 * Da Vinci's curiosity: How do operating systems track network connections?
 * Windows uses netstat, macOS/Linux use ss/lsof. Different tools, same truth.
 * The abstraction layer here unifies them — like translating between languages
 * to find the same underlying meaning.
 */

import { execSync } from "node:child_process";
import { platform } from "node:os";

export interface PortInfo {
  port: number;
  pid: number;
  protocol: "TCP" | "UDP";
  state: string;
  localAddress: string;
  processName: string;
}

/**
 * Get all listening ports on the system
 */
export function getListeningPorts(): PortInfo[] {
  const os = platform();
  if (os === "win32") {
    return getPortsWindows();
  }
  return getPortsUnix();
}

/**
 * Get info for a specific port
 */
export function getPortInfo(port: number): PortInfo[] {
  return getListeningPorts().filter((p) => p.port === port);
}

/**
 * Check if a port is in use
 */
export function isPortInUse(port: number): boolean {
  return getPortInfo(port).length > 0;
}

/**
 * Find the next free port starting from a given port
 */
export function findFreePort(startPort: number = 3000, endPort: number = 65535): number | null {
  const usedPorts = new Set(getListeningPorts().map((p) => p.port));
  for (let port = startPort; port <= endPort; port++) {
    if (!usedPorts.has(port)) {
      return port;
    }
  }
  return null;
}

/**
 * Scan a range of ports and return which are in use
 */
export function scanRange(startPort: number, endPort: number): PortInfo[] {
  const allPorts = getListeningPorts();
  return allPorts.filter((p) => p.port >= startPort && p.port <= endPort);
}

/**
 * Kill a process by PID
 */
export function killProcess(pid: number, force: boolean = false): boolean {
  try {
    const os = platform();
    if (os === "win32") {
      execSync(`taskkill ${force ? "/F" : ""} /PID ${pid}`, { stdio: "pipe" });
    } else {
      execSync(`kill ${force ? "-9" : "-15"} ${pid}`, { stdio: "pipe" });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Get process name by PID
 */
function getProcessName(pid: number): string {
  if (pid === 0) return "System";
  try {
    const os = platform();
    if (os === "win32") {
      const result = execSync(
        `powershell -Command "(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).ProcessName"`,
        { stdio: "pipe", encoding: "utf-8", timeout: 5000 }
      ).trim();
      return result || "unknown";
    } else {
      const result = execSync(`ps -p ${pid} -o comm= 2>/dev/null`, {
        stdio: "pipe",
        encoding: "utf-8",
        timeout: 5000,
      }).trim();
      return result || "unknown";
    }
  } catch {
    return "unknown";
  }
}

// Cache process names to avoid repeated lookups
const processNameCache = new Map<number, string>();

function getCachedProcessName(pid: number): string {
  if (processNameCache.has(pid)) {
    return processNameCache.get(pid)!;
  }
  const name = getProcessName(pid);
  processNameCache.set(pid, name);
  return name;
}

/**
 * Windows: Parse netstat -ano output
 *
 * Interesting: Windows netstat shows ALL connection states by default,
 * while Unix ss needs flags. Different philosophies — Windows shows everything,
 * Unix shows what you ask for.
 */
function getPortsWindows(): PortInfo[] {
  try {
    const output = execSync("netstat -ano -p TCP", {
      stdio: "pipe",
      encoding: "utf-8",
      timeout: 10000,
    });

    const ports: PortInfo[] = [];
    const lines = output.split("\n");

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("Active") || trimmed.startsWith("Proto")) {
        continue;
      }

      // TCP    0.0.0.0:3000    0.0.0.0:0    LISTENING    1234
      // TCP    127.0.0.1:8080  0.0.0.0:0    LISTENING    5678
      const parts = trimmed.split(/\s+/);
      if (parts.length < 5) continue;

      const [proto, localAddr, , state, pidStr] = parts;
      if (!proto || !localAddr || !state) continue;

      // Only care about LISTENING and ESTABLISHED
      if (state !== "LISTENING" && state !== "ESTABLISHED") continue;

      const lastColon = localAddr.lastIndexOf(":");
      if (lastColon === -1) continue;

      const port = parseInt(localAddr.substring(lastColon + 1), 10);
      const pid = parseInt(pidStr, 10);

      if (isNaN(port) || isNaN(pid)) continue;

      ports.push({
        port,
        pid,
        protocol: proto.toUpperCase() as "TCP" | "UDP",
        state,
        localAddress: localAddr.substring(0, lastColon),
        processName: getCachedProcessName(pid),
      });
    }

    // Also grab UDP
    try {
      const udpOutput = execSync("netstat -ano -p UDP", {
        stdio: "pipe",
        encoding: "utf-8",
        timeout: 10000,
      });

      for (const line of udpOutput.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("Active") || trimmed.startsWith("Proto")) continue;

        const parts = trimmed.split(/\s+/);
        if (parts.length < 4) continue;

        const [proto, localAddr] = parts;
        const pidStr = parts[parts.length - 1];

        if (!proto?.toUpperCase().startsWith("UDP")) continue;

        const lastColon = localAddr.lastIndexOf(":");
        if (lastColon === -1) continue;

        const port = parseInt(localAddr.substring(lastColon + 1), 10);
        const pid = parseInt(pidStr, 10);

        if (isNaN(port) || isNaN(pid)) continue;

        ports.push({
          port,
          pid,
          protocol: "UDP",
          state: "*",
          localAddress: localAddr.substring(0, lastColon),
          processName: getCachedProcessName(pid),
        });
      }
    } catch {
      // UDP scan failed — not critical
    }

    return deduplicatePorts(ports);
  } catch {
    return [];
  }
}

/**
 * Unix: Parse ss or lsof output
 */
function getPortsUnix(): PortInfo[] {
  try {
    // Try ss first (faster, more modern)
    const output = execSync("ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null", {
      stdio: "pipe",
      encoding: "utf-8",
      timeout: 10000,
    });

    const ports: PortInfo[] = [];
    const lines = output.split("\n");

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("State") || trimmed.startsWith("Proto")) continue;

      // ss format: LISTEN  0  128  0.0.0.0:8080  0.0.0.0:*  users:(("node",pid=1234,fd=18))
      const pidMatch = trimmed.match(/pid=(\d+)/);
      const addrMatch = trimmed.match(/\s([\d.*:[\]]+):(\d+)\s/);

      if (addrMatch && pidMatch) {
        const port = parseInt(addrMatch[2], 10);
        const pid = parseInt(pidMatch[1], 10);

        if (!isNaN(port) && !isNaN(pid)) {
          ports.push({
            port,
            pid,
            protocol: "TCP",
            state: "LISTEN",
            localAddress: addrMatch[1],
            processName: getCachedProcessName(pid),
          });
        }
      }
    }

    return deduplicatePorts(ports);
  } catch {
    return [];
  }
}

/**
 * Remove duplicate port entries (keep LISTENING over ESTABLISHED)
 */
function deduplicatePorts(ports: PortInfo[]): PortInfo[] {
  const seen = new Map<string, PortInfo>();
  for (const p of ports) {
    const key = `${p.protocol}:${p.port}:${p.pid}`;
    const existing = seen.get(key);
    if (!existing || (p.state === "LISTENING" && existing.state !== "LISTENING")) {
      seen.set(key, p);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.port - b.port);
}
