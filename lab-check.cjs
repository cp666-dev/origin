const { chromium } = require("playwright-core"),
  fs = require("fs"),
  assert = require("node:assert/strict"),
  { unzipSync } = require("fflate");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" }),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(95000);
  try {
    await p.goto(process.argv[2] || "file://" + __dirname + "/index.html");
    await p.waitForTimeout(400);
    assert(await p.isVisible("#startImport"));
    assert(await p.isVisible("#lab"));
    assert(await p.isDisabled("#build"));
    assert.equal(await p.locator(".sample").count(), 0);
    assert(await p.evaluate(() => !source && !context && kit.length === 0));
    await p.screenshot({ path: "screenshot.png" });
    const chooser = p.waitForEvent("filechooser");
    await p.click("#startImport");
    const picker = await chooser;
    await picker.setFiles({
      name: "invalid.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("invalid"),
    });
    await p.waitForFunction(() =>
      $("feedback").textContent.includes("read that file"),
    );
    assert(await p.isVisible("#lab"));
    assert(await p.isDisabled("#build"));
    assert.equal(await p.locator(".sample").count(), 0);
    async function get(id) {
      const dl = p.waitForEvent("download");
      await p.click("#" + id);
      return fs.readFileSync(await (await dl).path());
    }
    const sample = await p.evaluate(() => Array.from(wav(glassTaps(), 0.92)));
    await p.setInputFiles("#choose", {
      name: "Four Taps.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(sample),
    });
    await p.waitForFunction(() => busy && stage === 0);
    assert(await p.isHidden("#startImport"));
    assert(await p.isEnabled("#audition"));
    await p.click("#fast");
    await p.waitForFunction(() => stage === 2 && busy);
    await p.click("#pause");
    assert(await p.evaluate(() => !busy && stage === 2));
    await p.click("#pause");
    await p.waitForFunction(() => !busy && selected().length === 4);
    assert(
      await p.evaluate(() =>
        kit.every(
          (s) => s.stages.length === 6 && s.data.every(Number.isFinite),
        ),
      ),
    );
    await p.fill("#request", "a strange unsupported request");
    await p.press("#request", "Enter");
    assert(await p.textContent("#hint"));
    await p.fill("#request", "Gritty 808 in F1, 2s");
    await p.press("#request", "Enter");
    await p.waitForFunction(() => kit.length === 5 && kit[4].data);
    assert(
      await p.evaluate(
        () =>
          kit[4].note === 29 &&
          kit[4].data.length === 88200 &&
          kit[4].drive > 4,
      ),
    );
    await p.evaluate(() => {
      window.prior = kit.slice();
    });
    await p.click("#roll");
    await p.click("#complete");
    assert(
      await p.evaluate(() =>
        kit.every((s, i) =>
          i === 3 ? s.name !== prior[i].name : s === prior[i],
        ),
      ),
    );
    await p.click("#before");
    assert(
      await p.evaluate(
        () => node.buffer.length === active.stages[4].data.length,
      ),
    );
    await p.click(".sample:nth-child(1) .info");
    await p.click("#phases .phase:nth-child(2)");
    assert(
      await p.evaluate(() => {
        const [cut, trim, speed, bend] = active.stages;
        window.originalKick = active.data;
        return (
          $("universe").href === "https://universe.uaudio.com/" &&
          cut.data.every((x, i) => x === source[active.region.a + i]) &&
          trim.data.every((x, i) => x === cut.data[active.trim.start + i]) &&
          [speed, bend].every((stage) =>
            stage.passes.every((v) =>
              v.frames.every((x, i) =>
                i >= v.played
                  ? x === -1
                  : i === 0
                    ? x === 0
                    : x > v.frames[i - 1],
              ),
            ),
          ) &&
          active.stages.every((stage) => {
            const x = soften(stage.data.slice());
            return x[0] === 0 && x.at(-1) === 0;
          })
        );
      }),
    );
    await p.locator("#moveStart").press("ArrowRight");
    assert(
      await p.evaluate(() => active.data.some((v, i) => v !== originalKick[i])),
    );
    await p.locator("#moveStart").press("Escape");
    assert(
      await p.evaluate(() =>
        active.data.every((v, i) => v === originalKick[i]),
      ),
    );
    const stepsPack = unzipSync(await get("edits"));
    assert(Object.keys(stepsPack).length >= 11);
    assert(JSON.parse(Buffer.from(stepsPack["Source.json"])).trim.hold > 0);
    fs.writeFileSync(
      "/tmp/Origin-Kick-Steps.zip",
      require("fflate").zipSync(stepsPack),
    );
    await p.click("#all");
    for (const n of [1, 2, 4, 5])
      await p.check(".sample:nth-child(" + n + ") input");
    const pack = unzipSync(await get("download"));
    assert.deepEqual(
      Buffer.from(stepsPack["6-Finish.wav"]),
      Buffer.from(pack["01-Kick.wav"]),
    );
    console.log(
      "Verified cut, trim, forward read, shift/reset, click ramps and identical final WAV",
    );
    console.log(Object.keys(pack));
    assert.equal(Object.keys(pack).length, 4);
    assert(!Object.keys(pack).some((x) => x.startsWith("03-")));
    for (const v of Object.values(pack)) {
      let a = Buffer.from(v);
      assert.equal(a.toString("ascii", 0, 4), "RIFF");
      assert.equal(a.readUInt32LE(24), 44100);
    }
    fs.writeFileSync("/tmp/Origin-Kit.zip", require("fflate").zipSync(pack));
    await p.click("#build");
    assert.equal(await p.locator(".track").count(), 4);
    await p.click("#songPlay");
    await p.waitForTimeout(220);
    assert(await p.evaluate(() => node?.loop));
    await p.screenshot({ path: "/tmp/arrangement.png" });
    await p.click("#songPlay");
    const stems = unzipSync(await get("stems"));
    assert.equal(Object.keys(stems).length, 8);
    assert(!Object.keys(stems).some((x) => x.startsWith("03-")));
    fs.writeFileSync("/tmp/Origin-Sample-Lab.wav", await get("mix"));
    assert.equal(
      await p.getAttribute("#subscribe", "href"),
      "https://universalaudio.pxf.io/c/6580323/3133407/39245?u=https%3A%2F%2Fwww.uaudio.com%2Fcart%3Fitem%3D39735974068313&subId1=com.cp.origin",
    );
    await p.click("#member");
    assert(await p.isHidden("#offer"));
    await p.click("#song .close");
    const all = await p.evaluate(() => {
      return Object.keys(recipes).map((t) => {
        const spec = interpret(t),
          s = cutSample(spec),
          a = finishSample(
            filterSample(transform(s.data, spec), spec).data,
            spec,
          );
        return [t, a.every(Number.isFinite), a.some((x) => Math.abs(x) > 0.85)];
      });
    });
    assert(all.every((x) => x[1] && x[2]));
    console.log(all);
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth === 390),
    );
    await p.setViewportSize({ width: 1280, height: 800 });
    assert.equal(await p.locator("#studio").count(), 0);
    assert.equal(await p.locator(".reroll").count(), 5);
    await p.evaluate(() => {
      window.prevTakes = kit.slice();
    });
    await p.click(".sample:nth-child(3) .reroll");
    await p.click("#complete");
    assert(
      await p.evaluate(() =>
        kit.every((s, i) =>
          i === 2
            ? s.type === prevTakes[i].type &&
              s.checked === prevTakes[i].checked &&
              s.takeNumber > prevTakes[i].takeNumber &&
              s.data.some((x, j) => x !== prevTakes[i].data[j])
            : s === prevTakes[i],
        ),
      ),
    );
    const peak = await p.evaluate(
      () =>
        spectrum(
          Float32Array.from({ length: SR }, (_, i) =>
            Math.sin((tau * 41.2 * i) / SR),
          ),
        ).peakHz,
    );
    console.log("41.2 Hz reference measured", peak);
    assert(Math.abs(peak - 41.2) < 1);
    assert.deepEqual(errors, []);
    console.log("Sample Lab passed");
  } finally {
    console.log(errors);
    await browser.close();
  }
})();
