// Builds rydspine's web player (src/web/player.ts, with the pose engine) into one browser script, and the
// self-contained HTML page `export` writes. rydspine's own code (MIT); no Spine Runtimes are bundled.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import type { SkeletonDoc } from "./types.js";
import type { Workspace } from "./workspace.js";

let bundle: string | null = null;

/** The player as one script defining `rydspine.Player`. Built once per process. */
export function playerScript(): string {
	if (bundle) return bundle;
	const entry = join(dirname(fileURLToPath(import.meta.url)), "web", "player.ts");
	const out = buildSync({ entryPoints: [entry], bundle: true, format: "iife", minify: true, write: false, target: "es2020", platform: "browser", legalComments: "none" });
	bundle = out.outputFiles[0].text;
	return bundle;
}

/** Image data URIs by attachment path, for every image in the workspace. */
export function imageUris(ws: Workspace): Record<string, string> {
	return Object.fromEntries(ws.imageNames().map((n) => [n, `data:image/png;base64,${readFileSync(join(ws.imagesDir, `${n}.png`)).toString("base64")}`]));
}

const scriptSafe = (s: string) => s.replace(/<\/script/gi, "<\\/script");

export function playerHtml(name: string, doc: SkeletonDoc, images: Record<string, string>, loops: Record<string, boolean>): string {
	const anims = Object.keys(doc.animations);
	const config = { animation: anims[0], loop: anims[0] ? (loops[anims[0]] ?? true) : true, background: "#2b2b2b" };
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} preview</title>
<style>html,body{margin:0;height:100%;background:#2b2b2b}#player{width:100%;height:100%}</style>
</head>
<body>
<div id="player"></div>
<!-- rydspine player (MIT), drawn with rydspine's own pose engine. It is not the Spine Runtimes. -->
<script>${scriptSafe(playerScript())}</script>
<script id="skeleton" type="application/json">${scriptSafe(JSON.stringify(doc))}</script>
<script id="images" type="application/json">${scriptSafe(JSON.stringify(images))}</script>
<script>
window.playerReady = false;
new rydspine.Player(document.getElementById("player"), Object.assign(${JSON.stringify(config)}, {
  skeleton: JSON.parse(document.getElementById("skeleton").textContent),
  images: JSON.parse(document.getElementById("images").textContent),
  success: function () { window.playerReady = true; },
  error: function (p, msg) { window.playerError = msg; }
}));
</script>
</body>
</html>
`;
}
