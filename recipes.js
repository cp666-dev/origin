// Each process yields real audio, retained for audition and spectral inspection.
const recipes = {
  kick: [36, 0.58, 54, 0, "Pitch dive", /kick|bass drum|thump/],
  snare: [38, 0.39, 195, 0, "Wire resonance", /snare|rimshot/],
  808: [38, 1.75, 73.416, 1, "Bass loop", /808|sub|bass/],
  brass: [62, 1.08, 293.665, 2, "Unison reeds", /brass|trumpet|horn|trombone/],
  hat: [42, 0.16, 7000, 0, "Scatter edges", /hi[ -]?hat|hat|shaker|cymbal/],
  clap: [39, 0.36, 1200, 0, "Stack transients", /clap|snap/],
  bell: [
    74,
    2.2,
    587.33,
    3,
    "Inharmonic modes",
    /bell|chime|mallet|glockenspiel/,
  ],
  pad: [
    62,
    3.6,
    293.665,
    2,
    "Freeze harmonics",
    /pad|choir|atmosphere|strings|drone/,
  ],
  pluck: [
    62,
    0.84,
    293.665,
    3,
    "String resonance",
    /pluck|guitar|harp|piano|keys|marimba/,
  ],
  riser: [62, 2.5, 293.665, 3, "Sweep pitch", /riser|swell|whoosh/],
  lead: [62, 1.2, 293.665, 3, "Stack harmonics", /synth|lead|flute|organ/],
  tom: [45, 0.56, 110, 0, "Pitch bend", /tom|conga|bongo/],
};
const familyNames = {
  kick: "Kick",
  snare: "Snare",
  808: "808",
  brass: "Brass",
  hat: "Hi-hat",
  clap: "Clap",
  bell: "Bell",
  pad: "Pad",
  pluck: "Pluck",
  riser: "Riser",
  lead: "Lead",
  tom: "Tom",
};
const noteLabels = [
  "C",
  "C♯",
  "D",
  "E♭",
  "E",
  "F",
  "F♯",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
];
const pitchName = (n) => noteLabels[n % 12] + (Math.floor(n / 12) - 1);
const limit = (x, min, max) => Math.max(min, Math.min(max, x));
function interpret(request) {
  const text = request.toLowerCase().trim();
  const type = /bass drum/.test(text)
    ? "kick"
    : Object.keys(recipes).find((t) =>
        new RegExp("\\b(?:" + recipes[t][5].source + ")s?\\b").test(text),
      );
  if (!type) return null;
  let [note, duration, hz, role, method] = recipes[type];
  if (/short|tight|staccato|muted/.test(text)) duration *= 0.5;
  if (/long|boomy|sustained|open|lush/.test(text)) duration *= 1.7;
  const time = text.match(/(\d*\.?\d+)\s*(ms|seconds?|secs?|s)\b/);
  if (time) duration = +time[1] * (time[2] === "ms" ? 0.001 : 1);
  const pitch = text.match(/\b([a-g])([#b♯]?)([0-7])\b/),
    freq = text.match(/(\d+(?:\.\d+)?)\s*hz/);
  if (pitch || freq) {
    const root = pitch
      ? (+pitch[3] + 1) * 12 +
        ["c", "", "d", "", "e", "f", "", "g", "", "a", "", "b"].indexOf(
          pitch[1],
        ) +
        (pitch[2] === "b" ? -1 : pitch[2] ? 1 : 0)
      : 69 + 12 * Math.log2(+freq[1] / 440);
    note = limit(Math.round(root), 20, 100);
    hz = limit(freq ? +freq[1] : 440 * 2 ** ((note - 69) / 12), 26, 2700);
  } else if (/deep|low|high/.test(text)) {
    const amount = /high/.test(text) ? 7 : -5;
    hz *= 2 ** (amount / 12);
    if (role) note += amount;
  }
  return {
    type,
    role,
    note,
    hz,
    method,
    duration: limit(duration, 0.08, 6),
    name: familyNames[type],
    bright: /bright|metallic|sharp|crispy|glassy/.test(text)
      ? 1
      : /dark|soft|warm|muffled/.test(text)
        ? 0.22
        : 0.63,
    drive: /dirty|distort|grit|crunch|hard|aggressive|saturat|fuzz/.test(text)
      ? 4.3
      : 1.23,
    reverse: /reverse|backwards/.test(text),
    echo: /wide|echo|space|ambient|delay|dream|wash/.test(text),
    tuned: Boolean(pitch || freq || /deep|low|high/.test(text)),
    request,
  };
}
// Per-voice selection from overlapping windows. All times are mono PCM frames.
function cutSample(spec, used = []) {
  const [sizeMs, lead, cycles, goal] = {
    kick: [285, 32, 2, "attack"],
    tom: [310, 36, 3, "attack"],
    snare: [218, 26, 5, "edge"],
    hat: [148, 16, 7, "edge"],
    clap: [236, 35, 6, "edge"],
    808: [435, 105, 4, "body"],
    brass: [396, 80, 7, "body"],
    pad: [615, 172, 12, "tail"],
    pluck: [270, 37, 3, "attack"],
    bell: [349, 55, 5, "tail"],
    riser: [521, 115, 9, "tail"],
    lead: [325, 80, 6, "body"],
  }[spec.type];
  const size = Math.min(source.length, Math.round((sizeMs * SR) / 1000));
  const hop = Math.max(1, Math.min(220, Math.floor(source.length / 64)));
  const windows = [];
  let loudest = 0;
  for (let i = 0; i < source.length; i += hop) {
    let power = 0,
      flux = 0,
      anchor = i;
    const end = Math.min(source.length, i + hop * 2);
    for (let j = i; j < end; j++) {
      power += source[j] ** 2;
      flux += (source[j] - (source[j - 1] || 0)) ** 2;
      if (Math.abs(source[j]) > Math.abs(source[anchor])) anchor = j;
    }
    const rms = Math.sqrt(power / (end - i));
    loudest = Math.max(loudest, rms);
    windows.push({ rms, edge: Math.sqrt(flux / (power || 1)), anchor });
  }
  let best = -Infinity,
    pick;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i],
      amp = w.rms / loudest;
    if (amp < 0.028) continue;
    const before = windows[i - 2]?.rms || 0,
      after = windows[i + 2]?.rms || 0;
    const rise = Math.max(0, 1 - before / w.rms);
    const steady = Math.min(1, before / w.rms, after / w.rms);
    const score = {
      attack: amp + 0.85 * rise,
      edge: 0.45 * amp + 0.42 * rise + Math.log1p(12 * w.edge),
      body: Math.sqrt(amp) + 0.78 * steady - 0.38 * w.edge,
      tail:
        Math.sqrt(amp) +
        0.6 * steady +
        0.6 * Math.min(1, Math.max(0, before / w.rms - 1)),
    }[goal];
    const distance = used.reduce(
      (d, r) => Math.min(d, Math.abs(w.anchor - r.anchor)),
      Infinity,
    );
    const weight =
      score +
      1.6 * Math.min(1, distance / (SR * 0.23)) +
      0.8 * Math.min(1, distance / (SR * 0.035));
    if (weight > best) {
      pick = w;
      best = weight;
    }
  }
  if (!pick) throw Error("No audible region");
  const anchor = pick.anchor;
  const a = limit(
    anchor - Math.round((lead * SR) / 1000),
    0,
    source.length - size,
  );
  const data = source.slice(a, a + size);
  // Local pitch evidence, independent of peaks elsewhere in the recording.
  const block = source.slice(
    Math.max(0, anchor - 650),
    Math.min(a + size, anchor + 3446),
  );
  const peakHz = spectrum(block).peakHz;
  const reference = limit(peakHz || SR / Math.max(16, block.length), 45, 4800);
  const reason = {
    attack: "Fast rise",
    edge: "Bright transient",
    body: "Sustained energy",
    tail: "Resonant decay",
  }[goal];
  return {
    a,
    end: a + size,
    anchor,
    cycles: cycles + (((spec.takeNumber || 1) - 1) % 3),
    reference,
    reason,
    data,
    rms: pick.rms,
  };
}
function filterSample(data, spec) {
  const { type, bright, hz, drive } = spec;
  const lo =
    type === "hat" ? 3700 : ["snare", "clap"].includes(type) ? 142 : 18;
  const hi = limit(
    (type === "808"
      ? hz * 5
      : type === "kick"
        ? 1850
        : type === "brass"
          ? hz * 13
          : 12300) *
      (0.24 + bright * 1.55),
    lo + 250,
    20000,
  );
  const high = 1 - Math.exp((-tau * hi) / SR),
    low = 1 - Math.exp((-tau * lo) / SR);
  let hp = 0,
    lp = 0;
  const lows = data.map((x) => {
    hp += low * (x - hp);
    return x - hp;
  });
  const highs = lows.map((x) => {
    lp += high * (x - lp);
    return lp;
  });
  spec.extra?.push(
    {
      data: lows,
      op: "High-pass",
      detail: lo + " Hz",
      why: "Subtract the moving low-frequency component to clear rumble.",
    },
    {
      data: highs,
      op: "Low-pass",
      detail: Math.round(hi) + " Hz",
      why: "Smooth rapid changes above the cutoff. Listen for the softened edges.",
    },
  );
  const out = highs.map((x) => Math.tanh(x * drive));
  return { data: normalize(out), lo, hi: Math.round(hi) };
}
function finishSample(data, spec) {
  const { type, duration, reverse, echo } = spec,
    out = new Float32Array(data.length);
  const attack = Math.min(
    duration * 0.25,
    { pad: 0.42, brass: 0.024, lead: 0.013, riser: 0.08 }[type] || 0.00065,
  );
  spec.attack = attack;
  const decay =
    {
      kick: 4.7,
      snare: 3.6,
      hat: 5.2,
      clap: 4.4,
      pluck: 5,
      bell: 3.7,
      808: 2.05,
      tom: 5,
    }[type] || 0.85;
  spec.decay = decay * (spec.variation || 1);
  const amp = (q) =>
    Math.min(1, (q * duration) / attack, (1 - q) * 7) *
    (type === "riser" ? q ** 1.8 : Math.exp(-spec.decay * q));
  spec.envelope = Float32Array.from({ length: 128 }, (_, i) =>
    amp(reverse ? 1 - i / 127 : i / 127),
  );
  for (let i = 0; i < data.length; i++) {
    const t = i / SR,
      q = i / data.length;
    out[i] = data[i] * amp(q);
  }
  out[out.length - 1] = 0;
  const shape = {
    op: "Amplitude envelope",
    detail: (attack * 1000).toFixed(2) + " ms attack",
    why:
      "Apply an exponential decay of " +
      spec.decay.toFixed(2) +
      " over the take and fade the last seventh.",
  };
  spec.shape = shape;
  if (echo || reverse) spec.extra?.push({ ...shape, data: out.slice() });
  if (echo) {
    for (let i = 6041; i < out.length; i++)
      out[i] +=
        0.43 *
        out[i - 6041] *
        Math.min(1, ((out.length - 1 - i) / out.length) * 10);
    spec.echoInfo = {
      op: "Tape echo",
      detail: "137 ms",
      why: "Feed 43% of each delayed sample back into the recording and fade the tail.",
    };
    if (reverse) spec.extra?.push({ ...spec.echoInfo, data: out.slice() });
  }
  if (reverse) out.reverse();
  return normalize(out);
}
function renderKitTrack(sample, group, len) {
  const out = new Float32Array(len),
    unit = len / 128;
  for (const { step, note, volume, duration } of group) {
    const at = Math.round(step * unit);
    const rate = sample.role === 0 ? 1 : 2 ** ((note - sample.note) / 12);
    const max = Math.floor(
      Math.min(
        sample.data.length / rate,
        sample.role ? duration * unit + SR * 0.06 : Infinity,
      ),
    );
    for (let j = 0; j < max; j++) {
      const pos = j * rate,
        k = Math.floor(pos);
      const x =
        sample.data[k] +
        ((sample.data[k + 1] || 0) - sample.data[k]) * (pos - k);
      out[(at + j) % len] += x * volume * Math.min(1, (max - j) / 380);
    }
  }
  return out;
}
function kitScore(items, style, take, bpm) {
  const score = pattern(style, take, 62, bpm);
  return items.map((item, i) => {
    const kind = item.type;
    const seq = score[item.role]
      .filter(
        (e) =>
          item.role !== 0 ||
          (kind === "kick"
            ? e.note === 36
            : kind === "hat"
              ? e.note >= 42
              : kind === "tom"
                ? e.note === 37 || e.note === 38
                : e.note === 38),
      )
      .map((e) => ({ ...e }));
    if (kind === "hat" && !seq.length)
      for (let j = 2; j < 128; j += 4)
        seq.push({ step: j, note: 42, duration: 1, volume: 0.6 });
    if (kind === "riser")
      return [48, 112].map((step) => ({
        step,
        note: item.note,
        volume: 0.67,
        duration: 16,
      }));
    if (kind === "clap")
      seq.forEach((e) => {
        e.step += 0.08;
        e.note = 39;
      });
    if (kind === "tom") seq.forEach((e) => (e.note = 45));
    if (kind === "brass")
      return seq.filter((e) => e.step % 16 < 9 || Math.floor(e.step / 16) % 2);
    return seq;
  });
}
