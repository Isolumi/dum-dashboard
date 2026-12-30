import { createConnection } from "node:net";
import type { z } from "zod";
import type { command } from "./contract";

export function bridge(
  data: { action: "status" } | { action: "history"; minutes: number } | z.infer<typeof command>,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = createConnection("/run/dumq-pc/bridge.sock");
    socket.setTimeout(12500, () => socket.destroy(new Error("PC timeout")));
    socket.on("error", () => reject(new Error("PC unavailable")));
    socket.once("connect", () => socket.write(JSON.stringify(data) + "\n"));
    let message = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      message += chunk;
      if (message.length > (data.action === "history" ? 65536 : 32768))
        socket.destroy(new Error("Invalid PC response"));
    });
    socket.once("end", () => {
      try {
        resolve(JSON.parse(message));
      } catch {
        reject(new Error("Invalid PC response"));
      }
    });
  });
}
