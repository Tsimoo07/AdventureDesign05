export const labels = ["여유", "보통", "혼잡"];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function random(seed) {
  let n = seed >>> 0;
  return () =>
    ((n = (Math.imul(1664525, n) + 1013904223) >>> 0) + 0.5) / 4294967296;
}
const noise = (rng) => rng() + rng() + rng() + rng() - 2;
function features(receiver, load, rng) {
  const serving = receiver.space !== "dining";
  const strength =
    load + (serving ? 0.035 : -0.02) + (receiver.hall === 2 ? -0.03 : 0);
  return [
    Math.max(0.02, 1.2 + load * (serving ? 14 : 11) + 0.9 * noise(rng)),
    clamp(-88 + 32 * strength + 3 * noise(rng), -115, -30),
    clamp(0.08 + 0.81 * strength + 0.08 * noise(rng), 0, 1),
  ];
}
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
function principalAxes(rows) {
  const covariance = Array.from({ length: 4 }, (_, i) =>
    Array.from(
      { length: 4 },
      (_, j) => rows.reduce((s, r) => s + r.z[i] * r.z[j], 0) / rows.length,
    ),
  );
  const axes = [];
  for (let k = 0; k < 2; k++) {
    let v = [1, 0.5, 0.25, 0.1];
    for (let iter = 0; iter < 80; iter++) {
      let w = covariance.map((row) => dot(row, v));
      for (const axis of axes) {
        const projection = dot(w, axis);
        w = w.map((x, i) => x - projection * axis[i]);
      }
      const norm = Math.hypot(...w) || 1;
      v = w.map((x) => x / norm);
    }
    axes.push(v);
  }
  return axes;
}
export function buildModel(config, seed = 41) {
  const rng = random(seed);
  return Object.fromEntries(
    Object.entries(config).map(([id, receiver]) => {
      const rows = [];
      for (const [c, label] of labels.entries())
        for (let i = 0; i < 500; i++) {
          const load = clamp(0.18 + c * 0.31 + 0.16 * noise(rng), 0, 1);
          const vector = features(receiver, load, rng);
          const neighborMean =
            receiver.neighbors.reduce(
              (sum, n) =>
                sum +
                features(
                  config[n],
                  clamp(0.15 + 0.68 * load + 0.18 * noise(rng), 0, 1),
                  rng,
                )[2],
              0,
            ) / receiver.neighbors.length;
          rows.push({
            id: id + "-" + c + "-" + i,
            label,
            vector: [...vector, vector[2] - neighborMean],
          });
        }
      const mean = rows[0].vector.map(
        (_, i) => rows.reduce((s, r) => s + r.vector[i], 0) / rows.length,
      );
      const sd = mean.map(
        (m, i) =>
          Math.sqrt(
            rows.reduce((s, r) => s + (r.vector[i] - m) ** 2, 0) / rows.length,
          ) || 1,
      );
      const normalize = (v) => v.map((x, i) => (x - mean[i]) / sd[i]);
      for (const r of rows) r.z = normalize(r.vector);
      const axes = principalAxes(rows);
      const project = (z) => axes.map((axis) => dot(axis, z));
      const plot = rows
        .filter((_, i) => i % 15 === 0)
        .map((r) => ({ xy: project(r.z), label: r.label }));
      return [id, { rows, mean, sd, normalize, project, plot }];
    }),
  );
}
export function classify(model, vector, k) {
  const start = performance.now();
  const z = model.normalize(vector);
  const nearest = model.rows
    .map((row) => ({
      row,
      distance: Math.hypot(...row.z.map((x, i) => x - z[i])),
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, k)
    .map(({ row, distance }) => ({ ...row, distance }));
  const votes = Object.fromEntries(
    labels.map((label) => [
      label,
      nearest.filter((r) => r.label === label).length,
    ]),
  );
  // On equal votes the nearest of the tied classes wins.
  const max = Math.max(...Object.values(votes));
  return {
    vector,
    z,
    k,
    label: nearest.find((r) => votes[r.label] === max).label,
    votes,
    ratios: Object.fromEntries(labels.map((l) => [l, votes[l] / k])),
    nearest,
    xy: model.project(z),
    ms: performance.now() - start,
  };
}
// Walk-in -> order -> collect meal -> seated -> exit. These are synthetic
// flow units used only to drive BLE features, never observed people counts.
export function flowProfiles(seed) {
  const rng = random(seed);
  const frames = [];
  for (let session = 0; session < 2; session++) {
    const halls = [1, 2].map(() => ({ kiosk: 0, serving: 0, dining: 0 }));
    for (let t = 0; t < 120; t++) {
      const frame = {};
      for (const [i, state] of halls.entries()) {
        const wave = (peak, width) =>
          Math.exp(-0.5 * ((t - peak) / width) ** 2);
        const offset = i * 9;
        const arrivals =
          (0.12 +
            (session === 0 ? 8 : 5.8) * wave(12 + offset, 7 + i * 2) +
            (session === 0 ? 2.7 : 5.1) * wave(39 + offset, 9)) *
          (1 + 0.08 * noise(rng));
        const orders = Math.min(5.3 + i * 0.3, state.kiosk / 4);
        const meals = Math.min(4.4 + i * 0.35, state.serving / (5 + i));
        const departures = state.dining / (22 + i * 4);
        state.kiosk += arrivals - orders;
        state.serving += orders - meals;
        state.dining += meals - departures;
        frame[i + 1] = {
          kiosk: state.kiosk / 39,
          serving: state.serving / 31,
          dining: state.dining / 87,
        };
      }
      frames.push(frame);
    }
  }
  return frames;
}

export function simulationConfig(config) {
  const expanded = { ...config };
  for (const [id, receiver] of Object.entries(config)) {
    if (receiver.space !== "serving") continue;
    const key = "sim-kiosk-" + receiver.hall;
    if (Object.hasOwn(config, key))
      throw Error("예약된 모의 수신점 ID: " + key);
    expanded[key] = { hall: receiver.hall, space: "kiosk", neighbors: [id] };
  }
  return expanded;
}

const profileCache = new Map();
export function simulate(config, step, seed, bias, offline, windowStart) {
  if (!profileCache.has(seed)) profileCache.set(seed, flowProfiles(seed));
  const index = step % 240;
  const frame = profileCache.get(seed)[index];
  return Object.entries(config).flatMap(([receiverId, receiver], i) => {
    if (offline[receiverId]) return [];
    const rng = random((seed + index * 431 + i * 701) ^ 0xb321ac);
    const load = clamp(
      0.04 + frame[receiver.hall][receiver.space] + (bias[receiverId] || 0),
      0,
      1,
    );
    const [R, M, H] = features(receiver, load, rng);
    return [{ receiverId, windowStart, durationSec: 60, R, M, H }];
  });
}
