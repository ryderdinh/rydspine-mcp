// Optional checks with the user's own Spine Editor through its command line (`SPINE_CLI`, or the default
// install location). Spine imports the exported JSON into a .spine project and exports it again; rydspine's pose
// engine plays both and compares every frame, and Spine renders each animation itself as a contact sheet.
// rydspine never downloads or activates Spine: this runs only the copy the user installed and licensed.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { platform } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { type Compared, compareAnimation, compareStructure, FPS, readFile } from "./compare.js";

const DEFAULT_PATHS = [
	"/Applications/Spine.app/Contents/MacOS/Spine",
	"C:\\Program Files\\Spine\\Spine.exe",
	"C:\\Program Files (x86)\\Spine\\Spine.exe",
];

/** The Spine command line: SPINE_CLI, or Spine at its default install location. Null when there is none. */
export function spineCommand(): string[] | null {
	if (process.env.SPINE_CLI) return [process.env.SPINE_CLI];
	const found = DEFAULT_PATHS.find(existsSync);
	return found ? [found] : null;
}

export interface RunOptions {
	/** Spine version to run (`-u`); default: the version the launcher runs. */
	version?: string;
	/** Text for Spine's stdin. */
	input?: string;
	/** Applied to Spine's output before it is shown or thrown. */
	redact?: (s: string) => string;
}

/** Runs one Spine CLI command headless. */
export function runSpine(base: string[], args: string[], opts: RunOptions = {}): string {
	const extra: string[] = [];
	const version = opts.version ?? process.env.RYDSPINE_SPINE_VERSION;
	if (version) extra.push("-u", version);
	const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
	if (proxy) extra.push("-x", new URL(proxy).host);
	let cmd = [...base, ...extra, ...args];
	if (platform() === "linux" && !process.env.DISPLAY) cmd = ["xvfb-run", "-a", ...cmd];
	const r = spawnSync(cmd[0], cmd.slice(1), { input: opts.input ?? "", encoding: "utf8", timeout: 600000 });
	const out = (opts.redact ?? ((s: string) => s))(`${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? String(r.error) : ""}`);
	if (r.status !== 0 || /^ERROR/m.test(out)) throw new Error(`Spine failed (${args.join(" ")}):\n${out}`);
	return out;
}

/** PNG sequence settings, as the Export dialog saves them; Spine needs OpenGL (Xvfb with Mesa on Linux). */
function pngSettings(skeleton: string, animation: string) {
	return {
		class: "export-png",
		name: "PNG",
		exportType: "animation",
		skeletonType: "single",
		skeleton,
		animationType: "single",
		animation,
		skinType: "current",
		skin: null,
		maxBounds: true,
		renderImages: true,
		renderBones: false,
		renderOthers: false,
		scale: 100,
		fps: FPS,
		lastFrame: false,
		rangeStart: -1,
		rangeEnd: -1,
		transparency: true,
	};
}

/** Lays `count` evenly spaced frames side by side on white. */
function contactSheet(frames: string[], count = 8): PNG {
	const pick = Array.from({ length: Math.min(count, frames.length) }, (_, i) => frames[Math.round((i * (frames.length - 1)) / Math.max(1, count - 1))]);
	const images = pick.map((f) => PNG.sync.read(readFileSync(f)));
	const w = Math.max(...images.map((im) => im.width));
	const h = Math.max(...images.map((im) => im.height));
	const sheet = new PNG({ width: w * images.length, height: h });
	sheet.data.fill(255);
	images.forEach((im, k) => {
		for (let y = 0; y < im.height; y++)
			for (let x = 0; x < im.width; x++) {
				const s = (y * im.width + x) * 4;
				const d = (y * sheet.width + k * w + x) * 4;
				const a = im.data[s + 3] / 255;
				for (let c = 0; c < 3; c++) sheet.data[d + c] = Math.round(im.data[s + c] * a + 255 * (1 - a));
			}
	});
	return sheet;
}

/** Renders each animation with Spine itself into a contact sheet. Returns the sheet paths. */
function renderSheets(base: string[], project: string, skeleton: string, animations: string[], dir: string, opts: RunOptions): string[] {
	const sheets: string[] = [];
	for (const animation of animations) {
		const frames = join(dir, "frames", animation);
		mkdirSync(frames, { recursive: true });
		const settings = join(dir, `png-${animation}.export.json`);
		writeFileSync(settings, JSON.stringify(pngSettings(skeleton, animation), null, 1));
		// Spine treats the output as a file prefix: frames/<animation>/f_00.png, f_01.png, ...
		const args = ["-i", project, "-o", join(frames, "f"), "-e", settings];
		try {
			runSpine(base, args, opts);
		} catch {
			// Image export through Xvfb fails now and then for no reason it reports; a second run succeeds.
			runSpine(base, args, opts);
		}
		const files = readdirSync(frames)
			.filter((f) => f.endsWith(".png"))
			.sort()
			.map((f) => join(frames, f));
		if (!files.length) throw new Error(`Spine wrote no frames for ${skeleton}/${animation}`);
		const sheet = join(dir, `${animation}.png`);
		writeFileSync(sheet, PNG.sync.write(contactSheet(files)));
		sheets.push(sheet);
	}
	return sheets;
}

/** Imports an exported skeleton JSON into a .spine project next to it (so the images path still resolves). */
export function importToSpine(base: string[], json: string, project: string, opts: RunOptions = {}): string {
	return runSpine(base, ["-i", json, "-o", project, "-r"], opts);
}

/** The command that opens a .spine project in the Spine Editor window, without waiting for it to close. On macOS
 * a Spine inside an .app bundle is opened through `open -a`, which brings the window to the front. */
export function editorOpenCommand(base: string[], project: string, os: string = platform()): string[] {
	const bundle = /^(.*?\.app)\/Contents\/MacOS\//.exec(base.at(-1) ?? "");
	if (os === "darwin" && base.length === 1 && bundle) return ["open", "-a", bundle[1], project];
	return [...base, project];
}

/** Opens a .spine project in the Spine Editor; the editor keeps running after rydspine returns. */
export function openInEditor(base: string[], project: string): void {
	const [cmd, ...args] = editorOpenCommand(base, project);
	const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
	child.on("error", () => {});
	child.unref();
}

export interface EditorCheck {
	asset: string;
	ok: boolean;
	problems: string[];
	animations: Compared[];
	/** Contact sheets rendered by Spine, one per animation. */
	sheets: string[];
	log: string;
}

/** Imports an exported skeleton JSON into Spine, exports it again and compares both frame by frame; Spine also
 * renders a contact sheet per animation into dir. */
export function roundTrip(base: string[], original: string, name: string, dir: string, opts: RunOptions = {}): EditorCheck {
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	const project = join(dir, `${name}.spine`);
	let log = importToSpine(base, original, project, opts);
	// Nonessential data keeps mesh internal edges, bone colors and other editor-only fields.
	log += runSpine(base, ["-i", project, "-o", join(dir, "export"), "--set", "nonessential=true", "-e", "json"], opts);
	const exported = join(dir, "export", `${name}.json`);
	const warnings = log.split("\n").filter((l) => /^WARNING/.test(l));
	const a = readFile(original);
	const b = readFile(exported);
	const animations = a.animations.map((anim) => compareAnimation(name, a, b, anim.name));
	const problems = [...warnings, ...compareStructure(a, b), ...animations.flatMap((c) => c.problems.map((p) => `${c.animation}: ${p}`))];
	let sheets: string[] = [];
	try {
		sheets = renderSheets(base, project, name, a.animations.map((x) => x.name), dir, opts);
	} catch (e) {
		// The reason is at the end of Spine's output, after the launcher banner.
		problems.push(`image export: ${(e as Error).message.split("\n").filter(Boolean).slice(-4).join(" | ")}`);
	}
	return { asset: name, ok: problems.length === 0, problems, animations, sheets, log };
}
