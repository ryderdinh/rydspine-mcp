// rydspine's own reading of Spine 4.3 skeleton JSON into a structure the pose engine works on.
// Written for rydspine from the JSON format; it contains no Spine Runtimes code.

export type Inherit = "normal" | "onlyTranslation" | "noRotationOrReflection" | "noScale" | "noScaleOrReflection";

export type Color = [number, number, number, number];

export interface BoneData {
	index: number;
	name: string;
	parent: number;
	length: number;
	x: number;
	y: number;
	rotation: number;
	scaleX: number;
	scaleY: number;
	shearX: number;
	shearY: number;
	inherit: Inherit;
	skinRequired: boolean;
}

export interface SlotData {
	index: number;
	name: string;
	bone: number;
	color: Color;
	dark: Color | null;
	attachment: string | null;
	blend: string;
}

export interface SequenceData {
	count: number;
	start: number;
	digits: number;
	setup: number;
	/** Unique id, so a sequence timeline only drives the attachment it was keyed on (and its linked meshes). */
	id: number;
}

interface AttachmentBase {
	name: string;
	/** The attachment that timelines keyed on this one also drive (linked meshes share their parent's). */
	timelineKey: AttachmentData | null;
}

export interface RegionData extends AttachmentBase {
	kind: "region";
	path: string;
	x: number;
	y: number;
	rotation: number;
	scaleX: number;
	scaleY: number;
	width: number;
	height: number;
	color: Color;
	sequence: SequenceData | null;
}

/** Vertices as Spine stores them: plain x,y pairs, or per vertex a bone count then bone, x, y, weight. */
export interface VertexData {
	/** Bone indices per vertex for weighted vertices: [count, b, b, ..., count, b, ...]; null when unweighted. */
	bones: number[] | null;
	/** Unweighted: x,y pairs. Weighted: x, y, weight triples matching `bones`. */
	vertices: number[];
	/** Number of floats in world coordinates (2 per vertex). */
	worldLength: number;
}

export interface MeshData extends AttachmentBase, VertexData {
	kind: "mesh";
	path: string;
	uvs: number[];
	triangles: number[];
	hull: number;
	width: number;
	height: number;
	color: Color;
	sequence: SequenceData | null;
}

export interface BoxData extends AttachmentBase, VertexData {
	kind: "boundingbox";
}

export interface PathData extends AttachmentBase, VertexData {
	kind: "path";
	closed: boolean;
	constantSpeed: boolean;
	lengths: number[];
}

export interface PointData extends AttachmentBase {
	kind: "point";
	x: number;
	y: number;
	rotation: number;
}

export interface ClipData extends AttachmentBase, VertexData {
	kind: "clipping";
	end: number;
}

export type AttachmentData = RegionData | MeshData | BoxData | PathData | PointData | ClipData;
export type VertexAttachmentData = MeshData | BoxData | PathData | ClipData;

export function isVertexAttachment(a: AttachmentData | null | undefined): a is VertexAttachmentData {
	return !!a && (a.kind === "mesh" || a.kind === "boundingbox" || a.kind === "path" || a.kind === "clipping");
}

export interface SkinData {
	name: string;
	/** slot index -> attachment name -> attachment */
	attachments: Map<number, Map<string, AttachmentData>>;
	bones: number[];
	constraints: number[];
}

export type TransformProperty = "rotate" | "x" | "y" | "scaleX" | "scaleY" | "shearY";

export interface TransformMapping {
	from: TransformProperty;
	fromOffset: number;
	to: { property: TransformProperty; offset: number; max: number; scale: number }[];
}

export interface IkData {
	type: "ik";
	name: string;
	skinRequired: boolean;
	bones: number[];
	target: number;
	mix: number;
	softness: number;
	bendDirection: number;
	compress: boolean;
	stretch: boolean;
	uniform: boolean;
}

export interface TransformData {
	type: "transform";
	name: string;
	skinRequired: boolean;
	bones: number[];
	source: number;
	localSource: boolean;
	localTarget: boolean;
	additive: boolean;
	clamp: boolean;
	offsets: Record<TransformProperty, number>;
	mappings: TransformMapping[];
	mixRotate: number;
	mixX: number;
	mixY: number;
	mixScaleX: number;
	mixScaleY: number;
	mixShearY: number;
}

export interface PathConstraintData {
	type: "path";
	name: string;
	skinRequired: boolean;
	bones: number[];
	slot: number;
	positionMode: "fixed" | "percent";
	spacingMode: "length" | "fixed" | "percent" | "proportional";
	rotateMode: "tangent" | "chain" | "chainScale";
	offsetRotation: number;
	position: number;
	spacing: number;
	mixRotate: number;
	mixX: number;
	mixY: number;
}

export interface PhysicsData {
	type: "physics";
	name: string;
	skinRequired: boolean;
	bone: number;
	x: number;
	y: number;
	rotate: number;
	scaleX: number;
	shearX: number;
	limit: number;
	step: number;
	inertia: number;
	strength: number;
	damping: number;
	mass: number;
	wind: number;
	gravity: number;
	mix: number;
	global: { inertia: boolean; strength: boolean; damping: boolean; mass: boolean; wind: boolean; gravity: boolean; mix: boolean };
}

export interface SliderData {
	type: "slider";
	name: string;
	skinRequired: boolean;
	animation: number;
	time: number;
	mix: number;
	additive: boolean;
	loop: boolean;
	bone: number;
	property: TransformProperty | null;
	propertyOffset: number;
	scale: number;
	offset: number;
	local: boolean;
}

export type ConstraintData = IkData | TransformData | PathConstraintData | PhysicsData | SliderData;

export interface EventData {
	name: string;
	int: number;
	float: number;
	string: string;
	audio: string;
	volume: number;
	balance: number;
}

/** A key's interpolation to the next key: linear, stepped, or one Bezier per value channel. */
export type CurveData = "linear" | "stepped" | number[];

export interface Key {
	time: number;
	values: number[];
	curve: CurveData;
}

export type BoneProperty = "rotate" | "x" | "y" | "scaleX" | "scaleY" | "shearX" | "shearY";

export type Timeline =
	| { kind: "bone"; bone: number; properties: BoneProperty[]; keys: Key[] }
	| { kind: "inherit"; bone: number; keys: { time: number; inherit: Inherit }[] }
	| { kind: "attachment"; slot: number; keys: { time: number; name: string | null }[] }
	| { kind: "color"; slot: number; channels: ("r" | "g" | "b" | "a" | "r2" | "g2" | "b2")[]; keys: Key[] }
	| { kind: "deform"; slot: number; attachment: AttachmentData; keys: Key[]; vertexKeys: number[][] }
	| { kind: "sequence"; slot: number; attachment: AttachmentData; keys: { time: number; mode: string; index: number; delay: number }[] }
	| { kind: "drawOrder"; keys: { time: number; order: number[] | null }[] }
	| { kind: "event"; keys: { time: number; event: EventData; int: number; float: number; string: string; volume: number; balance: number }[] }
	| { kind: "ik"; constraint: number; keys: Key[]; flags: { bendDirection: number; compress: boolean; stretch: boolean }[] }
	| { kind: "transform"; constraint: number; keys: Key[] }
	| { kind: "pathValue"; constraint: number; property: "position" | "spacing"; keys: Key[] }
	| { kind: "pathMix"; constraint: number; keys: Key[] }
	| {
			kind: "physics";
			constraint: number;
			property: "inertia" | "strength" | "damping" | "mass" | "wind" | "gravity" | "mix";
			keys: Key[];
	  }
	| { kind: "physicsReset"; constraint: number; keys: number[] }
	| { kind: "slider"; constraint: number; property: "time" | "mix"; keys: Key[] };

export interface AnimationData {
	name: string;
	duration: number;
	timelines: Timeline[];
}

export interface SkeletonData {
	bones: BoneData[];
	slots: SlotData[];
	constraints: ConstraintData[];
	skins: SkinData[];
	defaultSkin: SkinData | null;
	events: EventData[];
	animations: AnimationData[];
	referenceScale: number;
}

type Json = Record<string, unknown>;

const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
/** Spine keeps animation keys in 32-bit floats; key times compared against a sample time must be rounded the same way. */
const f32 = Math.fround;
const time = (k: Json) => f32(num(k.time, 0));
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);

export function parseColor(hex: unknown, fallback: Color): Color {
	if (typeof hex !== "string" || hex.length < 6) return [...fallback];
	const c = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16) / 255;
	return [c(0), c(2), c(4), hex.length >= 8 ? c(6) : 1];
}

export class FormatError extends Error {}

let sequenceIds = 0;

function readVertices(map: Json, count: number): VertexData {
	const vertices = (map.vertices as number[] | undefined) ?? [];
	const length = count * 2;
	if (vertices.length === length) return { bones: null, vertices: [...vertices], worldLength: length };
	const bones: number[] = [];
	const weights: number[] = [];
	for (let i = 0; i < vertices.length; ) {
		const n = vertices[i++];
		bones.push(n);
		for (const end = i + n * 4; i < end; i += 4) {
			bones.push(vertices[i]);
			weights.push(vertices[i + 1], vertices[i + 2], vertices[i + 3]);
		}
	}
	return { bones, vertices: weights, worldLength: length };
}

function readSequence(map: unknown): SequenceData | null {
	if (!map || typeof map !== "object") return null;
	const m = map as Json;
	return { count: num(m.count, 0), start: num(m.start, 1), digits: num(m.digits, 0), setup: num(m.setup, 0), id: ++sequenceIds };
}

/** Reads skeleton JSON. Throws FormatError on references that do not resolve. */
export function readSkeleton(doc: Json): SkeletonData {
	const bonesJson = (doc.bones as Json[] | undefined) ?? [];
	const bones: BoneData[] = [];
	const boneIndex = new Map<string, number>();
	const findBone = (name: unknown, what: string): number => {
		const i = boneIndex.get(name as string);
		if (i === undefined) throw new FormatError(`${what}: bone "${String(name)}" not found`);
		return i;
	};
	for (const b of bonesJson) {
		const name = str(b.name, "");
		let parent = -1;
		if (b.parent !== undefined) parent = findBone(b.parent, `bone ${name} parent`);
		const inherit = str(b.inherit ?? b.transform, "normal") as Inherit;
		bones.push({
			index: bones.length,
			name,
			parent,
			length: num(b.length, 0),
			x: num(b.x, 0),
			y: num(b.y, 0),
			rotation: num(b.rotation, 0),
			scaleX: num(b.scaleX, 1),
			scaleY: num(b.scaleY, 1),
			shearX: num(b.shearX, 0),
			shearY: num(b.shearY, 0),
			inherit,
			skinRequired: bool(b.skin, false),
		});
		boneIndex.set(name, bones.length - 1);
	}

	const slots: SlotData[] = [];
	const slotIndex = new Map<string, number>();
	const findSlot = (name: unknown, what: string): number => {
		const i = slotIndex.get(name as string);
		if (i === undefined) throw new FormatError(`${what}: slot "${String(name)}" not found`);
		return i;
	};
	for (const s of (doc.slots as Json[] | undefined) ?? []) {
		const name = str(s.name, "");
		slots.push({
			index: slots.length,
			name,
			bone: findBone(s.bone, `slot ${name}`),
			color: parseColor(s.color, [1, 1, 1, 1]),
			dark: s.dark ? parseColor(s.dark, [0, 0, 0, 1]) : null,
			attachment: typeof s.attachment === "string" ? s.attachment : null,
			blend: str(s.blend, "normal"),
		});
		slotIndex.set(name, slots.length - 1);
	}

	const constraintsJson: Json[] = Array.isArray(doc.constraints)
		? (doc.constraints as Json[])
		: [
				...((doc.ik as Json[] | undefined) ?? []).map((c) => ({ ...c, type: "ik" })),
				...((doc.transform as Json[] | undefined) ?? []).map((c) => ({ ...c, type: "transform" })),
				...((doc.path as Json[] | undefined) ?? []).map((c) => ({ ...c, type: "path" })),
				...((doc.physics as Json[] | undefined) ?? []).map((c) => ({ ...c, type: "physics" })),
			];
	const constraints: ConstraintData[] = [];
	const constraintIndex = new Map<string, number>();
	// Sliders name an animation; resolved after the animations are read.
	const sliderAnimations: [SliderData, unknown][] = [];
	for (const c of constraintsJson) {
		const name = str(c.name, "");
		const skinRequired = bool(c.skin, false);
		const boneList = () => ((c.bones as unknown[] | undefined) ?? []).map((b) => findBone(b, `${c.type} ${name}`));
		let data: ConstraintData;
		switch (c.type) {
			case "ik":
				data = {
					type: "ik",
					name,
					skinRequired,
					bones: boneList(),
					target: findBone(c.target, `ik ${name} target`),
					mix: num(c.mix, 1),
					softness: num(c.softness, 0),
					bendDirection: bool(c.bendPositive, true) ? 1 : -1,
					compress: bool(c.compress, false),
					stretch: bool(c.stretch, false),
					uniform: bool(c.uniform, false),
				};
				break;
			case "transform": {
				const props = (c.properties as Record<string, Json> | undefined) ?? {};
				const mappings: TransformMapping[] = Object.entries(props).map(([from, m]) => ({
					from: from as TransformProperty,
					fromOffset: num(m.offset, 0),
					to: Object.entries((m.to as Record<string, Json> | undefined) ?? {}).map(([to, t]) => ({
						property: to as TransformProperty,
						offset: num(t.offset, 0),
						max: num(t.max, 1),
						scale: num(t.scale, 1),
					})),
				}));
				// A property no mapping drives has no mix.
				const mixDefault = (p: TransformProperty) => (mappings.some((m) => m.to.some((t) => t.property === p)) ? 1 : 0);
				data = {
					type: "transform",
					name,
					skinRequired,
					bones: boneList(),
					source: findBone(c.source ?? c.target, `transform ${name} source`),
					localSource: bool(c.localSource, false),
					localTarget: bool(c.localTarget, false),
					additive: bool(c.additive, false),
					clamp: bool(c.clamp, false),
					offsets: {
						rotate: num(c.rotation, 0),
						x: num(c.x, 0),
						y: num(c.y, 0),
						scaleX: num(c.scaleX, 0),
						scaleY: num(c.scaleY, 0),
						shearY: num(c.shearY, 0),
					},
					mappings,
					mixRotate: num(c.mixRotate, mixDefault("rotate")),
					mixX: num(c.mixX, mixDefault("x")),
					mixY: num(c.mixY, num(c.mixX, mixDefault("y"))),
					mixScaleX: num(c.mixScaleX, mixDefault("scaleX")),
					mixScaleY: num(c.mixScaleY, num(c.mixScaleX, mixDefault("scaleY"))),
					mixShearY: num(c.mixShearY, mixDefault("shearY")),
				};
				break;
			}
			case "path": {
				const rotateMode = str(c.rotateMode, "tangent");
				data = {
					type: "path",
					name,
					skinRequired,
					bones: boneList(),
					slot: findSlot(c.slot ?? c.target, `path ${name}`),
					positionMode: str(c.positionMode, "percent") as PathConstraintData["positionMode"],
					spacingMode: str(c.spacingMode, "length") as PathConstraintData["spacingMode"],
					rotateMode: (rotateMode === "chain scale" ? "chainScale" : rotateMode) as PathConstraintData["rotateMode"],
					offsetRotation: num(c.rotation, 0),
					position: num(c.position, 0),
					spacing: num(c.spacing, 0),
					mixRotate: num(c.mixRotate, 1),
					mixX: num(c.mixX, 1),
					mixY: num(c.mixY, num(c.mixX, 1)),
				};
				break;
			}
			case "physics":
				data = {
					type: "physics",
					name,
					skinRequired,
					bone: findBone(c.bone, `physics ${name}`),
					x: num(c.x, 0),
					y: num(c.y, 0),
					rotate: num(c.rotate, 0),
					scaleX: num(c.scaleX, 0),
					shearX: num(c.shearX, 0),
					limit: num(c.limit, 5000),
					step: 1 / num(c.fps, 60),
					inertia: num(c.inertia, 0.5),
					strength: num(c.strength, 100),
					damping: num(c.damping, 0.85),
					mass: num(c.mass, 1),
					wind: num(c.wind, 0),
					gravity: num(c.gravity, 0),
					mix: num(c.mix, 1),
					global: {
						inertia: bool(c.inertiaGlobal, false),
						strength: bool(c.strengthGlobal, false),
						damping: bool(c.dampingGlobal, false),
						mass: bool(c.massGlobal, false),
						wind: bool(c.windGlobal, false),
						gravity: bool(c.gravityGlobal, false),
						mix: bool(c.mixGlobal, false),
					},
				};
				break;
			case "slider": {
				const s: SliderData = {
					type: "slider",
					name,
					skinRequired,
					animation: -1,
					time: num(c.time, 0),
					mix: num(c.mix, 1),
					additive: bool(c.additive, false),
					loop: bool(c.loop, false),
					bone: c.bone !== undefined ? findBone(c.bone, `slider ${name}`) : -1,
					property: c.bone !== undefined ? (str(c.property, "rotate") as TransformProperty) : null,
					propertyOffset: num(c.from, 0),
					scale: num(c.scale, 1),
					offset: num(c.to, 0),
					local: bool(c.local, false),
				};
				sliderAnimations.push([s, c.animation]);
				data = s;
				break;
			}
			default:
				throw new FormatError(`constraint ${name}: unknown type "${String(c.type)}"`);
		}
		constraintIndex.set(name, constraints.length);
		constraints.push(data);
	}

	// Skins. Linked meshes resolve after every skin is read.
	const skins: SkinData[] = [];
	// The parent can sit in another slot ("slot").
	const linked: { mesh: MeshData; skin: string; slot: number; parent: string; inheritTimelines: boolean }[] = [];
	const skinsJson: Json[] = Array.isArray(doc.skins)
		? (doc.skins as Json[])
		: Object.entries((doc.skins as Record<string, Json> | undefined) ?? {}).map(([name, attachments]) => ({ name, attachments }));
	for (const sk of skinsJson) {
		const skin: SkinData = {
			name: str(sk.name, "default"),
			attachments: new Map(),
			bones: ((sk.bones as unknown[] | undefined) ?? []).map((b) => findBone(b, `skin ${sk.name}`)),
			constraints: ["ik", "transform", "path", "physics", "slider", "constraints"].flatMap((k) =>
				((sk[k] as unknown[] | undefined) ?? []).map((n) => {
					const i = constraintIndex.get(n as string);
					if (i === undefined) throw new FormatError(`skin ${sk.name}: constraint "${String(n)}" not found`);
					return i;
				}),
			),
		};
		for (const [slotName, atts] of Object.entries((sk.attachments as Record<string, Record<string, Json>> | undefined) ?? {})) {
			const slot = findSlot(slotName, `skin ${skin.name}`);
			const map = new Map<string, AttachmentData>();
			for (const [key, a] of Object.entries(atts)) {
				const att = readAttachment(a, key, findSlot);
				if (!att) continue;
				if (att.kind === "mesh" && a.type === "linkedmesh") {
					linked.push({ mesh: att, skin: str(a.skin, "default"), slot: a.slot !== undefined ? findSlot(a.slot, `linked mesh ${key}`) : slot, parent: str(a.source ?? a.parent, ""), inheritTimelines: bool(a.timelines ?? a.deform, true) });
				}
				map.set(key, att);
			}
			skin.attachments.set(slot, map);
		}
		skins.push(skin);
	}
	for (const l of linked) {
		const skin = skins.find((s) => s.name === l.skin);
		const parent = skin?.attachments.get(l.slot)?.get(l.parent);
		if (!parent || parent.kind !== "mesh") throw new FormatError(`linked mesh ${l.mesh.name}: parent mesh "${l.parent}" not found`);
		Object.assign(l.mesh, {
			bones: parent.bones,
			vertices: parent.vertices,
			worldLength: parent.worldLength,
			uvs: parent.uvs,
			triangles: parent.triangles,
			hull: parent.hull,
		});
		l.mesh.timelineKey = l.inheritTimelines ? (parent.timelineKey ?? parent) : l.mesh;
	}

	const events: EventData[] = Object.entries((doc.events as Record<string, Json> | undefined) ?? {}).map(([name, e]) => ({
		name,
		int: num(e.int, 0),
		float: num(e.float, 0),
		string: str(e.string, ""),
		audio: str(e.audio, ""),
		volume: num(e.volume, 1),
		balance: num(e.balance, 0),
	}));

	const data: SkeletonData = {
		bones,
		slots,
		constraints,
		skins,
		defaultSkin: skins.find((s) => s.name === "default") ?? null,
		events,
		animations: [],
		referenceScale: num((doc.skeleton as Json | undefined)?.referenceScale, 100),
	};
	for (const [name, a] of Object.entries((doc.animations as Record<string, Json> | undefined) ?? {}))
		data.animations.push(readAnimation(name, a, data, { boneIndex, slotIndex, constraintIndex }));
	for (const [s, anim] of sliderAnimations) {
		s.animation = data.animations.findIndex((a) => a.name === anim);
		if (s.animation < 0) throw new FormatError(`slider ${s.name}: animation "${String(anim)}" not found`);
	}
	return data;
}

function readAttachment(a: Json, key: string, findSlot: (n: unknown, w: string) => number): AttachmentData | null {
	const name = str(a.name, key);
	const type = str(a.type, "region");
	const base = { name, timelineKey: null };
	switch (type) {
		case "region":
			return {
				...base,
				kind: "region",
				path: str(a.path, name),
				x: num(a.x, 0),
				y: num(a.y, 0),
				rotation: num(a.rotation, 0),
				scaleX: num(a.scaleX, 1),
				scaleY: num(a.scaleY, 1),
				width: num(a.width, 32),
				height: num(a.height, 32),
				color: parseColor(a.color, [1, 1, 1, 1]),
				sequence: readSequence(a.sequence),
			};
		case "mesh":
		case "linkedmesh": {
			const uvs = (a.uvs as number[] | undefined) ?? [];
			const v = type === "mesh" ? readVertices(a, uvs.length / 2) : { bones: null, vertices: [], worldLength: 0 };
			return {
				...base,
				kind: "mesh",
				...v,
				path: str(a.path, name),
				uvs,
				triangles: (a.triangles as number[] | undefined) ?? [],
				hull: num(a.hull, 0),
				width: num(a.width, 0),
				height: num(a.height, 0),
				color: parseColor(a.color, [1, 1, 1, 1]),
				sequence: readSequence(a.sequence),
			};
		}
		case "boundingbox":
			return { ...base, kind: "boundingbox", ...readVertices(a, num(a.vertexCount, 0)) };
		case "path":
			return {
				...base,
				kind: "path",
				...readVertices(a, num(a.vertexCount, 0)),
				closed: bool(a.closed, false),
				constantSpeed: bool(a.constantSpeed, true),
				lengths: (a.lengths as number[] | undefined) ?? [],
			};
		case "point":
			return { ...base, kind: "point", x: num(a.x, 0), y: num(a.y, 0), rotation: num(a.rotation, 0) };
		case "clipping":
			return { ...base, kind: "clipping", ...readVertices(a, num(a.vertexCount, 0)), end: a.end !== undefined ? findSlot(a.end, `clipping ${name}`) : -1 };
		default:
			return null;
	}
}

function readCurve(k: Json): CurveData {
	const c = k.curve;
	if (c === "stepped") return "stepped";
	if (Array.isArray(c)) return (c as number[]).map(f32);
	return "linear";
}

/** Reads keys of a timeline whose values are given by `fields` with their defaults. */
function readKeys(list: Json[], fields: [string, number][]): Key[] {
	return list.map((k) => ({ time: time(k), values: fields.map(([f, d]) => f32(num(k[f], d))), curve: readCurve(k) }));
}

function readAnimation(
	name: string,
	a: Json,
	data: SkeletonData,
	idx: { boneIndex: Map<string, number>; slotIndex: Map<string, number>; constraintIndex: Map<string, number> },
): AnimationData {
	const timelines: Timeline[] = [];
	const need = <T>(map: Map<string, T>, key: string, what: string): T => {
		const v = map.get(key);
		if (v === undefined) throw new FormatError(`animation ${name}: ${what} "${key}" not found`);
		return v;
	};
	for (const [boneName, tls] of Object.entries((a.bones as Record<string, Record<string, Json[]>> | undefined) ?? {})) {
		const bone = need(idx.boneIndex, boneName, "bone");
		for (const [type, keys] of Object.entries(tls)) {
			switch (type) {
				case "rotate":
					timelines.push({ kind: "bone", bone, properties: ["rotate"], keys: readKeys(keys, [["value", 0]]) });
					break;
				case "translate":
					timelines.push({ kind: "bone", bone, properties: ["x", "y"], keys: readKeys(keys, [["x", 0], ["y", 0]]) });
					break;
				case "translatex":
					timelines.push({ kind: "bone", bone, properties: ["x"], keys: readKeys(keys, [["value", 0]]) });
					break;
				case "translatey":
					timelines.push({ kind: "bone", bone, properties: ["y"], keys: readKeys(keys, [["value", 0]]) });
					break;
				case "scale":
					timelines.push({ kind: "bone", bone, properties: ["scaleX", "scaleY"], keys: readKeys(keys, [["x", 1], ["y", 1]]) });
					break;
				case "scalex":
					timelines.push({ kind: "bone", bone, properties: ["scaleX"], keys: readKeys(keys, [["value", 1]]) });
					break;
				case "scaley":
					timelines.push({ kind: "bone", bone, properties: ["scaleY"], keys: readKeys(keys, [["value", 1]]) });
					break;
				case "shear":
					timelines.push({ kind: "bone", bone, properties: ["shearX", "shearY"], keys: readKeys(keys, [["x", 0], ["y", 0]]) });
					break;
				case "shearx":
					timelines.push({ kind: "bone", bone, properties: ["shearX"], keys: readKeys(keys, [["value", 0]]) });
					break;
				case "sheary":
					timelines.push({ kind: "bone", bone, properties: ["shearY"], keys: readKeys(keys, [["value", 0]]) });
					break;
				case "inherit":
					timelines.push({ kind: "inherit", bone, keys: keys.map((k) => ({ time: time(k), inherit: str(k.inherit, "normal") as Inherit })) });
					break;
				default:
					throw new FormatError(`animation ${name}: unknown bone timeline "${type}"`);
			}
		}
	}
	for (const [slotName, tls] of Object.entries((a.slots as Record<string, Record<string, Json[]>> | undefined) ?? {})) {
		const slot = need(idx.slotIndex, slotName, "slot");
		for (const [type, keys] of Object.entries(tls)) {
			const color = (k: Json, field: string, fallback: Color) => parseColor(k[field], fallback);
			switch (type) {
				case "attachment":
					timelines.push({ kind: "attachment", slot, keys: keys.map((k) => ({ time: time(k), name: typeof k.name === "string" ? k.name : null })) });
					break;
				case "rgba":
				case "color":
					timelines.push({ kind: "color", slot, channels: ["r", "g", "b", "a"], keys: keys.map((k) => ({ time: time(k), values: color(k, "color", [1, 1, 1, 1]), curve: readCurve(k) })) });
					break;
				case "rgb":
					timelines.push({ kind: "color", slot, channels: ["r", "g", "b"], keys: keys.map((k) => ({ time: time(k), values: color(k, "color", [1, 1, 1, 1]).slice(0, 3), curve: readCurve(k) })) });
					break;
				case "alpha":
					timelines.push({ kind: "color", slot, channels: ["a"], keys: readKeys(keys, [["value", 1]]) });
					break;
				case "rgba2":
				case "twoColor":
					timelines.push({
						kind: "color",
						slot,
						channels: ["r", "g", "b", "a", "r2", "g2", "b2"],
						keys: keys.map((k) => ({ time: time(k), values: [...color(k, "light", [1, 1, 1, 1]), ...color(k, "dark", [0, 0, 0, 1]).slice(0, 3)], curve: readCurve(k) })),
					});
					break;
				case "rgb2":
					timelines.push({
						kind: "color",
						slot,
						channels: ["r", "g", "b", "r2", "g2", "b2"],
						keys: keys.map((k) => ({ time: time(k), values: [...color(k, "light", [1, 1, 1, 1]).slice(0, 3), ...color(k, "dark", [0, 0, 0, 1]).slice(0, 3)], curve: readCurve(k) })),
					});
					break;
				default:
					throw new FormatError(`animation ${name}: unknown slot timeline "${type}"`);
			}
		}
	}
	const constraint = (n: string, type: string) => {
		const i = need(idx.constraintIndex, n, `${type} constraint`);
		return i;
	};
	for (const [cName, keys] of Object.entries((a.ik as Record<string, Json[]> | undefined) ?? {})) {
		const i = constraint(cName, "ik");
		timelines.push({
			kind: "ik",
			constraint: i,
			keys: readKeys(keys, [["mix", 1], ["softness", 0]]),
			flags: keys.map((k) => ({
				// Keys do not inherit the constraint's settings: a key without them bends positive, no compress or stretch.
				bendDirection: k.bendPositive === false ? -1 : 1,
				compress: bool(k.compress, false),
				stretch: bool(k.stretch, false),
			})),
		});
	}
	for (const [cName, keys] of Object.entries((a.transform as Record<string, Json[]> | undefined) ?? {})) {
		const i = constraint(cName, "transform");
		timelines.push({
			kind: "transform",
			constraint: i,
			keys: keys.map((k) => {
				const rotate = num(k.mixRotate, 1);
				const x = num(k.mixX, 1);
				const scaleX = num(k.mixScaleX, 1);
				return { time: time(k), values: [rotate, x, num(k.mixY, x), scaleX, num(k.mixScaleY, 1), num(k.mixShearY, 1)], curve: readCurve(k) };
			}),
		});
	}
	for (const [cName, tls] of Object.entries((a.path as Record<string, Record<string, Json[]>> | undefined) ?? {})) {
		const i = constraint(cName, "path");
		const c = data.constraints[i] as PathConstraintData;
		for (const [type, keys] of Object.entries(tls)) {
			if (type === "position" || type === "spacing") {
				timelines.push({ kind: "pathValue", constraint: i, property: type, keys: readKeys(keys, [["value", 0]]) });
				// Values in percent mode stay as stored; fixed modes are in pixels already.
				void c;
			} else if (type === "mix") {
				timelines.push({
					kind: "pathMix",
					constraint: i,
					keys: keys.map((k) => {
						const x = num(k.mixX, 1);
						return { time: time(k), values: [num(k.mixRotate, 1), x, num(k.mixY, x)], curve: readCurve(k) };
					}),
				});
			} else throw new FormatError(`animation ${name}: unknown path timeline "${type}"`);
		}
	}
	for (const [cName, tls] of Object.entries((a.physics as Record<string, Record<string, Json[]>> | undefined) ?? {})) {
		const i = cName === "" ? -1 : constraint(cName, "physics");
		for (const [type, keys] of Object.entries(tls)) {
			if (type === "reset") timelines.push({ kind: "physicsReset", constraint: i, keys: keys.map((k) => num(k.time, 0)) });
			else if (["inertia", "strength", "damping", "mass", "wind", "gravity", "mix"].includes(type))
				timelines.push({ kind: "physics", constraint: i, property: type as "mix", keys: readKeys(keys, [["value", 0]]) });
			else throw new FormatError(`animation ${name}: unknown physics timeline "${type}"`);
		}
	}
	for (const [cName, tls] of Object.entries((a.slider as Record<string, Record<string, Json[]>> | undefined) ?? {})) {
		const i = constraint(cName, "slider");
		for (const [type, keys] of Object.entries(tls)) {
			// The Spine Editor leaves out a value of 1 for both slider timelines.
			if (type === "time" || type === "mix") timelines.push({ kind: "slider", constraint: i, property: type, keys: readKeys(keys, [["value", 1]]) });
			else throw new FormatError(`animation ${name}: unknown slider timeline "${type}"`);
		}
	}
	const attachmentsJson = (a.attachments ?? a.deform) as Record<string, Record<string, Record<string, Json>>> | undefined;
	for (const [skinName, slots] of Object.entries(attachmentsJson ?? {})) {
		const skin = data.skins.find((s) => s.name === skinName);
		if (!skin) throw new FormatError(`animation ${name}: skin "${skinName}" not found`);
		for (const [slotName, atts] of Object.entries(slots)) {
			const slot = need(idx.slotIndex, slotName, "slot");
			for (const [attName, entry] of Object.entries(atts)) {
				const att = skin.attachments.get(slot)?.get(attName);
				if (!att) throw new FormatError(`animation ${name}: attachment "${attName}" not found in ${skinName}/${slotName}`);
				const typed: Record<string, Json[]> = Array.isArray(entry) ? { deform: entry as unknown as Json[] } : (entry as Record<string, Json[]>);
				for (const [type, keys] of Object.entries(typed)) {
					if (type === "deform") {
						if (!isVertexAttachment(att)) throw new FormatError(`animation ${name}: deform on non-vertex attachment "${attName}"`);
						const weighted = att.bones !== null;
						const length = weighted ? (att.vertices.length / 3) * 2 : att.vertices.length;
						const vertexKeys = keys.map((k) => {
							const out = new Array<number>(length).fill(0);
							const v = k.vertices as number[] | undefined;
							if (v) {
								const start = num(k.offset, 0);
								for (let j = 0; j < v.length; j++) out[start + j] = v[j];
								if (!weighted) for (let j = 0; j < length; j++) out[j] += att.vertices[j];
							} else if (!weighted) for (let j = 0; j < length; j++) out[j] = att.vertices[j];
							return out;
						});
						timelines.push({ kind: "deform", slot, attachment: att, keys: keys.map((k) => ({ time: time(k), values: [], curve: readCurve(k) })), vertexKeys });
					} else if (type === "sequence") {
						timelines.push({
							kind: "sequence",
							slot,
							attachment: att,
							keys: keys.map((k, i) => {
								// A key without a delay keeps the previous key's.
								if (k.delay === undefined && i > 0) k = { ...k, delay: keys.slice(0, i).reduce((d, p) => num(p.delay, d), 0) };
								return { time: time(k), mode: str(k.mode, "hold"), index: num(k.index, 0), delay: f32(num(k.delay, 0)) };
							}),
						});
					} else throw new FormatError(`animation ${name}: unknown attachment timeline "${type}"`);
				}
			}
		}
	}
	if (Array.isArray(a.drawOrder ?? a.draworder)) {
		const keys = ((a.drawOrder ?? a.draworder) as Json[]).map((k) => {
			const offsets = k.offsets as Json[] | undefined;
			if (!offsets) return { time: time(k), order: null };
			const n = data.slots.length;
			const order = new Array<number>(n).fill(-1);
			const unchanged: number[] = [];
			let original = 0;
			for (const o of offsets) {
				const s = need(idx.slotIndex, str(o.slot, ""), "slot");
				while (original !== s) unchanged.push(original++);
				order[original + num(o.offset, 0)] = original++;
			}
			while (original < n) unchanged.push(original++);
			for (let i = n - 1; i >= 0; i--) if (order[i] === -1) order[i] = unchanged.pop()!;
			return { time: time(k), order };
		});
		timelines.push({ kind: "drawOrder", keys });
	}
	if (Array.isArray(a.events)) {
		timelines.push({
			kind: "event",
			keys: (a.events as Json[]).map((k) => {
				const e = data.events.find((x) => x.name === k.name);
				if (!e) throw new FormatError(`animation ${name}: event "${String(k.name)}" not found`);
				return {
					time: time(k),
					event: e,
					int: num(k.int, e.int),
					float: num(k.float, e.float),
					string: str(k.string, e.string),
					// Volume and balance belong to the audio; an event without audio has neither.
					volume: e.audio ? num(k.volume, e.volume) : 0,
					balance: e.audio ? num(k.balance, e.balance) : 0,
				};
			}),
		});
	}
	let duration = 0;
	for (const t of timelines) {
		const keys = t.kind === "physicsReset" ? t.keys : (t.keys as { time: number }[]).map((k) => k.time);
		if (keys.length) duration = Math.max(duration, keys[keys.length - 1]);
	}
	return { name, duration, timelines };
}
