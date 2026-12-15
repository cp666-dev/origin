// The WebAssembly session is private to this page. No desktop project is touched.
const engineMeta = document.querySelector('meta[name="luna-engine"]');
const originChoice = engineChoice(location, { hasEngineMeta: !!engineMeta });
const engineParams = new URLSearchParams(location.search);
const desktop =
  !!window.Luna &&
  (engineParams.has("port") ||
    (engineParams.get("engine") ?? engineMeta?.content) === "luna");
const engineAvailable = !!(
  window.crossOriginIsolated &&
  window.Luna &&
  !desktop &&
  location.protocol.startsWith("http")
);
let rigPromise,
  renderQueue = Promise.resolve();
function engineStatus(text, live = false) {
  $("engineState").textContent = text;
  $("engineState").classList.toggle("live", live);
}
async function webRig() {
  const client = await connectOrigin(Luna, originChoice);
  if (client.engine !== "wasm") throw Error("Web engine unavailable");
  await client.sessions.ready();
  const session = await client.sessions.create({ name: "Origin" });
  await session.ready();
  const [track] = await session.newTrack({
    name: "Sample print",
    trackType: "audio",
    stemFormat: "stereo",
  });
  await track.loadStrip();
  const eq = await track.insert("uaudio_qi_eq");
  await eq.controls.load();
  const control = (id) => eq.params.find((p) => p.id === id);
  for (let b = 1; b <= 8; b++) await control("b" + b + "_on").real.set(b === 4);
  await control("b4_type").real.set(0);
  await eq.setBypassed(false);
  engineStatus("LUNA Engine · WASM", true);
  return {
    client,
    session,
    track,
    eq,
    slots: new Map(),
    control,
    cursor: 0,
    id: 0,
  };
}
function eqSettings(s) {
  const hz = Math.round(
    limit(
      {
        kick: s.rates
          ? limit(s.rates.reference * s.rates.base, 45, 115)
          : s.region.reference,
        snare: 2150,
        808: s.hz * 3,
        hat: 7400,
        clap: 3100,
        brass: s.hz * 4,
      }[s.type] || s.region.reference * 2,
      42,
      12000,
    ),
  );
  const gain =
    s.type === "808" ? 2.2 : s.type === "kick" ? 2.6 : s.role ? 1.8 : -1.8;
  return { hz, gain, q: s.role ? 0.86 : 1.2 };
}
function insertFor(s, a) {
  let power = 0,
    edges = 0,
    tail = 0;
  for (let i = 1; i < a.length; i++) {
    power += a[i] ** 2;
    edges += (a[i] - a[i - 1]) ** 2;
    if (i > a.length * 0.75) tail += a[i] ** 2;
  }
  const bright = edges / power,
    crest = Math.sqrt(a.length / power);
  const pick = (id, op, settings, why) => ({
    plugin: "uaudio_" + id,
    op,
    settings,
    why,
  });
  if (["pad", "bell", "brass", "riser"].includes(s.type))
    return pick(
      "qi_reverb",
      "LUNA Channel Reverb",
      { mix: 14, decay: 620, predelay: 12 },
      "Give the sustained take a short space before shaping its tail.",
    );
  if (s.type === "808")
    return pick(
      "precision_enhancer_hz_2",
      "Precision Enhancer Hz",
      { effect: 16, hz_freq: 135 },
      "Bring out harmonics of the recorded low end.",
    );
  if (["hat", "snare", "clap"].includes(s.type)) {
    if (bright > 0.24)
      return pick(
        "precision_deesser_2",
        "Precision De-Esser",
        { thresh: -34, freq: 5400, split: true },
        "Tame high-frequency peaks in the cut.",
      );
    if (bright < 0.035)
      return pick(
        "precision_enhancer_khz_2",
        "Precision Enhancer kHz",
        { sensitivity: 24, frequency: 2700 },
        "Lift detail in a dark attack.",
      );
  }
  if (["kick", "tom"].includes(s.type) && tail / power > 0.075)
    return pick(
      "gate",
      "Gate",
      { threshold: 0.26, release: 0.35, attack: 0.02 },
      "Reduce spill after the hit.",
    );
  if (crest > 6)
    return pick(
      "precision_maximizer_2",
      "Precision Maximizer",
      { input: 10, limit: true, shape: 8 },
      "Catch isolated peaks in a high crest factor take.",
    );
  if (s.role)
    return pick(
      "luna_channel",
      "LUNA Channel",
      { slot_1: 9, comp_thresh: -19, comp_ratio: 2, comp_attack: 0.015 },
      "Level the sustained body with the channel compressor.",
    );
  return pick(
    "precision_eq_compressor_2",
    "Precision EQ Compressor",
    { thresh: -21, ratio: 3, attack: 0.012, release: 0.09 },
    "Let the attack pass before compressing the body.",
  );
}
async function printEQ(rig, s, data, fx = null) {
  const { session, track, client, control } = rig;
  const { hz, gain, q } = eqSettings(s);
  const id = ++rig.id,
    name = "Origin-" + id + ".wav";
  if (rig.clip) {
    await rig.clip.delete();
    rig.clip = null;
  }
  await rig.eq.setBypassed(!!fx);
  if (fx && !rig.slots.has(fx.plugin)) {
    let lane = track;
    if (rig.slots.size >= 4) {
      if (!rig.overflow) {
        const [more] = await session.newTrack({
          name: "Additional inserts",
          trackType: "audio",
          stemFormat: "stereo",
        });
        await more.loadStrip();
        rig.overflow = more;
      }
      lane = rig.overflow;
    }
    const slot = await lane.insert(fx.plugin);
    if (!slot) throw Error("LUNA insert unavailable");
    rig.lanes ??= new Map();
    rig.lanes.set(fx.plugin, lane);
    await slot.controls.load();
    rig.slots.set(fx.plugin, slot);
  }
  for (const [id, slot] of rig.slots) {
    await slot.setBypassed(id !== fx?.plugin);
    if (id === fx?.plugin)
      for (const [key, value] of Object.entries(fx.settings))
        await slot.params.find((c) => c.id === key).real.set(value);
  }
  const startTick = 0,
    stopTick =
      startTick + Math.round((data.length * 2 * Luna.TICKS_PER_BEAT) / SR);

  const bytes = new File([wav(data, 0.45)], name, { type: "audio/wav" });
  const src = await session.uploadFile({ bytes, name });
  const range = { startTick, stopTick };
  rig.clip = await session.insertClip({
    trackUid: fx ? rig.lanes.get(fx.plugin).id : track.id,
    sourceUid: src.id,
    ...range,
    sourceStopNs: src.length.value,
  });
  for (const [key, value] of Object.entries({ freq: hz, gain, q }))
    await control("b4_" + key).real.set(value);
  const { file, render } = await session.bounceMain({
    range,
    outputPath: "/tmp/eq-" + name,
    realTime: false,
  });
  await render.done();
  const fs = client.wasm.module.FS;
  const pcm = fs.readFile(file);
  fs.unlink(file);
  const byteCount = pcm.byteLength;
  const decoded = await new OfflineAudioContext(1, 1, SR).decodeAudioData(
    pcm.buffer,
  );
  if (
    decoded.length >
    data.length + SR * (fx?.plugin === "uaudio_qi_reverb" ? 12 : 0.25)
  )
    throw Error("Unexpected LUNA bounce range");
  const audio = new Float32Array(data.length);
  audio.set(decoded.getChannelData(0).subarray(0, data.length));
  if (
    !audio.every(Number.isFinite) ||
    !audio.some((v) => Math.abs(v) > 0.00001)
  )
    throw Error("Empty LUNA render");
  if (fx)
    fx.settings = Object.fromEntries(
      Object.keys(fx.settings).map((key) => [
        key,
        rig.slots.get(fx.plugin).params.find((c) => c.id === key).real.value,
      ]),
    );
  return {
    data: normalize(audio),
    hz,
    gain,
    q,
    ...(fx || {
      plugin: "uaudio_qi_eq",
      op: "LUNA Channel EQ",
      settings: { hz, gain, q },
      why: "Shape the cut with a bell on band 4.",
    }),
    detail: fx
      ? Object.keys(fx.settings)
          .map(
            (key) =>
              key.replaceAll("_", " ") +
              " " +
              rig.slots.get(fx.plugin).params.find((c) => c.id === key).display
                .value,
          )
          .join(" / ")
      : hz + " Hz / " + gain + " dB / Q " + q,
    bytes: byteCount,
  };
}
function bootRig() {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error("Engine startup timeout")), 45000);
  });
  return Promise.race([webRig(), timeout]).finally(() => clearTimeout(timer));
}
function preparePrint(s) {
  if (!engineAvailable || s.printPromise) return s.printPromise;
  if (!rigPromise) {
    engineStatus("Loading LUNA Engine");
    rigPromise = bootRig();
  }
  s.printReady = false;
  const input = ensure(s, 4).data;
  const job = renderQueue
    .then(async () => {
      try {
        const rig = await rigPromise;
        if (!kit.includes(s) || s.stages[4]?.data !== input) return;
        const output = await printEQ(rig, s, input);
        output.chain = [{ ...output }];
        const fx = insertFor(s, output.data);
        try {
          const next = await printEQ(rig, s, output.data, fx);
          if (next.data.some((v, i) => Math.abs(v - output.data[i]) > 0.0001))
            output.chain.push(next);
        } catch (e) {
          console.warn(fx.op, e);
        }
        if (s.stages[4]?.data === input) s.print = output;
        engineStatus("LUNA Engine · WASM", true);
      } catch (e) {
        console.warn("Using local processing", e);
        engineStatus("Local DSP · LUNA Channel EQ unavailable");
      }
    })
    .finally(() => {
      if (s.stages[4]?.data === input) {
        s.printReady = true;
        if (active === s) showProcessor(s, stage, currentPass());
      }
    });
  return (s.printPromise = renderQueue = job);
}
engineStatus(
  engineAvailable ? "LUNA Engine  ·  LUNA Channel EQ on import" : "Origin  /  Local DSP",
);
if (engineAvailable && originChoice) {
  engineStatus("Loading LUNA Engine");
  rigPromise = bootRig();
  rigPromise.catch(() => engineStatus("Local DSP · LUNA unavailable"));
}
function readyForHandoff(s) {
  return !!s.data && typeof host?.sessions?.create === "function";
}
function showProcessor(s, k, info) {
  const eq = s.print;
  $("rack").hidden = false;
  $("toLuna").hidden = !(
    desktop &&
    host?.engine === "luna" &&
    readyForHandoff(s)
  );

  const nextInsert = eq && info.plugin ? (info.index + 1) % eq.chain.length : 0;
  $("jumpEQ").title = eq
    ? "Audition " + eq.chain[nextInsert].op
    : "LUNA inserts";
  $("processor").textContent = eq
    ? "LUNA ENGINE   /   " +
      (info.plugin
        ? "PASS " + (info.index + 1) + " OF " + eq.chain.length
        : eq.chain.length === 1
          ? "1 INSERT"
          : eq.chain.length + " INSERTS")
    : engineAvailable && !s.printReady
      ? "LUNA ENGINE"
      : "ORIGIN   /   LOCAL";
  $("tool").textContent = eq
    ? eq.chain.map((x) => x.op).join(" → ")
    : engineAvailable && !s.printReady
      ? "Loading LUNA Channel EQ"
      : "Filters";
  $("settings").textContent = eq
    ? "EQ   " +
      eq.hz +
      " Hz   " +
      (eq.gain > 0 ? "+" : "") +
      eq.gain +
      "\u00a0dB   Q\u00a0" +
      eq.q
    : engineAvailable && !s.printReady
      ? "Rendering…"
      : "HP  /  LP  /  Drive";

  $("share").textContent = "Play journey";
  $("jumpEQ").disabled = !eq;
  $("jumpEQ").classList.toggle("engaged", !!info.plugin);
  $("character").disabled = false;
  $("character").onclick = () => startBatch([s]);
  trace($("texture"), s.region.data, s.color);
  $("jumpEQ").onclick = () => {
    freeze();
    choose(s, 5, 1, nextInsert);
    hear(currentPass().data, $("hear"));
  };
  const canvas = $("response");
  canvas.hidden = !eq;
  if (eq) {
    const { w, h, g } = surface(canvas);
    g.strokeStyle = "#ffffff30";
    g.beginPath();
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    g.stroke();
    const peak = (Math.log(eq.hz / 20) / Math.log(1000)) * w;
    g.strokeStyle = s.color;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let x = 0; x < w; x++) {
      const ratio = (20 * 1000 ** (x / w)) / eq.hz;
      const db = eq.gain / (1 + ((ratio - 1 / ratio) * eq.q) ** 2);
      g.lineTo(x, h / 2 - db * h * 0.14);
    }
    g.stroke();
    g.fillStyle = s.color;
    g.beginPath();
    g.arc(peak, h / 2 - eq.gain * h * 0.14, 3, 0, tau);
    g.fill();
  }
}

// Desktop: an explicit handoff creates a separate project and an editable
// insert. Its settings are downstream of the WAV, never part of that download.
async function sendToLuna(client, s) {
  const channel = !client.plugins.byId("uaudio_qi_eq");
  const id = channel ? "uaudio_luna_channel" : "uaudio_qi_eq";
  if (!client.plugins.byId(id))
    throw Error("No supported equalizer found in LUNA.");
  const session = await client.sessions.create({
    name: "Origin — " + s.name.slice(0, 38),
  });
  await session.ready();
  const [track] = await session.newTrack({
    name: s.name,
    trackType: "audio",
    stemFormat: "stereo",
  });
  await track.loadStrip();
  const name = "Origin-" + s.type + ".wav";
  const src = await session.uploadFile({
    bytes: new File([wav(s.data, 0.9)], name, { type: "audio/wav" }),
    name,
  });
  await session.insertClip({
    trackUid: track.id,
    sourceUid: src.id,
    startTick: 0,
    stopTick: Math.round((src.length.value / 1e9) * 2 * Luna.TICKS_PER_BEAT),
    sourceStopNs: src.length.value,
  });
  const eq = await track.insert(id);
  await eq.controls.load();
  const ctl = (key) => eq.params.find((p) => p.id === key);
  if (channel) {
    const slot = ctl("slot_1"),
      choices = slot.displayValues.value;
    const index = choices.indexOf("Equalizer");
    if (index < 0) throw Error("LUNA Channel has no Equalizer module.");
    await slot.normalized.set(index / Math.max(1, choices.length - 1));
    await ctl("slot_1_power").real.set(true);
  }
  const prefix = channel ? "eq_" : "";
  const { hz, gain, q } = eqSettings(s);
  for (let b = 1; b <= 8; b++)
    await ctl(prefix + "b" + b + "_on").real.set(b === 4);
  for (const [key, value] of Object.entries({ type: 0, freq: hz, gain, q }))
    await ctl(prefix + "b4_" + key).real.set(value);
  await eq.setBypassed(false);
  return channel ? "LUNA Channel · Equalizer" : "LUNA Channel EQ";
}
