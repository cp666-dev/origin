const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("fs");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage();
    await p.route("**/luna.global.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
window.licensedMock=true
window.Luna={connect:async()=>({engine:"luna",plugins:{
watch:()=>({ready:Promise.resolve()}),onAnyChange:fn=>window.refreshMock=fn,
byId:id=>({authorized:{value:id==="uaudio_pure_plate"&&window.licensedMock},installed:{value:true}})
},gui:{available:async()=>true,openUrl:url=>window.mockUrl=url}})}
`,
      }),
    );
    await p.goto("file://" + __dirname + "/index.html?port=1");
    await p.waitForFunction(() => !!window.refreshMock);
    assert(
      await p.evaluate(() => {
        showMixTip([{ type: "808" }]);
        return $("offer").hidden;
      }),
    );
    await p.evaluate(() => {
      window.licensedMock = false;
      window.refreshMock();
    });
    assert(await p.evaluate(() => !$("offer").hidden));
    await p.evaluate(() => $("subscribe").click());
    assert(await p.evaluate(() => window.mockUrl === sparkUrl.href));
    const { audio, pitches } = await p.evaluate(() => {
      const samples = [],
        pitches = [];
      for (let i = 0; i < 3; i++) {
        const a = example(i);
        analyse(a);
        samples.push(a);
        const notes = [];
        for (const name of ["snare", "808", "brass"]) {
          const s = interpret(name);
          s.region = cutSample(s);
          const sound = finishSample(
            filterSample(transform(s.region.data, s), s).data,
            s,
          );
          samples.push(sound);
          notes.push(s.rates.reference * s.rates.base);
        }
        pitches.push(notes);
      }
      const gap = (SR * 0.23) | 0;
      const out = new Float32Array(
        samples.reduce((n, x) => n + x.length + gap, 0),
      );
      let offset = 0;
      for (const x of samples) {
        out.set(x, offset);
        offset += x.length + gap;
      }
      return { audio: Array.from(wav(out, 0.85)), pitches };
    });
    console.log(pitches);
    const provenance = await p.evaluate(() => {
      const test = glassTaps();
      analyse(test);
      return Object.keys(recipes).map((type) => {
        const spec = interpret(type);
        spec.region = cutSample(spec);
        const run = (a) => {
          spec.region.data = a;
          return finishSample(
            filterSample(transform(a, spec), spec).data,
            spec,
          );
        };
        const a = spec.region.data;
        const original = run(a),
          inverted = run(a.map((x) => -x)),
          silent = run(new Float32Array(a.length));
        return {
          type,
          frames: original.length,
          zero: silent.every((x) => x === 0),
          nullPeak: original.reduce(
            (m, v, i) => Math.max(m, Math.abs(v + inverted[i])),
            0,
          ),
        };
      });
    });
    console.table(provenance);
    assert(provenance.every((v) => v.zero && v.nullPeak === 0));
    fs.writeFileSync(
      "/tmp/Origin-Null-Test.json",
      JSON.stringify(provenance, null, 2),
    );
    for (let j = 0; j < 3; j++)
      assert(new Set(pitches.map((row) => row[j])).size >= 2);
    fs.writeFileSync("/tmp/Origin-Comparison.wav", Buffer.from(audio));
    console.log("Mock LUNA and voice checks passed");
  } finally {
    await b.close();
  }
})();
