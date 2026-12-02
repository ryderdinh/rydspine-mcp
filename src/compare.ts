// Plays two skeletons side by side with rydspine's pose engine and compares every bone, slot colour, visible
// attachment (with its image sequence frame), attachment vertex and the draw order at every frame. Used to check
// that a round trip through the Spine Editor keeps a skeleton exactly as it was.
import { readFileSync } from "node:fs";
import {
	type AnimationData,
	applyAnimation,
	type FiredEvent,
	pointWorld,
	readSkeleton,
	Skeleton,
	type SkeletonData,
	type SkinData,
	slotVertices,
} from "./engine/index.js";

export const FPS = 30;
/** Spine writes floats with fewer digits than the engine keeps; anything below this is rounding.
 * Pixels for positions, hundredths for scales and colours. */
export const TOLERANCE = 0.05;

/** Reads a skeleton JSON file into the engine. */
export const readFile = (file: string): SkeletonData => readSkeleton(JSON.parse(readFileSync(file, "utf8")));

export interface Pose {
	values: number[];
	labels: string[];
	attachments: (string | null)[];
	order: string[];
}

export function pose(skeleton: Skeleton): Pose {
	const values: number[] = [];
	const labels: string[] = [];
	for (const b of skeleton.bones) {
		for (const [k, v] of Object.entries({ x: b.worldX, y: b.worldY, a: b.a, b: b.b, c: b.c, d: b.d })) {
			values.push(k === "x" || k === "y" ? v : v * 100);
			labels.push(`bone ${b.data.name} ${k}`);
		}
	}
	const attachments: (string | null)[] = [];
	for (const s of skeleton.slots) {
		const att = s.attachment;
		// Frames of an image sequence share one attachment; the index tells them apart.
		attachments.push(att ? `${att.name}#${s.sequenceIndex}` : null);
		["r", "g", "b", "a"].forEach((k, i) => {
			values.push(s.color[i] * 100);
			labels.push(`slot ${s.data.name} ${k}`);
		});
		const p = att?.kind === "point" ? pointWorld(s.bone, att) : null;
		const v = p ? [p.x, p.y, p.rotation, 0] : slotVertices(skeleton, s);
		v.forEach((x, j) => {
			values.push(x);
			labels.push(`slot ${s.data.name} vertex ${j >> 1}`);
		});
	}
	return { values, labels, attachments, order: skeleton.drawOrder.map((s) => s.data.name) };
}

export interface Compared {
	asset: string;
	animation: string;
	frames: number;
	worst: number;
	where: string;
	problems: string[];
	/** Events the animation fires, the same before and after when problems is empty. */
	events?: number;
}

/** Plays one animation in both skeletons, frame by frame, with physics. `phase` (0..1) shifts the samples off
 * the frame times, where keys sit and a float32 rounding can land a sample on either side of a step. */
export function compareAnimation(asset: string, a: SkeletonData, b: SkeletonData, name: string, tolerance = TOLERANCE, phase = 0): Compared {
	const out: Compared = { asset, animation: name, frames: 0, worst: 0, where: "", problems: [] };
	const animA = a.animations.find((x) => x.name === name);
	const animB = b.animations.find((x) => x.name === name);
	if (!animA || !animB) {
		out.problems.push("animation missing after the round trip");
		return out;
	}
	if (Math.abs(animA.duration - animB.duration) > 1e-3) out.problems.push(`duration ${animA.duration} became ${animB.duration}`);
	const sa = new Skeleton(a);
	const sb = new Skeleton(b);
	const frames = Math.round(animA.duration * FPS);
	for (let i = 0; i <= frames; i++) {
		const t = Math.min((i + (i > 0 ? phase : 0)) / FPS, animA.duration);
		const [pa, pb] = ([
			[sa, animA],
			[sb, animB],
		] as const).map(([s, anim]) => {
			s.setupPose();
			applyAnimation(s, anim, t);
			if (i > 0) s.update(1 / FPS);
			s.updateWorldTransform(i === 0 ? "reset" : "update");
			return pose(s);
		});
		out.frames++;
		if (pa.values.length !== pb.values.length) {
			out.problems.push(`frame ${i}: pose has ${pa.values.length} values, ${pb.values.length} after the round trip`);
			break;
		}
		pa.values.forEach((v, k) => {
			const d = Math.abs(v - pb.values[k]);
			if (d > out.worst) {
				out.worst = d;
				out.where = `${pa.labels[k]} at frame ${i}`;
			}
		});
		if (pa.attachments.join() !== pb.attachments.join()) out.problems.push(`frame ${i}: visible attachments differ`);
		if (pa.order.join() !== pb.order.join()) out.problems.push(`frame ${i}: draw order differs`);
		if (out.problems.length > 5) break;
	}
	if (out.worst > tolerance) out.problems.push(`max difference ${out.worst.toFixed(3)} (${out.where})`);
	const fired = (s: SkeletonData, anim: AnimationData) => {
		const events: FiredEvent[] = [];
		applyAnimation(new Skeleton(s), anim, anim.duration, 1, false, events, -1);
		return events.map((e) => `${e.data.name}@${e.time.toFixed(3)} ${e.int} ${e.float.toFixed(3)} "${e.string}" ${e.volume.toFixed(2)} ${e.balance.toFixed(2)}`);
	};
	const [ea, eb] = [fired(a, animA), fired(b, animB)];
	if (ea.join("|") !== eb.join("|")) out.problems.push(`events differ: ${ea.join(", ")} became ${eb.join(", ")}`);
	out.events = ea.length;
	return out;
}

export function compareStructure(a: SkeletonData, b: SkeletonData): string[] {
	const problems: string[] = [];
	const names = (label: string, x: { name: string }[], y: { name: string }[]) => {
		const [p, q] = [x.map((e) => e.name).join(", "), y.map((e) => e.name).join(", ")];
		if (p !== q) problems.push(`${label}: [${p}] became [${q}]`);
	};
	names("bones", a.bones, b.bones);
	names("slots", a.slots, b.slots);
	names("constraints", a.constraints, b.constraints);
	// Spine leaves an empty skin out of its export (a skeleton without attachments has no default skin).
	const used = (skins: SkinData[]) => skins.filter((s) => s.attachments.size || s.bones.length || s.constraints.length);
	names("skins", used(a.skins), used(b.skins));
	names("animations", a.animations, b.animations);
	names("events", a.events, b.events);
	for (const skin of a.skins) {
		const other = b.skins.find((s) => s.name === skin.name);
		if (!other) continue;
		const list = (s: typeof skin) =>
			[...s.attachments]
				.flatMap(([slot, atts]) => [...atts].map(([key, att]) => `${a.slots[slot].name}/${key}:${att.kind}`))
				.sort()
				.join(", ");
		if (list(skin) !== list(other)) problems.push(`skin ${skin.name}: attachments differ`);
	}
	return problems;
}
