const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  engineChoice,
  latestEngineUrl,
  connectOrigin,
} = require("./routing.js");
const stage = new URL(
  "https://universe-sites.stage.uaudio.com/sites/com.cp.origin/index.html",
);
test("raw hosted files choose WASM", () =>
  assert.deepEqual(engineChoice(stage), { engine: "wasm" }));
for (const site of [
  "?port=4718",
  "?engine=wasm",
  "?engine=",
  "http://example.org",
  "file:///index.html",
  "https://localhost",
  "https://127.0.0.1",
  "https://[::1]",
  "https://demo.local",
]) {
  test(site + " delegates to SDK", async () => {
    const choice = engineChoice(new URL(site, stage));
    assert.equal(choice, null);
    await connectOrigin(
      {
        connect(...args) {
          assert.deepEqual(args, []);
        },
      },
      choice,
    );
  });
}
test("ejected meta takes priority", () =>
  assert.equal(engineChoice(stage, { hasEngineMeta: true }), null));
test("latest major 1 only", async () =>
  assert.equal(
    await latestEngineUrl(async (path) => {
      assert.equal(path, "/apps/luna/wasm/latest.json");
      return { latest: { 1: "1_2_3_99", 2: "2_0_0_1" } };
    }),
    "/apps/luna/wasm/1_2_3_99/",
  ));
test("offline, invalid or missing versions use tested pin", async () => {
  for (const get of [
    async () => {
      throw Error();
    },
    () => ({}),
    () => ({ latest: { 1: "../bad" } }),
    () => ({ latest: { 1: "2_0_0_1" } }),
  ])
    assert.equal(await latestEngineUrl(get), "/apps/luna/wasm/1_0_0_17/");
});
