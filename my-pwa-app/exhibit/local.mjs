// Loopback-only rehearsal. Production supplies its keys through the environment.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createSplitExhibit } from "./server.mjs";

const file = (name) =>
  fileURLToPath(new URL("./data/" + name, import.meta.url));
mkdirSync(file("."), { recursive: true, mode: 0o700 });
function localKey(name) {
  const path = file(name + ".key");
  if (!existsSync(path))
    writeFileSync(path, randomBytes(32).toString("hex") + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  return readFileSync(path, "utf8").trim();
}
const port = Number(process.env.PORT || 4180);
const base = "http://127.0.0.1:" + port;
createSplitExhibit({
  dbPath: file("rehearsal.sqlite"),
  panelKey: localKey("local-panel"),
  adminKey: localKey("local-admin"),
  sensorKey: localKey("local-sensor"),
  publicUrl: base + "/category/1",
}).listen(port, "127.0.0.1", () => {
  console.log(
    "관람객",
    base + "/category/1",
    "\n관제",
    base + "/admin",
    "\n로컬 관리자 키 파일",
    file("local-admin.key"),
  );
});
