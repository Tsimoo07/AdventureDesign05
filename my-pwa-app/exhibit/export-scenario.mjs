import { readFileSync } from "node:fs";
import { simulate, simulationConfig } from "./model.mjs";
const receivers = simulationConfig(
  JSON.parse(readFileSync(new URL("./receivers.json", import.meta.url))),
);
console.log("source,scenario,minute,receiverId,R,M,H,deltaH");
for (let step = 0; step < 240; step++) {
  const samples = simulate(receivers, step, 72031, {}, {}, step * 60000);
  const byId = new Map(samples.map((s) => [s.receiverId, s.H]));
  for (const s of samples) {
    const peers = receivers[s.receiverId].neighbors;
    const delta =
      s.H - peers.reduce((sum, id) => sum + byId.get(id), 0) / peers.length;
    console.log(
      [
        "synthetic",
        1 + Math.floor(step / 120),
        1 + (step % 120),
        s.receiverId,
        ...[s.R, s.M, s.H, delta].map((v) => v.toFixed(6)),
      ].join(","),
    );
  }
}
