#!/usr/bin/env node

/**
 * ports — A beautiful port manager CLI
 *
 * Because `netstat -ano | findstr :3000` is a crime against developer experience.
 *
 * Usage:
 *   ports              List all listening ports
 *   ports <port>       Check what's on a specific port
 *   ports kill <port>  Kill whatever's on that port
 *   ports scan <range> Scan a port range (e.g. 3000-4000)
 *   ports free [start] Find next available port
 *
 * @author Deepankar Rawat <dprrwt@gmail.com>
 */

import { Command } from "commander";
import chalk from "chalk";
import {
  getListeningPorts,
  getPortInfo,
  killProcess,
  scanRange,
  findFreePort,
} from "./scanner.js";
import {
  displayPortTable,
  displayPortDetail,
  displayScanRange,
  displayFreePort,
  displayKillResult,
  displayLegend,
} from "./display.js";

const program = new Command();

program
  .name("ports")
  .description("Beautiful port manager — see, kill, scan, find")
  .version("1.0.0")
  .option("--json", "Output as JSON")
  .option("--no-legend", "Hide color legend");

// Default command: list all ports
program
  .command("list", { isDefault: true })
  .description("List all listening ports")
  .option("-a, --all", "Show all states (not just LISTENING)")
  .option("--tcp", "Show only TCP ports")
  .option("--udp", "Show only UDP ports")
  .option("--json", "Output as JSON")
  .action((opts) => {
    let ports = getListeningPorts();

    if (!opts.all) {
      ports = ports.filter(
        (p) => p.state === "LISTENING" || p.state === "LISTEN" || p.state === "*"
      );
    }

    if (opts.tcp) {
      ports = ports.filter((p) => p.protocol === "TCP");
    }

    if (opts.udp) {
      ports = ports.filter((p) => p.protocol === "UDP");
    }

    if (opts.json || program.opts().json) {
      console.log(JSON.stringify(ports, null, 2));
      return;
    }

    console.log(chalk.bold.cyan("\n  ⚡ ports") + chalk.dim(" — what's running on your machine\n"));
    displayPortTable(ports, "Listening Ports");
    displayLegend();
  });

// Check specific port
program
  .command("check <port>")
  .description("Check what's using a specific port")
  .option("--json", "Output as JSON")
  .action((portStr, opts) => {
    const port = parseInt(portStr, 10);
    if (isNaN(port) || port < 1 || port > 65535) {
      console.error(chalk.red(`\n  ✗ Invalid port: ${portStr} (must be 1-65535)\n`));
      process.exit(1);
    }

    const infos = getPortInfo(port);

    if (opts.json || program.opts().json) {
      console.log(JSON.stringify(infos, null, 2));
      return;
    }

    displayPortDetail(port, infos);
  });

// Kill process on port
program
  .command("kill <port>")
  .description("Kill the process using a port")
  .option("-f, --force", "Force kill (SIGKILL / taskkill /F)")
  .option("-y, --yes", "Skip confirmation")
  .option("--json", "Output as JSON")
  .action(async (portStr, opts) => {
    const port = parseInt(portStr, 10);
    if (isNaN(port) || port < 1 || port > 65535) {
      console.error(chalk.red(`\n  ✗ Invalid port: ${portStr}\n`));
      process.exit(1);
    }

    const infos = getPortInfo(port);
    if (infos.length === 0) {
      console.log(chalk.yellow(`\n  Nothing is running on port ${port}\n`));
      return;
    }

    // Safety check: warn about system processes
    const systemPorts = [18791, 18800]; // OpenClaw
    if (systemPorts.includes(port)) {
      console.log(
        chalk.red.bold(`\n  ⚠ Port ${port} is used by OpenClaw — killing it may break your agent system!`)
      );
      if (!opts.yes) {
        console.log(chalk.dim("  Use --yes to confirm\n"));
        return;
      }
    }

    for (const info of infos) {
      if (!opts.yes) {
        console.log(
          chalk.yellow(
            `\n  Kill ${chalk.bold(info.processName)} (PID ${info.pid}) on port ${port}?`
          )
        );
        console.log(chalk.dim("  Use --yes to skip confirmation\n"));
        return;
      }

      const success = killProcess(info.pid, opts.force);

      if (opts.json || program.opts().json) {
        console.log(JSON.stringify({ port, pid: info.pid, processName: info.processName, killed: success }));
      } else {
        displayKillResult(port, info.pid, info.processName, success);
      }
    }
  });

// Scan port range
program
  .command("scan <range>")
  .description("Scan a port range (e.g. 3000-4000)")
  .option("--json", "Output as JSON")
  .action((range, opts) => {
    const match = range.match(/^(\d+)-(\d+)$/);
    if (!match) {
      console.error(chalk.red(`\n  ✗ Invalid range: ${range} (use format: 3000-4000)\n`));
      process.exit(1);
    }

    const startPort = parseInt(match[1], 10);
    const endPort = parseInt(match[2], 10);

    if (startPort > endPort || startPort < 1 || endPort > 65535) {
      console.error(chalk.red(`\n  ✗ Invalid range: ${startPort}-${endPort}\n`));
      process.exit(1);
    }

    if (endPort - startPort > 10000) {
      console.log(chalk.yellow(`\n  Scanning ${endPort - startPort + 1} ports — this may take a moment...\n`));
    }

    const ports = scanRange(startPort, endPort);

    if (opts.json || program.opts().json) {
      console.log(JSON.stringify(ports, null, 2));
      return;
    }

    displayScanRange(startPort, endPort, ports);
  });

// Find free port
program
  .command("free [startPort]")
  .description("Find the next available port")
  .option("--json", "Output as JSON")
  .action((startStr, opts) => {
    const startPort = startStr ? parseInt(startStr, 10) : 3000;
    if (isNaN(startPort) || startPort < 1 || startPort > 65535) {
      console.error(chalk.red(`\n  ✗ Invalid start port: ${startStr}\n`));
      process.exit(1);
    }

    const freePort = findFreePort(startPort);

    if (opts.json || program.opts().json) {
      console.log(JSON.stringify({ freePort, startedFrom: startPort }));
      return;
    }

    displayFreePort(freePort, startPort);
  });

// Handle bare port number: `ports 3000` → `ports check 3000`
const args = process.argv.slice(2);
if (args.length > 0 && /^\d+$/.test(args[0])) {
  // Rewrite `ports 3000` → `ports check 3000`
  process.argv.splice(2, 0, "check");
}

program.parse();
