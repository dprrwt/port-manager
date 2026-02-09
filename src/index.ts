/**
 * @dprrwt/ports — Programmatic API
 *
 * Use the CLI for interactive use, or import these functions
 * for programmatic port management in your Node.js scripts.
 */

export {
  getListeningPorts,
  getPortInfo,
  isPortInUse,
  findFreePort,
  scanRange,
  killProcess,
  type PortInfo,
} from "./scanner.js";
