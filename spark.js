// Same Impact partner and Spark Monthly cart as Golden Ears and Vocal Doctor.
const sparkUrl = new URL(
  "https://universalaudio.pxf.io/c/6580323/3133407/39245",
);
sparkUrl.searchParams.set(
  "u",
  "https://www.uaudio.com/cart?item=39735974068313",
);
sparkUrl.searchParams.set("subId1", "com.cp.origin");
$("upgradeLink").href = $("subscribe").href = sparkUrl.href;
$("sparkEntry").onclick = () => $("upgrade").showModal();
$("already").onclick = () => {
  $("member").click();
  $("upgrade").close();
};
let host,
  licensed = false,
  checked = !desktop,
  dismissed = false;
try {
  dismissed = localStorage.getItem("origin.spark.member") === "yes";
} catch {}
function syncOffer() {
  $("sparkEntry").hidden = dismissed;
  $("sparkEntry").textContent =
    licensed || !checked ? "Explore Spark" : "Upgrade to Spark";
  $("offer").hidden = !checked || licensed || dismissed;
}
function showMixTip(items) {
  $("spark").hidden = !items.length;
  $("mixTip").textContent = items.some((s) => s.type === "snare")
    ? "Try the 1176 Rev E on the snare. Start at 4:1 with a slow attack and fast release to keep the strike clear."
    : items.some((s) => s.type === "808")
      ? "Try the Pultec EQP-1A on the 808. Compare a small boost at 60 Hz with bypass at equal loudness."
      : "Send a little of " +
        (items[0]?.name || "the sample") +
        " to Pure Plate. Leave the dry track centred and shorten the decay until the gaps feel clear.";
  syncOffer();
}
$("dismiss").onclick = () => {
  dismissed = true;
  syncOffer();
};
$("member").onclick = () => {
  $("dismiss").click();
  try {
    localStorage.setItem("origin.spark.member", "yes");
  } catch {}
};
syncOffer();
if (desktop) {
  $("upgradeLink").onclick = $("subscribe").onclick = async (e) => {
    e.preventDefault();
    const link = e.currentTarget;
    try {
      if (
        host?.engine === "luna" &&
        (await host.gui.available()) &&
        (await host.gui.openUrl(sparkUrl.href)) !== false
      )
        return;
    } catch {}
    const field = document.createElement("input");
    field.readOnly = true;
    field.value = sparkUrl.href;
    field.ariaLabel = "Copy Spark Monthly link";
    link.replaceWith("Copy this link into your browser ", field);
    field.select();
  };
  (async () => {
    try {
      host = await Luna.connect();
      if (host.engine !== "luna") {
        $("upgradeLink").onclick = $("subscribe").onclick = null;
        checked = true;
        syncOffer();
        return;
      }
      await host.plugins.watch({ recursive: true }).ready;
      const refresh = () => {
        licensed = [
          "ssl_e_channel_strip",
          "neve_1073",
          "pultec_eqp-1a",
          "teletronix_la-2a_silver",
          "teletronix_la-2a_gray",
          "ua_1176ln_rev_e",
          "manley_voxbox",
          "a_type_multiband",
          "pure_plate",
          "emt_140",
          "lexicon_224",
        ].some((id) => {
          const plug = host.plugins.byId?.("uaudio_" + id);
          return (
            plug?.authorized?.value === true && plug.installed?.value !== false
          );
        });
        checked = true;
        syncOffer();
      };
      host.plugins.onAnyChange(refresh, { props: ["authorized", "installed"] });
      refresh();
    } catch {
      checked = false;
      syncOffer();
    }
  })();
}

$("toLuna").onclick = async () => {
  const button = $("toLuna");
  const s = active;
  freeze();
  button.disabled = true;
  try {
    const plugin = await sendToLuna(host, s);
    engineStatus(plugin + " · Desktop", true);
    notice("New LUNA session created with " + plugin);
  } catch (e) {
    notice(e.message || "Could not create the LUNA session.");
  } finally {
    button.disabled = false;
  }
};

if (desktop)
  $("universe").onclick = (e) => {
    if (host?.engine === "luna" && host.gui?.openUrl) {
      e.preventDefault();
      host.gui.openUrl(e.currentTarget.href);
    }
  };
