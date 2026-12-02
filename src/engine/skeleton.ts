// rydspine's own pose engine for Spine 4.3 skeletons: bone hierarchy, constraints and attachment geometry.
// Written for rydspine from the JSON format and the behaviour Spine documents; it contains no Spine Runtimes code.
import {
	type AttachmentData,
	type BoneData,
	type Color,
	type ConstraintData,
	type IkData,
	type MeshData,
	type Inherit,
	isVertexAttachment,
	type PathConstraintData,
	type PathData,
	type PhysicsData,
	type PointData,
	type RegionData,
	type SkeletonData,
	type SkinData,
	type SliderData,
	type TransformData,
	type TransformProperty,
	type VertexAttachmentData,
} from "./data.js";

const DEG = Math.PI / 180;
const cosd = (deg: number) => Math.cos(deg * DEG);
const sind = (deg: number) => Math.sin(deg * DEG);
const atan2d = (y: number, x: number) => Math.atan2(y, x) / DEG;
/** Wraps degrees into [-180, 180]. */
const wrapDeg = (r: number) => r - Math.ceil(r / 360 - 0.5) * 360;
const wrapRad = (r: number) => r - Math.ceil(r / (2 * Math.PI) - 0.5) * 2 * Math.PI;

export interface Point {
	x: number;
	y: number;
}

export const pt = (x: number, y: number): Point => ({ x, y });

/** How a physics constraint is advanced when world transforms are computed. */
export type PhysicsMode = "none" | "reset" | "update" | "pose";

export interface Local {
	x: number;
	y: number;
	rotation: number;
	scaleX: number;
	scaleY: number;
	shearX: number;
	shearY: number;
	inherit: Inherit;
}

export class Bone {
	readonly data: BoneData;
	parent: Bone | null;
	readonly children: Bone[] = [];
	/** Local transform set by the setup pose and animations. */
	readonly pose: Local;
	/** Local transform after constraints; world transforms are computed from it. */
	readonly applied: Local;
	a = 0;
	b = 0;
	c = 0;
	d = 0;
	worldX = 0;
	worldY = 0;
	active = true;
	/** Update-order bookkeeping. */
	sorted = false;

	constructor(data: BoneData, parent: Bone | null) {
		this.data = data;
		this.parent = parent;
		this.pose = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, shearX: 0, shearY: 0, inherit: "normal" };
		this.applied = { ...this.pose };
		this.setupPose();
	}

	get name(): string {
		return this.data.name;
	}

	setupPose(): void {
		const d = this.data;
		Object.assign(this.pose, { x: d.x, y: d.y, rotation: d.rotation, scaleX: d.scaleX, scaleY: d.scaleY, shearX: d.shearX, shearY: d.shearY, inherit: d.inherit });
	}

	/** World rotation of the x axis, degrees. */
	get worldRotationX(): number {
		return atan2d(this.c, this.a);
	}

	get worldRotationY(): number {
		return atan2d(this.d, this.b);
	}

	get worldScaleX(): number {
		return Math.hypot(this.a, this.c);
	}

	get worldScaleY(): number {
		return Math.hypot(this.b, this.d);
	}

	localToWorld(p: Point): Point {
		return { x: this.a * p.x + this.b * p.y + this.worldX, y: this.c * p.x + this.d * p.y + this.worldY };
	}

	worldToLocal(p: Point): Point {
		const det = this.a * this.d - this.b * this.c;
		const dx = p.x - this.worldX;
		const dy = p.y - this.worldY;
		return { x: (dx * this.d - dy * this.b) / det, y: (dy * this.a - dx * this.c) / det };
	}

	/** Bone-local rotation for a world rotation, as rydspine places parts. */
	worldToLocalRotation(worldRotation: number): number {
		const s = sind(worldRotation);
		const c = cosd(worldRotation);
		return atan2d(this.a * s - this.c * c, this.d * c - this.b * s) + this.applied.rotation - this.applied.shearX;
	}

	localToWorldRotation(localRotation: number): number {
		const r = localRotation - this.applied.rotation - this.applied.shearX;
		const s = sind(r);
		const c = cosd(r);
		return atan2d(c * this.c + s * this.d, c * this.a + s * this.b);
	}

	/** The parent's linear transform as this bone inherits it, for its inherit mode and own rotation. */
	inheritedFrame(sk: Skeleton, rotation: number): [number, number, number, number] {
		const p = this.parent!;
		const { scaleX: kx, scaleY: ky } = sk;
		let pa = p.a;
		let pb = p.b;
		let pc = p.c;
		let pd = p.d;
		switch (this.applied.inherit) {
			case "normal":
				return [pa, pb, pc, pd];
			case "onlyTranslation":
				return [kx, 0, 0, ky];
			case "noRotationOrReflection": {
				// Keep the parent's scale (and skew-free shape) but drop its rotation and reflection.
				pa /= kx;
				pc /= ky;
				let s = pa * pa + pc * pc;
				let pr: number;
				if (s > 1e-4) {
					s = Math.abs(pa * pd / ky - pb / kx * pc) / s;
					pb = pc * s;
					pd = pa * s;
					pr = Math.atan2(pc, pa);
				} else {
					pa = 0;
					pc = 0;
					pr = Math.PI / 2 - Math.atan2(pd / ky, pb / kx);
				}
				// Matrix with columns (pa, pc) and (-pb, pd), then undo the parent's rotation pr.
				const cr = Math.cos(-pr);
				const sr = Math.sin(-pr);
				const ma = pa * cr - pb * sr;
				const mb = -pa * sr - pb * cr;
				const mc = pc * cr + pd * sr;
				const md = -pc * sr + pd * cr;
				return [ma * kx, mb * kx, mc * ky, md * ky];
			}
			default: {
				// noScale / noScaleOrReflection: follow the direction the parent gives this bone's rotation, at unit scale.
				const cr = cosd(rotation);
				const sr = sind(rotation);
				let za = (pa * cr + pb * sr) / kx;
				let zc = (pc * cr + pd * sr) / ky;
				let s = Math.hypot(za, zc);
				if (s > 1e-5) s = 1 / s;
				za *= s;
				zc *= s;
				s = Math.hypot(za, zc);
				if (this.applied.inherit === "noScale" && pa * pd - pb * pc < 0 !== (kx < 0 !== ky < 0)) s = -s;
				const r = Math.PI / 2 + Math.atan2(zc, za);
				const zb = Math.cos(r) * s;
				const zd = Math.sin(r) * s;
				// Rotation already applied by (za, zc); express it as a matrix that is then multiplied by the local
				// transform without its rotation.
				const ir = -rotation * DEG;
				const ci = Math.cos(ir);
				const si = Math.sin(ir);
				return [(za * ci + zb * si) * kx, (-za * si + zb * ci) * kx, (zc * ci + zd * si) * ky, (-zc * si + zd * ci) * ky];
			}
		}
	}

	/** Computes the world transform from the applied local transform. */
	updateWorld(sk: Skeleton): void {
		const l = this.applied;
		const la = cosd(l.rotation + l.shearX) * l.scaleX;
		const lb = cosd(l.rotation + 90 + l.shearY) * l.scaleY;
		const lc = sind(l.rotation + l.shearX) * l.scaleX;
		const ld = sind(l.rotation + 90 + l.shearY) * l.scaleY;
		const p = this.parent;
		if (!p) {
			const kx = sk.scaleX;
			const ky = sk.scaleY;
			this.a = la * kx;
			this.b = lb * kx;
			this.c = lc * ky;
			this.d = ld * ky;
			this.worldX = l.x * kx + sk.x;
			this.worldY = l.y * ky + sk.y;
			return;
		}
		this.worldX = p.a * l.x + p.b * l.y + p.worldX;
		this.worldY = p.c * l.x + p.d * l.y + p.worldY;
		const [pa, pb, pc, pd] = this.inheritedFrame(sk, l.rotation);
		this.a = pa * la + pb * lc;
		this.b = pa * lb + pb * ld;
		this.c = pc * la + pd * lc;
		this.d = pc * lb + pd * ld;
	}

	/** Sets the applied local transform from the current world transform (after a constraint moved it). */
	updateLocalFromWorld(sk: Skeleton): void {
		const l = this.applied;
		const p = this.parent;
		let ra: number;
		let rb: number;
		let rc: number;
		let rd: number;
		if (!p) {
			l.x = (this.worldX - sk.x) / sk.scaleX;
			l.y = (this.worldY - sk.y) / sk.scaleY;
			ra = this.a / sk.scaleX;
			rb = this.b / sk.scaleX;
			rc = this.c / sk.scaleY;
			rd = this.d / sk.scaleY;
		} else {
			const pid = 1 / (p.a * p.d - p.b * p.c);
			const dx = this.worldX - p.worldX;
			const dy = this.worldY - p.worldY;
			l.x = (dx * p.d - dy * p.b) * pid;
			l.y = (dy * p.a - dx * p.c) * pid;
			const [pa, pb, pc, pd] = this.inheritedFrame(sk, l.rotation);
			const id = 1 / (pa * pd - pb * pc);
			ra = (pd * this.a - pb * this.c) * id;
			rb = (pd * this.b - pb * this.d) * id;
			rc = (pa * this.c - pc * this.a) * id;
			rd = (pa * this.d - pc * this.b) * id;
		}
		l.shearX = 0;
		l.scaleX = Math.hypot(ra, rc);
		if (l.scaleX > 1e-4) {
			const det = ra * rd - rb * rc;
			l.scaleY = det / l.scaleX;
			l.shearY = -atan2d(ra * rb + rc * rd, det);
			l.rotation = atan2d(rc, ra);
		} else {
			l.scaleX = 0;
			l.scaleY = Math.hypot(rb, rd);
			l.shearY = 0;
			l.rotation = 90 - atan2d(rd, rb);
		}
	}

	/** Sets the applied local transform and recomputes the world transform. */
	setApplied(sk: Skeleton, values: Partial<Local>): void {
		Object.assign(this.applied, values);
		this.updateWorld(sk);
	}
}

export class Slot {
	readonly data: SkeletonData["slots"][number];
	readonly bone: Bone;
	color: Color = [1, 1, 1, 1];
	dark: Color | null = null;
	attachment: AttachmentData | null = null;
	/** Frame of an image sequence set by a sequence timeline; -1 uses the attachment's setup frame. */
	sequenceIndex = -1;
	/** Vertex offsets from a deform timeline (absolute positions for unweighted vertices). */
	deform: number[] = [];

	constructor(data: SkeletonData["slots"][number], bone: Bone) {
		this.data = data;
		this.bone = bone;
	}

	get name(): string {
		return this.data.name;
	}

	setAttachment(att: AttachmentData | null): void {
		if (this.attachment === att) return;
		const prev = this.attachment;
		if (!isVertexAttachment(att) || !isVertexAttachment(prev) || (att.timelineKey ?? att) !== (prev.timelineKey ?? prev)) this.deform = [];
		this.attachment = att;
		this.sequenceIndex = -1;
	}
}

interface IkState {
	data: IkData;
	mix: number;
	softness: number;
	bendDirection: number;
	compress: boolean;
	stretch: boolean;
}
interface TransformState {
	data: TransformData;
	mixRotate: number;
	mixX: number;
	mixY: number;
	mixScaleX: number;
	mixScaleY: number;
	mixShearY: number;
}
interface PathState {
	data: PathConstraintData;
	position: number;
	spacing: number;
	mixRotate: number;
	mixX: number;
	mixY: number;
}
interface PhysicsState {
	data: PhysicsData;
	inertia: number;
	strength: number;
	damping: number;
	mass: number;
	wind: number;
	gravity: number;
	mix: number;
	needsReset: boolean;
	ux: number;
	uy: number;
	cx: number;
	cy: number;
	tx: number;
	ty: number;
	xOffset: number;
	xVelocity: number;
	yOffset: number;
	yVelocity: number;
	rotateOffset: number;
	rotateVelocity: number;
	scaleOffset: number;
	scaleVelocity: number;
	remaining: number;
	lastTime: number;
}
interface SliderState {
	data: SliderData;
	time: number;
	mix: number;
}

export type ConstraintState = IkState | TransformState | PathState | PhysicsState | SliderState;

function freshState(data: ConstraintData): ConstraintState {
	switch (data.type) {
		case "ik":
			return { data, mix: data.mix, softness: data.softness, bendDirection: data.bendDirection, compress: data.compress, stretch: data.stretch };
		case "transform":
			return { data, mixRotate: data.mixRotate, mixX: data.mixX, mixY: data.mixY, mixScaleX: data.mixScaleX, mixScaleY: data.mixScaleY, mixShearY: data.mixShearY };
		case "path":
			return { data, position: data.position, spacing: data.spacing, mixRotate: data.mixRotate, mixX: data.mixX, mixY: data.mixY };
		case "physics":
			return {
				data,
				inertia: data.inertia,
				strength: data.strength,
				damping: data.damping,
				mass: data.mass,
				wind: data.wind,
				gravity: data.gravity,
				mix: data.mix,
				needsReset: true,
				ux: 0,
				uy: 0,
				cx: 0,
				cy: 0,
				tx: 0,
				ty: 0,
				xOffset: 0,
				xVelocity: 0,
				yOffset: 0,
				yVelocity: 0,
				rotateOffset: 0,
				rotateVelocity: 0,
				scaleOffset: 0,
				scaleVelocity: 0,
				remaining: 0,
				lastTime: 0,
			};
		case "slider":
			return { data, time: data.time, mix: data.mix };
	}
}

function setupState(s: ConstraintState): void {
	const d = s.data;
	switch (d.type) {
		case "ik":
			Object.assign(s, { mix: d.mix, softness: d.softness, bendDirection: d.bendDirection, compress: d.compress, stretch: d.stretch });
			break;
		case "transform":
			Object.assign(s, { mixRotate: d.mixRotate, mixX: d.mixX, mixY: d.mixY, mixScaleX: d.mixScaleX, mixScaleY: d.mixScaleY, mixShearY: d.mixShearY });
			break;
		case "path":
			Object.assign(s, { position: d.position, spacing: d.spacing, mixRotate: d.mixRotate, mixX: d.mixX, mixY: d.mixY });
			break;
		case "physics":
			Object.assign(s, { inertia: d.inertia, strength: d.strength, damping: d.damping, mass: d.mass, wind: d.wind, gravity: d.gravity, mix: d.mix });
			break;
		case "slider":
			Object.assign(s, { time: d.time, mix: d.mix });
			break;
	}
}

type UpdateItem = { bone: Bone } | { constraint: ConstraintState };

/** Applies an animation to a skeleton at a time; set by the animation module to keep the dependency one way. */
export type AnimationApplier = (sk: Skeleton, animation: number, time: number, mix: number, additive: boolean) => void;

export class Skeleton {
	readonly data: SkeletonData;
	readonly bones: Bone[];
	readonly slots: Slot[];
	drawOrder: Slot[];
	readonly constraints: ConstraintState[];
	skin: SkinData | null = null;
	color: Color = [1, 1, 1, 1];
	x = 0;
	y = 0;
	scaleX = 1;
	scaleY = 1;
	/** Seconds advanced with update(), driving physics. */
	time = 0;
	windX = 1;
	windY = 0;
	gravityX = 0;
	gravityY = 1;
	private order: UpdateItem[] = [];
	static applyAnimation: AnimationApplier | null = null;

	constructor(data: SkeletonData) {
		this.data = data;
		this.bones = [];
		for (const b of data.bones) {
			const parent = b.parent >= 0 ? this.bones[b.parent] : null;
			const bone = new Bone(b, parent);
			parent?.children.push(bone);
			this.bones.push(bone);
		}
		this.slots = data.slots.map((s) => new Slot(s, this.bones[s.bone]));
		this.drawOrder = [...this.slots];
		this.constraints = data.constraints.map(freshState);
		this.setupSlots();
		this.buildOrder();
	}

	findBone(name: string): Bone | null {
		return this.bones.find((b) => b.data.name === name) ?? null;
	}

	findSlot(name: string): Slot | null {
		return this.slots.find((s) => s.data.name === name) ?? null;
	}

	/** Attachment by slot and name: the current skin first, then the default skin. */
	getAttachment(slot: number, name: string): AttachmentData | null {
		return this.skin?.attachments.get(slot)?.get(name) ?? this.data.defaultSkin?.attachments.get(slot)?.get(name) ?? null;
	}

	setSkin(name: string | null): void {
		const skin = name === null ? null : (this.data.skins.find((s) => s.name === name) ?? null);
		if (name !== null && !skin) throw new Error(`skin "${name}" not found`);
		if (skin === this.skin) return;
		if (skin) {
			if (this.skin) {
				// Slots showing an attachment of the old skin switch to the new skin's attachment of that name.
				for (const [slot, atts] of this.skin.attachments)
					for (const [attName, att] of atts) {
						const s = this.slots[slot];
						if (s.attachment === att) {
							const next = skin.attachments.get(slot)?.get(attName);
							if (next) s.setAttachment(next);
						}
					}
			} else {
				for (const s of this.slots) {
					const n = s.data.attachment;
					if (n) {
						const att = skin.attachments.get(s.data.index)?.get(n);
						if (att) s.setAttachment(att);
					}
				}
			}
		}
		this.skin = skin;
		this.buildOrder();
	}

	setupPose(): void {
		this.setupBones();
		this.setupSlots();
	}

	setupBones(): void {
		for (const b of this.bones) b.setupPose();
		for (const c of this.constraints) setupState(c);
	}

	setupSlots(): void {
		this.drawOrder = [...this.slots];
		for (const s of this.slots) {
			s.color = [...s.data.color];
			s.dark = s.data.dark ? [...s.data.dark] : null;
			s.setAttachment(s.data.attachment ? this.getAttachment(s.data.index, s.data.attachment) : null);
			s.sequenceIndex = -1;
		}
	}

	/** Advances the physics clock. */
	update(delta: number): void {
		this.time += delta;
	}

	resetPhysics(): void {
		for (const c of this.constraints) if (c.data.type === "physics") (c as PhysicsState).needsReset = true;
	}

	private active(c: ConstraintData): boolean {
		if (!c.skinRequired) return true;
		const i = this.data.constraints.indexOf(c);
		return !!this.skin?.constraints.includes(i);
	}

	/** Orders bones and constraints so everything a constraint reads is computed before it. */
	buildOrder(): void {
		for (const b of this.bones) {
			b.active = !b.data.skinRequired || !!this.skin?.bones.includes(b.data.index);
			// A bone is active only if its parent is.
			if (b.parent && !b.parent.active) b.active = false;
			b.sorted = !b.active;
		}
		const order: UpdateItem[] = [];
		const sortBone = (b: Bone | null) => {
			if (!b || b.sorted) return;
			sortBone(b.parent);
			b.sorted = true;
			order.push({ bone: b });
		};
		const unsort = (bones: Bone[]) => {
			for (const b of bones) {
				if (!b.active) continue;
				if (b.sorted) unsort(b.children);
				b.sorted = false;
			}
		};
		const sortPathAttachment = (att: AttachmentData | null | undefined, slotBone: Bone) => {
			if (!att || att.kind !== "path") return;
			if (!att.bones) sortBone(slotBone);
			else for (let i = 0; i < att.bones.length; ) for (let n = att.bones[i++]; n > 0; n--) sortBone(this.bones[att.bones[i++]]);
		};
		for (const c of this.constraints) {
			const d = c.data;
			if (!this.active(d)) continue;
			switch (d.type) {
				case "ik": {
					sortBone(this.bones[d.target]);
					const parent = this.bones[d.bones[0]];
					sortBone(parent);
					if (d.bones.length > 1) sortBone(this.bones[d.bones[d.bones.length - 1]]);
					order.push({ constraint: c });
					unsort(parent.children);
					if (d.bones.length > 1) this.bones[d.bones[d.bones.length - 1]].sorted = true;
					break;
				}
				case "transform": {
					sortBone(this.bones[d.source]);
					for (const i of d.bones) {
						const b = this.bones[i];
						if (d.localTarget) sortBone(b.parent);
						else sortBone(b);
					}
					order.push({ constraint: c });
					for (const i of d.bones) unsort(this.bones[i].children);
					for (const i of d.bones) this.bones[i].sorted = true;
					break;
				}
				case "path": {
					const slot = this.slots[d.slot];
					for (const skin of [this.skin, this.data.defaultSkin]) {
						if (!skin) continue;
						for (const att of skin.attachments.get(d.slot)?.values() ?? []) sortPathAttachment(att, slot.bone);
					}
					sortPathAttachment(slot.attachment, slot.bone);
					for (const i of d.bones) sortBone(this.bones[i]);
					order.push({ constraint: c });
					for (const i of d.bones) unsort(this.bones[i].children);
					for (const i of d.bones) this.bones[i].sorted = true;
					break;
				}
				case "physics": {
					const b = this.bones[d.bone];
					sortBone(b);
					order.push({ constraint: c });
					unsort(b.children);
					b.sorted = true;
					break;
				}
				case "slider": {
					if (d.bone >= 0) sortBone(this.bones[d.bone]);
					order.push({ constraint: c });
					// Bones the slider's animation keys are posed by it, so they update afterwards.
					const keyed = new Set<number>();
					for (const t of this.data.animations[d.animation].timelines) if (t.kind === "bone" || t.kind === "inherit") keyed.add(t.bone);
					for (const i of keyed) {
						const b = this.bones[i];
						if (!b.active) continue;
						unsort(b.children);
						b.sorted = false;
					}
					break;
				}
			}
		}
		for (const b of this.bones) sortBone(b);
		this.order = order;
	}

	/** Computes world transforms of all bones, applying constraints in order. */
	updateWorldTransform(physics: PhysicsMode): void {
		for (const b of this.bones) Object.assign(b.applied, b.pose);
		for (const item of this.order) {
			if ("bone" in item) item.bone.updateWorld(this);
			else this.applyConstraint(item.constraint, physics);
		}
	}

	private applyConstraint(c: ConstraintState, physics: PhysicsMode): void {
		switch (c.data.type) {
			case "ik":
				applyIk(this, c as IkState);
				break;
			case "transform":
				applyTransform(this, c as TransformState);
				break;
			case "path":
				applyPath(this, c as PathState);
				break;
			case "physics":
				applyPhysics(this, c as PhysicsState, physics);
				break;
			case "slider":
				applySlider(this, c as SliderState);
				break;
		}
	}
}

// ---------------------------------------------------------------------------------------------------------
// IK. One bone aims at the target; two bones are solved as a geometry problem in the frame the parent bone
// lives in: find the child rotation whose tip lies at the target's distance, then turn the parent towards it.

function applyIk(sk: Skeleton, s: IkState): void {
	if (s.mix === 0) return;
	const d = s.data;
	const target = sk.bones[d.target];
	if (d.bones.length === 1) aimBone(sk, sk.bones[d.bones[0]], target.worldX, target.worldY, s.compress, s.stretch, d.uniform, s.mix);
	else bendPair(sk, sk.bones[d.bones[0]], sk.bones[d.bones[1]], target.worldX, target.worldY, s.bendDirection, s.stretch, d.uniform, s.softness, s.mix);
}

/** A world point in the local space a bone's position and rotation are given in (its parent's frame). */
function inParentSpace(sk: Skeleton, bone: Bone, x: number, y: number): { x: number; y: number } {
	const p = bone.parent;
	if (!p) return { x: (x - sk.x) / sk.scaleX, y: (y - sk.y) / sk.scaleY };
	const [a, b, c, d] = bone.inheritedFrame(sk, bone.applied.rotation);
	const det = a * d - b * c;
	if (Math.abs(det) <= 1e-9) return { x: bone.applied.x, y: bone.applied.y };
	const dx = x - p.worldX;
	const dy = y - p.worldY;
	return { x: (dx * d - dy * b) / det, y: (dy * a - dx * c) / det };
}

function aimBone(sk: Skeleton, bone: Bone, x: number, y: number, compress: boolean, stretch: boolean, uniform: boolean, mix: number): void {
	const l = bone.applied;
	const t = inParentSpace(sk, bone, x, y);
	const dx = t.x - l.x;
	const dy = t.y - l.y;
	let goal = atan2d(dy, dx) - l.shearX;
	if (l.scaleX < 0) goal += 180;
	const rotation = l.rotation + wrapDeg(goal - l.rotation) * mix;
	let scaleX = l.scaleX;
	let scaleY = l.scaleY;
	if (compress || stretch) {
		const reach = bone.data.length * Math.abs(scaleX);
		// Bones that do not inherit scale measure the distance in world space.
		const dist = l.inherit === "noScale" || l.inherit === "noScaleOrReflection" ? Math.hypot(x - bone.worldX, y - bone.worldY) : Math.hypot(dx, dy);
		if (reach > 1e-4 && ((compress && dist < reach) || (stretch && dist > reach))) {
			const f = 1 + (dist / reach - 1) * mix;
			scaleX *= f;
			if (uniform) scaleY *= f;
		}
	}
	bone.setApplied(sk, { rotation, scaleX, scaleY });
}

/** Linear part of a bone's local transform without its rotation: scale and shear. */
function shape(l: Local): [number, number, number, number] {
	return [cosd(l.shearX) * l.scaleX, cosd(90 + l.shearY) * l.scaleY, sind(l.shearX) * l.scaleX, sind(90 + l.shearY) * l.scaleY];
}

function bendPair(sk: Skeleton, parent: Bone, child: Bone, x: number, y: number, bend: number, stretch: boolean, uniform: boolean, softness: number, mix: number): void {
	const pl = parent.applied;
	const cl = child.applied;
	// Target relative to the parent's origin, in the parent's own parent frame.
	const t = inParentSpace(sk, parent, x, y);
	let vx = t.x - pl.x;
	let vy = t.y - pl.y;
	let scaleX = pl.scaleX;
	let scaleY = pl.scaleY;
	const childShape = shape(cl);
	const len = child.data.length;
	// With stretch, or a parent scaled unevenly, the child is kept on the parent's axis (its y offset is dropped).
	const childY = stretch || Math.abs(Math.abs(pl.scaleX) - Math.abs(pl.scaleY)) > 1e-4 ? 0 : cl.y;
	// The child's tip in the parent's local space for a child rotation r: offset + R(r) * tip.
	const tipX = childShape[0] * len;
	const tipY = childShape[2] * len;
	const reachAt = (r: number, s: [number, number, number, number]) => {
		const cr = Math.cos(r);
		const sr = Math.sin(r);
		const px = cl.x + cr * tipX - sr * tipY;
		const py = childY + sr * tipX + cr * tipY;
		return { x: s[0] * px + s[1] * py, y: s[2] * px + s[3] * py, ox: s[0] * cl.x + s[1] * childY, oy: s[2] * cl.x + s[3] * childY };
	};
	let parentShape = shape(pl);
	if (Math.hypot(cl.x, childY) < 1e-4 && len < 1e-4) {
		aimBone(sk, parent, x, y, false, stretch, false, mix);
		return;
	}
	const range = (s: [number, number, number, number]) => {
		// Nearest and farthest reach over the child's rotation.
		let min = { r: 0, d: Infinity };
		let max = { r: 0, d: -Infinity };
		const SAMPLES = 360;
		for (let i = 0; i < SAMPLES; i++) {
			const r = -Math.PI + (2 * Math.PI * i) / SAMPLES;
			const p = reachAt(r, s);
			const dd = p.x * p.x + p.y * p.y;
			if (dd < min.d) min = { r, d: dd };
			if (dd > max.d) max = { r, d: dd };
		}
		const refine = (r0: number, sign: number) => {
			let lo = r0 - (2 * Math.PI) / SAMPLES;
			let hi = r0 + (2 * Math.PI) / SAMPLES;
			const f = (r: number) => {
				const p = reachAt(r, s);
				return sign * (p.x * p.x + p.y * p.y);
			};
			for (let k = 0; k < 80; k++) {
				const m1 = lo + (hi - lo) / 3;
				const m2 = hi - (hi - lo) / 3;
				if (f(m1) < f(m2)) hi = m2;
				else lo = m1;
			}
			const r = (lo + hi) / 2;
			return { r, d: sign * f(r) };
		};
		return { min: refine(min.r, 1), max: refine(max.r, -1) };
	};
	let { min, max } = range(parentShape);
	let dist = Math.hypot(vx, vy);
	const maxReach = Math.sqrt(max.d);
	if (softness > 0) {
		// Ease the target in over the last `soft` pixels of reach, so a straightening limb slows down.
		const soft = softness * Math.abs(scaleX) * (Math.abs(cl.scaleX) + 1) * 0.5;
		const over = dist - (maxReach - soft);
		if (over > 0 && dist > 0) {
			const eased = over < 2 * soft ? dist - (over * over) / (4 * soft) : dist - over + soft;
			vx *= eased / dist;
			vy *= eased / dist;
			dist = eased;
		}
	}
	if (stretch && dist > maxReach && maxReach > 1e-4) {
		const f = 1 + (dist / maxReach - 1) * mix;
		scaleX *= f;
		if (uniform) scaleY *= f;
		parentShape = shape({ ...pl, scaleX, scaleY });
		({ min, max } = range(parentShape));
	}
	const dd = dist * dist;
	let childRotation: number;
	if (dd >= max.d) childRotation = max.r;
	else if (dd <= min.d) childRotation = min.r;
	else {
		// Two child rotations put the tip at the target's distance, one on each side of the min..max line.
		const f = (r: number) => {
			const p = reachAt(r, parentShape);
			return p.x * p.x + p.y * p.y - dd;
		};
		const root = (a: number, b: number) => {
			let lo = a;
			let hi = b;
			const flo = f(lo);
			for (let k = 0; k < 100; k++) {
				const mid = (lo + hi) / 2;
				if (f(mid) < 0 === flo < 0) lo = mid;
				else hi = mid;
			}
			return (lo + hi) / 2;
		};
		let hi = max.r;
		while (hi < min.r) hi += 2 * Math.PI;
		const r1 = root(min.r, hi);
		let lo2 = max.r;
		while (lo2 > min.r) lo2 -= 2 * Math.PI;
		const r2 = root(lo2, min.r);
		// The bend direction picks the side: positive bends the child counter-clockwise from the parent line.
		const side = (r: number) => {
			const p = reachAt(r, parentShape);
			return p.ox * (p.y - p.oy) - p.oy * (p.x - p.ox);
		};
		childRotation = side(r1) * bend >= 0 ? r1 : r2;
	}
	const tip = reachAt(childRotation, parentShape);
	const parentRotation = (Math.atan2(vy, vx) - Math.atan2(tip.y, tip.x)) / DEG;
	parent.setApplied(sk, { rotation: pl.rotation + wrapDeg(parentRotation - pl.rotation) * mix, scaleX, scaleY });
	child.setApplied(sk, { y: childY, rotation: cl.rotation + wrapDeg(childRotation / DEG - cl.rotation) * mix });
}

// ---------------------------------------------------------------------------------------------------------
// Transform constraint

const NO_OFFSETS: Record<TransformProperty, number> = { rotate: 0, x: 0, y: 0, scaleX: 0, scaleY: 0, shearY: 0 };

/** A source bone property with the constraint's offset for it, in local or world terms. */
function sourceValue(src: Bone, p: TransformProperty, local: boolean, o: Record<TransformProperty, number>): number {
	if (local) {
		const l = src.applied;
		const v = { rotate: l.rotation, x: l.x, y: l.y, scaleX: l.scaleX, scaleY: l.scaleY, shearY: l.shearY }[p];
		return v + o[p];
	}
	// A reflected source turns its angle offsets the other way.
	const sign = src.a * src.d - src.b * src.c > 0 ? 1 : -1;
	switch (p) {
		case "rotate":
			return src.worldRotationX + o.rotate * sign;
		case "x":
			return src.localToWorld({ x: o.x, y: o.y }).x;
		case "y":
			return src.localToWorld({ x: o.x, y: o.y }).y;
		case "scaleX":
			return src.worldScaleX + o.scaleX;
		case "scaleY":
			return src.worldScaleY + o.scaleY;
		case "shearY":
			return src.worldRotationY - src.worldRotationX - 90 + o.shearY * sign;
	}
}

/** Each mapping turns a source property into a target value: (source - from offset) * scale + to offset, kept
 * between the to offset and max when clamped. Each target property then moves towards its value by its mix
 * (or has it added, when additive), in the target's local or world space. */
function applyTransform(sk: Skeleton, s: TransformState): void {
	const d = s.data;
	const src = sk.bones[d.source];
	const mixOf: Record<TransformProperty, number> = { rotate: s.mixRotate, x: s.mixX, y: s.mixY, scaleX: s.mixScaleX, scaleY: s.mixScaleY, shearY: s.mixShearY };
	const values = new Map<TransformProperty, number>();
	for (const m of d.mappings) {
		const from = sourceValue(src, m.from, d.localSource, d.offsets) - m.fromOffset;
		for (const t of m.to) {
			let v = from * t.scale + t.offset;
			if (d.clamp) v = Math.min(Math.max(v, Math.min(t.offset, t.max)), Math.max(t.offset, t.max));
			values.set(t.property, (values.get(t.property) ?? 0) + v);
		}
	}
	for (const i of d.bones) {
		const bone = sk.bones[i];
		if (!bone.active) continue;
		if (d.localTarget) transformLocal(sk, bone, values, mixOf, d.additive);
		else transformWorld(sk, bone, values, mixOf, d.additive);
	}
}

function transformWorld(sk: Skeleton, bone: Bone, values: Map<TransformProperty, number>, mix: Record<TransformProperty, number>, additive: boolean): void {
	let modified = false;
	for (const [p, v] of values) {
		const m = mix[p];
		if (m === 0) continue;
		modified = true;
		switch (p) {
			case "rotate":
				rotateWorld(bone, wrapDeg(additive ? v : v - atan2d(bone.c, bone.a)) * m * DEG);
				break;
			case "x":
				bone.worldX += (additive ? v : v - bone.worldX) * m;
				break;
			case "y":
				bone.worldY += (additive ? v : v - bone.worldY) * m;
				break;
			case "scaleX":
			case "scaleY": {
				const [u, w] = p === "scaleX" ? ["a", "c"] as const : ["b", "d"] as const;
				const cur = Math.hypot(bone[u], bone[w]);
				const f = additive ? 1 + (v - 1) * m : cur !== 0 ? (cur + (v - cur) * m) / cur : 1;
				bone[u] *= f;
				bone[w] *= f;
				break;
			}
			case "shearY": {
				const bx = atan2d(bone.c, bone.a);
				const by = atan2d(bone.d, bone.b);
				const shear = additive ? v - 90 : wrapDeg(v - (by - bx - 90));
				const r = (by + shear * m) * DEG;
				const len = Math.hypot(bone.b, bone.d);
				bone.b = Math.cos(r) * len;
				bone.d = Math.sin(r) * len;
				break;
			}
		}
	}
	if (modified) bone.updateLocalFromWorld(sk);
}

function rotateWorld(bone: Bone, r: number): void {
	const cos = Math.cos(r);
	const sin = Math.sin(r);
	const { a, b, c, d } = bone;
	bone.a = cos * a - sin * c;
	bone.b = cos * b - sin * d;
	bone.c = sin * a + cos * c;
	bone.d = sin * b + cos * d;
}

function transformLocal(sk: Skeleton, bone: Bone, values: Map<TransformProperty, number>, mix: Record<TransformProperty, number>, additive: boolean): void {
	const l = bone.applied;
	const next: Record<TransformProperty, number> = { rotate: l.rotation, x: l.x, y: l.y, scaleX: l.scaleX, scaleY: l.scaleY, shearY: l.shearY };
	for (const [p, v] of values) {
		const m = mix[p];
		if (m === 0) continue;
		const cur = next[p];
		if (p === "scaleX" || p === "scaleY") {
			if (additive) next[p] = cur * ((v - 1) * m + 1);
			else if (cur !== 0) next[p] = cur + (v - cur) * m;
		} else if (additive) next[p] = cur + v * m;
		else next[p] = cur + (p === "rotate" || p === "shearY" ? wrapDeg(v - cur) : v - cur) * m;
	}
	bone.setApplied(sk, { rotation: next.rotate, x: next.x, y: next.y, scaleX: next.scaleX, scaleY: next.scaleY, shearY: next.shearY });
}

// ---------------------------------------------------------------------------------------------------------
// Path constraint. The path attachment is a chain of cubic Bezier curves (each point stored with its two
// handles). Bones are placed at distances along it and turned along it or towards the next bone.

/** Subdivisions per curve used to measure distance along a constant-speed path. */
const PATH_STEPS = 10;
/** Pieces per curve used to measure how distance is split between the curves of a constant-speed path. */
const CURVE_SPLIT = 4;

interface PathSample {
	x: number;
	y: number;
	/** Direction of the path there, radians. */
	angle: number;
}

function bezierAt(c: number[], t: number): [number, number] {
	const u = 1 - t;
	const w0 = u * u * u;
	const w1 = 3 * u * u * t;
	const w2 = 3 * u * t * t;
	const w3 = t * t * t;
	return [w0 * c[0] + w1 * c[2] + w2 * c[4] + w3 * c[6], w0 * c[1] + w1 * c[3] + w2 * c[5] + w3 * c[7]];
}

function bezierAngle(c: number[], t: number): number {
	if (t < 0.001) return Math.atan2(c[3] - c[1], c[2] - c[0]);
	const u = 1 - t;
	const dx = 3 * u * u * (c[2] - c[0]) + 6 * u * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]);
	const dy = 3 * u * u * (c[3] - c[1]) + 6 * u * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]);
	return Math.atan2(dy, dx);
}

/** A path in world space: its curves and the distance along it at the end of each. */
class WorldPath {
	readonly curves: number[][] = [];
	readonly ends: number[] = [];
	/** Per curve, distance at each of PATH_STEPS parameter steps (constant speed only). */
	private readonly steps: number[][] = [];

	constructor(
		world: number[],
		readonly closed: boolean,
		readonly constantSpeed: boolean,
		storedLengths: number[],
	) {
		const points = world.length / 6;
		const count = closed ? points : points - 1;
		// Point k is at floats 6k+2; its incoming handle at 6k, outgoing handle at 6k+4.
		for (let k = 0; k < count; k++) {
			const n = (k + 1) % points;
			this.curves.push([world[6 * k + 2], world[6 * k + 3], world[6 * k + 4], world[6 * k + 5], world[6 * n], world[6 * n + 1], world[6 * n + 2], world[6 * n + 3]]);
		}
		const polyline = (c: number[], pieces: number) => {
			const out: number[] = [];
			let [px, py] = [c[0], c[1]];
			let sum = 0;
			for (let k = 1; k <= pieces; k++) {
				const [x, y] = bezierAt(c, k / pieces);
				sum += Math.hypot(x - px, y - py);
				out.push(sum);
				px = x;
				py = y;
			}
			return out;
		};
		let total = 0;
		for (let i = 0; i < this.curves.length; i++) {
			if (constantSpeed) {
				// Spine splits distance between curves by a coarser measure (4 pieces per curve) than it uses
				// within a curve; both are kept so positions land where Spine puts them.
				this.steps.push(polyline(this.curves[i], PATH_STEPS));
				total += polyline(this.curves[i], CURVE_SPLIT)[CURVE_SPLIT - 1];
				this.ends.push(total);
			} else this.ends.push(storedLengths[i] ?? total);
		}
	}

	get length(): number {
		return this.ends[this.ends.length - 1] ?? 0;
	}

	at(distance: number): PathSample {
		const total = this.length;
		if (this.closed) {
			distance %= total;
			if (distance < 0) distance += total;
		} else if (distance < 0) {
			const c = this.curves[0];
			const angle = Math.atan2(c[3] - c[1], c[2] - c[0]);
			return { x: c[0] + distance * Math.cos(angle), y: c[1] + distance * Math.sin(angle), angle };
		} else if (distance > total) {
			const c = this.curves[this.curves.length - 1];
			const angle = Math.atan2(c[7] - c[5], c[6] - c[4]);
			const over = distance - total;
			return { x: c[6] + over * Math.cos(angle), y: c[7] + over * Math.sin(angle), angle };
		}
		let i = 0;
		while (i < this.ends.length - 1 && distance > this.ends[i]) i++;
		const start = i === 0 ? 0 : this.ends[i - 1];
		const span = this.ends[i] - start;
		let t = span > 0 ? (distance - start) / span : 0;
		if (this.constantSpeed) {
			// Turn the fraction of the curve's length into a curve parameter through the measured steps.
			const table = this.steps[i];
			const along = t * table[PATH_STEPS - 1];
			let k = 0;
			while (k < PATH_STEPS - 1 && along > table[k]) k++;
			const before = k === 0 ? 0 : table[k - 1];
			const seg = table[k] - before;
			t = (k + (seg > 0 ? (along - before) / seg : 0)) / PATH_STEPS;
		}
		const c = this.curves[i];
		const [x, y] = bezierAt(c, t);
		return { x, y, angle: bezierAngle(c, t) };
	}
}

function applyPath(sk: Skeleton, s: PathState): void {
	const d = s.data;
	const slot = sk.slots[d.slot];
	const att = slot.attachment;
	if (!att || att.kind !== "path") return;
	if (s.mixRotate === 0 && s.mixX === 0 && s.mixY === 0) return;
	const bones = d.bones.map((i) => sk.bones[i]).filter((b) => b.active);
	if (!bones.length) return;
	const world = new Array<number>(att.worldLength);
	worldVertices(sk, slot, att, 0, att.worldLength, world, 0);
	const path = new WorldPath(world, att.closed, att.constantSpeed, att.lengths);
	const total = path.length;
	if (!(total > 0)) return;

	// Distance from one bone's origin to the next along the path.
	const worldLength = (b: Bone) => b.data.length * Math.hypot(b.a, b.c);
	const gaps: number[] = [];
	switch (d.spacingMode) {
		case "percent":
			for (const _ of bones) gaps.push(s.spacing * total);
			break;
		case "proportional": {
			const lengths = bones.map((b) => (b.data.length < 1e-5 ? 0 : worldLength(b)));
			const sum = lengths.reduce((a, b) => a + b, 0);
			const count = d.rotateMode === "tangent" ? bones.length : bones.length + 1;
			for (const l of lengths) gaps.push(sum > 0 ? (l * count * s.spacing * total) / sum : s.spacing * total);
			break;
		}
		default:
			for (const b of bones) {
				if (b.data.length < 1e-5) gaps.push(s.spacing);
				else {
					const scale = Math.hypot(b.a, b.c);
					gaps.push(d.spacingMode === "length" ? (b.data.length + s.spacing) * scale : s.spacing * scale);
				}
			}
	}
	let start = s.position;
	if (d.positionMode === "percent") start *= total;
	else if (att.constantSpeed && att.lengths.length) start *= total / att.lengths[att.lengths.length - 1];

	const points: PathSample[] = [];
	let dist = start;
	points.push(path.at(dist));
	for (let i = 0; i < bones.length; i++) {
		dist += gaps[i];
		points.push(path.at(dist));
	}

	const tangent = d.rotateMode === "tangent";
	const chainScale = d.rotateMode === "chainScale";
	let offset = d.offsetRotation * DEG;
	const followTip = d.rotateMode !== "tangent" && offset === 0 && d.rotateMode === "chain";
	if (offset !== 0) {
		const p = slot.bone;
		if (p.a * p.d - p.b * p.c < 0) offset = -offset;
	}
	let ox = points[0].x;
	let oy = points[0].y;
	for (let i = 0; i < bones.length; i++) {
		const bone = bones[i];
		bone.worldX += (ox - bone.worldX) * s.mixX;
		bone.worldY += (oy - bone.worldY) * s.mixY;
		const next = points[i + 1];
		const dx = next.x - ox;
		const dy = next.y - oy;
		if (chainScale) {
			const len = worldLength(bone);
			if (len > 0) {
				const f = 1 + (Math.hypot(dx, dy) / len - 1) * s.mixRotate;
				bone.a *= f;
				bone.c *= f;
			}
		}
		let nx = next.x;
		let ny = next.y;
		if (s.mixRotate > 0) {
			let goal: number;
			if (tangent) goal = points[i].angle;
			else if (gaps[i] === 0) goal = next.angle;
			else goal = Math.atan2(dy, dx);
			let turn = goal - Math.atan2(bone.c, bone.a);
			if (followTip) {
				// The next bone starts where this bone's tip ends up, so the chain stays connected.
				const cos = Math.cos(turn);
				const sin = Math.sin(turn);
				const tx = bone.data.length * (cos * bone.a - sin * bone.c);
				const ty = bone.data.length * (sin * bone.a + cos * bone.c);
				nx += (tx - dx) * s.mixRotate;
				ny += (ty - dy) * s.mixRotate;
			} else turn += offset;
			rotateWorld(bone, wrapRad(turn) * s.mixRotate);
		}
		ox = nx;
		oy = ny;
		bone.updateLocalFromWorld(sk);
	}
}

// ---------------------------------------------------------------------------------------------------------
// Physics. Each enabled channel is a damped spring holding an offset from the animated pose. When the bone
// moves, `inertia` of the movement is kept as offset (the bone lags behind); the spring (`strength`, `mass`)
// pulls it back and `damping` (per 1/60 s) bleeds speed. Wind and gravity push on it. Springs advance in fixed
// steps of 1/fps; `limit` caps how much movement per second becomes offset.

function clamp(v: number, limit: number): number {
	return v > limit ? limit : v < -limit ? -limit : v;
}

function applyPhysics(sk: Skeleton, s: PhysicsState, mode: PhysicsMode): void {
	const d = s.data;
	if (mode === "none" || s.mix === 0) return;
	const bone = sk.bones[d.bone];
	if (!bone.active) return;
	const mix = s.mix;
	const moveX = d.x > 0;
	const moveY = d.y > 0;
	const turn = d.rotate > 0 || d.shearX > 0;
	const stretch = d.scaleX > 0;
	const length = bone.data.length;
	if (mode === "reset") clearPhysics(s, sk);

	if (mode === "pose") {
		if (moveX) bone.worldX += s.xOffset * mix * d.x;
		if (moveY) bone.worldY += s.yOffset * mix * d.y;
	} else {
		const elapsed = Math.max(sk.time - s.lastTime, 0);
		s.lastTime = sk.time;
		if (s.needsReset) {
			s.needsReset = false;
			s.ux = bone.worldX;
			s.uy = bone.worldY;
		} else {
			const limitX = d.limit * elapsed * Math.abs(sk.scaleX);
			const limitY = d.limit * elapsed * Math.abs(sk.scaleY);
			const ref = sk.data.referenceScale;
			// Wind and gravity move the bone in pixels (scaled by the skeleton's reference scale); on rotation and
			// stretch they act through the bone's length relative to that scale.
			const windX = s.wind * ref * sk.scaleX;
			const gravityY = s.gravity * ref * sk.scaleY;
			const windR = s.wind * sk.scaleX;
			const gravityR = s.gravity * sk.scaleY;
			const steps = Math.floor(s.remaining / d.step + 1e-9);
			const decay = s.damping ** (60 * d.step);
			const accel = d.step / s.mass;

			// Translation: lag behind the movement since the last update, then spring back.
			if (moveX || moveY) {
				if (moveX) {
					s.xOffset += clamp((s.ux - bone.worldX) * s.inertia, limitX);
					s.ux = bone.worldX;
				}
				if (moveY) {
					s.yOffset += clamp((s.uy - bone.worldY) * s.inertia, limitY);
					s.uy = bone.worldY;
				}
				for (let i = 0; i < steps; i++) {
					if (moveX) {
						s.xVelocity += (windX - s.xOffset * s.strength) * accel;
						s.xOffset += s.xVelocity * d.step;
						s.xVelocity *= decay;
					}
					if (moveY) {
						s.yVelocity -= (gravityY + s.yOffset * s.strength) * accel;
						s.yOffset += s.yVelocity * d.step;
						s.yVelocity *= decay;
					}
				}
				if (moveX) bone.worldX += s.xOffset * mix * d.x;
				if (moveY) bone.worldY += s.yOffset * mix * d.y;
			}

			// Rotation and stretch: the tip lags behind where the bone's origin moved.
			if (turn || stretch) {
				const heading = Math.atan2(bone.c, bone.a);
				const movedX = clamp(s.cx - bone.worldX, limitX);
				const movedY = clamp(s.cy - bone.worldY, limitY);
				let dirX: number;
				let dirY: number;
				if (turn) {
					const shown = (d.rotate + d.shearX) * mix;
					const lag = Math.atan2(movedY + s.ty, movedX + s.tx) - heading - s.rotateOffset * shown;
					s.rotateOffset += wrapRad(lag) * s.inertia;
					const facing = s.rotateOffset * shown + heading;
					dirX = Math.cos(facing);
					dirY = Math.sin(facing);
				} else {
					dirX = Math.cos(heading);
					dirY = Math.sin(heading);
				}
				if (stretch) {
					const reach = length * bone.worldScaleX;
					if (reach > 0) s.scaleOffset += ((movedX * dirX + movedY * dirY) * s.inertia) / reach;
				}
				const lever = length / ref;
				for (let i = 0; i < steps; i++) {
					if (stretch) {
						s.scaleVelocity += (windR * dirX - gravityR * dirY - s.scaleOffset * s.strength) * accel;
						s.scaleOffset += s.scaleVelocity * d.step;
						s.scaleVelocity *= decay;
					}
					if (turn) {
						s.rotateVelocity -= ((windR * dirY + gravityR * dirX) * lever + s.rotateOffset * s.strength) * accel;
						s.rotateOffset += s.rotateVelocity * d.step;
						s.rotateVelocity *= decay;
					}
				}
			}
			s.remaining -= steps * d.step;
		}
		// Time passed this update is simulated on the next one.
		s.remaining += elapsed;
		s.cx = bone.worldX;
		s.cy = bone.worldY;
	}

	if (turn) {
		const amount = s.rotateOffset * mix;
		if (d.shearX > 0) {
			// Rotation turns both axes; shear turns only the x axis on top of it.
			const rotate = amount * d.rotate;
			if (d.rotate > 0) {
				const cos = Math.cos(rotate);
				const sin = Math.sin(rotate);
				const b = bone.b;
				bone.b = cos * b - sin * bone.d;
				bone.d = sin * b + cos * bone.d;
			}
			const sx = (d.rotate > 0 ? rotate : 0) + amount * d.shearX;
			const cos = Math.cos(sx);
			const sin = Math.sin(sx);
			const a = bone.a;
			bone.a = cos * a - sin * bone.c;
			bone.c = sin * a + cos * bone.c;
		} else rotateWorld(bone, amount * d.rotate);
	}
	if (stretch) {
		const f = 1 + s.scaleOffset * mix * d.scaleX;
		bone.a *= f;
		bone.c *= f;
	}
	if (mode !== "pose") {
		s.tx = length * bone.a;
		s.ty = length * bone.c;
	}
	bone.updateLocalFromWorld(sk);
}

function clearPhysics(s: PhysicsState, sk: Skeleton): void {
	s.remaining = 0;
	s.lastTime = sk.time;
	s.needsReset = true;
	s.xOffset = s.xVelocity = s.yOffset = s.yVelocity = 0;
	s.rotateOffset = s.rotateVelocity = s.scaleOffset = s.scaleVelocity = 0;
}

// ---------------------------------------------------------------------------------------------------------
// Slider: poses the skeleton with another animation at a time set by the constraint or by a bone.

function applySlider(sk: Skeleton, s: SliderState): void {
	const d = s.data;
	if (s.mix === 0 || !Skeleton.applyAnimation) return;
	let t = s.time;
	if (d.bone >= 0 && d.property) {
		const bone = sk.bones[d.bone];
		if (!bone.active) return;
		let v = sourceValue(bone, d.property, d.local, NO_OFFSETS);
		// A turning bone keeps driving time past half a turn: the world angle is not wrapped.
		if (d.property === "rotate" && !d.local) {
			const turns = bone.applied.rotation + (bone.parent?.worldRotationX ?? 0);
			v += Math.round((turns - v) / 360) * 360;
		}
		t = (v - d.propertyOffset) * d.scale + d.offset;
	}
	const anim = sk.data.animations[d.animation];
	if (d.loop && anim.duration > 0) t = anim.duration + (t % anim.duration);
	if (d.loop && anim.duration > 0) t %= anim.duration;
	Skeleton.applyAnimation(sk, d.animation, t, s.mix, d.additive);
}

// ---------------------------------------------------------------------------------------------------------
// Attachment geometry

/** World positions of `count` floats of a vertex attachment's vertices starting at `start`. */
export function worldVertices(sk: Skeleton, slot: Slot, att: VertexAttachmentData, start: number, count: number, out: number[], offset: number, stride = 2): void {
	const end = offset + (count >> 1) * stride;
	const deform = slot.deform;
	let vertices = att.vertices;
	if (!att.bones) {
		if (deform.length > 0) vertices = deform;
		const bone = slot.bone;
		const { a, b, c, d, worldX: x, worldY: y } = bone;
		for (let v = start, w = offset; w < end; v += 2, w += stride) {
			const vx = vertices[v];
			const vy = vertices[v + 1];
			out[w] = vx * a + vy * b + x;
			out[w + 1] = vx * c + vy * d + y;
		}
		return;
	}
	const bones = att.bones;
	let v = 0;
	let skip = 0;
	for (let i = 0; i < start; i += 2) {
		const n = bones[v];
		v += n + 1;
		skip += n;
	}
	for (let w = offset, f = skip * 2, b = skip * 3; w < end; w += stride) {
		let wx = 0;
		let wy = 0;
		let n = bones[v++];
		n += v;
		for (; v < n; v++, b += 3, f += 2) {
			const bone = sk.bones[bones[v]];
			const vx = att.vertices[b] + (deform.length ? deform[f] : 0);
			const vy = att.vertices[b + 1] + (deform.length ? deform[f + 1] : 0);
			const wt = att.vertices[b + 2];
			wx += (vx * bone.a + vy * bone.b + bone.worldX) * wt;
			wy += (vx * bone.c + vy * bone.d + bone.worldY) * wt;
		}
		out[w] = wx;
		out[w + 1] = wy;
	}
}

/** Corners of a region in world space: bottom-left, top-left, top-right, bottom-right. */
export function regionVertices(slot: Slot, r: RegionData): number[] {
	const cos = cosd(r.rotation);
	const sin = sind(r.rotation);
	const hw = (r.width / 2) * r.scaleX;
	const hh = (r.height / 2) * r.scaleY;
	const corners: [number, number][] = [
		[-hw, -hh],
		[-hw, hh],
		[hw, hh],
		[hw, -hh],
	];
	const bone = slot.bone;
	const out: number[] = [];
	for (const [lx, ly] of corners) {
		const x = r.x + lx * cos - ly * sin;
		const y = r.y + lx * sin + ly * cos;
		out.push(x * bone.a + y * bone.b + bone.worldX, x * bone.c + y * bone.d + bone.worldY);
	}
	return out;
}

export function pointWorld(bone: Bone, p: PointData): { x: number; y: number; rotation: number } {
	const w = bone.localToWorld({ x: p.x, y: p.y });
	const cos = cosd(p.rotation);
	const sin = sind(p.rotation);
	return { ...w, rotation: atan2d(cos * bone.c + sin * bone.d, cos * bone.a + sin * bone.b) };
}

/** World vertices of whatever a slot shows (region corners, mesh/box/clip/path vertices); empty otherwise. */
export function slotVertices(sk: Skeleton, slot: Slot, att: AttachmentData | null = slot.attachment): number[] {
	if (!att) return [];
	if (att.kind === "region") return regionVertices(slot, att);
	if (isVertexAttachment(att)) {
		const out = new Array<number>(att.worldLength);
		worldVertices(sk, slot, att, 0, att.worldLength, out, 0);
		return out;
	}
	return [];
}

/** Image paths of a region or mesh; an image sequence numbers its frames (path01, path02, ...). */
export function framePaths(att: RegionData | MeshData): string[] {
	const s = att.sequence;
	if (!s) return [att.path];
	return Array.from({ length: s.count }, (_, i) => framePath(att, i));
}

function framePath(att: RegionData | MeshData, index: number): string {
	const s = att.sequence!;
	const frame = String(s.start + index);
	return att.path + "0".repeat(Math.max(0, s.digits - frame.length)) + frame;
}

/** Image a slot shows now: the current frame of a sequence. */
export function shownPath(att: RegionData | MeshData, slot: Slot): string {
	if (!att.sequence) return att.path;
	const index = slot.sequenceIndex === -1 ? att.sequence.setup : slot.sequenceIndex;
	return framePath(att, Math.min(Math.max(index, 0), att.sequence.count - 1));
}
