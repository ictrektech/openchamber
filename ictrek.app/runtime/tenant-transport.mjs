import { readFile } from "node:fs/promises";
import { Agent } from "node:http";
import { createConnection } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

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
    let pending = true;
    const finish = error => {
      if (!pending) return;
      pending = false;
      socket.removeListener("error", finish);
      socket.removeListener("close", onClose);
      if (error) {
        socket.destroy();
        callback(error);
      } else {
        callback(null, socket);
      }
    };
    const onClose = () => finish(new Error("Tenant closed the connection before ownership was verified"));
    socket.once("error", finish);
    socket.once("close", onClose);
    socket.once("connect", async () => {
      try {
        const destination = procAddress(socket.remoteAddress, socket.remotePort);
        const source = procAddress(socket.localAddress, socket.localPort);
        // The TCP handshake can finish before accept() installs the peer
        // socket and its owner in /proc/net/tcp. Wait briefly before rejecting.
        for (const wait of [0, 10, 20, 40, 80, 160]) {
          if (wait) await delay(wait);
          if (!pending) return;
          if (socket.destroyed) return onClose();
          const table = await readFile("/proc/net/tcp", "utf8");
          if (!pending) return;
          if (socket.destroyed) return onClose();
          const owner = table.split("\n").some(line => {
            const [, local, remote, state, , , , uid, , inode] = line.trim().split(/\s+/);
            return local === destination && remote === source && state === "01" && Number(inode) > 0 && Number(uid) === this.uid;
          });
          if (owner) {
            finish();
            return;
          }
        }
        throw new Error("Tenant listener ownership did not match");
      } catch (error) {
        finish(error);
      }
    });
  }
}
