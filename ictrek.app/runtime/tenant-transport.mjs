import { readFile } from "node:fs/promises";
import { Agent } from "node:http";
import { createConnection } from "node:net";

function procAddress(address, port) {
  const ip = address.split(".").reverse().map(part => Number(part).toString(16).padStart(2, "0")).join("");
  return `${ip}:${port.toString(16).padStart(4, "0")}`.toUpperCase();
}

/** Check the accepted TCP socket before any browser request bytes are sent. */
export class TenantAgent extends Agent {
  constructor(uid) {
    super({ keepAlive: true, maxSockets: 64, maxFreeSockets: 8 });
    this.uid = uid;
  }

  createConnection(options, callback) {
    const socket = createConnection({ host: options.host, port: options.port, family: 4 });
    const abort = error => { socket.destroy(); callback(error); };
    socket.once("error", abort);
    socket.once("connect", async () => {
      try {
        const destination = procAddress(socket.remoteAddress, socket.remotePort);
        const source = procAddress(socket.localAddress, socket.localPort);
        const table = await readFile("/proc/net/tcp", "utf8");
        const owner = table.split("\n").some(line => {
          const [, local, remote, state, , , , uid] = line.trim().split(/\s+/);
          return local === destination && remote === source && state === "01" && Number(uid) === this.uid;
        });
        if (!owner || socket.destroyed) throw new Error("Tenant listener ownership did not match");
        socket.removeListener("error", abort);
        callback(null, socket);
      } catch (error) {
        if (!socket.destroyed) {
          socket.removeListener("error", abort);
          abort(error);
        }
      }
    });
  }
}
