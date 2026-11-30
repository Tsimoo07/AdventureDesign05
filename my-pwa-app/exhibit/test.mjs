import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createExhibit } from "./server.mjs";
import {
  buildModel,
  classify,
  simulate,
  flowProfiles,
  simulationConfig,
} from "./model.mjs";

const config = JSON.parse(
  readFileSync(new URL("./receivers.json", import.meta.url)),
);
const ids = Object.keys(config);
test("seeded, balanced reference classes; scaled 4-D distance and votes", () => {
  const a = buildModel(config, 2),
    b = buildModel(config, 2);
  assert.equal(Object.values(a).flatMap((m) => m.rows).length, 6000);
  for (const model of Object.values(a)) {
    for (const l of ["여유", "보통", "혼잡"])
      assert.equal(model.rows.filter((r) => r.label === l).length, 500);
    assert.ok(model.sd.every((n) => n > 0));
  }
  const m = a[ids[0]],
    v = m.rows[700].vector;
  assert.deepEqual(v, b[ids[0]].rows[700].vector);
  const r = classify(m, v, 5);
  assert.equal(r.nearest[0].distance, 0);
  assert.equal(r.nearest[0].id, m.rows[700].id);
  assert.deepEqual(
    r.z,
    v.map((x, i) => (x - m.mean[i]) / m.sd[i]),
  );
  assert.equal(
    Object.values(r.votes).reduce((s, v) => s + v),
    5,
  );
  assert.ok(
    Math.abs(Object.values(r.ratios).reduce((s, v) => s + v) - 1) < 1e-10,
  );
  for (const n of r.nearest)
    assert.equal(n.distance, Math.hypot(...n.z.map((x, i) => x - r.z[i])));
  assert.equal(simulate(simulationConfig(config), 0, 9, {}, {}, 0).length, 6);
});
test("240 HTTP frames, controls, QR, device ingest, outage and restart", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "bapgil-exhibit-"));
  const clock = Date.UTC(2026, 10, 30, 4);
  const opts = {
    dbPath: join(dir, "demo.sqlite"),
    adminKey: "admin-test",
    sensorKey: "sensor-test",
    publicUrl: "https://example.org/category/1",
    now: () => clock,
  };
  let server, base;
  async function launch() {
    server = createExhibit(opts);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port + "/api/exhibit/";
  }
  const close = async () => {
    if (server?.listening) {
      const done = once(server, "close");
      server.close();
      await done;
    }
  };
  t.after(async () => {
    await close();
    rmSync(dir, { recursive: true, force: true });
  });
  async function request(path, token, data) {
    return fetch(base + path, {
      method: data ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        "x-exhibit-session": "test-visitor-0001",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  }
  const admin = async () => (await request("admin", opts.adminKey)).json();
  async function control(action, value, id) {
    const r = await request("control", opts.adminKey, { action, value, id });
    assert.equal(r.status, 200, await r.text());
  }
  const send = (row) => request("measurements", opts.sensorKey, row);
  await launch();
  assert.equal(
    (await request("control", "bad", { action: "tick" })).status,
    401,
  );
  assert.equal((await request("admin", opts.sensorKey)).status, 401);
  assert.match(await (await request("qr", opts.adminKey)).text(), /<svg/);
  for (let i = 0; i < 240; i++) await control("tick");
  let state = await admin();
  assert.equal(state.received, 1440);
  assert.equal(state.classified, 1440);
  assert.equal(state.step, 240);
  assert.equal(state.zones.length, 6);
  assert.equal(state.referenceSize, 6000);
  assert.ok(state.zones.every((z) => z.history.length === 240));
  const pub = await (await request("status", "")).json();
  for (const zone of pub.zones) {
    const detail = state.zones.find((z) => z.id === zone.id);
    assert.deepEqual(zone.latest, detail.latest);
    assert.equal(zone.result, undefined);
    assert.equal(detail.result.vector[3], detail.raw.H - detail.result.meanH);
    assert.ok(detail.history[45].vector[0] > detail.history[0].vector[0]);
  }
  assert.equal((await admin()).sessions, 1);
  await control("k", 9);
  await control("bias", 1, ids[0]);
  await control("tick");
  state = await admin();
  assert.equal(state.zones[0].result.k, 9);
  assert.equal(state.zones[0].result.label, "혼잡");
  await control("offline", true, ids[0]);
  await control("tick");
  state = await admin();
  assert.equal(state.zones[1].delayed, true);
  assert.equal(state.zones[2].delayed, false);
  await control("offline", false, ids[0]);
  await control("tick");
  assert.equal((await admin()).zones[1].delayed, false);
  await control("interval", 1);
  await control("start");
  await new Promise((r) => setTimeout(r, 650));
  await control("stop");
  const before = await admin();
  assert.ok(before.step >= 124);
  await close();
  await launch();
  assert.deepEqual((await admin()).zones, before.zones);
  await control("mode", "device");
  assert.equal((await admin()).zones.length, 4);
  const t0 = clock - 60000;
  const row = {
    receiverId: ids[0],
    durationSec: 60,
    windowStart: t0,
    R: 6,
    M: -70,
    H: 0.75,
  };
  assert.equal((await send({ ...row, H: 2 })).status, 422);
  assert.equal((await send({ ...row, windowStart: t0 + 1 })).status, 422);
  assert.equal((await send(row)).status, 200);
  assert.equal((await send(row)).status, 200);
  assert.equal((await send({ ...row, R: 8 })).status, 409);
  assert.equal((await admin()).classified, 0);
  assert.equal(
    (await send({ ...row, receiverId: ids[1], windowStart: t0 - 60000 }))
      .status,
    200,
  );
  assert.equal((await admin()).classified, 0);
  assert.equal(
    (await send({ ...row, receiverId: ids[1], H: 0.25 })).status,
    200,
  );
  state = await admin();
  assert.equal(state.received, 3);
  assert.equal(state.classified, 2);
  assert.equal(state.zones[0].result.vector[3], 0.5);
  assert.equal(state.zones[1].result.vector[3], -0.5);
  const viewers = await Promise.all(
    Array.from({ length: 20 }, () =>
      request("status", "").then((r) => r.json()),
    ),
  );
  assert.ok(viewers.every((v) => v.zones[0].latest.t === t0));
  await control("reset");
  assert.equal((await admin()).received, 0);
});

test("synthetic lunch flow peaks move from ordering to serving to seats", () => {
  const frames = flowProfiles(72031);
  for (const session of [0, 1]) {
    const peaks = [];
    for (const hall of [1, 2]) {
      const p = ["kiosk", "serving", "dining"].map((space) => {
        const loads = frames
          .slice(session * 120, (session + 1) * 120)
          .map((f) => f[hall][space]);
        return loads.indexOf(Math.max(...loads));
      });
      assert.ok(p[0] < p[1] && p[1] < p[2]);
      peaks.push(p);
    }
    assert.ok(peaks[1][0] > peaks[0][0]);
  }
});

test("separate panel, device and visitor permissions and counters", async () => {
  const {createSplitExhibit} = await import("./server.mjs");
  const dir = mkdtempSync(join(tmpdir(),"roles-"));
  const server = createSplitExhibit({dbPath:join(dir,"db"),adminKey:"admin",panelKey:"panel",sensorKey:"sensor",publicUrl:"https://example.com/category/1"});
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  const request = (path,key,payload) => fetch("http://127.0.0.1:"+server.address().port+"/api/exhibit/"+path,{
    method:payload ? "POST":"GET",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify(payload)
  });
  try {
    assert.equal((await request("admin-login","panel",{})).status,401);
    for(const role of ["panel","admin"]) assert.equal((await request(role+"-login",role,{})).status,200);
    assert.equal((await request("panel-control","panel",{action:"tick"})).status,404);
    assert.equal((await request("control","panel",{action:"source",value:"device"})).status,401);
    assert.equal((await request("simulation-control","admin",{action:"tick"})).status,200);
    assert.equal((await request("simulation-control","panel",{action:"reset"})).status,401);
    assert.equal((await request("admin-simulation","panel")).status,401);
    assert.equal((await request("admin-simulation","admin").then(r=>r.json())).classified,6);
    const serving=(await request("panel","panel").then(r=>r.json())).zones.find(z=>z.id==="1-serving");
    assert.equal(serving.raw.receiverId,"1-serving");
    assert.equal(serving.result.nearest.length,5);
    assert.equal(serving.history.length,1);
    const status=()=>request("status","").then(r=>r.json());
    assert.equal((await status()).zones.length,6);
    const windowStart=Math.floor(Date.now()/60000)*60000-60000;
    for(const receiverId of ids) assert.equal((await request("measurements","sensor",{receiverId,windowStart,durationSec:60,R:2,M:-80,H:0.3})).status,200);
    for(const source of ["device","simulation"]){
      assert.equal((await request("control","admin",{action:"source",value:source})).status,200);
      const s=await status();assert.equal(s.mode,source);assert.ok(s.zones.every(z=>z.latest));
    }
    assert.equal((await request("simulation-control","admin",{action:"reset"})).status,200);
    for(let n=0;n<2;n++){
      const s=await request("admin","admin").then(r=>r.json());
      assert.equal(s.classified,4);assert.equal(s.adminLogins,1);assert.equal(s.panelViews,1);
    }
  } finally {await new Promise(done=>server.close(done));rmSync(dir,{recursive:true,force:true});}
});
