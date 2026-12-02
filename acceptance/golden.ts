// Compares rydspine's pose engine with reference poses ("golden" data) recorded from Spine: every bone's world
// transform, slot colour, visible attachment, attachment vertices and the draw order at every frame.
//
// Usage: npx tsx acceptance/golden.ts <golden dir> <skeleton.json>...   (prints the worst difference per animation)
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { applyAnimation, type FiredEvent, readSkeleton, Skeleton, type SkeletonData, slotVertices } from "../src/engine/index.js";

export const FPS = 30;
/** Pixels for positions; hundredths for matrix entries and colours (they are stored x100). */
export const TOLERANCE = 0.05;

export interface Golden {
	labels: string[];
	setup: Frame;
	animations: Record<string, { duration: number; frames: Frame[]; physics?: Frame[]; events: GoldenEvent[] }>;
}
interface Frame {
	v: number[];
	att: (string | null)[];
	order: string[];
}
interface GoldenEvent {
	name: string;
	time: number;
	int: number;
	float: number;
	string: string;
	volume: number;
	balance: number;
}

export function pose(sk: Skeleton): Frame {
	const v: number[] = [];
	for (const b of sk.bones) v.push(b.worldX, b.worldY, b.a * 100, b.b * 100, b.c * 100, b.d * 100);
	const att: (string | null)[] = [];
	for (const s of sk.slots) {
		const a = s.attachment;
		att.push(a ? `${a.name}#${s.sequenceIndex}` : null);
		v.push(...s.color.map((c) => c * 100));
		// The reference data has no values for point attachments.
		if (a?.kind !== "point") v.push(...slotVertices(sk, s));
	}
	return { v, att, order: sk.drawOrder.map((s) => s.data.name) };
}

export interface Difference {
	animation: string;
	physics: boolean;
	frames: number;
	worst: number;
	where: string;
	problems: string[];
}

function diff(a: Frame, b: Frame, labels: string[], frame: number, out: Difference): void {
	if (a.v.length !== b.v.length) {
		if (out.problems.length < 3) out.problems.push(`frame ${frame}: ${a.v.length} values, expected ${b.v.length}`);
		return;
	}
	a.v.forEach((x, k) => {
		const d = Math.abs(x - b.v[k]);
		if (!(d <= out.worst)) {
			out.worst = Number.isNaN(d) ? Infinity : d;
			out.where = `${labels[k]} at frame ${frame} (${x.toFixed(3)}, expected ${b.v[k]})`;
		}
	});
	if (a.att.join() !== b.att.join() && out.problems.length < 3) {
		const k = a.att.findIndex((x, i) => x !== b.att[i]);
		out.problems.push(`frame ${frame}: attachment ${a.att[k]}, expected ${b.att[k]}`);
	}
	if (a.order.join() !== b.order.join() && out.problems.length < 3) out.problems.push(`frame ${frame}: draw order differs`);
}

export function compare(data: SkeletonData, golden: Golden): Difference[] {
	const results: Difference[] = [];
	const setup = new Skeleton(data);
	setup.setupPose();
	setup.updateWorldTransform("none");
	const s: Difference = { animation: "(setup)", physics: false, frames: 1, worst: 0, where: "", problems: [] };
	diff(pose(setup), golden.setup, golden.labels, 0, s);
	results.push(s);
	for (const anim of data.animations) {
		const g = golden.animations[anim.name];
		if (!g) continue;
		for (const physics of [false, true]) {
			const expected = physics ? g.physics : g.frames;
			if (!expected) continue;
			const out: Difference = { animation: anim.name, physics, frames: expected.length, worst: 0, where: "", problems: [] };
			const sk = new Skeleton(data);
			expected.forEach((frame, i) => {
				const t = Math.min(i / FPS, anim.duration);
				sk.setupPose();
				applyAnimation(sk, anim, t);
				if (physics && i > 0) sk.update(1 / FPS);
				sk.updateWorldTransform(!physics ? "none" : i === 0 ? "reset" : "update");
				diff(pose(sk), frame, golden.labels, i, out);
			});
			if (!physics) {
				const events: FiredEvent[] = [];
				applyAnimation(new Skeleton(data), anim, anim.duration, 1, false, events, -1);
				const got = events.map((e) => `${e.data.name}@${e.time.toFixed(3)}`).join(" ");
				const want = g.events.map((e) => `${e.name}@${e.time.toFixed(3)}`).join(" ");
				if (got !== want) out.problems.push(`events ${got}, expected ${want}`);
			}
			results.push(out);
		}
	}
	return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const [dir, ...files] = process.argv.slice(2);
	let failed = 0;
	for (const f of files) {
		const name = basename(f, ".json");
		let golden: Golden;
		try {
			golden = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
		} catch {
			console.log(`skip ${name}: no golden data`);
			continue;
		}
		let results: Difference[];
		try {
			results = compare(readSkeleton(JSON.parse(readFileSync(f, "utf8"))), golden);
		} catch (e) {
			console.log(`FAIL ${name}: ${(e as Error).stack}`);
			failed++;
			continue;
		}
		for (const r of results) {
			const ok = r.worst <= TOLERANCE && !r.problems.length;
			if (!ok) failed++;
			if (!ok || process.env.VERBOSE)
				console.log(`${ok ? "ok  " : "FAIL"} ${name} ${r.animation}${r.physics ? " (physics)" : ""}: worst ${r.worst.toFixed(4)} ${r.where} ${r.problems.join("; ")}`);
		}
	}
	console.log(failed ? `${failed} failing` : "all match");
	process.exit(failed ? 1 : 0);
}
