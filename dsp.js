const SR = 44100,
  tau = 2 * Math.PI,
  models = ["Membrane", "String", "Plate", "Glass"];
const wasm = new WebAssembly.Instance(
  new WebAssembly.Module(
    Uint8Array.from(
      atob(
        "AGFzbQEAAAABCAFgBH98fHwAAwIBAAUDAQAgBxECBm1lbW9yeQIABG1vZGUAAApIAUYCAX8DfANAIAQqAgC7IAEgBaIgAiAGoqGgIQcgBSEGIAchBSAEIAQqAoCAQCADIAWitpI4AoCAQCAEQQRqIgQgAEkNAAsL",
      ),
      (x) => x.charCodeAt(0),
    ),
  ),
).exports;
const input = new Float32Array(wasm.memory.buffer, 0, 262144),
  result = new Float32Array(wasm.memory.buffer, 1048576);
function random(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function normalize(a) {
  let peak = 0;
  for (let x of a) peak = Math.max(peak, Math.abs(x));
  if (peak > 1e-7) for (let i = 0; i < a.length; i++) a[i] /= peak;
  return a;
}
function example(n) {
  const r = random(n + 91),
    f = [523, 310, 394][n],
    a = new Float32Array(SR * [1.6, 0.75, 2.25][n]);
  for (let i = 0; i < a.length; i++) {
    let t = i / SR;
    a[i] = (r() - 0.5) * Math.exp(-t * 130);
    [1, 1.52, 2.11, 2.83, 4.02, 6.21].forEach(
      (m, k) =>
        (a[i] +=
          (Math.sin(t * tau * f * (m + n * k * 0.087)) *
            Math.exp(-t * ([4, 16, 2.8][n] + k * 1.2))) /
          (1 + k * 0.45)),
    );
  }
  return normalize(a);
}
let source, profile, accents;
function analyse(a) {
  source = normalize(a);
  profile = [];
  accents = [];
  // Collect distinct attacks for the band to echo in the next four bars.
  let floor = 0;
  for (let i = 0; i < a.length; i += 441) {
    let sum = 0;
    for (let j = i; j < Math.min(i + 441, a.length); j++) sum += a[j] * a[j];
    const energy = Math.sqrt(sum / 441);
    if (
      energy > 0.028 &&
      energy > floor * 2.6 &&
      (!accents.length || i / SR - accents.at(-1) > 0.105)
    )
      accents.push(i / SR);
    floor = Math.max(energy, floor * 0.85);
  }
  // Measure the relative energy in logarithmically spaced bands.
  for (let f = 90; f < 11000; f *= 1.25) {
    let re = 0,
      im = 0,
      power = 0;
    for (let i = 0; i < Math.min(SR, a.length); i++) {
      re += a[i] * Math.cos((tau * f * i) / SR);
      im += a[i] * Math.sin((tau * f * i) / SR);
      if (i % 256 === 255) {
        power += re * re + im * im;
        im = re = 0;
      }
    }
    profile.push(Math.sqrt(power));
  }
  normalize(profile);
  fingerprint(source);
  listenToSource(source);
}
const STEPS = 128;
let fundamental = 0,
  hitAt = 0,
  signature = 0;
function fingerprint(a) {
  // A Hann-windowed analysis with interpolated spectral peaks. Measure a partial, not an assumed instrument root.
  const N = 8192,
    re = new Float64Array(N),
    im = new Float64Array(N);
  let peak = 0;
  hitAt = 0;
  for (let i = 0; i < a.length; i++)
    if (Math.abs(a[i]) > peak) {
      peak = Math.abs(a[i]);
      hitAt = i;
    }
  hitAt = Math.max(0, hitAt - 350);
  for (let i = 0; i < N; i++)
    re[i] = (a[i + hitAt] || 0) * (0.5 - 0.5 * Math.cos((tau * i) / N));
  for (let i = 1, j = 0; i < N; i++) {
    let k = N >> 1;
    while (j & k) {
      j ^= k;
      k >>= 1;
    }
    j ^= k;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let m = 2; m <= N; m *= 2)
    for (let k = 0; k < m / 2; k++) {
      const c = Math.cos((tau * k) / m),
        s = -Math.sin((tau * k) / m);
      for (let j = k; j < N; j += m) {
        let l = j + m / 2,
          x = re[l] * c - im[l] * s,
          y = im[l] * c + re[l] * s;
        re[l] = re[j] - x;
        im[l] = im[j] - y;
        re[j] += x;
        im[j] += y;
      }
    }
  const power = re.map((x, i) => Math.hypot(x, im[i]));
  let bin = 14;
  for (let i = 15; i < 900; i++) if (power[i] > power[bin]) bin = i;
  const [l, c, r] = power.slice(bin - 1, bin + 2);
  fundamental =
    c > 0.02 ? ((bin + (0.5 * (l - r)) / (l - 2 * c + r || 1)) * SR) / N : 0;
  signature = Math.round(
    fundamental + profile.reduce((n, v, i) => n + v * i, 0),
  );
}
const scores = [
  // Low frequencies are written separately so inversions can glide over a stable pedal.
  [
    [0, [-9, -5, -2, 2, 7]],
    [-4, [-5, 0, 3, 8, 10]],
    [5, [-4, 0, 3, 5, 7]],
    [-2, [-5, -2, 0, 2, 5]],
    [0, [-9, -5, -2, 2, 7]],
    [-4, [-5, 0, 3, 8, 10]],
    [5, [-4, 0, 3, 5, 7]],
    [-5, [-5, -1, 2, 5, 8]],
  ],
  [
    [0, [-9, -5, -2, 2]],
    [3, [-9, -5, -2, 0]],
    [-4, [-5, 0, 3, 10]],
    [-5, [-5, -1, 2, 5]],
    [0, [-9, -5, -2, 2]],
    [7, [-5, -2, 2, 5]],
    [5, [-4, 0, 3, 7]],
    [-2, [-5, -2, 2, 5]],
  ],
  [
    [0, [-5, -2, 3, 5]],
    [0, [-5, -2, 3, 5]],
    [-4, [-5, 0, 3, 10]],
    [-4, [-5, 0, 3, 10]],
    [5, [-4, 0, 3, 7]],
    [5, [-4, 0, 3, 7]],
    [-2, [-2, 2, 5, 7]],
    [-5, [-5, -1, 2, 5]],
  ],
];
const motifs = [
  [
    "3:12:2 6:15:1 7:14:2 11:7:3",
    "2:10:1 3:12:5 14:7:1",
    "3:12:2 6:15:1 7:14:2 11:10:3",
    "1:7:3 6:5:2",
    "3:12:2 6:15:1 7:14:2 11:19:3",
    "2:17:1 3:15:4 11:12:2",
    "3:10:2 6:12:1 7:14:2 11:10:3",
    "1:8:3 6:7:2 10:11:3",
  ],
  [
    "0:7:3 5:10:1 7:12:3 13:3:1",
    "2:5:3 10:7:2",
    "0:7:3 5:10:1 7:12:3 13:15:1",
    "2:14:3 10:11:2",
    "0:7:3 5:10:1 7:12:3 13:3:1",
    "2:5:3 10:7:2 13:12:2",
    "2:10:2 5:14:3 10:12:1",
    "3:7:3 10:5:1 13:2:2",
  ],
  [
    "0:19:6 11:14:3",
    "3:15:7",
    "6:12:5 13:7:2",
    "",
    "0:19:6 11:14:3",
    "3:17:7",
    "6:15:5 13:14:2",
    "4:11:6",
  ],
];
// Estimate contour from successive 55 ms windows. Prefer the first strong
// autocorrelation maximum so an octave below the note doesn't win on ties.
let contour = [],
  gesture = [],
  captureColor = 0,
  grainPitch = 0;
function listenToSource(a) {
  contour = [];
  gesture = [];
  const rate = SR / 4,
    window = 600,
    hop = 441;
  let lastPitch,
    quiet = 0;
  for (let pos = 0; pos + 4 * window < a.length; pos += 4 * hop) {
    const x = new Float32Array(window);
    let energy = 0;
    for (let j = 0; j < window; j++) {
      const k = pos + 4 * j;
      x[j] = (a[k] + a[k + 1] + a[k + 2] + a[k + 3]) / 4;
      energy += x[j] * x[j];
    }
    if (energy / window < 0.00016) {
      quiet++;
      continue;
    }
    let best = 0.78,
      period = 0,
      prev = 0,
      older = 0;
    for (let lag = 6; lag <= 155; lag++) {
      let cross = 0,
        power = 0;
      for (let j = 0; j < window - 155; j++) {
        const u = x[j],
          v = x[j + lag];
        cross += u * v;
        power += u * u + v * v;
      }
      const value = (2 * cross) / (power || 1);
      if (prev > older && prev >= value && prev > best) {
        period =
          lag - 1 + (0.5 * (older - value)) / (older - 2 * prev + value || 1);
        best = prev + 0.055;
      }
      older = prev;
      prev = value;
    }
    if (!period) {
      quiet++;
      continue;
    }
    const pitch = Math.round(69 + 12 * Math.log2(rate / (period * 440)));
    if (
      quiet > 2 ||
      lastPitch === undefined ||
      Math.abs(pitch - lastPitch) >= 1
    ) {
      lastPitch = pitch;
      contour.push({
        pitch,
        time: pos / SR,
        frames: 1,
        energy: Math.sqrt(energy / window),
      });
    } else if (contour.length) contour.at(-1).frames++;
    quiet = 0;
  }
  contour = contour
    .filter((n) => n.frames >= 2 && n.energy > 0.025)
    .slice(0, 24);
  if (new Set(contour.map((n) => n.pitch)).size < 2) contour = [];
  // For a pitched phrase, tune the sampled grain to the note at the loudest
  // attack rather than to the strongest overtone across the next syllable.
  const at = contour.find(
    (n) =>
      n.time <= hitAt / SR + 0.05 &&
      n.time + 0.04 * n.frames >= hitAt / SR - 0.04,
  );
  grainPitch = at ? 440 * 2 ** ((at.pitch - 69) / 12) : fundamental || 440;
  captureColor =
    profile.reduce((v, p, i) => v + i * p, 0) /
    (profile.reduce((v, p) => v + p, 0) || 1) /
    profile.length;
  for (const time of accents) {
    const start = Math.round(time * SR);
    let energy = 0;
    for (let j = start; j < Math.min(start + 1200, a.length); j++)
      energy += a[j] * a[j];
    gesture.push({ time, strength: Math.sqrt(energy) });
  }
  const loudest = Math.max(1, ...gesture.map((n) => n.strength));
  for (const n of gesture) n.strength /= loudest;
}
function capturedLine(bpm) {
  const pitched = contour.length >= 2,
    items = pitched ? contour : gesture;
  if (items.length < 2) return [];
  const line = [];
  for (const n of items) {
    const raw = ((n.time - items[0].time) * bpm) / 15,
      s = Math.round(raw);
    if (s >= 16 || line.length >= 7) break;
    if (line.length && s - line.at(-1).s < 2) continue;
    const delta = pitched
      ? n.pitch - items[0].pitch
      : Math.round((n.strength - items[0].strength) * 7);
    line.push({
      s,
      late: (raw - s) * 0.36,
      delta: Math.max(-9, Math.min(9, delta)),
      velocity: pitched
        ? 0.59 + Math.min(0.35, n.energy)
        : 0.49 + 0.45 * n.strength,
    });
  }
  return line.length >= 2 ? line : [];
}
// Minimize interval error across the full phrase. Repeated notes are inexpensive
// only when the player repeated a note. Reward chord tones at structural accents.
function answer(line, bar, chord, take) {
  const direction = bar === 2 || take === 2 ? -1 : 1,
    base = 12 + (bar === 4 ? 3 : 0);
  const pcs = new Set(chord.map((n) => (n + 24) % 12));
  const scale = [0, 2, 3, 5, 7, 8, 10];
  const pitches = Array.from({ length: 23 }, (_, j) => j).filter(
    (n) => scale.includes(n % 12) || pcs.has(n % 12),
  );
  let paths = [{ cost: 0, notes: [] }];
  line.forEach(({ s, delta }, i) => {
    const step = i ? direction * (delta - line[i - 1].delta) : 0;
    const target = base + delta * direction;
    paths = pitches.map((p) => {
      const structural = s % 4 === 0 || i === line.length - 1;
      const penalty =
        (p - target) ** 2 * 0.45 +
        (pcs.has(p % 12) ? 0 : structural ? 4.2 : 0.7);
      let best = null;
      for (const path of paths) {
        const interval = i ? p - path.notes[i - 1] : 0;
        const motion =
          Math.abs(step - interval) * 1.9 +
          (Math.sign(step) !== Math.sign(interval) ? 4 : 0);
        const cost = path.cost + penalty + motion;
        if (!best || cost < best.cost)
          best = { cost, notes: [...path.notes, p] };
      }
      return best;
    });
  });
  const best = paths.sort((a, b) => a.cost - b.cost)[0];
  return line.map(({ s, late, velocity }, i) => ({
    s,
    p: best.notes[i],
    d: Math.min(3.6, ((line[i + 1]?.s ?? 16) - s) * 0.72),
    late,
    velocity,
  }));
}
// With a single strike, the spacing and relative strength of prominent
// spectral bands supply a repeatable four-note figure for the alternate take.
function strikeHook() {
  const bands = profile
    .map((v, i) => ({ v, i }))
    .filter(
      ({ v, i }) => v >= (profile[i - 1] || 0) && v >= (profile[i + 1] || 0),
    )
    .sort((a, b) => b.v - a.v);
  const pattern = captureColor > 0.42 ? [0, 3, 7, 10] : [0, 5, 6, 11];
  return pattern.map((s, j) => {
    const band = bands[j % bands.length] || { v: 0, i: 0 };
    return {
      s,
      late: 0,
      velocity: 0.55 + band.v * 0.39,
      delta: j ? ((band.i * 3 + j * 5 + signature) % 13) - 6 : 0,
    };
  });
}
function leadVoices(chord, previous) {
  if (!previous) return [...chord];
  // Enumerate close inversions and minimize total movement between hands.
  const options = [];
  for (let k = 0; k < chord.length; k++) {
    const notes = chord
      .map((n, j) => (j < k ? n + 12 : n))
      .sort((a, b) => a - b);
    for (const shift of [-12, 0]) {
      const voicing = notes.map((n) => n + shift);
      if (
        voicing[0] < -12 ||
        voicing.at(-1) > 13 ||
        new Set(voicing).size < voicing.length
      )
        continue;
      const cost = voicing.reduce(
        (v, n, j) =>
          v + Math.abs(n - previous[Math.min(j, previous.length - 1)]) ** 1.45,
        0,
      );
      options.push({ cost, voicing });
    }
  }
  return options.sort((a, b) => a.cost - b.cost)[0]?.voicing || chord;
}

function pattern(index, variation, root, bpm) {
  const tracks = [[], [], [], []],
    swing = [0.135, 0.19, 0.035][index],
    take = variation % 4;
  const r = random(391 + signature + take),
    taps = [
      ...new Set(
        accents
          .map((t) => Math.round(((t - accents[0]) * bpm) / 15))
          .filter((s) => s >= 0 && s < 32),
      ),
    ];
  const lineIn = capturedLine(bpm);
  if (!lineIn.length && take === 1) lineIn.push(...strikeHook());
  let previous;
  scores[index].forEach(([bass, chord], bar) => {
    const voiced = leadVoices(chord, previous);
    previous = voiced;
    const end = bar === 7,
      breakdown = bar === 3,
      odd = bar % 2;
    function add(id, s, n, v, len, late = 0) {
      const step = bar * 16 + s + (s % 2 === 1 ? swing : 0) + late;
      if (step >= 0 && step < STEPS)
        tracks[id].push({
          step,
          note: n,
          volume: v,
          duration: Math.min(STEPS - step, len),
        });
    }
    const kicks = [
      [
        [0, 7, 10],
        [0, 6, 11],
        [0, 9, 14],
        [0, 6],
      ],
      [
        [0, 3, 10],
        [0, 7, 10, 15],
        [0, 3, 9],
        [0, 7],
      ],
      [[0, 10], [0], [0, 11], [0]],
    ][index][(bar + take) % 4];
    const fill = take === 2 && odd;
    for (const s of kicks)
      if (!(end && s > 10)) add(0, s, 36, s === 0 ? 1 : 0.84, 0.8);
    for (const s of index === 2 ? [8] : [4, 12])
      if (!(breakdown && s === 12))
        add(0, s, 38, s === 4 ? 0.85 : 0.94, 1, 0.064);
    if (!breakdown && index !== 2) {
      for (let s = 0; s < 16; s++)
        if (s % 4 === 2 || ((s % 4 === 1 || s === 15) && r() > 0.46)) {
          const open = s === 14 && odd;
          add(
            0,
            s,
            open ? 46 : 42,
            (s % 4 === 2 ? 0.38 : 0.18) * (0.82 + r() * 0.28),
            open ? 1.6 : 0.45,
            r() * 0.028,
          );
        }
      if (odd && !taps.includes(9) && !taps.includes(25))
        add(0, 9, 37, 0.34, 0.5);
    }
    if (end || fill)
      for (let s of [13, 14, 15]) add(0, s, 38, (s - 12) * 0.135, 0.75);
    // Echo the performer's two-bar rhythm on the rim and let bass answer the last tap.
    const phrase = taps
      .filter(
        (s) =>
          Math.floor(s / 16) === (odd && taps.some((x) => x >= 16) ? 1 : 0),
      )
      .map((s) => s % 16);
    if (taps.length > 1)
      for (const s of phrase) {
        const tap = gesture.find(
          (e) => Math.round(((e.time - gesture[0].time) * bpm) / 15) % 16 === s,
        );
        const raw = tap ? ((tap.time - gesture[0].time) * bpm) / 15 : 0;
        add(
          0,
          s,
          37,
          0.26 + 0.45 * (tap?.strength ?? 0.5),
          0.68,
          (raw - Math.round(raw)) * 0.42,
        );
      }
    let low = root - 24 + bass;
    while (low > 43) low -= 12;
    while (low < 29) low += 12;
    let sync =
      phrase.length > 1
        ? Math.min(13, Math.max(5, phrase.at(-1)))
        : Math.min(13, kicks[1] || 10);
    add(1, 0, low, 0.98, Math.min(index === 2 ? 9 : 4.8, sync - 0.5));
    if (!breakdown)
      add(1, sync, low + (odd ? 12 : 0), 0.78, Math.min(3.4, 14 - sync), 0.03);
    if (
      index !== 2 &&
      !end &&
      !breakdown &&
      sync < 12 &&
      bar !== 1 &&
      bar !== 5
    )
      add(1, 14, low + (odd ? 7 : 12), 0.61, 1.2);
    if ((bar === 1 || bar === 5) && sync <= 11 && index !== 2) {
      let next = root - 24 + scores[index][bar + 1][0];
      while (next > 43) next -= 12;
      while (next < 29) next += 12;
      add(1, 15, next - 1, 0.58, 0.84);
    }
    const stabs =
      index === 2
        ? [[0, 14]]
        : breakdown
          ? [[0, 8]]
          : odd
            ? [
                [1, 4],
                [7, 2],
                [10, 4],
              ]
            : [
                [0, 5],
                [6, 1.5],
                [11, 3],
              ];
    for (let [s, d] of stabs)
      voiced.forEach((n, j) => {
        if (s === 6 && j < 2) return;
        add(
          2,
          s,
          root + n,
          (0.58 + r() * 0.17) * (s === 6 ? 0.68 : 1),
          d,
          (bar % 3 === 2 ? voiced.length - j - 1 : j) *
            (0.014 + 0.032 * captureColor),
        );
      });
    if (lineIn.length && bar % 2 === 0 && !(take === 3 && bar === 0)) {
      for (let n of answer(lineIn, bar, chord, take))
        add(3, n.s, root + n.p, n.velocity, n.d, n.late);
      return;
    }
    const line = motifs[index][bar];
    if (line)
      for (let item of line.split(" ")) {
        let [s, p, d] = item.split(":").map(Number);
        if (take === 1 && d === 1) continue;
        if (take === 2 && s > 10) p -= 12;
        if (take === 3 && bar < 2) continue;
        // Rephrase the second answer around a pitch from the source or its nearest chord tone.
        if (bar >= 4 && s >= 10 && fundamental) {
          const pc = Math.round(69 + 12 * Math.log2(fundamental / 440)) - root;
          const nearest = chord.reduce((a, b) =>
            Math.abs(((b - pc + 126) % 12) - 6) <
            Math.abs(((a - pc + 126) % 12) - 6)
              ? b
              : a,
          );
          const target = nearest + 12 * Math.round((p - nearest) / 12);
          if (Math.abs(target - p) <= 4) p = target;
        }
        add(3, s, root + p, d === 1 ? 0.55 : 0.85, d, 0.024);
      }
  });
  return tracks.map((a, id) => {
    a.sort((x, y) => x.step - y.step);
    if (id === 1 || id === 3)
      for (let j = 0; j < a.length - 1; j++)
        a[j].duration = Math.min(
          a[j].duration,
          Math.max(0.08, a[j + 1].step - a[j].step - 0.04),
        );
    return a;
  });
}
function renderNote(v, midi, id) {
  const [tone, decay, attack] = v.params.map((x) => x / 100),
    f = 440 * 2 ** ((midi - 69) / 12);
  const drum = id === 0,
    hat = drum && midi >= 42,
    kick = drum && midi === 36;
  const len = Math.floor(SR * (drum ? 0.53 : 2.65));
  const r = random(signature + midi * 129),
    a = new Float32Array(len);
  input.fill(0, 0, len);
  result.fill(0, 0, len);
  const count = Math.min(
    source.length - hitAt,
    Math.floor(SR * (0.009 + 0.054 * tone)),
  );
  for (let i = 0; i < count; i++)
    input[i] = source[hitAt + i] * (1 - i / count);
  input[0] += 0.1;
  const modes = [
    [1, 1.595, 2.14, 2.65, 3.16],
    [1, 2, 3, 4, 5, 6],
    [1, 2.002, 3.01, 5.06],
    [1, 2.01, 3.97, 5.13, 7.34],
  ][v.model];
  modes.forEach((m, k) => {
    const hz = (drum ? (kick ? 64 : hat ? 5300 : 205) : f) * m;
    if (hz > SR * 0.46) return;
    const w = (tau * hz) / SR,
      rho = Math.exp(
        -(5 + k * 1.5) / (SR * (0.09 + decay * (drum ? 0.47 : 2.4))),
      );
    wasm.mode(
      len * 4,
      2 * rho * Math.cos(w),
      rho * rho,
      Math.sin(w) * (0.22 + profile[2 * k]) * (0.19 + tone * 0.68) ** k,
    );
  });
  normalize(result.subarray(0, len));
  let prev = 0,
    filter = 0,
    lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR,
      p = t * tau * f,
      noise = r() * 2 - 1,
      hp = noise - prev;
    prev = noise;
    const modal = result[i];
    let x = 0;
    if (drum) {
      const click = source[hitAt + i] || 0;
      if (kick) {
        const body = Math.sin(
          tau * ((46 + tone * 8) * t + 2.45 * (1 - Math.exp(-49 * t))),
        );
        x =
          Math.tanh(1.8 * body) * Math.exp(-t * (14 - decay * 10)) +
          0.45 * (click + tone * hp) * Math.exp(-320 * t) +
          0.15 * modal;
      } else if (hat) {
        x =
          (hp * 0.57 + modal * 0.48 + click * 0.26) *
          Math.exp((-t * (midi === 46 ? 12 : 64)) / (decay + 0.45));
      } else {
        const snap =
          Math.exp(-t * 37) +
          0.61 * Math.exp(-Math.abs(t - 0.011) * 250) +
          0.42 * Math.exp(-Math.abs(t - 0.021) * 250);
        x =
          midi === 37
            ? modal + click * Math.exp(-60 * t)
            : 0.46 *
                Math.sin(tau * (181 * t + 0.54 * (1 - Math.exp(-61 * t)))) *
                Math.exp(-23 * t) +
              (0.6 * noise + 0.22 * hp) * snap +
              0.38 * modal +
              0.42 * click * Math.exp(-17 * t);
      }
    } else if (id === 1) {
      const q = p + 0.16 * (1 - Math.exp(-t * 86));
      x =
        Math.tanh(
          (1.32 + tone) * Math.sin(q) +
            tone *
              (0.6 * Math.sin(2 * q) + 0.39 * Math.sin(3 * q)) *
              Math.exp(-6 * t) +
            0.22 * modal,
        ) * Math.exp(-t * (2.6 - 2.4 * decay));
    } else if (id === 2) {
      const tine = Math.sin(
        p + (0.28 + tone * 1.45) * Math.sin(p * 2.005) * Math.exp(-6 * t),
      );
      x =
        (tine +
          0.55 * Math.sin(p * 0.9974) +
          0.32 * Math.sin(p * 2.004) +
          0.48 * modal) *
        (0.86 + 0.14 * Math.cos(tau * 4.4 * t)) *
        Math.exp(-t * (3.7 - decay * 3.3));
    } else {
      const pos = hitAt + i * Math.min(6, f / grainPitch),
        j = Math.floor(pos);
      const grain =
        (source[j] || 0) * (1 - pos + j) + (source[j + 1] || 0) * (pos - j);
      x =
        (0.92 * grain +
          0.47 * modal +
          0.26 * Math.sin(p + 0.08 * Math.sin(tau * 5 * t))) *
        Math.exp(-t * (4 - decay * 3.5));
    }
    lp += Math.min(1, (drum ? 0.35 : 0.075) + tone * tone * 1.3) * (x - lp);
    filter += 0.004 * (lp - filter);
    a[i] =
      (lp - (id === 1 ? 0.14 : 0.86) * filter) *
      Math.min(
        1,
        t / (0.0006 + attack ** 2 * (drum ? 0.06 : 0.23)),
        (len - i) / 500,
      );
  }
  return normalize(a);
}
const timbres = new WeakMap();
function stem(v, events, id, length, kicks = []) {
  const a = new Float32Array(length),
    unit = length / STEPS;
  const key = [v.model, ...v.params.slice(0, 3)].join();
  let entry = timbres.get(v);
  if (!entry || entry.source !== source || entry.key !== key) {
    entry = { source, key, cache: new Map() };
    timbres.set(v, entry);
  }
  const cache = entry.cache;
  let previousNote;
  for (const { step, note, volume, duration } of events) {
    if (!cache.has(note)) cache.set(note, renderNote(v, note, id));
    const sound = cache.get(note),
      start = Math.round(step * unit),
      gate = id === 0 ? sound.length : Math.round(duration * unit);
    const release = SR * [0, 0.04, 0.23, 0.125][id];
    // Short legato slides and velocity-sensitive filtering, with the same
    // rendered articulation used for preview, reveal, and exported stems.
    const glide =
      id === 1 && previousNote && step - previousNote.step < 2
        ? 2 ** ((previousNote.note - note) / 12) - 1
        : 0;
    let cursor = 0,
      low = 0;
    const cutoff = Math.min(1, 0.11 + volume ** 2 * (id === 0 ? 1.85 : 1.25));
    const count = Math.min(sound.length - 2, gate + release);
    for (let i = 0; i < count && cursor < sound.length - 1; i++) {
      const at = Math.floor(cursor),
        x = sound[at] + (sound[at + 1] - sound[at]) * (cursor - at);
      low += cutoff * (x - low);
      a[(start + i) % length] +=
        low * volume * (i < gate ? 1 : 1 - (i - gate) / release);
      cursor += 1 + (glide && i < 4800 ? glide * Math.exp(-i / 1050) : 0);
    }
    if (id === 3 && step >= 64 && step < 80 && previousNote?.step < 64) {
      const n = Math.min(Math.round(unit * 3), Math.floor(SR * 0.45));
      for (let i = 1; i < n; i++)
        a[start - i] += sound[i] * 0.32 * (1 - i / n) ** 2;
    }
    previousNote = { step, note };
  }
  const space = v.params[3] / 100,
    wet = new Float32Array(length),
    right = new Float32Array(length);
  // Circular multi-tap room and dotted eighth echoes, printed identically to playback and export.
  for (let [lag, level] of [
    [0.023 * SR, 0.15],
    [0.041 * SR, -0.14],
    [0.075 * SR, 0.11],
    [3 * unit, 0.52],
    [6 * unit, 0.25],
    [9 * unit, 0.12],
  ]) {
    let j = length - Math.round(lag);
    for (let i = 0; i < length; i++) {
      if (j === length) j = 0;
      wet[i] += a[j++] * space * level;
    }
  }
  // Four damped feedback delays scatter the higher voices into a short stereo tail.
  if (id >= 2) {
    const delays = [1301, 1549, 1871, 2129],
      lines = delays.map((n) => new Float32Array(n)),
      history = new Float32Array(4);
    for (let i = -Math.min(SR, length); i < length; i++) {
      const k = i < 0 ? length + i : i;
      let scatter = 0;
      for (let j = 0; j < 4; j++) {
        const pos = (i + SR) % delays[j],
          x = lines[j][pos];
        history[j] += 0.56 * (x - history[j]);
        lines[j][pos] = a[k] + history[j] * (0.49 + 0.35 * space);
        scatter += history[j] * (j % 2 ? -1 : 1);
      }
      if (i >= 0) wet[k] += scatter * space * 0.185;
    }
  }
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const diffuse = wet[(length + i - 497) % length];
    right[i] = a[i] + diffuse * 0.85 + wet[i] * 0.22;
    a[i] += wet[i];
    peak = Math.max(peak, Math.abs(a[i]), Math.abs(right[i]));
  }
  if (id)
    for (let { step, note } of kicks)
      if (note === 36) {
        const from = Math.round(unit * step);
        for (let k = 0; k < SR * 0.21; k++) {
          let j = (from + k) % length,
            g = 1 - [0, 0.68, 0.34, 0.19][id] * Math.exp(-k / (SR * 0.069));
          a[j] *= g;
          right[j] *= g;
        }
      }
  for (let i = 0; i < length; i++) {
    a[i] /= peak || 1;
    right[i] /= peak || 1;
  }
  a.right = right;
  return a;
}
function wav(a, gain) {
  const buf = new ArrayBuffer(44 + a.length * 4),
    d = new DataView(buf);
  function str(i, s) {
    for (let j = 0; j < s.length; j++) d.setUint8(i + j, s.charCodeAt(j));
  }
  const u = (i, v) => d.setUint32(i, v, true),
    w = (i, v) => d.setInt16(i, v, true);
  str(0, "RIFF");
  u(4, buf.byteLength - 8);
  str(8, "WAVEfmt ");
  u(16, 16);
  w(20, 1);
  w(22, 2);
  u(24, SR);
  u(28, SR * 4);
  w(32, 4);
  w(34, 16);
  str(36, "data");
  u(40, a.length * 4);
  for (let i = 0; i < a.length; i++) {
    w(44 + 4 * i, Math.round(a[i] * gain * 32767));
    w(46 + 4 * i, Math.round((a.right || a)[i] * gain * 32767));
  }
  return new Uint8Array(buf);
}
// Standard MIDI file, one track per file. 96 ticks per quarter note.
function midi(notes, part, bpm) {
  const tempo = Math.round(6e7 / bpm),
    track = [0, 255, 81, 3, tempo >> 16, (tempo >> 8) & 255, tempo & 255],
    messages = [];
  for (const { step, note, volume, duration } of notes) {
    const pitch = note,
      channel = part ? part : 9;
    messages.push(
      [Math.round(step * 24), 144 + channel, pitch, Math.round(volume * 110)],
      [
        Math.min(3072, Math.round((step + duration) * 24)),
        128 + channel,
        pitch,
        0,
      ],
    );
  }
  let last = 0;
  function delta(t) {
    const d = t - last;
    if (d > 127) track.push(128 | (d >> 7));
    track.push(d & 127);
    last = t;
  }
  for (const [t, ...m] of messages.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    delta(t);
    track.push(...m);
  }
  delta(3072);
  track.push(255, 47, 0);
  return Uint8Array.from([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    0,
    96,
    77,
    84,
    114,
    107,
    0,
    0,
    track.length >> 8,
    track.length & 255,
    ...track,
  ]);
}
function mixdown(parts, levels) {
  const mix = new Float32Array(parts[0].length);
  mix.right = new Float32Array(mix.length);
  let peak = 0.001;
  for (let i = 0; i < mix.length; i++) {
    for (let j = 0; j < parts.length; j++) {
      mix[i] += parts[j][i] * levels[j];
      mix.right[i] += (parts[j].right || parts[j])[i] * levels[j];
    }
    peak = Math.max(peak, Math.abs(mix[i]), Math.abs(mix.right[i]));
  }
  for (let i = 0; i < mix.length; i++) {
    mix[i] /= peak;
    mix.right[i] /= peak;
  }
  return mix;
}

// Original four-hit example used for the local demo link.
function glassTaps() {
  const clip = new Float32Array(Math.round(SR * 1.8)),
    rng = random(8);
  [62, 69, 65, 64].forEach((note, k) => {
    const at = Math.floor(SR * [0, 0.347, 0.702, 1.25][k]);
    for (let i = 0; i < SR * 0.5; i++) {
      const t = i / SR,
        f = tau * t * 440 * 2 ** ((note - 69) / 12);
      clip[at + i] =
        (0.7 * Math.sin(f) * Math.exp(-t * 12) +
          0.25 * Math.sin(2.012 * f) * Math.exp(-t * 24) +
          0.16 * Math.sin(4.69 * f) * Math.exp(-t * 35) +
          0.3 * (rng() - 0.5) * Math.exp(-t * 320)) *
        Math.min(1, t * 5000);
    }
  });
  return clip;
}
