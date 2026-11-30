import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  readFileSync,
  existsSync,
  statSync,
  createReadStream,
  mkdirSync,
} from "node:fs";
import { dirname, resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import QRCode from "qrcode";
import { buildModel, classify, simulate, simulationConfig } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const minute = 60000;
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
const secretMatches = (a, b) =>
  typeof a === "string" &&
  !!b &&
  timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest(),
  );
async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) fail(413, "요청 크기 초과");
    chunks.push(chunk);
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks));
    if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
  } catch {}
  fail(400, "JSON 객체가 필요합니다");
}
// Each stream has its own SQLite samples, receiver windows and classifier settings.
export function createSplitExhibit(options) {
  const {dbPath, adminKey, panelKey, sensorKey} = options;
  if ([adminKey,panelKey,sensorKey].some(key => !key) || new Set([adminKey,panelKey,sensorKey]).size !== 3)
    throw Error("서로 다른 운영·시연·기기 키가 필요합니다");
  mkdirSync(dirname(resolve(dbPath)), {recursive:true});
  const meta = new DatabaseSync(dbPath + ".access");
  meta.exec("CREATE TABLE IF NOT EXISTS access(id INTEGER PRIMARY KEY, source TEXT, panelViews INTEGER, adminLogins INTEGER); INSERT OR IGNORE INTO access VALUES(1,'simulation',0,0)");
  let previousMode = "simulation";
  if (existsSync(dbPath)) {
    const old = new DatabaseSync(dbPath);
    try {
      if(old.prepare("SELECT name FROM sqlite_master WHERE name='settings'").get())
        previousMode = JSON.parse(old.prepare("SELECT data FROM settings WHERE id=1").get().data).mode;
    } finally {old.close();}
  }
  const sessions = new Map();
  const primary = createExhibit({...options, dbPath:previousMode === "simulation" ? dbPath : dbPath + ".simulation", role:"panel", meta, sessions});
  const devices = createExhibit({...options, dbPath:previousMode === "device" ? dbPath : dbPath + ".device", role:"admin", meta, sessions});
  const dispatch = primary.listeners("request")[0];
  primary.removeListener("request",dispatch);
  primary.on("request",(req,res)=>{
    const path = new URL(req.url,"http://localhost").pathname;
    const device = ["/api/exhibit/admin","/api/exhibit/admin-login","/api/exhibit/control","/api/exhibit/qr","/api/exhibit/measurements"].includes(path)
      || (path === "/api/exhibit/status" && meta.prepare("SELECT source FROM access").get().source === "device");
    if(device) devices.emit("request",req,res);
    else dispatch(req,res);
  });
  primary.on("close",()=>{devices.emit("close");meta.close();});
  return primary;
}
export function createExhibit({
  dbPath,
  adminKey,
  panelKey, role, meta, sessions = new Map(),
  sensorKey,
  publicUrl,
  now = Date.now,
  seed = 41,
  configPath = resolve(here, "receivers.json"),
  dist = resolve(here, "../dist"),
}) {
  if (!adminKey || !sensorKey || adminKey === sensorKey)
    throw Error("서로 다른 EXHIBIT_ADMIN_KEY, EXHIBIT_SENSOR_KEY가 필요합니다");
  const config = JSON.parse(readFileSync(configPath));
  for (const [id, r] of Object.entries(config)) {
    if (
      ![1, 2].includes(r.hall) ||
      !["serving", "dining"].includes(r.space) ||
      !Array.isArray(r.neighbors) ||
      !r.neighbors.length ||
      new Set(r.neighbors).size !== r.neighbors.length ||
      r.neighbors.some((n) => n === id || !Object.hasOwn(config, n))
    )
      throw Error("잘못된 수신점 설정: " + id);
  }
  if (
    Object.keys(config).length !== 4 ||
    new Set(Object.values(config).map((r) => r.hall + r.space)).size !== 4
  )
    throw Error("회관별 배식·식사 수신점 4개가 필요합니다");
  const models = buildModel(config, seed),
    ids = Object.keys(config);
  const simConfig = simulationConfig(config);
  for (const [id, r] of Object.entries(simConfig)) {
    if (r.space === "kiosk") models[id] = models[r.neighbors[0]];
  }
  const receiversFor = (s) => (s.mode === "simulation" ? simConfig : config);
  mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS samples(run INTEGER,t INTEGER,zone TEXT,raw TEXT,received INTEGER,result TEXT,PRIMARY KEY(run,t,zone));
    CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY,at INTEGER,msg TEXT);`);
  const get = () =>
    JSON.parse(db.prepare("SELECT data FROM settings WHERE id=1").get().data);
  const save = (s) =>
    db
      .prepare("INSERT OR REPLACE INTO settings VALUES(1,?)")
      .run(JSON.stringify(s));
  const signature = JSON.stringify([1, seed, config]);
  const initial = () => ({
    signature,
    flowVersion: 1,
    run: 1,
    mode: role === "admin" ? "device" : "simulation",
    running: false,
    k: 5,
    interval: 60,
    step: 0,
    anchor: Math.floor(now() / minute) * minute - minute,
    next: null,
    bias: {},
    offline: {},
    simSeed: 72031,
  });
  if (!db.prepare("SELECT id FROM settings").get()) save(initial());
  if (get().signature !== signature)
    throw Error("참조 설정이 변경됐습니다. 새 DB 경로를 지정하세요.");
  const previous = get();
  if (!previous.flowVersion) {
    if (previous.mode === "simulation") {
      save({...initial(), run: previous.run + 1, running: previous.running,
        next: previous.running ? now() : null, k: previous.k, interval: previous.interval});
    } else save({...previous, flowVersion: 1});
  }
  const simKey = randomBytes(32).toString("hex");
  function log(msg) {
    db.prepare("INSERT INTO logs(at,msg) VALUES(?,?)").run(now(), msg);
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const v = fn();
      db.exec("COMMIT");
      return v;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function receive(s, rows) {
    const touched = new Set();
    for (const row of rows) {
      if (
        !row ||
        !Object.hasOwn(receiversFor(s), row.receiverId) ||
        row.durationSec !== 60 ||
        !Number.isSafeInteger(row.windowStart) ||
        row.windowStart % minute !== 0 ||
        ![row.R, row.M, row.H].every(Number.isFinite) ||
        row.R <= 0 ||
        row.R > 10000 ||
        row.M < -127 ||
        row.M > 20 ||
        row.H < 0 ||
        row.H > 1
      )
        fail(422, "수신점·60초 구간·R/M/H 범위를 확인하세요");
      const { receiverId, windowStart, R, M, H } = row;
      if (
        s.mode === "device" &&
        (windowStart + minute > now() + 2000 ||
          windowStart + minute < now() - 5 * minute)
      )
        fail(422, "완료된 최근 5분의 UTC 분 경계만 수신합니다");
      const raw = JSON.stringify({
        receiverId,
        windowStart,
        durationSec: 60,
        R,
        M,
        H,
      });
      const old = db
        .prepare("SELECT raw FROM samples WHERE run=? AND t=? AND zone=?")
        .get(s.run, windowStart, receiverId);
      if (old) {
        if (old.raw !== raw) fail(409, "같은 구간에 다른 측정값이 있습니다");
        continue;
      }
      db.prepare("INSERT INTO samples VALUES(?,?,?,?,?,NULL)").run(
        s.run,
        windowStart,
        receiverId,
        raw,
        now(),
      );
      touched.add(windowStart);
    }
    for (const t of touched) {
      const batch = db
        .prepare("SELECT zone,raw,result FROM samples WHERE run=? AND t=?")
        .all(s.run, t);
      const raw = Object.fromEntries(
        batch.map((r) => [r.zone, JSON.parse(r.raw)]),
      );
      for (const row of batch) {
        if (row.result) continue;
        const peers = receiversFor(s)[row.zone].neighbors;
        if (!peers.every((n) => raw[n])) continue;
        const neighborH = peers.map((id) => ({ id, H: raw[id].H }));
        const meanH = neighborH.reduce((a, b) => a + b.H, 0) / peers.length;
        const { R, M, H } = raw[row.zone];
        const result = {
          ...classify(models[row.zone], [R, M, H, H - meanH], s.k),
          neighborH,
          meanH,
          at: now(),
          t,
        };
        db.prepare(
          "UPDATE samples SET result=? WHERE run=? AND t=? AND zone=?",
        ).run(JSON.stringify(result), s.run, t, row.zone);
      }
      log(
        "구간 " +
          new Date(t).toISOString() +
          " · 수신 " +
          batch.length +
          "/" +
          Object.keys(receiversFor(s)).length,
      );
    }
  }
  function snapshot(s, admin) {
    const receivers = receiversFor(s);
    const zones = Object.keys(receivers).map((id) => {
      const row = db
        .prepare(
          "SELECT t,result FROM samples WHERE run=? AND zone=? AND result IS NOT NULL ORDER BY t DESC LIMIT 1",
        )
        .get(s.run, id);
      const last = db
        .prepare(
          "SELECT t,received,raw FROM samples WHERE run=? AND zone=? ORDER BY t DESC LIMIT 1",
        )
        .get(s.run, id);
      const r = row && JSON.parse(row.result);
      const delayed =
        !r ||
        (last && last.t > row.t) ||
        (s.mode === "simulation"
          ? s.offline[id] ||
            row.t < s.anchor + (s.step - 1) * minute ||
            now() - r.at > Math.max(10, s.interval * 1.5) * 1000
          : now() - (row.t + minute) > 90000);
      return {
        id,
        hall: receivers[id].hall,
        space: receivers[id].space,
        delayed: !!delayed,
        connected:
          !!last &&
          now() - last.received <= Math.max(90, s.interval * 1.5) * 1000 &&
          !(s.mode === "simulation" && s.offline[id]),
        latest: r && { votes: r.votes, label: r.label, t: r.t, at: r.at },
        ...(admin && {
          result: r && {...r, nearest: r.nearest.map(n => ({...n, xy: models[id].project(n.z)}))},
          raw: last && JSON.parse(last.raw),
          history: db
            .prepare(
              "SELECT result FROM samples WHERE run=? AND zone=? AND result IS NOT NULL ORDER BY t DESC LIMIT 240",
            )
            .all(s.run, id)
            .reverse()
            .map((x) => {
              const v = JSON.parse(x.result);
              return { t: v.t, vector: v.vector };
            }),
          plot: models[id].plot,
          mean: models[id].mean,
          sd: models[id].sd,
        }),
      };
    });
    const base = {
      mode: s.mode,
      running: s.running,
      interval: s.interval,
      serverTime: now(),
      zones,
    };
    if (!admin) return base;
    for (const [key, at] of sessions)
      if (now() - at > 95000) sessions.delete(key);
    return {
      ...base,
      k: s.k,
      step: s.step,
      next:
        s.mode === "device"
          ? (Math.floor(now() / minute) + 1) * minute
          : s.next,
      referenceSize: ids.length * 1500,
      sessions: sessions.size,
      publicUrl,
      offline: s.offline,
      bias: s.bias,
      ...db
        .prepare(
          "SELECT count(*) AS received,count(result) AS classified,max(received) AS lastReceived FROM samples WHERE run=?",
        )
        .get(s.run),
      logs: db
        .prepare("SELECT at,msg FROM logs ORDER BY id DESC LIMIT 25")
        .all(),
    };
  }
  let busy = false;
  async function tick() {
    const s = get();
    if (s.mode !== "simulation") fail(409, "실측 모드입니다");
    if (busy) fail(409, "수신 처리 중");
    busy = true;
    try {
      const samples = simulate(
        simConfig,
        s.step,
        s.simSeed,
        s.bias,
        s.offline,
        s.anchor + s.step * minute,
      );
      const res = await fetch(
        "http://127.0.0.1:" +
          server.address().port +
          (role === "panel" ? "/api/exhibit/simulation-ingest" : "/api/exhibit/measurements"),
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + simKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({ run: s.run, step: s.step, samples }),
        },
      );
      if (!res.ok) fail(res.status, "시뮬레이션 수신 실패");
    } finally {
      busy = false;
    }
  }
  const server = http.createServer(async (req, res) => {
    let path = new URL(req.url, "http://localhost").pathname;
    const json = (obj, status = 200) => {
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(obj));
    };
    try {
      if (path.startsWith("/api/exhibit/")) {
        const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
        if(role === "panel" && path === "/api/exhibit/simulation-ingest"){
          if(!secretMatches(token,simKey)) fail(401,"시연 수신 인증 필요");
          path = "/api/exhibit/measurements";
        }
        if (path === "/api/exhibit/measurements" && req.method === "POST") {
          const sim = secretMatches(token, simKey);
          if (!sim && !secretMatches(token, sensorKey))
            fail(401, "수신 인증 필요");
          const data = await body(req);
          transaction(() => {
            const s = get();
            if ((s.mode === "simulation") !== sim)
              fail(409, "현재 모드와 발신원이 다릅니다");
            if (sim && (data.run !== s.run || data.step !== s.step))
              fail(409, "이전 시뮬레이션 요청");
            receive(s, sim ? data.samples : [data]);
            if (sim) {
              s.step++;
              s.next = s.running ? now() + s.interval * 1000 : null;
              save(s);
            }
          });
          return json({ accepted: true });
        }
        if (path === "/api/exhibit/status" && req.method === "GET") {
          const session = req.headers["x-exhibit-session"];
          if (
            typeof session === "string" &&
            /^[\w-]{12,64}$/.test(session) &&
            (sessions.size < 5000 || sessions.has(session))
          )
            sessions.set(session, now());
          return json(snapshot(get(), false));
        }
        const simulationAdmin = role === "panel" && ["/api/exhibit/admin-simulation","/api/exhibit/simulation-control"].includes(path);
        if (!secretMatches(token, role === "panel" && !simulationAdmin ? panelKey : adminKey)) fail(401,"인증 필요");
        if(role){
          const base = "/api/exhibit/" + role;
          if(path === base+"-login" && req.method === "POST"){
            meta.exec(role === "panel" ? "UPDATE access SET panelViews=panelViews+1" : "UPDATE access SET adminLogins=adminLogins+1");
            return json({ok:true});
          }
          if(role === "panel" && path === base && req.method === "GET")
            return json({...snapshot(get(),false),zones:snapshot(get(),true).zones,publicUrl});
          if((path === base || path === "/api/exhibit/admin-simulation") && req.method === "GET"){
            const stats = meta.prepare("SELECT source,panelViews,adminLogins FROM access").get();
            return json({...snapshot(get(),true),...stats});
          }
          if(role === "panel"){
            if(path === base+"-qr") path="/api/exhibit/qr";
            else if(simulationAdmin && path === "/api/exhibit/simulation-control") path="/api/exhibit/control";
            else fail(404,"경로 없음");
          }
        }
        if (path === "/api/exhibit/admin" && req.method === "GET")
          return json(snapshot(get(), true));
        if (path === "/api/exhibit/qr" && req.method === "GET") {
          const svg = await QRCode.toString(publicUrl, {
            type: "svg",
            margin: 4,
          });
          res.writeHead(200, {
            "content-type": "image/svg+xml",
            "cache-control": "no-store",
          });
          return res.end(svg);
        }
        if (path === "/api/exhibit/control" && req.method === "POST") {
          const { action, value, id } = await body(req);
          if(role === "admin" && action === "source"){
            if(!["device","simulation"].includes(value)) fail(422,"표시 대상 오류");
            meta.prepare("UPDATE access SET source=?").run(value);
            return json({ok:true});
          }
          if(role === "admin" && action !== "k") fail(403,"실측 설정만 변경할 수 있습니다");
          if(role === "panel" && !["k","interval","tick","reset","start","stop","bias","offline"].includes(action)) fail(403,"시연 설정만 변경할 수 있습니다");
          if (action === "tick") await tick();
          else {
            const s = get();
            if (busy) fail(409, "측정 처리 후 다시 시도하세요");
            if (action === "reset" || action === "mode") {
              if (
                action === "mode" &&
                !["simulation", "device"].includes(value)
              )
                fail(422, "모드 오류");
              save({
                ...initial(),
                run: s.run + 1,
                mode: action === "mode" ? value : s.mode,
                k: s.k,
                interval: s.interval,
              });
            } else {
              if (
                action === "k" &&
                Number.isInteger(value) &&
                value >= 1 &&
                value <= 31
              )
                s.k = value;
              else if (
                action === "interval" &&
                Number.isInteger(value) &&
                value >= 1 &&
                value <= 300
              )
                s.interval = value;
              else if (
                s.mode === "simulation" &&
                ["start", "stop"].includes(action)
              )
                s.running = action === "start";
              else if (
                s.mode === "simulation" &&
                Object.hasOwn(simConfig, id) &&
                action === "offline" &&
                typeof value === "boolean"
              )
                s.offline[id] = value;
              else if (
                s.mode === "simulation" &&
                Object.hasOwn(simConfig, id) &&
                action === "bias" &&
                Number.isFinite(value) &&
                Math.abs(value) <= 1
              )
                s.bias[id] = value;
              else fail(422, "지원하지 않는 제어값");
              s.next = s.running
                ? action === "start"
                  ? now()
                  : action === "interval"
                    ? now() + s.interval * 1000
                    : s.next
                : null;
              save(s);
            }
            log("관리자 · " + action);
          }
          return json({ ok: true });
        }
        fail(404, "경로 없음");
      }
      if (!["GET", "HEAD"].includes(req.method) || path.startsWith("/api/"))
        fail(404, "경로 없음");
      if (path === "/" || path === "/exhibit") {
        res.writeHead(302, {
          location: "/category/1",
          "cache-control": "no-store",
        });
        return res.end();
      }
      const file = extname(path)
        ? resolve(dist, "." + decodeURIComponent(path))
        : resolve(dist, "index.html");
      if (
        !file.startsWith(dist + sep) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      )
        fail(404, "빌드 파일 없음");
      const mime = {
        ".html": "text/html; charset=utf-8",
        ".js": "application/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".woff2": "font/woff2",
        ".webmanifest": "application/manifest+json",
        ".json": "application/json",
      };
      res.writeHead(200, {
        "content-type": mime[extname(file)] || "application/octet-stream",
      });
      if (req.method === "HEAD") return res.end();
      createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
    } catch (e) {
      if (e.status !== 401)
        log(path + " · " + (e.status ? e.message : "서버 오류"));
      json({ error: e.status ? e.message : "서버 오류" }, e.status || 500);
    }
  });
  const timer = setInterval(() => {
    const s = get();
    if (s.running && !busy && s.next <= now())
      tick().catch((e) => log(e.message));
  }, 500);
  timer.unref();
  server.on("close", () => {
    clearInterval(timer);
    db.close();
  });
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const port = Number(process.env.PORT || 4180);
  const publicUrl = new URL(
    "/category/1",
    process.env.EXHIBIT_PUBLIC_URL || "http://localhost:" + port,
  ).href;
  const server = createSplitExhibit({
    panelKey: process.env.EXHIBIT_PANEL_KEY,
    dbPath: process.env.EXHIBIT_DB || resolve(here, "data/exhibit.sqlite"),
    adminKey: process.env.EXHIBIT_ADMIN_KEY,
    sensorKey: process.env.EXHIBIT_SENSOR_KEY,
    publicUrl,
    seed: Number(process.env.EXHIBIT_SEED || 41),
    configPath: process.env.EXHIBIT_CONFIG,
  });
  server.listen(port, process.env.EXHIBIT_HOST || "0.0.0.0", () =>
    console.log("밥길 전시 서버", publicUrl),
  );
}
