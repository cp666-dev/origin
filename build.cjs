const fs = require("fs"),
  read = (p) => fs.readFileSync(p, "utf8"),
  encode = (p) => fs.readFileSync(p).toString("base64");
function bundle(page, style) {
  const css = read(style).replace(
    /url\((vendor\/[^)]+)\)/g,
    (_, p) => "url(data:font/woff2;base64," + encode(p) + ")",
  );
  return read(page)
    .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>")
    .replace(/<script src="([^"]+)"><\/script>/g, (_, p) =>
      p.includes("luna.global")
        ? ""
        : "<script>" +
          read(p).replace(/<\/script/gi, "<\\/script") +
          "</script>",
    );
}
const notices = ["fflate", "manrope", "plex"]
  .map((name) => read("vendor/" + name + "-LICENSE"))
  .join("\n");
const lab = bundle("index.html", "lab.css").replace(
  'href="icon.png"',
  'href="data:image/png;base64,' + encode("icon.png") + '"',
);
fs.writeFileSync(
  process.argv[2] || "../Origin.html",
  lab + "\n<!--\n" + notices + "\n-->",
);
