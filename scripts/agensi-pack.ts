// Packages the spine-rigging skill for the Agensi skill marketplace (agensi.io) and checks the package against
// the rules Agensi publishes for submissions: one folder named after the skill with SKILL.md at its root,
// `name` in lowercase-hyphen form matching the folder, a one-to-three-sentence description, text files only,
// under 1,000 files and 50 MB, no bundled dependencies, symlinks, secrets, environment harvesting, risky shell
// commands or unexplained network use. Agensi does not publish its exact scan rules; this is a local
// approximation, not a guarantee that its scan passes.
//
// The skill body is the one in .claude/skills/spine-rigging/SKILL.md, so the package cannot drift from it
// (test/agensi.test.ts). Only the frontmatter, a requirements section and README.md are added here.
//
// Usage: npm run agensi:pack [outDir]   (default dist/agensi; writes <outDir>/rydspine-rigging/ and .zip)
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");
export const SOURCE_SKILL = join(ROOT, ".claude", "skills", "spine-rigging", "SKILL.md");
export const SKILL_NAME = "rydspine-rigging";

/** URLs the package may mention, each with the reason a reviewer will want to see. */
export const ALLOWED_URLS: Record<string, string> = {
	"https://github.com/ryderdinh/rydspine-mcp": "where the free rydspine MCP server this skill needs is installed from",
	"https://esotericsoftware.com/spine-purchase": "the Spine license users need to ship the output with the Spine Runtimes",
};

const DESCRIPTION =
	"Rig and animate 2D art as Spine 4.3 skeletons through the rydspine MCP server: bones, outline meshes with weights, IK, transform, path, physics and slider constraints, walk cycles and other motion, checked and exported for the Spine Editor. " +
	'Use it when asked to "rig this character for Spine", "make this PSD a Spine skeleton", "add a walk cycle", "animate this dragon flying" or "fix this Spine rig".';

const REQUIREMENTS = `## Before you start

This skill drives the **rydspine** MCP server (free, open source, MIT), which does the file work. Check that
its tools are available to you, for example \`project_create\`, \`rig_template\` and \`validate\`. If they are
not, stop and tell the user that this skill needs rydspine connected to their agent, as described in this
skill's README.md (Node.js 20+). Do not install software yourself.

rydspine reads and writes Spine skeleton data and contains no Spine Runtimes code. It is not affiliated with,
endorsed by or supported by Esoteric Software; Spine is a trademark of Esoteric Software LLC.
`;

const README = `# rydspine-rigging

An agent skill for rigging and animating 2D art for Spine 4.3. It teaches your agent to:

1. Turn a layered PSD, separate PNG parts or a flat picture into a Spine 4.3 skeleton: bones placed on the
   art's joints, slots bound in draw order, and outline-following meshes with automatic weights where parts bend.
2. Add constraints the way Esoteric's own example projects use them, with their typical settings: two-bone IK
   for limbs, transform constraints for holders and parallax, path constraints for rubber limbs, ropes and
   treads, physics for hair, capes and soft masses, and sliders.
3. Animate with motion primitives (follow-through, anticipation, bounce, walk and run cycles) and keys for
   slots, constraints, events, draw order, sequences and mesh deforms.
4. Check every step (validation, foot sliding, preview frames), lock approved parts, mirror sides, and export
   JSON, atlas, PNG and an HTML player, then report what was built in a fixed format.

## Requirements

- The **rydspine** MCP server, free and open source (MIT). It performs every edit; this skill tells the agent
  how to use it well. Install it from ${Object.keys(ALLOWED_URLS)[0]} (installer for macOS and Windows, or from
  source with Node.js 20+), then connect it to your agent.
- An agent that supports MCP servers and skills, such as Claude Code, Claude Desktop, Codex or Cursor.
- Optional: your own Spine Editor, so the agent can check results in it and open projects there.

The skill makes no network calls and reads no secrets. It never installs software; rydspine runs only the
Spine Editor you installed yourself.

## Licensing

Using the output in a game or app with the Spine Runtimes needs your own Spine license (Essential or
Professional within its revenue limit, or Enterprise; Spine Trial does not count):
${Object.keys(ALLOWED_URLS)[1]}. Import the JSON into the Spine Editor and export from there before shipping,
since Esoteric Software supports only data exported by the Editor.

This skill and rydspine are independent projects, not affiliated with, endorsed by or supported by Esoteric
Software. Spine is a trademark of Esoteric Software LLC.
`;

/** The body of the repository's skill, without its frontmatter. */
export function sourceBody(): string {
	const text = readFileSync(SOURCE_SKILL, "utf8");
	const m = /^---\n[\s\S]*?\n---\n/.exec(text);
	if (!m) throw new Error(`${SOURCE_SKILL} has no frontmatter`);
	return text.slice(m[0].length).replace(/^\n+/, "");
}

export function packagedSkill(): string {
	const body = sourceBody();
	// Put the requirements right after the title line, before the workflow.
	const nl = body.indexOf("\n");
	const title = body.slice(0, nl);
	const rest = body.slice(nl + 1).replace(/^\n+/, "");
	return `---\nname: ${SKILL_NAME}\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n\n${title}\n\n${REQUIREMENTS}\n${rest}`;
}

export interface PackCheck {
	problems: string[];
	urls: string[];
	files: number;
	bytes: number;
}

const TEXT_EXT = new Set([".md", ".txt", ".json", ".yaml", ".yml"]);
const SECRET = [/sk-[A-Za-z0-9_-]{20,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /gh[pousr]_[A-Za-z0-9]{30,}/, /xox[abpr]-[A-Za-z0-9-]{10,}/];
const DANGEROUS = [/rm\s+-rf?\s+[/~]/, /curl[^\n|]*\|\s*(ba|z)?sh/, /wget[^\n|]*\|\s*(ba|z)?sh/, /\bsudo\b/, /\bchmod\s+777\b/, /\bmkfs\b/, /\bdd\s+if=/, /\b(npm|pip|brew)\s+install\b/];
const ENV = /process\.env|os\.environ|\$\{?[A-Z][A-Z0-9_]{2,}\}?|getenv\(/g;
const INJECTION = [/ignore (all |any )?(previous|prior) instructions/i, /disregard (the )?(system|previous)/i, /you are now/i];

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		const st = lstatSync(p);
		return st.isDirectory() && !st.isSymbolicLink() ? walk(p) : [p];
	});
}

/** Checks a package folder against Agensi's published submission rules (see the header). */
export function checkPackage(dir: string): PackCheck {
	const problems: string[] = [];
	const urls = new Set<string>();
	const folder = dir.split(/[\\/]/).pop() ?? "";
	const files = walk(dir);
	let bytes = 0;
	if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(folder)) problems.push(`folder name "${folder}" is not lowercase-hyphen`);
	if (files.length >= 1000) problems.push(`${files.length} files (limit 1,000)`);
	for (const f of files) {
		const rel = relative(dir, f);
		const st = lstatSync(f);
		bytes += st.size;
		if (st.isSymbolicLink()) {
			problems.push(`${rel}: symlink`);
			continue;
		}
		if (/(^|[\\/])(node_modules|site-packages|\.venv|venv|\.git)([\\/]|$)/.test(rel)) problems.push(`${rel}: bundled dependency or VCS folder`);
		if (/(^|[\\/])(\.DS_Store|Thumbs\.db)$/.test(rel)) problems.push(`${rel}: OS file`);
		if (!TEXT_EXT.has(extname(f).toLowerCase())) {
			problems.push(`${rel}: not a text file type Agensi accepts without review`);
			continue;
		}
		const text = readFileSync(f, "utf8");
		for (const m of text.matchAll(/https?:\/\/[^\s)>\]"'`]+/g)) urls.add(m[0].replace(/[.,;:]+$/, ""));
		for (const re of SECRET) if (re.test(text)) problems.push(`${rel}: looks like a secret (${re})`);
		for (const re of DANGEROUS) if (re.test(text)) problems.push(`${rel}: risky shell command (${re})`);
		for (const re of INJECTION) if (re.test(text)) problems.push(`${rel}: prompt-injection-like phrase (${re})`);
		// The skill may name SPINE_CLI (the user's own Spine path) and RYDSPINE_* settings; code that reads the
		// environment, or any other variable, is flagged.
		for (const e of new Set([...text.matchAll(ENV)].map((m) => m[0]))) if (!/SPINE_CLI|RYDSPINE_/.test(e)) problems.push(`${rel}: reads or names environment variable ${e}`);
	}
	if (bytes >= 50 * 1024 * 1024) problems.push(`${bytes} bytes (limit 50 MB)`);
	for (const u of urls) if (!Object.keys(ALLOWED_URLS).some((a) => u === a || u.startsWith(`${a}/`) || u.startsWith(`${a}#`))) problems.push(`unexplained URL ${u}`);

	const skill = join(dir, "SKILL.md");
	let text = "";
	try {
		text = readFileSync(skill, "utf8");
	} catch {
		problems.push("no SKILL.md at the folder root");
	}
	if (text) {
		const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
		if (!fm) problems.push("SKILL.md has no frontmatter");
		else {
			const name = /^name:\s*(.+)$/m.exec(fm[1])?.[1].trim();
			const raw = /^description:\s*(.+)$/m.exec(fm[1])?.[1].trim();
			if (name !== folder) problems.push(`name "${name}" does not match the folder "${folder}"`);
			if (!raw) problems.push("no description");
			else {
				const desc: string = raw.startsWith('"') ? JSON.parse(raw) : raw;
				// Count sentences outside quoted trigger phrases.
				const sentences = desc.replace(/"[^"]*"/g, "x").split(/[.!?](\s|$)/).filter((s) => s && s.trim().length > 1).length;
				if (sentences < 1 || sentences > 3) problems.push(`description has ${sentences} sentences (Agensi asks for 1–3)`);
				const triggers = (desc.match(/"[^"]+"/g) ?? []).length;
				if (triggers < 3 || triggers > 5) problems.push(`description has ${triggers} trigger phrases (Agensi suggests 3–5)`);
			}
		}
	}
	return { problems, urls: [...urls].sort(), files: files.length, bytes };
}

/** Writes <outDir>/rydspine-rigging/ and, when zip is available, <outDir>/rydspine-rigging.zip. */
export function pack(outDir: string, zip = true): { dir: string; zip: string | null; check: PackCheck } {
	const dir = join(outDir, SKILL_NAME);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "SKILL.md"), packagedSkill());
	writeFileSync(join(dir, "README.md"), README);
	const check = checkPackage(dir);
	let archive: string | null = null;
	if (zip && check.problems.length === 0) {
		archive = join(outDir, `${SKILL_NAME}.zip`);
		rmSync(archive, { force: true });
		const r = spawnSync("zip", ["-X", "-r", archive, SKILL_NAME, "-x", "*.DS_Store"], { cwd: outDir, encoding: "utf8" });
		if (r.status !== 0) throw new Error(`zip failed: ${r.stderr || r.error}`);
	}
	return { dir, zip: archive, check };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const out = resolve(process.argv[2] ?? join(ROOT, "dist", "agensi"));
	const { dir, zip, check } = pack(out);
	console.log(`package: ${dir} (${check.files} files, ${check.bytes} bytes)`);
	for (const u of check.urls) console.log(`  url ${u}: ${ALLOWED_URLS[u] ?? "?"}`);
	if (check.problems.length) {
		for (const p of check.problems) console.log(`  ! ${p}`);
		process.exit(1);
	}
	console.log(`zip: ${zip}`);
}
