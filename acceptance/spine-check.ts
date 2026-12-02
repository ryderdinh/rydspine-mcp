// Round-trips the acceptance assets through the real Spine Editor: Spine imports each exported JSON into a
// .spine project and exports it again, then rydspine's pose engine plays both JSON files and compares every
// bone, slot and attachment vertex at every frame (src/spine-cli.ts).
//
// Needs Spine: SPINE_CLI points at the Spine launcher, or Spine is at its default install location
// (e.g. /Applications/Spine.app/Contents/MacOS/Spine).
// Without it, on Linux with SPINE_ACTIVATION_CODE set (maintainers and CI only), the launcher is downloaded to ~/.cache/rydspine/spine
// and activated from the variable. With neither, the check is skipped.
// The activation code is read only from the environment and is never printed or written anywhere.
//
// Usage: npx tsx acceptance/spine-check.ts [outDir]   (default acceptance/out/spine-check)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, resolve } from "node:path";
import { type EditorCheck, type RunOptions, roundTrip, spineCommand } from "../src/spine-cli.js";
import { buildAll } from "./build.js";

const SPINE_VERSION = process.env.RYDSPINE_SPINE_VERSION ?? "4.3.26";

const secret = process.env.SPINE_ACTIVATION_CODE ?? "";
const redact = (s: string) => (secret ? s.split(secret).join("<code>") : s);

/** Finds or installs the Spine launcher. Returns null when Spine is not available. */
export function launcher(): string[] | null {
	const installed = spineCommand();
	if (installed) return installed;
	if (!secret || platform() !== "linux") return null;
	const dir = join(homedir(), ".cache", "rydspine", "spine");
	const script = join(dir, "Spine", "Spine.sh");
	if (!existsSync(script)) {
		mkdirSync(dir, { recursive: true });
		const tar = join(dir, "launcher.tar.gz");
		console.log("downloading the Spine launcher…");
		const get = spawnSync("curl", ["-sSfL", "-o", tar, `https://esotericsoftware.com/launcher/linux/${secret}`], { encoding: "utf8" });
		if (get.status !== 0) throw new Error(`could not download the Spine launcher: ${redact(get.stderr)}`);
		const unpack = spawnSync("tar", ["-xzf", tar, "-C", dir], { encoding: "utf8" });
		rmSync(tar, { force: true });
		if (unpack.status !== 0) throw new Error(`could not unpack the Spine launcher: ${unpack.stderr}`);
	}
	return ["sh", script];
}

/** Runs Spine; on Linux the activation code goes in on stdin the first time Spine asks for it. */
export const opts: RunOptions = { version: SPINE_VERSION, input: secret ? `${secret}\n` : "", redact };

export type SpineCheck = EditorCheck;

export async function spineCheck(outDir: string): Promise<SpineCheck[] | null> {
	const base = launcher();
	if (!base) return null;
	const exported = join(outDir, "assets");
	const reports = await buildAll(exported);
	const results = reports.map((r) => roundTrip(base, join(exported, r.project, `${r.project}.json`), r.project, join(outDir, "spine", r.project), opts));
	writeFileSync(join(outDir, "spine-check.json"), `${JSON.stringify(results, null, 2)}\n`);
	return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const out = resolve(process.argv[2] ?? "acceptance/out/spine-check");
	const results = await spineCheck(out);
	if (!results) {
		console.log("skipped: Spine not found; set SPINE_CLI to the Spine launcher, or SPINE_ACTIVATION_CODE on Linux");
		process.exit(0);
	}
	for (const r of results) {
		console.log(`${r.ok ? "ok  " : "FAIL"} ${r.asset}`);
		for (const c of r.animations) console.log(`       ${c.animation}: ${c.frames} frames, max difference ${c.worst.toFixed(4)}${c.where ? ` (${c.where})` : ""}${c.events ? `, ${c.events} events match` : ""}`);
		for (const p of r.problems) console.log(`       ! ${p}`);
		for (const sheet of r.sheets) console.log(`       sheet ${sheet}`);
	}
	console.log(`\nwritten to ${out}`);
	process.exit(results.every((r) => r.ok) ? 0 : 1);
}
