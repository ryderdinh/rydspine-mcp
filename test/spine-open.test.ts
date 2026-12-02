// spine_open with a stand-in for the Spine command line: it imports the export into a .spine and opens it.
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { editorOpenCommand } from "../src/spine-cli.js";
import { connect, shape } from "./helpers.js";

const saved = process.env.SPINE_CLI;
afterEach(() => {
	if (saved === undefined) delete process.env.SPINE_CLI;
	else process.env.SPINE_CLI = saved;
});

/** A fake Spine: logs its arguments, and for `-i <json> -o <project>` writes the project file. */
function fakeSpine(): { log: string } {
	const dir = mkdtempSync(join(tmpdir(), "fake-spine-"));
	const log = join(dir, "calls.log");
	const script = join(dir, "Spine");
	writeFileSync(
		script,
		`#!/bin/sh\necho "$*" >> "${log}"\nwhile [ $# -gt 0 ]; do case "$1" in -o) shift; out="$1";; esac; shift; done\n` +
			`case "$out" in *.spine) echo project > "$out";; esac\necho "Complete."\n`,
	);
	chmodSync(script, 0o755);
	process.env.SPINE_CLI = script;
	return { log };
}

async function waitFor(check: () => boolean) {
	for (let i = 0; i < 50 && !check(); i++) await new Promise((r) => setTimeout(r, 50));
}

it.skipIf(process.platform === "win32")("imports the project into a .spine and opens it in the Spine Editor", async () => {
	const { log } = fakeSpine();
	const h = await connect();
	await h.ok("project_create", { name: "lamp" });
	await h.ok("image_import", { project: "lamp", images: [{ path: shape(join(h.root, "art"), "bulb", 20, 20, [250, 220, 0]), x: 0, y: 0 }] });
	const r = await h.ok("spine_open", { project: "lamp" });
	const file = join(h.root, "lamp", "spine", "lamp.spine");
	expect(r.text).toContain(`opening ${file}`);
	expect(r.text).toMatch(/project_sync/);
	expect(existsSync(join(h.root, "lamp", "spine", "lamp.json"))).toBe(true);
	expect(existsSync(file)).toBe(true);
	await waitFor(() => readFileSync(log, "utf8").includes(`\n${file}\n`));
	const calls = readFileSync(log, "utf8").trim().split("\n");
	expect(calls[0]).toBe(`-i ${join(h.root, "lamp", "spine", "lamp.json")} -o ${file} -r`);
	expect(calls).toContain(file);
});

it.skipIf(process.platform === "win32")("only writes the .spine with open: false, and says when Spine is missing", async () => {
	const { log } = fakeSpine();
	const h = await connect();
	await h.ok("project_create", { name: "box" });
	const r = await h.ok("spine_open", { project: "box", open: false });
	expect(r.text).toMatch(/Spine project written to .*box\.spine/);
	await new Promise((res) => setTimeout(res, 200));
	expect(readFileSync(log, "utf8").trim().split("\n")).toHaveLength(1);

	process.env.SPINE_CLI = join(h.root, "no-such-spine");
	const missing = await h.call("spine_open", { project: "box" });
	expect(missing.isError).toBe(true);
	expect(missing.text).toMatch(/Spine could not import/);
});

it("opens a macOS Spine.app through open -a and runs other Spines directly", () => {
	const app = "/Applications/Spine.app/Contents/MacOS/Spine";
	expect(editorOpenCommand([app], "/p/x.spine", "darwin")).toEqual(["open", "-a", "/Applications/Spine.app", "/p/x.spine"]);
	expect(editorOpenCommand([app], "/p/x.spine", "linux")).toEqual([app, "/p/x.spine"]);
	expect(editorOpenCommand(["sh", "/opt/Spine/Spine.sh"], "/p/x.spine", "linux")).toEqual(["sh", "/opt/Spine/Spine.sh", "/p/x.spine"]);
});
