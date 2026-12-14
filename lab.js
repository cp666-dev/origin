const play = '<svg viewBox="0 0 24 24"><path d="M6 3L21 12 6 21Z"/></svg>',
  pause =
    '<svg viewBox="0 0 24 24"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>',
  save =
    '<svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>';
let context,
  node,
  voiceButton,
  when,
  duration,
  kit = [],
  active,
  stage = 5,
  progress = 1,
  busy = false,
  queue = [],
  speed = 1,
  stamp = 0,
  toast,
  revision = 0;
const palette = ["#ffa675", "#f5c570", "#90dacc", "#c4adff", "#ffc5dc"];
function notice(s) {
  clearTimeout(toast);
  $("toast").textContent = s;
  toast = setTimeout(() => ($("toast").textContent = ""), 3100);
}
function unlock() {
  context ??= new AudioContext();
  context.resume();
}
function stopSound() {
  if (node) {
    node.onended = null;
    node.gainNode.gain.setTargetAtTime(0, context.currentTime, 0.003);
    node.stop(context.currentTime + 0.02);
    node = null;
  }
  if (voiceButton && voiceButton !== $("before")) voiceButton.innerHTML = play;
  voiceButton = null;
  dirty = true;
  if ($("song").open) $("songPlay").textContent = "Play";
}
function hear(a, button = null, loop = false) {
  const same = node && button && voiceButton === button;
  unlock();
  stopSound();
  inspectingBefore = button === $("before");
  if (!a || same) return;
  const b = context.createBuffer(1, a.length, SR);
  b.copyToChannel(a, 0);
  if (!loop && !kit.some((s) => s.data === a)) soften(b.getChannelData(0));
  node = context.createBufferSource();
  node.buffer = b;
  node.loop = loop;
  const gain = context.createGain();
  gain.gain.value = busy ? previewGain(stage) : 0.55;
  node.gainNode = gain;
  node.connect(gain).connect(context.destination);
  node.start();
  when = context.currentTime;
  duration = a.length / SR;
  voiceButton = button;
  if (button && button !== $("before")) button.innerHTML = pause;
  node.onended = () => {
    if (button && button !== $("before")) button.innerHTML = play;
    node = null;
    voiceButton = null;
    dirty = true;
    trace($("inputWave"), source, "#33352e", -1, [
      active.region.a / source.length,
      active.region.end / source.length,
    ]);
  };
}
function download(name, data, type = "audio/wav") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
function fileBase(s) {
  return (
    String(kit.indexOf(s) + 1).padStart(2, "0") +
    "-" +
    s.name.replace(/[^a-z0-9#-]+/gi, "-") +
    (s.role ? "-" + pitchName(s.note) : "")
  );
}
function selected() {
  return kit.filter((s) => s.checked && s.data);
}
function explain() {
  const todo = kit.filter((s) => !s.data).length;
  const tip = $("tip");
  if ($("complete").disabled && kit.length) {
    tip.textContent = "Rendering the kit through LUNA…";
    return;
  }
  if (!todo) {
    tip.textContent = "Select a name to inspect its edits.";
  } else if (busy) {
    tip.textContent =
      "Creating samples… " +
      (kit.length - todo) +
      " of " +
      kit.length +
      " ready.";
  } else {
    tip.textContent = "Sample creation paused. ";
    const resume = document.createElement("button");
    resume.textContent = "Resume";
    resume.onclick = () => startBatch(kit.filter((s) => !s.data));
    tip.append(resume);
  }
}
function update() {
  explain();
  const chosen = selected(),
    ready = kit.filter((s) => s.data);
  $("count").textContent = String(kit.length).padStart(2, "0");
  $("selected").textContent =
    kit.filter((s) => s.checked).length + " selected · 44.1 kHz WAV";
  $("download").disabled = $("build").disabled =
    !chosen.length || kit.some((s) => s.checked && !s.data);
  $("complete").hidden = ready.length === kit.length;
  $("replay").hidden = ready.length !== kit.length;
  $("all").textContent = kit.every((s) => s.checked)
    ? "Clear selection"
    : "Select all";
}
const surprises = [
  "Reverse bell",
  "Space pluck",
  "Warm brass",
  "Dream pad",
  "Metallic tom",
  "Echo clap",
  "Dirty lead",
  "Reverse riser",
];
function surprise(previous) {
  const options = surprises.filter((x) => x !== previous);
  const name = options[Math.floor(Math.random() * options.length)];
  return { ...interpret(name), name };
}
$("roll").onclick = () => {
  const old = kit[3];
  const fresh = item(surprise(old.name), 3);
  fresh.row.firstChild.checked = fresh.checked = old.checked;
  startBatch([fresh, ...kit.filter((s) => s !== fresh && !s.data)]);
  update();
};
// A replay uses the retained buffers. A new take searches outside previous cuts.
const recentCuts = new Map();
let historyKey = "";
function item(spec, slot = kit.length) {
  const s = {
    ...spec,
    stages: [],
    checked: true,
    color: palette[slot % palette.length],
  };
  const previous = kit[slot];
  const key = historyKey + "-" + s.type;
  const history = recentCuts.get(key) || { anchors: [], count: 0 };
  s.takeNumber = ++history.count;
  s.variation =
    s.takeNumber === 1 ? 1 : 0.8 + 0.4 * ((s.takeNumber * 0.61803398875) % 1);
  if (s.drive < 4) s.drive *= s.variation;
  s.region = cutSample(s, [...kit.map((t) => t.region), ...history.anchors]);
  history.anchors.push({ anchor: s.region.anchor });
  if (history.anchors.length > 32) history.anchors.shift();
  recentCuts.set(key, history);
  if (recentCuts.size > 128) recentCuts.delete(recentCuts.keys().next().value);
  kit[slot] = s;
  const row = document.createElement("div");
  row.className = "sample";
  row.innerHTML =
    '<input type="checkbox" checked><button class="listen">' +
    play +
    '</button><button class="info"><b></b><span class="stats">Queued</span></button><canvas></canvas><button class="save" title="Download WAV">' +
    save +
    '</button><button class="reroll" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3.5 10a8.6 8.6 0 0 1 14.8-3.8L21 9m0-5v5h-5M20.5 14a8.6 8.6 0 0 1-14.8 3.8L3 15m0 5v-5h5"/></svg></button>';
  const [check, listen, info, graph, down, reroll] = row.children;
  reroll.ariaLabel = reroll.title = "Reroll " + s.name;
  reroll.onclick = () => rerollTake(s);
  check.ariaLabel = "Select " + s.name;
  listen.ariaLabel = "Play " + s.name;
  down.ariaLabel = "Download " + s.name;
  info.firstChild.textContent = s.name;
  info.title = "Inspect " + s.request;
  listen.disabled = down.disabled = info.disabled = true;
  check.onchange = () => {
    s.checked = check.checked;
    update();
  };
  listen.onclick = () => {
    if (busy) freeze();
    hear(s.data, listen);
  };
  graph.onclick = () => {
    if (s.data) listen.click();
  };
  info.onclick = () => {
    freeze();
    choose(s, 5);
    draw();
    if (innerWidth <= 800)
      document.querySelector(".scope").scrollIntoView({ behavior: "smooth" });
  };
  down.onclick = () => download(fileBase(s) + ".wav", wav(s.data, 0.9));
  s.row = row;
  if (previous) previous.row.replaceWith(row);
  else $("list").append(row);
  return s;
}
const steps = ["Cut", "Trim", "Speed", "Bend", "Tone", "Finish"];
function previewGain(k) {
  return [0.55, 0.55, 0.55, 0.55, 0.45, 0.55][k];
}
function soften(a) {
  const n = Math.min(Math.floor(a.length / 2), Math.round(0.004 * SR));
  for (let i = 0; i < n; i++) {
    const gain = 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
    a[i] *= gain;
    a[a.length - 1 - i] *= gain;
  }
  return a;
}
function bounds(s, k = 3, pass = null) {
  const start = s.region.a + (k ? s.trim?.start || 0 : 0);
  const edit = pass?.frames ? pass : k >= 3 ? s.stages[3] : null;
  const span = edit?.played
    ? Math.ceil(edit.frames[edit.played - 1]) + 1
    : s.region.end - start;
  return { start, endExclusive: Math.min(s.region.end, start + span) };
}
function sourceLabel(s, k, pass) {
  const b = bounds(s, k, pass);
  return "SOURCE   " + ms(b.start) + " – " + ms(b.endExclusive);
}
const ms = (n) => ((n * 1000) / SR).toFixed(1) + " ms";
function processStage(s, k) {
  if (s.stages[k]) return s.stages[k];
  const prior = s.stages[k - 1]?.data;
  s.extra = [];
  let result;
  if (k === 0) {
    const a = s.region;
    result = {
      data: a.data,
      op: a.reason,
      detail: ms(a.a) + " – " + ms(a.end),
      why:
        "Peak at " +
        ms(a.anchor) +
        ". Keep frames " +
        a.a.toLocaleString("en-US") +
        " through " +
        (a.end - 1).toLocaleString("en-US") +
        " of the original.",
    };
  } else if (k === 1) {
    const data = trimTape(prior, s);
    tapePlan(s);
    result = {
      data,
      op: "Set the start",
      detail: ms(data.length),
      why:
        "Keep the opening " +
        ms(s.trim.hold) +
        " at original speed. Drag the start line to choose another attack.",
    };
  } else if (k === 2 || k === 3) {
    const edits = tapeEdits(s.stages[1].data, s, k);
    result = edits.pop();
    s.extra = edits;
  } else if (k === 4) {
    const { data, lo, hi } = filterSample(prior, s);
    result = {
      data,
      op: "Soft clipping",
      detail: s.drive.toFixed(2) + "× drive",
      why: "Compress the peaks with a tanh curve, then bring the highest peak to full scale.",
    };
  } else {
    let input = prior;
    if (s.print) {
      for (const pass of s.print.chain) {
        s.extra.push({ ...pass });
        input = pass.data;
      }
    }
    const data = finishSample(input, s);
    result = {
      data,
      ...(s.reverse
        ? {
            op: "Reverse",
            detail: ms(data.length),
            why: "Read the shaped waveform from the last frame back to the first.",
          }
        : s.echo
          ? s.echoInfo
          : s.shape),
    };
    result.why += " Peak-normalise.";
    s.data = data;
    const [check, listen, info, graph, down] = s.row.children;
    s.row.querySelector(".reroll").disabled =
      listen.disabled =
      info.disabled =
      down.disabled =
        false;
    info.lastChild.textContent =
      (s.role ? pitchName(s.note) + "  ·  " : "") +
      s.duration.toFixed(2) +
      " s";
    trace(graph, s.data, "#525650");
    update();
  }
  result.passes = [...s.extra, { ...result }];
  result.passes.forEach((v, i) => {
    v.input = i ? s.extra[i - 1].data : prior || source;
    v.name = i ? s.extra[i - 1].op : k ? steps[k - 1] : "Original";
    v.index = i;
    if (v.frames) {
      v.input = s.stages[1].data;
      v.name = "Trimmed source";
    }
  });
  s.extra = null;
  s.stages[k] = result;
  return result;
}
function ensure(s, k) {
  for (let j = 0; j <= k; j++) processStage(s, j);
  return s.stages[k];
}

let passIndex = 0;
function previousAudio(s, k, item) {
  return item.index
    ? s.stages[k].passes[item.index - 1].data
    : k
      ? s.stages[k - 1].data
      : source;
}
const currentPass = () => active.stages[stage].passes[passIndex];
function choose(s, k, p = 1, index = -1) {
  active = s;
  stage = k;
  progress = p;
  const passes = ensure(s, k).passes;
  passIndex = index < 0 ? passes.length - 1 : index;
  const info = passes[passIndex];
  $("substeps").replaceChildren();
  $("substeps").hidden = passes.length === 1;
  if (passes.length > 1)
    passes.forEach((v, i) => {
      const b = document.createElement("button");
      b.textContent = v.op;
      b.setAttribute("aria-pressed", i === passIndex);
      b.onclick = () => {
        freeze();
        choose(s, k, 1, i);
        hear(v.data, $("hear"));
      };
      $("substeps").append(b);
    });
  $("originFrames").textContent = sourceLabel(s, k, info);
  for (let t of kit) t.row.classList.toggle("active", t === s);

  $("counter").textContent =
    "Sample " +
    String(kit.indexOf(s) + 1).padStart(2, "0") +
    "  /  " +
    String(kit.length).padStart(2, "0");
  $("target").classList.toggle("longName", s.name.length > 13);
  $("target").textContent = s.name;
  $("target").title = s.request;
  showProcessor(s, k, info);
  $("why").textContent = info.why;
  $("operation").textContent = info.frames
    ? (k === 2 ? "Playback speed" : "Pitch glide") + "  ·  " + info.op
    : info.op;
  $("detail").textContent = info.detail;

  $("time").textContent = (info.data.length / SR).toFixed(2) + "s";
  $("moveStart").hidden = k !== 1;
  if (k === 1) {
    $("moveStart").max = s.region.data.length - 1;
    $("moveStart").value = s.trim.start;
  }
  $("scope").ariaLabel = info.op + ". " + info.why;

  document.querySelector(".scope").style.setProperty("--accent", s.color);
  $("edits").hidden = $("newCut").hidden = !s.data;
  if (!s.data) s.row.querySelector(".stats").textContent = steps[k] + "…";
  $("pause").innerHTML = busy ? pause : play;
  $("pause").ariaLabel = busy ? "Pause transformation" : "Play transformation";
  [...$("phases").children].forEach((el, j) =>
    el.classList.toggle("active", j === k),
  );
  trace($("inputWave"), source, "#33352e", -1, [
    s.region.a / source.length,
    s.region.end / source.length,
  ]);
  dirty = true;
}
function freeze() {
  busy = false;
  stopSound();
  $("pause").innerHTML = play;
  $("pause").ariaLabel = "Play transformation";
  explain();
}
let inspectingBefore = false;
function begin(s, k = 0, index = 0) {
  stopSound();
  busy = true;
  choose(s, k, 0, index);
  if (k === 0) preparePrint(s);
  explain();
  stamp = performance.now();
  const list = $("list");
  if (
    s.row.offsetTop < list.scrollTop ||
    s.row.offsetTop + s.row.offsetHeight > list.scrollTop + list.clientHeight
  )
    list.scrollTop = s.row.offsetTop;
  hear(currentPass().data);
}
function startBatch(items) {
  freeze();
  queue = items.slice(1);
  begin(items[0]);
}
let dirty = true;
function draw() {
  if (!active) return;
  const current = currentPass();
  const playing =
    node &&
    !node.loop &&
    (busy || voiceButton === $("hear") || inspectingBefore);
  const at = playing
    ? limit((context.currentTime - when) / duration, 0, 1)
    : -1;
  drawEdit(active, stage, at, inspectingBefore && playing);
  trace(
    $("resultWave"),
    current.data,
    active.color,
    inspectingBefore ? -1 : at,
  );
  [...$("phases").children].forEach((el, j) =>
    el.style.setProperty(
      "--progress",
      (j < stage
        ? 100
        : j > stage
          ? 0
          : (100 * (passIndex + progress)) /
            active.stages[stage].passes.length) + "%",
    ),
  );
  dirty = false;
}
$("before").onclick = () => {
  freeze();

  hear(previousAudio(active, stage, currentPass()), $("before"));
};
$("newCut").onclick = () => rerollTake(active);
function rerollTake(old) {
  const fresh = item(
    { ...interpret(old.request), name: old.name },
    kit.indexOf(old),
  );
  fresh.row.firstChild.checked = fresh.checked = old.checked;
  startBatch([fresh, ...kit.filter((t) => t !== fresh && !t.data)]);
  update();
}
const moveStart = $("moveStart");
moveStart.oninput = () => {
  freeze();
  dirty = true;
  $("detail").textContent = ms(+moveStart.value) + " start";
};
async function shiftStart(offset) {
  freeze();
  const s = active;
  if (
    offset !== undefined &&
    !s.region.data.subarray(offset).some((v) => Math.abs(v) > 0.0001)
  ) {
    notice("Select a section with audio.");
    choose(s, 1);
    return;
  }
  s.trimOffset = offset;
  s.stages.length = 1;
  s.printPromise = null;
  s.print = null;
  s.data = null;
  ensure(s, 1);
  choose(s, 1);
  s.row.querySelectorAll("button").forEach((b) => (b.disabled = true));
  update();
  if (engineAvailable) {
    const pending = preparePrint(s);
    await pending;
    if (!kit.includes(s) || s.printPromise !== pending) return;
  }
  ensure(s, 5);
  if (active !== s || stage !== 1) return;
  choose(s, 1);
  hear(s.stages[1].data, $("hear"));
}
moveStart.onchange = () => shiftStart(+moveStart.value);
moveStart.ondblclick = () => shiftStart(undefined);
moveStart.onkeydown = (e) => {
  if (e.key === "Escape") shiftStart(undefined);
};
$("edits").onclick = () => {
  const files = {};
  const s = active;
  const saveBuffer = (data) => {
    const peak = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    return wav(data, 0.9 / Math.max(1, peak));
  };
  const { a, end, anchor, reference, reason } = s.region;
  files["Source.json"] = fflate.strToU8(
    JSON.stringify(
      {
        source: $("name").textContent,
        request: s.request,
        take: s.takeNumber,
        sourceFrames: source.length,
        processing:
          "Mono 44100 Hz, source peak-normalised. Frame indices start at zero. Upper bounds excluded.",
        peakGain: "WAV gain 0.9 divided by max(1, absolute peak)",
        originalFragment: "1-Cut.wav",
        sampleRate: SR,
        cutStart: a,
        cutEndExclusive: end,
        anchor,
        reference,
        reason,
        originalFrames: bounds(s),
        trim: s.trim,
        readRates: s.rates,

        drive: s.drive,
        engine: s.print
          ? {
              name: "LUNA Engine",
              plugin: s.print.plugin,
              chain: s.print.chain.map(({ plugin, settings, why, detail }) => ({
                plugin,
                settings,
                why,
                detail,
              })),
              band: 4,
              frequency: s.print.hz,
              gain: s.print.gain,
              q: s.print.q,
            }
          : null,

        attack: s.attack,
        decay: s.decay,
        edits: s.stages.flatMap((item) =>
          item.passes.map(({ op, why, detail }) => ({ op, why, detail })),
        ),
      },
      null,
      2,
    ),
  );
  files["Trace/trimmed.f32"] = new Uint8Array(s.stages[1].data.buffer);
  files["Trace/readme.txt"] = fflate.strToU8(
    "Little-endian raw arrays. Each .f64 gives the fractional index in trimmed.f32 for each output frame. -1 means silence. Linear interpolation with end taper. verify.py reconstructs the pre-filter WAVs from these coordinates.",
  );
  files["Trace/verify.py"] = fflate.strToU8(proofScript);
  for (let k of [2, 3])
    s.stages[k].passes.forEach((v, i) => {
      const base = k + 1 + "." + (i + 1);
      files["Trace/" + base + ".f64"] = new Uint8Array(v.frames.buffer);
      files["Trace/" + base + ".f32"] = new Uint8Array(v.data.buffer);
    });
  s.stages.forEach((item, i) =>
    item.passes.slice(0, -1).forEach((v, j) => {
      files["Details/" + (i + 1) + "." + (j + 1) + "-" + v.op + ".wav"] =
        saveBuffer(v.data);
    }),
  );
  active.stages.forEach(
    (item, i) => (files[i + 1 + "-" + steps[i] + ".wav"] = wav(item.data, 0.9)),
  );
  download(
    fileBase(active) + "-edits.zip",
    fflate.zipSync(files, { level: 0 }),
    "application/zip",
  );
};
const stageTime = () =>
  Math.max(
    [1550, 1250, 670, 730, 1450, 1600][stage],
    ((currentPass().played || currentPass().data.length) * 1000) / SR + 245,
  );
let lastFrame = 0;
function animate(t) {
  requestAnimationFrame(animate);
  if (!active || document.hidden || t - lastFrame < 32) return;
  lastFrame = t;
  if (busy) {
    const length = Math.max(
      stageTime() / speed,
      ((currentPass().played || currentPass().data.length) * 1000) / SR + 90,
    );
    progress = limit((t - stamp) / length, 0, 1);
    dirty = true;
    if (progress === 1) {
      if (passIndex + 1 < active.stages[stage].passes.length)
        begin(active, stage, passIndex + 1);
      else if (stage === 4 && engineAvailable && !active.printReady) return;
      else if (stage < 5) begin(active, stage + 1);
      else if (queue.length) begin(queue.shift());
      else {
        busy = false;
        $("pause").innerHTML = play;
        $("pause").ariaLabel = "Replay transformation";
      }
    }
  }
  if (dirty || (node && !node.loop)) draw();
  if (node && voiceButton === $("audition"))
    trace(
      $("inputWave"),
      source,
      "#33352e",
      (context.currentTime - when) / duration,
    );
  if ($("song").open && node?.loop)
    paintSong(((context.currentTime - when) / duration) % 1);
}
for (let j = 0; j < steps.length; j++) {
  const b = document.createElement("button");
  b.className = "phase";
  b.textContent = steps[j];
  b.onclick = async () => {
    freeze();
    if (j === 5 && engineAvailable) {
      const s = active;
      await preparePrint(s);
      if (active !== s) return;
    }
    choose(active, j);
    hear(currentPass().data, $("hear"));
  };
  $("phases").append(b);
}
$("pause").onclick = () => {
  if (busy) {
    freeze();
    return;
  }
  if (progress >= 1 && stage === 5) {
    queue = kit.filter((s) => !s.data && s !== active);
    begin(queue.shift() || active);
    return;
  }
  begin(active, stage, passIndex);
};
$("fast").onclick = () => {
  const prior = speed;
  speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
  $("fast").textContent = speed + "×";
  stamp = performance.now() - ((performance.now() - stamp) * prior) / speed;
};
$("replay").onclick = () => startBatch(kit);
$("hear").innerHTML = $("audition").innerHTML = play;
$("hear").onclick = () => {
  if (busy) freeze();
  hear(currentPass().data, $("hear"));
};
$("audition").onclick = $("inputWave").onclick = () => {
  if (busy) freeze();
  hear(source, $("audition"));
};
$("complete").onclick = async () => {
  freeze();
  queue = [];
  if (engineAvailable) {
    const current = kit.slice();
    $("complete").disabled = true;
    $("complete").textContent = "Rendering…";
    explain();
    await Promise.all(current.map(preparePrint));
    $("complete").disabled = false;
    $("complete").textContent = "Skip to kit";
    if (kit.length !== current.length || kit.some((s, i) => s !== current[i])) {
      explain();
      return;
    }
  }
  kit.forEach((s) => ensure(s, 5));
  choose(active, 5);
  draw();
};
$("all").onclick = () => {
  const checked = !kit.every((s) => s.checked);
  kit.forEach((s) => {
    s.checked = checked;
    s.row.firstChild.checked = checked;
  });
  update();
};
$("download").onclick = () =>
  download(
    "Origin-Kit.zip",
    fflate.zipSync(
      Object.fromEntries(
        selected().map((s) => [fileBase(s) + ".wav", wav(s.data, 0.9)]),
      ),
      { level: 0 },
    ),
    "application/zip",
  );
function create(text) {
  const spec = interpret(text);
  if (!spec) {
    $("hint").textContent =
      "Try kick, snare, 808, brass, hi-hat, tom, clap, bell, pad, pluck, riser or lead.";
    return;
  }
  $("hint").textContent = "";
  $("request").value = "";
  spec.name = text.trim().replace(/^./, (c) => c.toUpperCase());
  const s = item(spec);
  const todo = kit.filter((t) => t !== s && !t.data);
  startBatch([s, ...todo]);
  update();
  if (innerWidth <= 800)
    document.querySelector(".scope").scrollIntoView({ behavior: "smooth" });
}
$("prompt").onsubmit = (e) => {
  e.preventDefault();
  create($("request").value);
};
for (let text of ["Hi-hat", "Brass", "Warm pad"]) {
  const b = document.createElement("button");
  b.textContent = "+ " + text;
  b.onclick = () => create(text);
  $("suggestions").append(b);
}
function loadSample(data, name) {
  freeze();
  analyse(data);
  let hash = 2166136261;
  for (const v of source)
    hash = Math.imul(hash ^ Math.round(v * 32767), 16777619);
  historyKey = source.length + "-" + hash;
  $("feedback").textContent = "";
  $("fileLabel").textContent = "Replace file";
  $("scope").tabIndex = 0;
  $("lab")
    .querySelectorAll("button,input")
    .forEach((el) => (el.disabled = false));
  document.body.classList.remove("empty");
  $("hint").textContent = $("request").value = "";
  window.scrollTo(0, 0);
  $("name").textContent = name;
  $("name").title = name;
  $("metadata").textContent =
    (source.length / SR).toFixed(2) +
    " s  ·  " +
    (fundamental ? Math.round(fundamental) + " Hz peak" : "Broadband");
  $("list").replaceChildren();
  kit = [];
  queue = [];
  ["kick", "snare", "808"].forEach((key) => item(interpret(key)));
  item(surprise());
  $("roll").hidden = false;
  startBatch(kit);
  update();
}
async function loadFile(file) {
  if (!file) return;
  unlock();
  const rev = ++revision;
  $("feedback").textContent = "Reading your audio…";
  $("startImport").setAttribute("aria-busy", "true");
  try {
    const b = await context.decodeAudioData(await file.arrayBuffer());
    const offline = new OfflineAudioContext(
      1,
      Math.max(1, Math.floor(SR * Math.min(b.duration, 8))),
      SR,
    );
    const n = offline.createBufferSource();
    n.buffer = b;
    n.connect(offline.destination);
    n.start();
    const data = (await offline.startRendering()).getChannelData(0);
    if (rev !== revision) return;
    if (!data.some((x) => Math.abs(x) > 0.0001)) throw Error("silent");
    loadSample(data, file.name.replace(/\.[^.]*$/, ""));
    if (b.duration > 8) notice("Using the first eight seconds");
  } catch (e) {
    if (rev !== revision) return;
    const message =
      e.message === "silent"
        ? "The first eight seconds are silent. Choose another recording."
        : "Couldn’t read that file. Try a WAV, MP3 or M4A.";
    if (kit.length) {
      $("feedback").textContent = "";
      notice(message);
    } else $("feedback").textContent = message;
  } finally {
    if (rev === revision) $("startImport").removeAttribute("aria-busy");
  }
}
$("startImport").onclick = $("browse").onclick = () => $("choose").click();
$("choose").onchange = (e) => {
  loadFile(e.target.files[0]);
  e.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  if (!document.querySelector("dialog[open]"))
    document.body.classList.add("dropping");
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove("dropping");
};
window.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("dropping");
  if (!document.querySelector("dialog[open]"))
    loadFile(e.dataTransfer.files[0]);
};
document
  .querySelectorAll(".close")
  .forEach((el) => (el.onclick = () => el.closest("dialog").close()));
let tracks = [],
  take = 0,
  beatLength = 0;
function activeTracks() {
  return tracks.filter(
    (t) => !t.mute && (!tracks.some((t) => t.solo) || t.solo),
  );
}
function mix() {
  const a = new Float32Array(beatLength);
  for (const t of activeTracks())
    for (let j = 0; j < a.length; j++) a[j] += t.data[j] * t.level;
  return normalize(a);
}
function playSong() {
  if (node?.loop) {
    stopSound();
    return;
  }
  hear(mix(), null, true);
  $("songPlay").textContent = "Stop";
}
function paintSong(at = 0) {
  tracks.forEach((t) => {
    const { w, h, g } = surface(t.canvas);
    for (let j = 0; j < 32; j++) {
      g.fillStyle = j % 4 ? "#0000000d" : "#0000002c";
      g.fillRect((j * w) / 32, 0, 1, h);
    }
    const low = Math.min(...t.notes.map((n) => n.note)),
      high = Math.max(...t.notes.map((n) => n.note));
    g.globalAlpha = activeTracks().includes(t) ? 1 : 0.23;
    for (let { note, step, duration } of t.notes) {
      g.fillStyle = t.item.role === 0 ? "#ea5718" : "#323932";
      const y =
        high === low ? h / 2 : 8 + ((high - note) * (h - 16)) / (high - low);
      g.fillRect(
        (step * w) / 128,
        y - 2,
        Math.max(3, (duration * w) / 128 - 1),
        5,
      );
    }
    g.globalAlpha = 1;
    g.fillStyle = "#ff4816";
    g.fillRect(at * w, 0, 1.5, h);
  });
}
function compose() {
  const running = node?.loop;
  stopSound();
  const bpm = +$("bpm").value,
    items = selected();
  beatLength = Math.round((SR * 1920) / bpm);
  const patterns = kitScore(items, $("groove").selectedIndex, take, bpm);
  $("score").replaceChildren();
  tracks = items.map((s, i) => {
    const notes = patterns[i],
      data = renderKitTrack(s, notes, beatLength);
    const row = document.createElement("div");
    row.className = "track";
    row.innerHTML =
      '<label></label><button title="Mute">M</button><button title="Solo">S</button><canvas></canvas>';
    row.firstChild.textContent = s.name;
    $("score").append(row);
    const t = {
      item: s,
      notes,
      data: normalize(data),
      level: [0.9, 0.76, 0.58, 0.52][s.role],
      canvas: row.lastChild,
    };
    ["mute", "solo"].forEach(
      (k, j) =>
        (row.children[1 + j].onclick = (e) => {
          t[k] = !t[k];
          e.currentTarget.classList.toggle("on", t[k]);
          paintSong();
          const empty = !activeTracks().length;
          $("movie").disabled =
            $("stems").disabled =
            $("mix").disabled =
            $("songPlay").disabled =
              empty;
          if (node?.loop) {
            stopSound();
            if (!empty) playSong();
          }
        }),
    );
    return t;
  });
  $("movie").disabled =
    $("stems").disabled =
    $("mix").disabled =
    $("songPlay").disabled =
      false;
  $("take").textContent = "Take 0" + (take + 1) + " ↻";
  paintSong();
  if (running) playSong();
}
$("build").onclick = () => {
  freeze();
  showMixTip(selected());
  $("song").showModal();
  compose();
};
$("song").onclose = () => stopSound();
$("songPlay").onclick = playSong;
$("groove").onchange = () => {
  $("bpm").value = [132, 91, 76][$("groove").selectedIndex];
  take = 0;
  compose();
};
$("take").onclick = () => {
  take = (take + 1) % 4;
  compose();
};
$("bpm").onchange = () => {
  $("bpm").value = limit(Math.round(+$("bpm").value) || 132, 60, 170);
  compose();
};
$("mix").onclick = () =>
  download("Origin-" + $("bpm").value + "bpm.wav", wav(mix(), 0.83));
$("stems").onclick = () => {
  const files = {};
  const list = activeTracks();
  for (const t of list) {
    const name = fileBase(t.item);
    files[name + ".wav"] = wav(t.data, t.level / list.length);
    files[name + ".mid"] = midi(t.notes, t.item.role, +$("bpm").value);
  }
  download(
    "Origin-Stems-" + $("bpm").value + "bpm.zip",
    fflate.zipSync(files, { level: 0 }),
    "application/zip",
  );
};
window.addEventListener("keydown", (e) => {
  if (
    active &&
    !$("recording").open &&
    !$("upgrade").open &&
    e.code === "Space" &&
    !e.repeat &&
    !["INPUT", "SELECT", "BUTTON"].includes(e.target.tagName)
  ) {
    e.preventDefault();
    if ($("song").open) $("songPlay").click();
    else $("pause").click();
  }
});
window.addEventListener("resize", () => {
  if (!active) return;
  showProcessor(active, stage, currentPass());
  dirty = true;
  trace($("inputWave"), source, "#33352e");
  kit.forEach((s) => trace(s.row.querySelector("canvas"), s.data, "#3d403b"));
  if ($("song").open) paintSong();
});

$("pause").innerHTML = play;
$("scope").tabIndex = -1;
$("lab")
  .querySelectorAll("button,input")
  .forEach((el) => {
    el.disabled = el.id !== "browse" && el.id !== "startImport";
  });
$("inputWave").onclick = () => {
  if (!active) $("choose").click();
  else $("audition").click();
};
if (matchMedia("(pointer:coarse)").matches)
  $("startImport").querySelector("span").textContent =
    "Tap to choose an audio file";
requestAnimationFrame(animate);

const proofScript = String.raw`from pathlib import Path
import struct
root=Path(__file__).parent
def read(path,fmt):
    return [x for x, in struct.iter_unpack("<"+fmt,path.read_bytes())]
a=read(root/"trimmed.f32","f")
for path in sorted(root.glob("*.f64")):
    expected=read(path.with_suffix(".f32"),"f")
    coords=read(path,"d")
    assert len(coords)==len(expected)
    last=-1
    error=0
    for i,p in enumerate(coords):
        x=0
        if p>=0:
            assert last<p<len(a)
            last=p
            j=int(p)
            x=(a[j]+(a[min(j+1,len(a)-1)]-a[j])*(p-j))*min(1,(len(a)-1-p)/min(120,len(a)*.06),(len(expected)-1-i)/96)
        else:
            last=len(a)
        error=max(error,abs(expected[i]-x))
    assert error<1e-6
    print(path.name,error)
`;
