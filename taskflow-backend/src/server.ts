import { networkInterfaces } from "node:os";

import { createApp } from "./app";
import { env } from "./config/env";

const app = createApp();

/**
 * Lists non-internal IPv4 addresses so developers can see the URL a physical
 * device on the same network should use. No address is assumed or hardcoded.
 * Interface names are included so virtual/Docker bridges are easy to tell apart
 * from the Wi-Fi/Ethernet interface the phone can reach.
 */
function lanIpv4Addresses(): Array<{ interfaceName: string; address: string }> {
  return Object.entries(networkInterfaces()).flatMap(
    ([interfaceName, interfaces]) =>
      (interfaces ?? [])
        .filter((iface) => iface.family === "IPv4" && !iface.internal)
        .map((iface) => ({ interfaceName, address: iface.address })),
  );
}

const server = app.listen(env.PORT, env.HOST, () => {
  const address = server.address();
  const boundAddress =
    typeof address === "object" && address
      ? `${address.address}:${address.port}`
      : `${env.HOST}:${env.PORT}`;

  console.log(
    `[taskflow-backend] listening on ${boundAddress} (${env.NODE_ENV})`,
  );

  if (env.HOST === "0.0.0.0" || env.HOST === "::") {
    const lanAddresses = lanIpv4Addresses();

    if (lanAddresses.length === 0) {
      console.warn(
        "[taskflow-backend] no non-internal IPv4 address found; a physical device cannot reach this API over the LAN",
      );
    }

    for (const lanAddress of lanAddresses) {
      console.log(
        `[taskflow-backend] LAN: http://${lanAddress.address}:${env.PORT} (${lanAddress.interfaceName})`,
      );
    }
  }
});

function shutdown(signal: NodeJS.Signals): void {
  console.log(`[taskflow-backend] received ${signal}, shutting down`);

  server.close((error) => {
    if (error) {
      console.error("[taskflow-backend] failed to close HTTP server", error);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
