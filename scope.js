const $ = (id) => document.getElementById(id);
function surface(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(devicePixelRatio, 2);
  if (
    canvas.width !== Math.floor(w * d) ||
    canvas.height !== Math.floor(h * d)
  ) {
    canvas.width = w * d;
    canvas.height = h * d;
  }
  const g = canvas.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return { w, h, g };
}
function trace(canvas, data, color, at = -1, region = null) {
  const { g, w, h } = surface(canvas);
  if (!w || !data) return;
  if (region) {
    g.fillStyle = "#fc56191a";
    g.fillRect(w * region[0], 0, Math.max(2, w * (region[1] - region[0])), h);
  }
  const stride = w < 165 ? 2 : 3;
  for (let i = 0; i < w; i += stride) {
    let peak = 0;
    const end = Math.min(
      data.length,
      Math.ceil(((i + stride) * data.length) / w),
    );
    for (let j = Math.floor((i * data.length) / w); j < end; j++)
      peak = Math.max(peak, Math.abs(data[j]));
    const size = Math.max(1.3, h * 0.93 * Math.pow(peak, 0.63));
    g.fillStyle = i / w < at ? "#ff581e" : color;
    g.fillRect(i, (h - size) / 2, stride * 0.66, size);
  }
  if (region) {
    g.fillStyle = "#ff5413";
    for (let x of region) g.fillRect(x * w, 0, 1.5, h);
  }
  if (canvas.id === "inputWave" && active && kit.includes(active)) {
    for (const t of kit) {
      const x = Math.floor((w * t.region.anchor) / data.length);
      g.fillStyle = t === active ? "#ef5412" : "#65665f";
      g.fillRect(x, 0, t === active ? 2 : 1, 9);
      if (t === active && stage >= 1 && t.trim) {
        const r = bounds(t, stage, currentPass());
        g.fillStyle = "#ff531859";
        g.fillRect(
          (w * r.start) / data.length,
          0,
          Math.max(2, (w * (r.endExclusive - r.start)) / data.length),
          h,
        );
      }
    }
  }
  if (at >= 0) {
    g.fillStyle = "#fc5715";
    g.fillRect(at * w, 0, 1.5, h);
  }
}
const W = 192,
  H = 77,
  N = 4096,
  windowFn = Float32Array.from(
    { length: N },
    (_, i) => 0.5 - 0.5 * Math.cos((tau * i) / N),
  );
const levelsCache = new WeakMap();
function spectrum(data) {
  if (levelsCache.has(data)) return levelsCache.get(data);
  const map = new Float32Array(W * H),
    r = new Float32Array(N),
    im = new Float32Array(N);
  let peak = 0,
    strongest = 0;
  for (let x = 0; x < W; x++) {
    const offset = Math.round((x * (data.length - 1)) / (W - 1) - N / 2);
    im.fill(0);
    for (let i = 0; i < N; i++) r[i] = (data[offset + i] || 0) * windowFn[i];
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        const tmp = r[i];
        r[i] = r[j];
        r[j] = tmp;
      }
    }
    for (let size = 2; size <= N; size *= 2) {
      const half = size / 2;
      for (let i = 0; i < half; i++) {
        const a = (-tau * i) / size,
          cs = Math.cos(a),
          sn = Math.sin(a);
        for (let j = i; j < N; j += size) {
          const k = j + half,
            real = cs * r[k] - sn * im[k],
            imag = cs * im[k] + sn * r[k];
          r[k] = r[j] - real;
          im[k] = im[j] - imag;
          r[j] += real;
          im[j] += imag;
        }
      }
    }
    // Estimate the strongest spectral peak before log-band grouping.
    const magnitude = (j) => r[j] * r[j] + im[j] * im[j];
    for (let j = 3; j < 1522; j++) {
      const power = magnitude(j);
      if (
        power <= strongest ||
        power < magnitude(j - 1) ||
        power < magnitude(j + 1)
      )
        continue;
      strongest = power;
      const l = Math.sqrt(magnitude(j - 1)),
        c = Math.sqrt(power),
        right = Math.sqrt(magnitude(j + 1));
      map.peakHz =
        ((j + (0.5 * (l - right)) / (l - 2 * c + right || 1)) * SR) / N;
    }
    for (let y = 0; y < H; y++) {
      const bin = (32 * 2 ** ((9 * y) / (H - 1)) * N) / SR;
      let power = 0;
      for (let j = Math.round(bin * 0.961); j <= Math.round(bin * 1.04); j++)
        power = Math.max(power, r[j] * r[j] + im[j] * im[j]);
      peak = Math.max(peak, power);
      map[y * W + x] = power;
    }
  }
  for (let i = 0; i < map.length; i++)
    map[i] = limit(
      1 + Math.log10(Math.max(1e-10, map[i] / (peak || 1))) / 7.5,
      0,
      1,
    );
  map.duration = data.length / SR;
  levelsCache.set(data, map);
  return map;
}
// The two time axes are independent. Draw signed min/max pairs so the
// display preserves short transients at every zoom level.
function plotWave(g, a, x, y, w, h, color, start = 0, end = a.length) {
  const step = (end - start) / w;
  g.strokeStyle = color;
  g.lineWidth = 1.2;
  g.beginPath();
  for (let u = 0; u < w; u++) {
    const i = Math.floor(start + u * step);
    let lo = a[i] || 0,
      hi = lo;
    for (let j = i + 1; j < Math.min(end, start + (u + 1) * step); j++) {
      lo = Math.min(lo, a[j]);
      hi = Math.max(hi, a[j]);
    }
    if (step < 2) g.lineTo(x + u, y - lo * h * 0.47);
    else {
      g.moveTo(x + u, y - hi * h * 0.47 - 0.5);
      g.lineTo(x + u, y - lo * h * 0.47 + 0.5);
    }
  }
  g.stroke();
}
function heatMap(map, tint) {
  if (map.tile) return map.tile;
  const tile = document.createElement("canvas");
  tile.width = W;
  tile.height = H;
  const g = tile.getContext("2d"),
    pixels = g.createImageData(W, H);
  const rgb = tint.match(/\w\w/g).map((v) => parseInt(v, 16));
  for (let i = 0; i < map.length; i++) {
    const amp = map[i] ** 1.6;
    const j = ((H - 1 - Math.floor(i / W)) * W + (i % W)) * 4;
    for (let c = 0; c < 3; c++)
      pixels.data[j + c] =
        [19, 23, 24][c] + amp * rgb[c] + Math.max(0, amp - 0.76) * 240;
    pixels.data[j + 3] = 255;
  }
  g.putImageData(pixels, 0, 0);
  return (map.tile = tile);
}
function drawEdit(
  s,
  k,
  at,
  before = false,
  canvas = null,
  item = currentPass(),
) {
  const { w, h, g } = canvas
    ? { w: canvas.width, h: canvas.height, g: canvas.getContext("2d") }
    : surface($("scope"));
  if (!w || !h) return;
  const a = before && item.frames ? previousAudio(s, k, item) : item.input,
    b = item.data,
    col = s.color;
  const left = canvas ? 24 : 5,
    width = Math.floor(w - 2 * left),
    right = left + width;
  const font = canvas ? 15 : w < 410 ? 9 : 11;
  const label = (str, x, y, c, align = "left") => {
    g.textAlign = align;
    g.font = font + "px P";
    g.fillStyle = c;
    g.fillText(str, x, y);
  };
  const line = (x, y, X, Y, c) => {
    g.strokeStyle = c;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.stroke();
  };
  const top = font + 12,
    base = Math.round(h * 0.28),
    mid = Math.round(h * 0.415),
    lower = Math.round(h * 0.745),
    bottom = h - font - 10;
  const [lo, hi] =
    k === 0
      ? [s.region.a, s.region.end]
      : k === 1
        ? [canvas ? s.trim.start : +$("moveStart").value, a.length]
        : [
            0,
            item.frames && !before
              ? Math.min(a.length, Math.ceil(item.frames[item.played - 1]) + 1)
              : a.length,
          ];
  const L = left + (width * lo) / a.length,
    R = left + (width * hi) / a.length;
  g.fillStyle = "#101211";
  g.fillRect(0, 0, w, h);
  label(
    "IN   /   " +
      (before && item.frames ? "PREVIOUS PASS" : item.name.toUpperCase()),
    left,
    font + 3,
    before ? col : "#bfbbb3",
  );
  label(
    k === 1 && !canvas ? "DRAG START" : ms(a.length),
    right,
    font + 3,
    "#bfbbb3",
    "right",
  );
  g.fillStyle = "#1a1d1c";
  g.fillRect(left, top, width, base - top);
  plotWave(g, a, left, (top + base) / 2, width, base - top, "#777b75");
  g.fillStyle = col + "1f";
  g.fillRect(L, top, R - L, base - top);
  g.save();
  g.beginPath();
  g.rect(L, top, R - L, base - top);
  g.clip();
  plotWave(g, a, left, (top + base) / 2, width, base - top, "#eeeae2");
  g.restore();
  for (const x of [L, R]) line(x, top, x, base, col);
  const path = new Path2D();
  const mappedEnd =
    item.frames && !before ? left + (width * item.played) / b.length : right;
  path.moveTo(L, base);
  path.lineTo(R, base);
  path.lineTo(mappedEnd, mid);
  path.lineTo(left, mid);
  path.closePath();
  const fade = g.createLinearGradient(0, base, 0, mid);
  fade.addColorStop(0, col + "38");
  fade.addColorStop(1, col + "08");
  g.fillStyle = fade;
  g.fill(path);
  line(L, base, left, mid, col + "80");
  line(R, base, mappedEnd, mid, col + "80");
  const time = at < 0 || before ? 0 : at;
  const start = 0,
    span = b.length;
  const project = (u) =>
    item.frames
      ? item.frames[Math.min(b.length - 1, Math.floor(u * b.length))] / a.length
      : item.op === "Reverse"
        ? 1 - u
        : (lo + u * (hi - lo)) / a.length;
  if (item.frames && !before)
    for (let j = 1; j < 12; j++) {
      const u = (j * item.played) / (12 * b.length),
        v = project(u);
      if (v >= 0)
        line(left + width * v, base, left + width * u, mid, col + "66");
    }
  if (at >= 0) {
    const pos = before ? at : project(time);
    if (pos >= 0) {
      const x = left + width * pos;
      line(x, top, x, base, "#fff");
      if (!before) line(x, base, left + width * time, mid, "#fff");
    }
  }
  g.fillStyle = "#151817";
  g.fillRect(left, mid, width, lower - mid);
  for (let i = 0; i <= 16; i++)
    line(
      left + (width * i) / 16,
      mid,
      left + (width * i) / 16,
      lower,
      i % 4 ? "#ffffff0a" : "#ffffff19",
    );
  line(left, (mid + lower) / 2, right, (mid + lower) / 2, "#ffffff2d");
  plotWave(
    g,
    b,
    left,
    (mid + lower) / 2,
    width,
    (lower - mid) * 0.95,
    col,
    start,
    start + span,
  );
  if (item.frames && !before && width > 380)
    label(
      "1×   " + ms(s.trim.hold),
      left + width / 2,
      mid - 7,
      "#eee",
      "center",
    );
  if (k === 5 && (item.op === "Amplitude envelope" || item.op === "Reverse")) {
    g.beginPath();
    s.envelope.forEach((v, i) =>
      g.lineTo(
        left + (width * i) / 127,
        (mid + lower) / 2 - v * (lower - mid) * 0.47,
      ),
    );
    g.strokeStyle = "#fff7dfb3";
    g.stroke();
  }
  label("OUT   /   " + steps[k].toUpperCase(), left + 5, mid - 7, col);
  label(ms(b.length), right - 5, mid - 7, col, "right");
  g.drawImage(
    heatMap(spectrum(b), col),
    left,
    lower + 3,
    width,
    bottom - lower - 3,
  );
  if (at >= 0 && !before) {
    const x = left + width * time,
      z = left + (width * (time * b.length - start)) / span;
    line(z, mid, z, lower, "#fff");
    line(x, lower, x, bottom, "#fff");
  }
  for (let i = 0; i <= 40; i++)
    line(
      left + (width * i) / 40,
      bottom,
      left + (width * i) / 40,
      bottom + (i % 5 ? 2 : 5),
      "#858882",
    );
  label("32 Hz – 16 kHz", left, h - 1, "#a6aba5");
  label(ms(b.length), right, h - 1, "#a6aba5", "right");
}
