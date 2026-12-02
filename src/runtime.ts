// Bridges the workspace to rydspine's own pose engine (src/engine): loading, posing and validation.
// rydspine contains no Spine Runtimes; the engine reads the Spine 4.3 JSON format itself.
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	type AnimationData,
	applyAnimation,
	type AttachmentData,
	type Bone,
	FormatError,
	framePaths,
	isVertexAttachment,
	type MeshData,
	type RegionData,
	readSkeleton,
	Skeleton,
	type SkeletonData,
	shownPath,
	type Slot,
	slotVertices,
	worldVertices,
} from "./engine/index.js";
import { UserError, type Workspace } from "./workspace.js";

export const FPS = 30;
const SEAM_TOLERANCE = 0.05;
const IK_TOLERANCE = 1;

export interface Loaded {
	data: SkeletonData;
	skeleton: Skeleton;
}

export { framePaths, shownPath };

/** Every region and mesh image the skeleton needs, with where it is used. */
function neededImages(data: SkeletonData): { path: string; where: string }[] {
	const out: { path: string; where: string }[] = [];
	for (const skin of data.skins)
		for (const [, atts] of skin.attachments)
			for (const [key, att] of atts)
				if (att.kind === "region" || att.kind === "mesh") for (const path of framePaths(att)) out.push({ path, where: `${skin.name}/${key}` });
	return out;
}

/** Loads the workspace into the pose engine. Throws a UserError on data the engine cannot read or images that are missing. */
export function load(ws: Workspace): Loaded {
	let data: SkeletonData;
	try {
		data = readSkeleton(ws.doc as unknown as Record<string, unknown>);
	} catch (e) {
		if (e instanceof FormatError) throw new UserError(`skeleton data rejected: ${e.message}`);
		throw e;
	}
	for (const { path, where } of neededImages(data))
		if (!existsSync(join(ws.imagesDir, `${path}.png`))) throw new UserError(`skeleton data rejected: image "${path}" for ${where} not found`);
	const skeleton = new Skeleton(data);
	skeleton.setupPose();
	skeleton.updateWorldTransform("none");
	return { data, skeleton };
}

export function boneByName(skeleton: Skeleton, name: string): Bone {
	const bone = skeleton.findBone(name);
	if (!bone) throw new UserError(`bone "${name}" not found`);
	return bone;
}

export function findAnimation(data: SkeletonData, name: string): AnimationData {
	const a = data.animations.find((x) => x.name === name);
	if (!a) throw new UserError(`animation "${name}" not found`);
	return a;
}

/** Poses the skeleton at time t of an animation, keyed values only (no physics). */
export function poseAt(loaded: Loaded, animationName: string, t: number): void {
	const animation = findAnimation(loaded.data, animationName);
	loaded.skeleton.setupPose();
	applyAnimation(loaded.skeleton, animation, t);
	loaded.skeleton.updateWorldTransform("none");
}

/** Plays an animation from the start with physics, calling visit at each frame. One-shot animations hold their last pose. */
export function play(loaded: Loaded, animationName: string, frames: number, visit: (frame: number) => void, loop = true): void {
	const { data, skeleton } = loaded;
	const animation = findAnimation(data, animationName);
	const dt = 1 / FPS;
	let last = -1;
	for (let i = 0; i <= frames; i++) {
		let t = i * dt;
		if (loop && animation.duration > 0) t %= animation.duration;
		else t = Math.min(t, animation.duration);
		if (i > 0) skeleton.update(dt);
		skeleton.setupPose();
		applyAnimation(skeleton, animation, t, 1, false, undefined, last);
		last = t;
		skeleton.updateWorldTransform(i === 0 ? "reset" : "update");
		visit(i);
	}
}

/** World vertices of a slot's attachment (region corners or mesh vertices). */
export function attachmentVertices(skeleton: Skeleton, slot: Slot, att: AttachmentData | null = slot.attachment): number[] {
	return slotVertices(skeleton, slot, att);
}

const SQUASH = 0.15;
const STRETCH = 6;

interface MeshRef {
	slot: number;
	name: string;
	mesh: MeshData;
	/** Signed world-space area of each triangle in the setup pose. */
	ref: number[];
	/** Bones that move the mesh: its weights, or the slot's bone. */
	bones: number[];
}

interface Distortion {
	flipped: number;
	min: number;
	max: number;
	time: number;
}

function triangleAreas(skeleton: Skeleton, slotIndex: number, mesh: MeshData): number[] {
	const v = new Array<number>(mesh.worldLength);
	worldVertices(skeleton, skeleton.slots[slotIndex], mesh, 0, mesh.worldLength, v, 0);
	const t = mesh.triangles;
	const out: number[] = [];
	for (let i = 0; i < t.length; i += 3) {
		const [a, b, c] = [t[i] * 2, t[i + 1] * 2, t[i + 2] * 2];
		out.push(((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1])) / 2);
	}
	return out;
}

/** Every mesh attachment with its setup-pose triangle areas, to measure deformation against. */
function meshRefs(loaded: Loaded): MeshRef[] {
	const { data, skeleton } = loaded;
	skeleton.setupPose();
	skeleton.updateWorldTransform("none");
	const refs: MeshRef[] = [];
	for (const skin of data.skins)
		for (const [slot, atts] of skin.attachments)
			for (const [name, mesh] of atts) {
				if (mesh.kind !== "mesh") continue;
				const bones = new Set<number>();
				if (mesh.bones) for (let i = 0; i < mesh.bones.length; i += mesh.bones[i] + 1) for (let k = 1; k <= mesh.bones[i]; k++) bones.add(mesh.bones[i + k]);
				else bones.add(data.slots[slot].bone);
				// Measure with the setup deform cleared, as if the slot showed this mesh.
				const s = skeleton.slots[slot];
				const saved = s.deform;
				s.deform = [];
				refs.push({ slot, name, mesh, ref: triangleAreas(skeleton, slot, mesh), bones: [...bones] });
				s.deform = saved;
			}
	return refs;
}

/**
 * True when a bone moving the mesh is mirrored in world space while another is not: the animation turns part of
 * the mesh over on purpose (a page, a ticket, a card curling over), so folds in it are expected.
 */
function mirrored(skeleton: Skeleton, ref: MeshRef): boolean {
	const signs = ref.bones.map((i) => {
		const p = skeleton.bones[i];
		return Math.sign(p.a * p.d - p.b * p.c);
	});
	return signs.some((s) => s < 0) && signs.some((s) => s > 0);
}

/**
 * Per-triangle area change relative to the mesh's median change, so uniform scaling, mirroring or a
 * pop-in from zero are not counted; only parts of the mesh that fold, collapse or balloon are.
 */
function distortion(skeleton: Skeleton, ref: MeshRef, time: number): Distortion | null {
	const areas = triangleAreas(skeleton, ref.slot, ref.mesh);
	const ratios = areas.map((a, i) => (Math.abs(ref.ref[i]) > 1e-6 ? a / ref.ref[i] : Number.NaN)).filter((r) => !Number.isNaN(r));
	if (!ratios.length) return null;
	const median = [...ratios].sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
	if (Math.abs(median) < 1e-3) return null;
	const q = ratios.map((r) => r / median);
	return { flipped: q.filter((x) => x < 0).length, min: Math.min(...q.map((x) => Math.max(x, 0))), max: Math.max(...q), time };
}

export interface Report {
	ok: boolean;
	errors: string[];
	warnings: string[];
	info: string[];
}

export function validate(ws: Workspace): Report {
	const errors: string[] = [];
	const warnings: string[] = [];
	const info: string[] = [];
	let data: SkeletonData;
	try {
		data = readSkeleton(ws.doc as unknown as Record<string, unknown>);
	} catch (e) {
		if (e instanceof FormatError) return { ok: false, errors: [`skeleton data rejected: ${e.message}`], warnings, info };
		throw e;
	}
	for (const { path, where } of neededImages(data))
		if (!existsSync(join(ws.imagesDir, `${path}.png`))) errors.push(`missing image "${path}" for ${where}`);
	if (errors.length) return { ok: false, errors, warnings, info };
	const skeleton = new Skeleton(data);
	const loaded: Loaded = { data, skeleton };
	const meshes = meshRefs(loaded);
	info.push(`${data.bones.length} bones, ${data.slots.length} slots, ${data.constraints.length} constraints, ${data.animations.length} animations`);

	for (const skin of data.skins)
		for (const [, atts] of skin.attachments)
			for (const [key, att] of atts) {
				if (!isVertexAttachment(att) || att.kind !== "mesh" || !att.bones) continue;
				const v = att.vertices;
				for (let i = 0, n = att.bones.length, vi = 0; i < n; ) {
					const count = att.bones[i++];
					let sum = 0;
					for (let k = 0; k < count; k++, i++, vi += 3) sum += v[vi + 2];
					if (Math.abs(sum - 1) > 0.01) {
						errors.push(`mesh ${key}: vertex weights sum to ${sum.toFixed(3)}, expected 1`);
						break;
					}
				}
			}

	for (const animation of data.animations) {
		const name = animation.name;
		if (animation.duration <= 0) {
			warnings.push(`${name}: empty animation`);
			continue;
		}
		const frames = Math.max(1, Math.round(animation.duration * FPS));
		let bad = false;
		const worst = new Map<MeshRef, Distortion>();
		const turned = new Set<MeshRef>();
		play(loaded, name, frames, (frame) => {
			if (bad) return;
			for (const b of skeleton.bones) {
				if (!b.active) continue;
				if (![b.worldX, b.worldY, b.a, b.b, b.c, b.d].every(Number.isFinite)) {
					errors.push(`${name}: bone ${b.data.name} is not finite at frame ${frame}`);
					bad = true;
					return;
				}
			}
			for (const ref of meshes) {
				const slot = skeleton.slots[ref.slot];
				if (slot.attachment !== ref.mesh) continue;
				const d = distortion(skeleton, ref, frame / FPS);
				const prev = worst.get(ref);
				if (mirrored(skeleton, ref)) turned.add(ref);
				if (d && (!prev || d.flipped > prev.flipped || d.min < prev.min || d.max > prev.max))
					worst.set(ref, {
						flipped: Math.max(d.flipped, prev?.flipped ?? 0),
						min: Math.min(d.min, prev?.min ?? Infinity),
						max: Math.max(d.max, prev?.max ?? 0),
						time: d.flipped > (prev?.flipped ?? 0) || !prev ? d.time : prev.time,
					});
			}
		});
		for (const [ref, d] of worst) {
			const where = `${name}: mesh ${ref.name} in slot ${skeleton.slots[ref.slot].data.name}`;
			if (turned.has(ref)) {
				if (d.flipped) info.push(`${where} turns over (mirrored bones fold it like a page)`);
			} else if (d.flipped)
				errors.push(`${where} folds over itself (${d.flipped} triangles flipped near ${d.time.toFixed(2)}s); reduce the rotation or add bones/weights there`);
			else if (d.min < SQUASH) warnings.push(`${where} squashes a triangle to ${(d.min * 100).toFixed(0)}% of its area`);
			else if (d.max > STRETCH) warnings.push(`${where} stretches a triangle to ${d.max.toFixed(1)}x its area`);
		}
		let line = `${name}: ${animation.duration.toFixed(3)}s`;
		if (ws.meta.loops[name]) {
			const seam = loopSeam(loaded, name, animation.duration);
			line += `, loop seam ${seam.distance.toFixed(3)}px`;
			if (seam.distance > SEAM_TOLERANCE) errors.push(`${name}: loop seam jumps ${seam.distance.toFixed(2)}px at bone ${seam.bone}`);
		}
		info.push(line);
	}

	skeleton.setupPose();
	skeleton.updateWorldTransform("none");
	for (const c of ws.doc.constraints) {
		if (c.type !== "ik") continue;
		const bones = c.bones as string[];
		const tip = skeleton.findBone(bones[bones.length - 1]);
		const target = skeleton.findBone(c.target as string);
		if (!tip || !target || bones.length !== 2) continue;
		const miss = Math.hypot(tip.worldX + tip.a * tip.data.length - target.worldX, tip.worldY + tip.c * tip.data.length - target.worldY);
		if (miss > IK_TOLERANCE) warnings.push(`ik ${c.name}: target out of reach in setup pose (${miss.toFixed(1)}px short)`);
	}

	return { ok: errors.length === 0, errors, warnings, info };
}

function loopSeam(loaded: Loaded, name: string, duration: number): { distance: number; bone: string } {
	const sample = (t: number) => {
		poseAt(loaded, name, t);
		return loaded.skeleton.bones.map((b) => [b.worldX, b.worldY]);
	};
	const start = sample(0);
	const end = sample(duration);
	let distance = 0;
	let bone = "";
	start.forEach(([x, y], i) => {
		const d = Math.hypot(x - end[i][0], y - end[i][1]);
		if (d > distance) {
			distance = d;
			bone = loaded.skeleton.bones[i].data.name;
		}
	});
	return { distance, bone };
}

export interface FootReport {
	bone: string;
	contactFrames: number;
	/** Largest deviation from the planted interval's median horizontal speed, px per frame. */
	slip: number;
	/** Average horizontal speed while planted, px per second (negative: sliding back, as in an in-place cycle). */
	speed: number;
}

/**
 * Foot sliding: while a foot is on the ground its horizontal speed must stay constant (0 when standing,
 * the ground speed in an in-place cycle). Feet are bone origins; ground is their lowest setup-pose height.
 */
export function footSlip(ws: Workspace, animationName: string, feet: string[], tolerance = 1): FootReport[] {
	const loaded = load(ws);
	const animation = findAnimation(loaded.data, animationName);
	const bones = feet.map((f) => boneByName(loaded.skeleton, f));
	const ground = Math.min(...bones.map((b) => b.worldY));
	const frames = Math.max(1, Math.round(animation.duration * FPS));
	const track = bones.map(() => [] as { x: number; y: number }[]);
	for (let i = 0; i <= frames; i++) {
		poseAt(loaded, animationName, (animation.duration * i) / frames);
		bones.forEach((b, k) => track[k].push({ x: b.worldX, y: b.worldY }));
	}
	return bones.map((b, k) => {
		const t = track[k];
		// Split planted frames into contiguous intervals; within each, speed must stay at its median.
		const intervals: number[][] = [];
		let current: number[] | null = null;
		for (let i = 1; i < t.length; i++) {
			if (t[i].y - ground <= tolerance && t[i - 1].y - ground <= tolerance) {
				current ??= [];
				current.push(t[i].x - t[i - 1].x);
			} else if (current) {
				intervals.push(current);
				current = null;
			}
		}
		if (current) intervals.push(current);
		let slip = 0;
		for (const v of intervals) {
			const median = [...v].sort((a, c) => a - c)[Math.floor(v.length / 2)];
			for (const x of v) slip = Math.max(slip, Math.abs(x - median));
		}
		const v = intervals.flat();
		const mean = v.length ? v.reduce((a, c) => a + c, 0) / v.length : 0;
		return { bone: b.data.name, contactFrames: v.length, slip, speed: mean * (frames / animation.duration) };
	});
}
