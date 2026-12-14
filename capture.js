// Portrait recap uses the exact one-shots and arrangement buffers the user picked.
let capture = null;
function recapAudio(items) {
  const bar = Math.round(beatLength / 8);
  const scenes = [];
  let total = 0;
  function add(n, phase, data, gain, length, edit) {
    scenes.push({ n, phase, data, gain, length, at: total, edit });
    total += length;
  }
  add(0, 0, source, 0.55, source.length + Math.round(SR * 0.45));
  items.forEach(({ item }, index) =>
    item.stages.forEach((stage, k) =>
      stage.passes.forEach((edit) =>
        add(
          index + 1,
          k,
          edit.data,
          previewGain(k),
          Math.max(
            Math.round((edit.frames ? 0.88 : 1.8) * SR),
            (edit.played || edit.data.length) + Math.round(0.32 * SR),
          ),
          edit,
        ),
      ),
    ),
  );
  add(items.length + 1, 0, mix(), 0.85, bar * 2);
  const film = new Float32Array(total);
  for (const scene of scenes) {
    const a =
      scene.phase === 5 && scene.data === items[scene.n - 1].item.data
        ? scene.data
        : soften(scene.data.slice(0, scene.length));
    for (let i = 0; i < a.length; i++) film[scene.at + i] = a[i] * scene.gain;
  }
  return { film, scenes };
}
function drawRecap(movie, t) {
  const g = $("portrait").getContext("2d"),
    frame = Math.max(0, t * SR);
  const scene =
    movie.scenes.find((x) => x.at + x.length > frame) || movie.scenes.at(-1);
  const { n, phase, at, length, edit } = scene,
    q = limit((frame - at) / length, 0, 1),
    end = n === movie.items.length + 1;
  const s = movie.items[n - 1]?.item,
    accent = s?.color || "#ff7136";
  const target = s?.name || (end ? "Arrangement" : $("name").textContent);
  g.fillStyle = "#101211";
  g.fillRect(0, 0, 720, 1280);
  function text(label, x, y, font, color = "#f1ede6", width = 620) {
    g.font = font;
    g.fillStyle = color;
    g.fillText(label, x, y, width);
  }
  text("origin", 50, 110, "800 50px M");
  text("SAMPLE LAB", 235, 107, "18px P", accent);
  text(
    String(n).padStart(2, "0") +
      " / " +
      String(movie.items.length + 1).padStart(2, "0"),
    570,
    105,
    "17px P",
  );

  text(
    s
      ? edit.plugin
        ? "LUNA ENGINE"
        : steps[phase].toUpperCase()
      : end
        ? movie.items.length + " ONE-SHOTS   /   " + $("bpm").value + " BPM"
        : "ORIGINAL SOUND",
    50,
    225,
    "21px P",
    accent,
  );
  if (s) text(sourceLabel(s, phase, edit), 232, 225, "17px P", "#cecac2", 422);
  text(target.slice(0, 32), 48, 328, "700 94px M");
  const view = movie.view,
    v = view.getContext("2d");
  v.fillStyle = "#101211";
  v.fillRect(0, 0, view.width, view.height);
  if (!end) {
    const playhead = (frame - at) / scene.data.length;
    if (s) drawEdit(s, phase, playhead > 1 ? -1 : playhead, false, view, edit);
    else {
      plotWave(v, source, 25, 245, 620, 350, "#fe834e");
      v.fillStyle = "#ffffff";
      v.fillRect(25 + 620 * Math.min(1, playhead), 45, 2, 400);
    }
    g.drawImage(view, 25, 358, 670, 492);
    if (s) {
      const words = edit.why.split(" ");
      let line = "";
      g.font = "20px M";
      while (words.length && g.measureText(line + words[0]).width < 614)
        line += words.shift() + " ";
      text(line, 52, 1017, "20px M", accent);
      text(words.join(" "), 52, 1042, "20px M", accent);
    }
    text(
      s
        ? (edit.frames ? steps[phase] + "   " : "") + edit.op
        : "Scan the waveform",
      52,
      930,
      "650 36px M",
    );
    text(
      s
        ? edit.detail
        : source.length / SR > 0
          ? (source.length / SR).toFixed(2) + " s   /   44.1 kHz"
          : "",
      52,
      981,
      "21px P",
      "#b8b8ae",
    );
  } else {
    const row = Math.min(105, 568 / movie.items.length),
      start = 665 - (movie.items.length * row) / 2;
    movie.items.forEach((track, i) => {
      const y = start + row * i;
      text(
        track.item.name,
        48,
        y + row * 0.54,
        "600 21px M",
        track.item.color,
        132,
      );
      g.fillStyle = "#ffffff26";
      g.fillRect(192, y, 470, 1);
      for (const e of track.notes)
        if (e.step < 32) {
          g.fillStyle = e.step < q * 32 ? track.item.color : "#7d7d75";
          g.fillRect(
            192 + (e.step * 470) / 32,
            y + row * (0.32 + (e.note % 12) * 0.031),
            (Math.min(32 - e.step, e.duration) * 470) / 32,
            Math.min(7, row * 0.12),
          );
        }
    });
    g.fillStyle = accent;
    g.fillRect(192 + 470 * q, start, 2, row * movie.items.length);
  }
  const a = movie.film;
  for (let j = 0; j < 154; j++) {
    let peak = 0;
    for (
      let i = Math.floor((length * j) / 154);
      i < (length * (j + 1)) / 154;
      i += 4
    )
      peak = Math.max(peak, Math.abs(a[at + i] || 0));
    g.fillStyle = j / 154 <= q ? accent : "#595b56";
    const h = 1 + 100 * Math.sqrt(peak);
    g.fillRect(50 + j * 4, 1102 - h / 2, 2.6, h);
  }
}
function endCapture(keep) {
  if (!capture) return;
  const m = capture;
  capture = null;
  m.keep = keep;
  cancelAnimationFrame(m.raf);
  if (m.recorder.state !== "inactive") m.recorder.stop();
  m.node.stop();
  $("recording").close();
}
function recordRecap() {
  if (capture || !activeTracks().length) return;
  let stream;
  try {
    $("recordStatus").textContent = "";
    unlock();
    stopSound();
    const type = [
      "video/mp4;codecs=avc1.42001f,mp4a.40.2",
      "video/webm;codecs=vp9,opus",
      "video/webm",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type || !$("portrait").captureStream) throw Error();
    const items = activeTracks(),
      { scenes, film } = recapAudio(items),
      view = document.createElement("canvas");
    view.width = 670;
    view.height = 492;
    const b = context.createBuffer(1, film.length, SR);
    b.copyToChannel(film, 0);
    const src = context.createBufferSource(),
      destination = context.createMediaStreamDestination();
    src.buffer = b;
    src.connect(destination);
    src.connect(context.destination);
    stream = $("portrait").captureStream(30);
    stream.addTrack(destination.stream.getAudioTracks()[0]);
    const recorder = new MediaRecorder(stream, {
        mimeType: type,
        videoBitsPerSecond: 5100000,
      }),
      chunks = [];
    const m = (capture = {
      recorder,
      node: src,
      items,
      film,
      scenes,
      view,
      keep: false,
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (m.keep && chunks.length)
        download(
          "Origin-Sample-Lab." + (type.includes("mp4") ? "mp4" : "webm"),
          new Blob(chunks, { type }),
          type,
        );
    };
    recorder.onerror = () => {
      endCapture(false);
      $("recordStatus").textContent = "Recording unavailable in this browser.";
    };
    $("recording").showModal();
    drawRecap(m, 0);
    recorder.start();
    const start = context.currentTime + 0.035;
    src.onended = () => {
      if (capture === m) endCapture(true);
    };
    src.start(start);
    function tick() {
      if (capture !== m) return;
      const t = context.currentTime - start;
      $("recordLabel").textContent =
        "Recording · " + Math.max(0, Math.ceil(film.length / SR - t)) + "s";
      drawRecap(m, t);
      m.raf = requestAnimationFrame(tick);
    }
    tick();
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    capture = null;
    if ($("recording").open) $("recording").close();
    $("recordStatus").textContent =
      "Video recording requires a browser with canvas capture. Try Chrome.";
  }
}
$("movie").onclick = recordRecap;
$("cancel").onclick = () => endCapture(false);
$("recording").oncancel = (e) => {
  e.preventDefault();
  endCapture(false);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && capture) {
    endCapture(false);
    $("recordStatus").textContent =
      "Recording cancelled. Keep Origin visible while recording.";
  }
});
