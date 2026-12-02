// Applies Spine 4.3 animation timelines to rydspine's pose engine.
// Written for rydspine from the JSON format; it contains no Spine Runtimes code.
import { type AnimationData, type CurveData, type EventData, isVertexAttachment, type Key, type Timeline } from "./data.js";
import { type Local, Skeleton, type Slot } from "./skeleton.js";

/** Bezier curves are followed as a polyline of this many pieces, evenly spaced in the curve parameter. */
const CURVE_PIECES = 10;

export interface FiredEvent {
	data: EventData;
	time: number;
	int: number;
	float: number;
	string: string;
	volume: number;
	balance: number;
}

/** Index of the last key at or before `time`, or -1 when time is before the first key. */
function keyIndex(keys: { time: number }[], time: number): number {
	if (!keys.length || time < keys[0].time) return -1;
	let lo = 0;
	let hi = keys.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (keys[mid].time <= time) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/** Interpolation fraction between key i and the next for one value channel (0..1 in value terms). */
function curveValue(curve: CurveData, channel: number, t0: number, v0: number, t1: number, v1: number, time: number): number {
	if (curve === "stepped") return v0;
	if (curve === "linear" || t1 <= t0) return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0 || 1);
	const c = curve.slice(channel * 4, channel * 4 + 4);
	if (c.length < 4) return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0);
	const [cx1, cy1, cx2, cy2] = c;
	const point = (u: number) => {
		const w = 1 - u;
		const a = w * w * w;
		const b = 3 * w * w * u;
		const cc = 3 * w * u * u;
		const d = u * u * u;
		return [a * t0 + b * cx1 + cc * cx2 + d * t1, a * v0 + b * cy1 + cc * cy2 + d * v1];
	};
	let [px, py] = [t0, v0];
	for (let k = 1; k <= CURVE_PIECES; k++) {
		const [x, y] = k === CURVE_PIECES ? [t1, v1] : point(k / CURVE_PIECES);
		if (time <= x || k === CURVE_PIECES) {
			if (x <= px) return y;
			return py + ((y - py) * (time - px)) / (x - px);
		}
		px = x;
		py = y;
	}
	return v1;
}

/** Values of a keyed timeline at `time`; null before the first key. */
function valuesAt(keys: Key[], time: number): number[] | null {
	const i = keyIndex(keys, time);
	if (i < 0) return null;
	const k = keys[i];
	if (i === keys.length - 1) return [...k.values];
	const n = keys[i + 1];
	return k.values.map((v, ch) => curveValue(k.curve, ch, k.time, v, n.time, n.values[ch], time));
}

/** Interpolation fraction between two keys at `time` for whole-key blends (deform). */
function fractionAt(keys: Key[], i: number, time: number): number {
	const k = keys[i];
	const n = keys[i + 1];
	return curveValue(k.curve, 0, k.time, 0, n.time, 1, time);
}

const blend = (current: number, target: number, mix: number) => current + (target - current) * mix;

/**
 * Poses the skeleton with an animation at `time`, blending `mix` of the way from the current pose (or adding to it
 * when additive). Events fired after `lastTime` up to `time` are pushed to `events`.
 */
export function applyAnimation(sk: Skeleton, anim: AnimationData, time: number, mix = 1, additive = false, events?: FiredEvent[], lastTime = time): void {
	for (const tl of anim.timelines) applyTimeline(sk, tl, time, mix, additive, events, lastTime);
}

function applyTimeline(sk: Skeleton, tl: Timeline, time: number, mix: number, additive: boolean, events: FiredEvent[] | undefined, lastTime: number): void {
	switch (tl.kind) {
		case "bone": {
			const bone = sk.bones[tl.bone];
			if (!bone.active) return;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			const setup = bone.data;
			const pose = bone.pose;
			tl.properties.forEach((p, i) => {
				const value = v[i];
				const field: keyof Local = p === "rotate" ? "rotation" : p;
				const setupValue = setup[field as "rotation"];
				const current = pose[field as "rotation"];
				let next: number;
				if (p === "scaleX" || p === "scaleY") next = additive ? current + (value - 1) * setupValue * mix : blend(current, value * setupValue, mix);
				else next = additive ? current + value * mix : blend(current, setupValue + value, mix);
				(pose as unknown as Record<string, number>)[field] = next;
			});
			return;
		}
		case "inherit": {
			const i = keyIndex(tl.keys, time);
			if (i >= 0) sk.bones[tl.bone].pose.inherit = tl.keys[i].inherit;
			return;
		}
		case "attachment": {
			const slot = sk.slots[tl.slot];
			if (!slot.bone.active) return;
			const i = keyIndex(tl.keys, time);
			if (i < 0) return;
			const name = tl.keys[i].name;
			slot.setAttachment(name === null ? null : sk.getAttachment(tl.slot, name));
			return;
		}
		case "color": {
			const slot = sk.slots[tl.slot];
			if (!slot.bone.active) return;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			tl.channels.forEach((ch, i) => {
				if (ch.endsWith("2")) {
					if (!slot.dark) return;
					const j = "rgb".indexOf(ch[0]);
					slot.dark[j] = blend(slot.dark[j], v[i], mix);
				} else {
					const j = "rgba".indexOf(ch);
					slot.color[j] = blend(slot.color[j], v[i], mix);
				}
			});
			return;
		}
		case "deform": {
			const slot = sk.slots[tl.slot];
			if (!slot.bone.active) return;
			const att = slot.attachment;
			if (!isVertexAttachment(att) || (att.timelineKey ?? att) !== (tl.attachment.timelineKey ?? tl.attachment)) return;
			const i = keyIndex(tl.keys, time);
			if (i < 0) return;
			let target: number[];
			if (i === tl.keys.length - 1) target = tl.vertexKeys[i];
			else {
				const f = fractionAt(tl.keys, i, time);
				const a = tl.vertexKeys[i];
				const b = tl.vertexKeys[i + 1];
				target = a.map((v, k) => v + (b[k] - v) * f);
			}
			const weighted = att.bones !== null;
			const base = slot.deform.length === target.length ? slot.deform : weighted ? new Array<number>(target.length).fill(0) : [...att.vertices];
			if (mix === 1 && !additive) slot.deform = [...target];
			else if (additive) slot.deform = base.map((v, k) => v + (weighted ? target[k] : target[k] - att.vertices[k]) * mix);
			else slot.deform = base.map((v, k) => blend(v, target[k], mix));
			return;
		}
		case "sequence": {
			// Also drives linked meshes of the keyed attachment that are shown in other slots.
			const key = tl.attachment.timelineKey ?? tl.attachment;
			const i = keyIndex(tl.keys, time);
			if (i < 0) return;
			const k = tl.keys[i];
			sk.slots.forEach((slot, index) => {
				if (!slot.bone.active) return;
				const att = slot.attachment;
				if (!att || (att.timelineKey ?? att) !== key) return;
				if (index !== tl.slot && att.timelineKey !== key) return;
				const seq = (att as { sequence?: { count: number } | null }).sequence;
				if (!seq) return;
				slot.sequenceIndex = sequenceIndex(k.mode, k.index, k.delay, time - k.time, seq.count);
			});
			return;
		}
		case "drawOrder": {
			const i = keyIndex(tl.keys, time);
			if (i < 0) return;
			const order = tl.keys[i].order;
			sk.drawOrder = order ? order.map((s) => sk.slots[s]) : [...sk.slots];
			return;
		}
		case "event": {
			if (!events) return;
			for (const k of tl.keys) if (k.time > lastTime && k.time <= time) events.push({ data: k.event, time: k.time, int: k.int, float: k.float, string: k.string, volume: k.volume, balance: k.balance });
			return;
		}
		case "ik": {
			const s = sk.constraints[tl.constraint] as { mix: number; softness: number; bendDirection: number; compress: boolean; stretch: boolean };
			const i = keyIndex(tl.keys, time);
			if (i < 0) return;
			const v = valuesAt(tl.keys, time)!;
			s.mix = additive ? s.mix + v[0] * mix : blend(s.mix, v[0], mix);
			s.softness = additive ? s.softness + v[1] * mix : blend(s.softness, v[1], mix);
			Object.assign(s, tl.flags[i]);
			return;
		}
		case "transform": {
			const s = sk.constraints[tl.constraint] as unknown as Record<string, number>;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			["mixRotate", "mixX", "mixY", "mixScaleX", "mixScaleY", "mixShearY"].forEach((f, i) => {
				s[f] = additive ? s[f] + v[i] * mix : blend(s[f], v[i], mix);
			});
			return;
		}
		case "pathValue": {
			const s = sk.constraints[tl.constraint] as unknown as Record<string, number>;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			s[tl.property] = additive ? s[tl.property] + v[0] * mix : blend(s[tl.property], v[0], mix);
			return;
		}
		case "pathMix": {
			const s = sk.constraints[tl.constraint] as unknown as Record<string, number>;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			["mixRotate", "mixX", "mixY"].forEach((f, i) => {
				s[f] = additive ? s[f] + v[i] * mix : blend(s[f], v[i], mix);
			});
			return;
		}
		case "physics": {
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			const targets =
				tl.constraint >= 0
					? [sk.constraints[tl.constraint]]
					: sk.constraints.filter((c) => c.data.type === "physics" && (c.data.global as Record<string, boolean>)[tl.property]);
			for (const c of targets) {
				const s = c as unknown as Record<string, number>;
				s[tl.property] = additive ? s[tl.property] + v[0] * mix : blend(s[tl.property], v[0], mix);
			}
			return;
		}
		case "physicsReset": {
			if (lastTime === time) return;
			const crossed = tl.keys.some((t) => (lastTime < time ? t > lastTime && t <= time : t > lastTime || t <= time));
			if (!crossed) return;
			if (tl.constraint >= 0) (sk.constraints[tl.constraint] as { needsReset: boolean }).needsReset = true;
			else sk.resetPhysics();
			return;
		}
		case "slider": {
			const s = sk.constraints[tl.constraint] as unknown as Record<string, number>;
			const v = valuesAt(tl.keys, time);
			if (!v) return;
			s[tl.property] = additive ? s[tl.property] + v[0] * mix : blend(s[tl.property], v[0], mix);
			return;
		}
	}
}

/** Frame an image sequence shows `elapsed` seconds after a key that started it at `index`. */
export function sequenceIndex(mode: string, index: number, delay: number, elapsed: number, count: number): number {
	let frame = index;
	if (mode !== "hold" && delay > 0) frame += Math.floor(elapsed / delay + 1e-4);
	const bounce = count * 2 - 2;
	switch (mode) {
		case "once":
			return Math.min(count - 1, frame);
		case "loop":
			return frame % count;
		case "pingpong": {
			if (bounce <= 0) return 0;
			const f = frame % bounce;
			return f >= count ? bounce - f : f;
		}
		case "onceReverse":
			return Math.max(count - 1 - frame, 0);
		case "loopReverse":
			return count - 1 - (frame % count);
		case "pingpongReverse": {
			if (bounce <= 0) return 0;
			const f = (frame + count - 1) % bounce;
			return f >= count ? bounce - f : f;
		}
		default:
			return frame;
	}
}

// Sliders pose the skeleton with an animation in the middle of a world transform update: bones keyed by that
// animation take their new pose before they are computed (they are ordered after the slider).
Skeleton.applyAnimation = (sk, animation, time, mix, additive) => {
	const anim = sk.data.animations[animation];
	applyAnimation(sk, anim, time, mix, additive);
	for (const tl of anim.timelines) if (tl.kind === "bone" || tl.kind === "inherit") Object.assign(sk.bones[tl.bone].applied, sk.bones[tl.bone].pose);
};

export function slotShows(slot: Slot): string | null {
	return slot.attachment ? slot.attachment.name : null;
}
