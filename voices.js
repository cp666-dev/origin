// One forward read head. No wrap, replacement waveform or end-stage dry feed.
// Every preview is an independent render of the same trimmed PCM, so its
// frame coordinates always refer to the original, even after many auditions.
function trimTape(a, s) {
  const anchor = (s.region?.anchor ?? 0) - (s.region?.a ?? 0);
  const start = limit(
    s.trimOffset ?? Math.max(0, anchor - Math.round(0.009 * SR)),
    0,
    a.length - 1,
  );
  const data = a.slice(start);
  // Protect the onset from the first edit, measured in energy of the input.
  const total = data.reduce((v, x) => v + x * x, 0);
  let energy = 0,
    hold = 0;
  while (hold < data.length && energy < total * 0.025)
    energy += data[hold++] ** 2;
  s.trim = { start, hold, energy: total ? energy / total : 0 };
  return data;
}
function tapePlan(s) {
  const f = s.region?.reference || 330;
  const type = s.type,
    variation = s.variation || 1;
  if (s.role && !s.tuned) {
    const base =
      { 808: 26, brass: 51, pad: 46, lead: 59, pluck: 55, bell: 65, riser: 49 }[
        type
      ] || 50;
    const note = Math.round(69 + 12 * Math.log2(f / 440));
    s.note = base + ((((note - base) % 12) + 12) % 12);
    s.hz = 440 * 2 ** ((s.note - 69) / 12);
  }
  // Let percussion inherit the recording's pitch. Limit how far we chase
  // the nominal drum frequency for very high or very low source material.
  const rate =
    s.tuned || s.role
      ? s.hz / f
      : {
          kick: limit((59 / f) ** 0.94, 0.055, 1.08),
          tom: limit((110 / f) ** 0.72, 0.24, 0.85),
          snare: limit((204 / f) ** 0.44, 0.62, 1.38),
          clap: 1.17,
          hat: 1.57,
        }[type] * variation;
  const base = limit(rate, s.type === "808" ? 0.015 : 0.045, 3.5);
  const bend = {
    kick: 0.031,
    tom: 0.105,
    snare: 0.014,
    clap: 0.018,
    hat: 0.009,
    808: 0.021,
    brass: 0.026,
    pad: 0.09,
    pluck: 0.021,
    riser: 0.2,
    lead: 0.04,
    bell: 0.028,
  }[type];
  return (s.rates = { base, bend: bend * variation, reference: f });
}
function tapeRead(a, s, speedDepth, bendDepth, record = true) {
  const { base, bend } = s.rates;
  const hold = s.trim.hold;
  const speed = base ** speedDepth;
  const n = Math.round(s.duration * SR);
  const data = new Float32Array(n),
    frames = record ? new Float64Array(n) : null;
  let p = 0,
    i = 0;
  for (; i < n && p < a.length; i++) {
    const j = Math.floor(p),
      mix = p - j;
    const t = Math.max(0, i - hold) / SR;
    const approach = Math.exp(-t / bend);
    const rate =
      i < hold
        ? 1
        : speed ** (1 - approach * bendDepth) *
          (s.type === "riser" ? 1 + 2 * bendDepth * (i / n) ** 2 : 1);
    const x = a[j] + ((a[j + 1] ?? a[j]) - a[j]) * mix;
    // Fade only the end of the physical tape to avoid a discontinuity.
    data[i] =
      x *
      Math.min(
        1,
        (a.length - 1 - p) / Math.min(120, a.length * 0.06),
        (n - 1 - i) / 96,
      );
    if (frames) frames[i] = p;
    p += rate;
  }
  if (frames) frames.fill(-1, i);
  return { data, frames, played: i, speed, depth: bendDepth, speedDepth };
}
function tapeEdits(a, s, k) {
  const { base, bend } = s.rates;
  const count =
    k === 2 ? Math.max(1, Math.ceil(Math.abs(12 * Math.log2(base)) / 8)) : 3;
  const edits = [];
  for (let j = 1; j <= count; j++) {
    const amount = j / count;
    const read = tapeRead(a, s, k === 2 ? amount : 1, k === 3 ? amount : 0);
    const st = 12 * Math.log2(read.speed);
    const label =
      k === 2
        ? (st > 0 ? "+" : "") + st.toFixed(1) + " st"
        : Math.round(amount * 100) + "%";
    edits.push({
      ...read,
      op: label,
      detail:
        k === 2
          ? read.speed.toFixed(3) + "× speed"
          : (base ** (1 - amount)).toFixed(2) + "× → " + base.toFixed(2) + "×",
      why:
        k === 2
          ? "Keep the first " +
            s.trim.hold +
            " frames. Read the rest at " +
            read.speed.toFixed(3) +
            "× from the same cut."
          : "Ease into the new speed over a " +
            Math.round(bend * 1000) +
            " ms time constant." +
            (s.type === "riser"
              ? " Accelerate through the tail."
              : " Follow the moving source cursor."),
    });
  }
  return edits;
}
function transform(clip, s) {
  const a = trimTape(clip, s);
  tapePlan(s);
  return tapeRead(a, s, 1, 1, false).data;
}
