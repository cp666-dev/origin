const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("fs");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(75000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(process.argv[2] || "http://127.0.0.1:8842/");
    await p.screenshot({ path: "/tmp/engine-empty.png" });
    await p.evaluate(() => {
      surprise = () => ({ ...interpret("Warm brass"), name: "Warm brass" });
    });
    const sample = await p.evaluate(() => Array.from(wav(glassTaps(), 0.92)));
    await p.setInputFiles("#choose", {
      name: "Glass-taps.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(sample),
    });
    await p.click("#complete");
    await p.waitForFunction(() => kit.every((s) => s.data));
    const metrics = await p.evaluate(async () => {
      const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
      const correlation = (a, b) =>
        dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
      return kit.map((s) => {
        const tone = s.stages[4].data,
          pre = s.stages[5].passes.at(-1).input;
        return {
          type: s.type,
          plugin: s.print?.plugin,
          frequency: s.print?.hz,
          bytes: s.print?.bytes,
          correlation: correlation(s.print.data, tone),
          insert: s.print.chain[1]?.op,
          printed: pre === s.print.chain.at(-1).data,
        };
      });
    });
    console.table(metrics);
    assert(
      metrics.every(
        (m) =>
          m.plugin === "uaudio_qi_eq" &&
          m.correlation > 0.84 &&
          m.correlation < 1 &&
          m.insert &&
          m.printed,
      ),
    );
    await p.click("#jumpEQ");
    assert.equal(await p.textContent("#operation"), "LUNA Channel EQ");
    await p.screenshot({ path: "/tmp/engine-printed.png" });
    await p.click("#substeps button:nth-child(2)");
    assert.equal(
      await p.textContent("#operation"),
      await p.textContent("#substeps button:nth-child(2)"),
    );
    await p.click("#before");
    await p.setViewportSize({ width: 390, height: 850 });
    await p.screenshot({ path: "/tmp/engine-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390));
    const { comparison, flat } = await p.evaluate(async () => {
      const s = kit[0],
        normal = s.print.data;
      const original = eqSettings;
      eqSettings = (s) => ({ ...original(s), gain: 0 });
      const bypass = await printEQ(await rigPromise, s, s.stages[4].data);
      eqSettings = original;
      const flat = normal.reduce(
        (m, x, i) => Math.max(m, Math.abs(x - bypass.data[i])),
        0,
      );
      const sequence = kit.flatMap((s) => [
        s.stages[5].passes.at(-1).input,
        s.data,
      ]);
      const gap = (SR * 0.3) | 0;
      const output = new Float32Array(
        sequence.reduce((n, a) => n + a.length + gap, 0),
      );
      let start = 0;
      for (const a of sequence) {
        output.set(a, start);
        start += a.length + gap;
      }
      return { comparison: Array.from(wav(output, 0.85)), flat };
    });
    console.log("Peak EQ difference vs 0 dB", flat);
    assert(flat > 0.001);
    fs.writeFileSync("/tmp/Origin-Character.wav", Buffer.from(comparison));
    fs.writeFileSync(
      "/tmp/Origin-Engine.json",
      JSON.stringify({ metrics, flatDifference: flat }, null, 2),
    );
    const extra = await p.evaluate(async () => {
      const results = [];
      const rig = await rigPromise;
      for (const [type, role, probe] of [
        ["kick", 0, Array(500).fill(0.5)],
        ["hat", 0, [1, -1, 1, -1]],
        ["pluck", 1, Array(400).fill(0.01).concat(1)],
        ["lead", 1, Array(100).fill(0.7)],
      ]) {
        const fx = insertFor({ type, role }, probe);
        const a = kit[1].print.data;
        const out = await printEQ(rig, kit[1], a, fx);
        results.push([
          fx.op,
          out.detail,
          out.data.reduce((m, x, i) => Math.max(m, Math.abs(x - a[i])), 0),
        ]);
      }
      return results;
    });
    console.table(extra);
    assert.equal(
      new Set([...metrics.map((m) => m.insert), ...extra.map((x) => x[0])])
        .size,
      8,
    );
    assert(extra.every((x) => x[2] > 0.0001));
    const handoff = await p.evaluate(async () => {
      const { client } = await rigPromise;
      await client.plugins.load();
      if (client.engine !== "wasm")
        throw Error("Only test handoff in the private WASM engine");
      return sendToLuna(client, kit[0]);
    });
    console.log("Handoff using the web engine", handoff);
    assert.equal(handoff, "LUNA Channel EQ");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
