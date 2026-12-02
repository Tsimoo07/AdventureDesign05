import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { isCategory } from "../src/features/status/validate.ts";

assert.equal(
  isCategory({
    id: "1",
    label: "학생회관",
    items: [{ id: "1", label: "식당", value: 50, level: "normal" }],
  }),
  true,
);
for (const bad of [
  null,
  {},
  { id: "1", label: "식당", items: [null] },
  { id: "1", label: "식당", items: [{ id: "1", label: "식당", value: 101 }] },
  {
    id: "1",
    label: "식당",
    items: [{ id: "1", label: "식당", value: 40, level: "invalid" }],
  },
])
  assert.equal(isCategory(bad), false);
const manifest = JSON.parse(
  await readFile(new URL("../dist/manifest.webmanifest", import.meta.url)),
);
assert.equal(manifest.display, "standalone");
for (const icon of manifest.icons) {
  const bytes = await readFile(new URL(`../dist/${icon.src}`, import.meta.url));
  assert.equal(bytes.subarray(1, 4).toString(), "PNG");
  const [width, height] = icon.sizes.split("x").map(Number);
  assert.equal(bytes.readUInt32BE(16), width);
  assert.equal(bytes.readUInt32BE(20), height);
}
for (const file of [
  "sw.js",
  "fonts/SUIT-Variable.woff2",
  "images/student-center-floor.png",
])
  await access(new URL(`../dist/${file}`, import.meta.url));
const font = await readFile(
  new URL("../dist/fonts/SUIT-Variable.woff2", import.meta.url),
);
assert.equal(font.subarray(0, 4).toString(), "wOF2");
console.log(
  "PASS: invalid API data, PWA manifest, icon dimensions, bundled font and floor plan",
);

const { zoneLevel, zoneLabels, floorZones } =
  await import("../src/features/status/zones.ts");
for (const [value, expected] of [
  [0, "normal"],
  [49, "normal"],
  [50, "warning"],
  [79, "warning"],
  [80, "danger"],
  [100, "danger"],
])
  assert.equal(zoneLevel({ id: "0", label: "카페", value }), expected);
assert.equal(
  zoneLevel({ id: "0", label: "카페", value: 99, status: "ready" }),
  "ready",
);
assert.equal(
  zoneLevel({ id: "0", label: "카페", value: 99, level: "normal" }),
  "normal",
);
assert.equal(zoneLevel(undefined), "unknown");
const { displayLevel } = await import("../src/features/status/sensitivity.ts");
assert.equal(displayLevel(39, undefined, 50), "normal");
assert.equal(displayLevel(39, undefined, 100), "warning");
assert.equal(displayLevel(82, undefined, 0), "warning");
assert.equal(displayLevel(45, "warning", 51), "warning");
const { personalLabel, hallLabel } = await import("../src/features/exhibit/publicStatus.ts");
const vote = { label: "보통", votes: { 여유: 0, 보통: 4, 혼잡: 1 } };
assert.equal(personalLabel(vote, 50), "보통");
assert.equal(personalLabel(vote, 100), "혼잡");
const unanimous = { label: "보통", votes: { 여유: 0, 보통: 5, 혼잡: 0 } };
const snapshot = { zones: [{ hall: 1, delayed: false, latest: unanimous }] };
for (const [value, expected] of [[0, "여유"], [25, "여유"], [26, "보통"], [50, "보통"], [74, "보통"], [75, "혼잡"], [100, "혼잡"]]) {
  assert.equal(personalLabel(unanimous, value), expected);
  assert.equal(hallLabel(snapshot, "1", value), expected);
  assert.equal(snapshot.zones[0].latest.label, "보통");
}
assert.equal(personalLabel({ label: "보통" }, 100), "혼잡");
assert.equal(personalLabel({ label: "혼잡" }, 100), "혼잡");
assert.equal(personalLabel({ label: "여유" }, 0), "여유");
const { personalHall2Observation } = await import("../src/features/status/hall2.ts");
const sensor = { thresholds: { moderate: 500, busy: 1000 }, level: "warning",
  dining: { averageCount: 400, level: "normal" }, serving: { averageCount: 750, level: "warning" } };
assert.equal(personalHall2Observation(sensor, 50), sensor);
assert.equal(personalHall2Observation(sensor, 100).dining.level, "warning");
assert.equal(personalHall2Observation(sensor, 100).level, "danger");
assert.equal(personalHall2Observation(null, 100), null);
assert.equal(zoneLabels.warning, "보통");
assert.equal(new Set(floorZones.map((z) => z.id)).size, 10);
assert.equal(
  isCategory({
    id: "1",
    label: "학생회관",
    items: [
      { id: "a", zoneId: "0", label: "카페", value: 50 },
      { id: "b", zoneId: "0", label: "중복", value: 10 },
    ],
  }),
  false,
);
assert.equal(
  isCategory({
    id: "1",
    label: "학생회관",
    updatedAt: "not a date",
    items: [],
  }),
  false,
);
assert.equal(
  isCategory({
    id: "1",
    label: "학생회관",
    updatedAt: "2026-11-12T04:28:00Z",
    items: [{ id: "a", zoneId: "0", label: "카페", value: 0, status: "ready" }],
  }),
  true,
);
console.log(
  "PASS: zone color boundaries, ready/unknown states, stable region IDs, timestamps",
);

const { isLesson, formatTime, shareIdentifier } =
  await import("../src/features/timetable/model.ts");
assert.equal(formatTime(13.5), "13:30");
assert.equal(formatTime(22), "22:00");
assert.equal(
  isLesson({ id: "a", title: "수업", day: 0, start: 13.5, end: 15 }),
  true,
);
assert.equal(
  isLesson({ id: "a", title: "수업", day: 6, start: 22, end: 23.5 }),
  true,
);
for (const change of [
  { start: NaN },
  { end: 25 },
  { day: 7 },
  { start: 15, end: 14 },
  { title: "" },
])
  assert.equal(
    isLesson({ id: "a", title: "수업", day: 0, start: 9, end: 10, ...change }),
    false,
  );
assert.equal(
  shareIdentifier("https://everytime.kr/app/@abcdefghij1234"),
  "abcdefghij1234",
);
for (const url of [
  "http://everytime.kr/@abcdefghij1234",
  "https://everytime.kr.evil.test/@abcdefghij1234",
  "https://user@everytime.kr/@abcdefghij1234",
  "https://everytime.kr/login",
])
  assert.throws(() => shareIdentifier(url));
console.log(
  "PASS: half-hour/evening lessons, legacy model, share URL validation",
);

const { koreaTime } = await import("../src/features/timetable/model.ts");
assert.equal(koreaTime(new Date("2026-11-12T15:00:00Z")), 0);
assert.equal(koreaTime(new Date("2026-11-13T04:30:00Z")), 13.5);
assert.equal(koreaTime(new Date("2026-11-13T13:00:00Z")), 22);
console.log("PASS: Korean current-time midnight, half-hour, evening");

const { lessonConnections } =
  await import("../src/features/timetable/model.ts");
const connected = [
  { id: "m", title: "수학", day: 0, start: 10, end: 11 },
  { id: "t", title: "수학", day: 1, start: 10, end: 12 },
];
assert.deepEqual(lessonConnections(connected), [
  { id: "m:t", title: "수학", day: 1, start: 10, end: 11 },
]);
assert.equal(
  lessonConnections([connected[0], { ...connected[1], title: "영어" }]).length,
  0,
);
assert.equal(
  lessonConnections([connected[0], { ...connected[1], start: 11 }]).length,
  0,
);
assert.equal(
  lessonConnections([connected[0], { ...connected[1], day: 2 }]).length,
  0,
);
console.log(
  "PASS: adjacent same-subject joins, different subjects, non-overlap, day gaps",
);

const { spring, step, presets, clamp } =
  await import("../src/components/motion/spring.ts");
for (const [k, c] of Object.values(presets)) {
  const s = spring(0, k, c);
  s.t = 100;
  for (let i = 0; i < 240; i++) step(s, 1 / 240);
  s.t = -20;
  for (let i = 0; i < 2400; i++) step(s, 1 / 240);
  assert.ok(
    Number.isFinite(s.x) && Math.abs(s.x + 20) < 0.001,
    `spring ${k}/${c} settles after reversal`,
  );
}
assert.equal(clamp(-1, 0, 4), 0);
assert.equal(clamp(5, 0, 4), 4);
assert.deepEqual(presets.dockLead, [640, 38]);
assert.deepEqual(presets.dockTrail, [150, 16]);
assert.deepEqual(presets.expand, [240, 21]);
console.log(
  "PASS: source spring constants, reversal convergence, selection bounds",
);

const { evaluationTimetable } = await import('../src/features/timetable/demo.ts');
assert.equal(evaluationTimetable.lessons.length, 3);
assert.ok(evaluationTimetable.lessons.every(isLesson));
assert.ok(evaluationTimetable.lessons.some(l => l.start === 22));
const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
assert.equal(vercel.buildCommand, 'npm run build');
const spa = new RegExp(`^${vercel.rewrites[0].source}$`);
for (const route of ['/','/food','/category/1','/timetable','/menu']) assert.ok(spa.test(route));
for (const asset of ['/api/everytime','/assets/app.js','/fonts/SUIT.woff2','/sw.js']) assert.ok(!spa.test(asset));
console.log('PASS: evaluation fixtures and Vercel SPA routing');
const { nearestServices } = await import("../src/features/nearestServices.ts");
{
  const a = ["route-a-out", "1", "중앙역"], b = ["route-b-out", "2", "시청"], reverse = ["route-a-in", "1", "터미널"];
  const rows = nearestServices([{id:"far",distance:90},{id:"near",distance:10},{id:"opposite",distance:20},{id:"unknown",distance:25}],{near:[a],far:[a,b],opposite:[reverse]});
  if(JSON.stringify(rows.map(s=>[s.id,s.services.map(r=>r[0])]))!==JSON.stringify([["near",[a[0]]],["opposite",[reverse[0]]],["unknown",[]],["far",[b[0]]]])) throw Error("Nearest directed route grouping failed");
}

{
  const { exhibitStatus } = await import("../src/features/exhibit/publicStatus.ts");
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const storage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  let now = originalNow(), requests = 0;
  try {
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: () => "test-session" } });
    Date.now = () => now;
    const read = () => exhibitStatus(new AbortController().signal);
    globalThis.fetch = async () => new Response(null, { status: 503 });
    await assert.rejects(read, /전시 서버 연결 지연/);
    globalThis.fetch = async () => ++requests === 1 ? new Response(null, { status: 404 })
      : requests === 2 ? new Response("<html>", { headers: { "content-type": "text/html" } })
      : Response.json({ mode: "simulation", zones: [] });
    assert.equal(await read(), null);
    assert.equal(await read(), null);
    assert.equal(requests, 1);
    now += 15000;
    assert.equal(await read(), null);
    now += 15000;
    assert.equal((await read()).mode, "simulation");
    assert.equal(requests, 3);
    globalThis.fetch = async () => new Response(null, { status: 404 });
    await assert.rejects(read, /전시 서버 연결 지연/);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    if (storage) Object.defineProperty(globalThis, "sessionStorage", storage);
    else delete globalThis.sessionStorage;
  }
  console.log("PASS: exhibition endpoint recovers after 404 and HTML fallback");
}
