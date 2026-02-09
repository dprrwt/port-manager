/**
 * Display Layer — Making port data beautiful
 *
 * netstat is powerful but ugly. The information is there — it just needs
 * a human-friendly presentation. Like Da Vinci's anatomical drawings:
 * the same body everyone could see, but rendered with clarity and beauty.
 */

import chalk from "chalk";
import Table from "cli-table3";
import type { PortInfo } from "./scanner.js";

// Well-known ports that developers care about
const KNOWN_PORTS: Record<number, string> = {
  80: "HTTP",
  443: "HTTPS",
  3000: "Dev Server",
  3001: "Dev Server",
  3333: "Dev Server",
  4000: "Dev Server",
  4200: "Angular",
  5000: "Flask/Vite",
  5173: "Vite",
  5174: "Vite",
  5432: "PostgreSQL",
  5500: "Live Server",
  6379: "Redis",
  8000: "Django/FastAPI",
  8080: "HTTP Alt",
  8443: "HTTPS Alt",
  8888: "Jupyter",
  9000: "PHP-FPM",
  9090: "Prometheus",
  9229: "Node Debug",
  18791: "OpenClaw",
  18800: "OpenClaw Browser",
  27017: "MongoDB",
  2960: "Mission Control",
};

// Process name to color category
function getProcessColor(name: string): (text: string) => string {
  const lower = name.toLowerCase();
  if (lower.includes("node") || lower.includes("deno") || lower.includes("bun")) {
    return chalk.green; // JS runtimes — green (your dev servers)
  }
  if (lower.includes("python") || lower.includes("flask") || lower.includes("django")) {
    return chalk.blue; // Python
  }
  if (lower.includes("java") || lower.includes("gradle") || lower.includes("maven")) {
    return chalk.yellow; // Java
  }
  if (lower.includes("docker") || lower.includes("containerd")) {
    return chalk.cyan; // Containers
  }
  if (lower.includes("postgres") || lower.includes("mysql") || lower.includes("mongo") || lower.includes("redis")) {
    return chalk.magenta; // Databases
  }
  if (lower === "system" || lower === "svchost" || lower.includes("system")) {
    return chalk.gray; // System processes
  }
  if (lower === "unknown") {
    return chalk.red; // Unknown — potential concern
  }
  return chalk.white; // Everything else
}

function getStateColor(state: string): string {
  switch (state) {
    case "LISTENING":
      return chalk.green(state);
    case "ESTABLISHED":
      return chalk.cyan(state);
    case "TIME_WAIT":
      return chalk.gray(state);
    case "CLOSE_WAIT":
      return chalk.yellow(state);
    default:
      return chalk.white(state);
  }
}

function getPortLabel(port: number): string {
  const label = KNOWN_PORTS[port];
  return label ? chalk.dim(` (${label})`) : "";
}

/**
 * Display a full port table
 */
export function displayPortTable(ports: PortInfo[], title?: string): void {
  if (ports.length === 0) {
    console.log(chalk.yellow("\n  No ports found.\n"));
    return;
  }

  if (title) {
    console.log(chalk.bold(`\n  ${title}`));
  }

  const table = new Table({
    head: [
      chalk.bold.white("Port"),
      chalk.bold.white("Proto"),
      chalk.bold.white("PID"),
      chalk.bold.white("Process"),
      chalk.bold.white("State"),
      chalk.bold.white("Address"),
    ],
    style: {
      head: [],
      border: ["gray"],
    },
    chars: {
      top: "─",
      "top-mid": "┬",
      "top-left": "┌",
      "top-right": "┐",
      bottom: "─",
      "bottom-mid": "┴",
      "bottom-left": "└",
      "bottom-right": "┘",
      left: "│",
      "left-mid": "├",
      mid: "─",
      "mid-mid": "┼",
      right: "│",
      "right-mid": "┤",
      middle: "│",
    },
  });

  for (const p of ports) {
    const colorFn = getProcessColor(p.processName);
    table.push([
      chalk.bold.white(String(p.port)) + getPortLabel(p.port),
      p.protocol === "UDP" ? chalk.yellow(p.protocol) : chalk.cyan(p.protocol),
      chalk.dim(String(p.pid)),
      colorFn(p.processName),
      getStateColor(p.state),
      chalk.dim(p.localAddress),
    ]);
  }

  console.log(table.toString());
  console.log(chalk.dim(`  ${ports.length} port${ports.length === 1 ? "" : "s"} found\n`));
}

/**
 * Display compact port info (for single port lookup)
 */
export function displayPortDetail(port: number, infos: PortInfo[]): void {
  if (infos.length === 0) {
    console.log(chalk.green(`\n  ✓ Port ${port} is free\n`));
    return;
  }

  console.log(chalk.bold(`\n  Port ${port}`) + getPortLabel(port));
  console.log();

  for (const info of infos) {
    const colorFn = getProcessColor(info.processName);
    console.log(`  ${chalk.dim("Process:")}  ${colorFn(info.processName)} ${chalk.dim(`(PID ${info.pid})`)}`);
    console.log(`  ${chalk.dim("Proto:")}    ${info.protocol}`);
    console.log(`  ${chalk.dim("State:")}    ${getStateColor(info.state)}`);
    console.log(`  ${chalk.dim("Address:")}  ${info.localAddress}:${port}`);
    if (infos.indexOf(info) < infos.length - 1) {
      console.log(chalk.dim("  ─────────────────────────"));
    }
  }
  console.log();
}

/**
 * Display scan range results
 */
export function displayScanRange(startPort: number, endPort: number, ports: PortInfo[]): void {
  const total = endPort - startPort + 1;
  const used = new Set(ports.map((p) => p.port)).size;
  const free = total - used;

  console.log(chalk.bold(`\n  Scanning ports ${startPort}-${endPort}`));
  console.log(
    `  ${chalk.red(String(used))} in use  ·  ${chalk.green(String(free))} free  ·  ${chalk.dim(String(total) + " total")}`
  );

  if (ports.length > 0) {
    displayPortTable(ports);
  } else {
    console.log(chalk.green(`\n  ✓ All ${total} ports are free\n`));
  }
}

/**
 * Display free port result
 */
export function displayFreePort(port: number | null, startPort: number): void {
  if (port === null) {
    console.log(chalk.red(`\n  ✗ No free ports found starting from ${startPort}\n`));
  } else {
    console.log(chalk.green(`\n  ✓ Next free port: ${chalk.bold.white(String(port))}\n`));
  }
}

/**
 * Display kill result
 */
export function displayKillResult(port: number, pid: number, processName: string, success: boolean): void {
  if (success) {
    console.log(
      chalk.green(`\n  ✓ Killed ${processName} (PID ${pid}) on port ${port}\n`)
    );
  } else {
    console.log(
      chalk.red(`\n  ✗ Failed to kill ${processName} (PID ${pid}) on port ${port}`)
    );
    console.log(chalk.dim("    Try running with --force or as administrator\n"));
  }
}

/**
 * Display legend
 */
export function displayLegend(): void {
  console.log(chalk.dim("  Legend:"));
  console.log(`    ${chalk.green("■")} JS Runtime  ${chalk.blue("■")} Python  ${chalk.yellow("■")} Java  ${chalk.cyan("■")} Container  ${chalk.magenta("■")} Database  ${chalk.gray("■")} System  ${chalk.red("■")} Unknown`);
  console.log();
}
