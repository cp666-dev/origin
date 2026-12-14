const WASM_ROOT = "/apps/luna/wasm/";
const WASM_FALLBACK = "1_0_0_17";

function engineChoice(loc, { hasEngineMeta = false } = {}) {
  const params = new URLSearchParams(loc.search);
  if (params.has("port") || params.has("engine") || hasEngineMeta) return null;
  const host = loc.hostname.toLowerCase();
  if (
    loc.protocol !== "https:" ||
    !host ||
    ["localhost", "127.0.0.1", "[::1]"].includes(host) ||
    host.endsWith(".local")
  )
    return null;
  return { engine: "wasm" };
}
async function latestEngineUrl(fetchJson) {
  try {
    const v = (await fetchJson(WASM_ROOT + "latest.json"))?.latest?.["1"];
    if (typeof v === "string" && /^1_\d+_\d+_\d+$/.test(v))
      return WASM_ROOT + v + "/";
  } catch {}
  return WASM_ROOT + WASM_FALLBACK + "/";
}
async function connectOrigin(sdk, choice) {
  if (!choice) return sdk.connect();
  const engineUrl = await latestEngineUrl(async (url) => {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error("Engine index unavailable");
    return res.json();
  });
  return sdk.connect({ ...choice, engineUrl });
}
if (typeof module !== "undefined")
  module.exports = { engineChoice, latestEngineUrl, connectOrigin };
