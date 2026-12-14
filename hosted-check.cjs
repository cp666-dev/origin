const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const domain = "universe-sites.stage.uaudio.com",
    port = process.env.TEST_PORT;
  const browser = await chromium.launch({
    channel: "chrome",
    args: port
      ? [
          "--host-resolver-rules=MAP " + domain + ":443 127.0.0.1:" + port,
          "--ignore-certificate-errors",
        ]
      : [],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(90000);
    const sockets = [],
      errors = [],
      urls = [];
    p.on("websocket", (socket) => sockets.push(socket.url()));
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "warning" || m.type() === "error")
        console.log(m.text().slice(0, 180));
    });
    p.on("response", (r) => {
      if (r.url().includes("/apps/")) {
        urls.push(r.url());
        console.log(r.status(), r.url());
      }
    });
    if (process.env.FAIL_INDEX)
      await p.route("**/latest.json", (r) =>
        r.fulfill({ status: 503, body: "offline" }),
      );
    const response = await p.goto(
      "https://" + domain + "/sites/com.cp.origin/index.html",
    );
    assert.equal(response.status(), 200);
    assert(
      await p.evaluate(
        () =>
          crossOriginIsolated &&
          !document.querySelector('meta[name="luna-engine"]'),
      ),
    );
    const engine = await p.evaluate(
      async () => (await rigPromise).client.engine,
    );
    assert.equal(engine, "wasm");
    console.log("Connected", engine);
    const version = process.env.FAIL_INDEX
      ? "1_0_0_17"
      : await p.evaluate(
          async () =>
            (await (await fetch("/apps/luna/wasm/latest.json")).json()).latest[
              "1"
            ],
        );
    assert(urls.some((url) => url.includes("/" + version + "/luna-engine.js")));
    const buffer = Buffer.from(
      await p.evaluate(() => Array.from(wav(glassTaps(), 0.92))),
    );
    await p.evaluate(() => {
      surprise = () => ({ ...interpret("Warm brass"), name: "Warm brass" });
    });
    await p.setInputFiles("#choose", {
      name: "Glass taps.wav",
      mimeType: "audio/wav",
      buffer,
    });
    await p.click("#complete");
    await p.waitForFunction(() => kit.length === 4 && kit.every((s) => s.data));
    const effects = await p.evaluate(() =>
      kit.map((s) => s.print?.chain.map((f) => f.plugin)),
    );
    console.log(effects);
    assert(effects.every((a) => a?.length === 2));
    await p.click(".sample:nth-child(3) .info");
    await p.click("#hear");
    const meters = await p.evaluate(async () => {
      const meter = context.createAnalyser();
      node.gainNode.connect(meter);
      const pcm = new Float32Array(meter.fftSize);
      let peak = 0;
      const canvas = document.getElementById("scope");
      const start = canvas.toDataURL();
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 35));
        meter.getFloatTimeDomainData(pcm);
        peak = Math.max(peak, ...pcm.map(Math.abs));
      }
      return {
        peak,
        moving: start !== canvas.toDataURL(),
        audio: context.state,
      };
    });
    console.log(meters, sockets, errors);
    assert(meters.peak > 0.001 && meters.moving && meters.audio === "running");
    assert.equal(sockets.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
