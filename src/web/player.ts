// rydspine's web player: plays Spine 4.3 skeleton JSON on a 2D canvas with rydspine's own pose engine.
// Bundled into the pages rydspine writes (export, studio). It contains no Spine Runtimes code.
//
// Drawn: regions, meshes (plain and weighted, deformed), image sequences, clipping, slot and attachment alpha,
// additive/multiply/screen blending, draw order, skins and physics. Not drawn: tint colours (rgb and dark colour).
import {
	type AnimationData,
	applyAnimation,
	framePaths,
	type MeshData,
	type RegionData,
	readSkeleton,
	regionVertices,
	Skeleton,
	shownPath,
	type SkeletonData,
	type Slot,
	slotVertices,
} from "../engine/index.js";

export interface PlayerConfig {
	/** Skeleton JSON (object or text). */
	skeleton: unknown;
	/** Image data (data: URIs or URLs) by attachment path, as in the skeleton's images folder. */
	images: Record<string, string>;
	animation?: string;
	loop?: boolean;
	skin?: string;
	/** CSS colour behind the skeleton. */
	background?: string;
	/** Fraction of the view kept free around the skeleton. */
	padding?: number;
	controls?: boolean;
	success?: (p: Player) => void;
	error?: (p: Player, message: string) => void;
}

const BLEND: Record<string, GlobalCompositeOperation> = { additive: "lighter", multiply: "multiply", screen: "screen" };

export class Player {
	readonly data: SkeletonData;
	readonly skeleton: Skeleton;
	private readonly canvas: HTMLCanvasElement;
	private readonly ctx: CanvasRenderingContext2D;
	private readonly images = new Map<string, HTMLImageElement>();
	private animation: AnimationData | null = null;
	private loop = true;
	private time = 0;
	private lastTime = -1;
	private playing = true;
	private frame = 0;
	private last = 0;
	private view = { x: 0, y: 0, w: 1, h: 1 };
	private readonly controls: HTMLElement | null = null;
	private readonly select: HTMLSelectElement | null = null;
	private readonly button: HTMLButtonElement | null = null;
	private disposed = false;

	constructor(
		readonly container: HTMLElement,
		readonly config: PlayerConfig,
	) {
		const json = typeof config.skeleton === "string" ? JSON.parse(config.skeleton) : config.skeleton;
		this.data = readSkeleton(json as Record<string, unknown>);
		this.skeleton = new Skeleton(this.data);
		if (config.skin) this.skeleton.setSkin(config.skin);
		container.style.position ||= "relative";
		this.canvas = document.createElement("canvas");
		Object.assign(this.canvas.style, { width: "100%", height: "100%", display: "block", background: config.background ?? "#2b2b2b" });
		container.appendChild(this.canvas);
		this.ctx = this.canvas.getContext("2d")!;
		if (config.controls !== false) {
			this.controls = document.createElement("div");
			Object.assign(this.controls.style, {
				position: "absolute",
				left: "8px",
				bottom: "8px",
				display: "flex",
				gap: "6px",
				font: "12px system-ui, sans-serif",
			});
			this.button = document.createElement("button");
			this.button.type = "button";
			this.button.textContent = "Pause";
			this.button.addEventListener("click", () => this.setPlaying(!this.playing));
			this.select = document.createElement("select");
			for (const a of this.data.animations) this.select.add(new Option(a.name, a.name));
			this.select.addEventListener("change", () => this.setAnimation(this.select!.value, this.loop));
			this.controls.append(this.button, this.select);
			container.appendChild(this.controls);
		}
		this.load()
			.then(() => {
				const first = config.animation ?? this.data.animations[0]?.name;
				if (first) this.setAnimation(first, config.loop ?? true);
				else this.fit();
				this.last = performance.now();
				this.frame = requestAnimationFrame((t) => this.tick(t));
				config.success?.(this);
			})
			.catch((e) => config.error?.(this, String((e as Error)?.message ?? e)));
	}

	private async load(): Promise<void> {
		const paths = new Set<string>();
		for (const skin of this.data.skins)
			for (const [, atts] of skin.attachments)
				for (const [, att] of atts) if (att.kind === "region" || att.kind === "mesh") for (const p of framePaths(att)) paths.add(p);
		await Promise.all(
			[...paths].map(
				(p) =>
					new Promise<void>((resolve, reject) => {
						const src = this.config.images[p];
						if (!src) return reject(new Error(`image "${p}" missing`));
						const img = new Image();
						img.onload = () => resolve();
						img.onerror = () => reject(new Error(`image "${p}" could not load`));
						img.src = src;
						this.images.set(p, img);
					}),
			),
		);
	}

	setAnimation(name: string, loop = true): void {
		const a = this.data.animations.find((x) => x.name === name);
		if (!a) throw new Error(`animation "${name}" not found`);
		this.animation = a;
		this.loop = loop;
		this.time = 0;
		this.lastTime = -1;
		this.skeleton.resetPhysics();
		if (this.select) this.select.value = name;
		this.fit();
	}

	setPlaying(playing: boolean): void {
		this.playing = playing;
		if (this.button) this.button.textContent = playing ? "Pause" : "Play";
	}

	dispose(): void {
		this.disposed = true;
		cancelAnimationFrame(this.frame);
		this.canvas.remove();
		this.controls?.remove();
	}

	/** Bounds of the animation over its length, so the view does not jump while it plays. */
	private fit(): void {
		const sk = this.skeleton;
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		const add = () => {
			for (const slot of sk.drawOrder) {
				const v = slotVertices(sk, slot);
				for (let i = 0; i < v.length; i += 2) {
					minX = Math.min(minX, v[i]);
					maxX = Math.max(maxX, v[i]);
					minY = Math.min(minY, v[i + 1]);
					maxY = Math.max(maxY, v[i + 1]);
				}
			}
		};
		const a = this.animation;
		const samples = a && a.duration > 0 ? 24 : 1;
		for (let i = 0; i < samples; i++) {
			sk.setupPose();
			if (a) applyAnimation(sk, a, (a.duration * i) / Math.max(1, samples - 1));
			sk.updateWorldTransform("none");
			add();
		}
		if (!Number.isFinite(minX)) {
			minX = -100;
			minY = -100;
			maxX = 100;
			maxY = 100;
		}
		const pad = this.config.padding ?? 0.1;
		const w = Math.max(1, maxX - minX);
		const h = Math.max(1, maxY - minY);
		this.view = { x: minX - w * pad, y: minY - h * pad, w: w * (1 + 2 * pad), h: h * (1 + 2 * pad) };
		sk.setupPose();
		sk.updateWorldTransform("reset");
	}

	private tick(now: number): void {
		if (this.disposed) return;
		const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
		this.last = now;
		const sk = this.skeleton;
		const a = this.animation;
		if (this.playing && a) {
			this.time += dt;
			sk.update(dt);
		}
		let t = this.time;
		if (a) t = this.loop && a.duration > 0 ? t % a.duration : Math.min(t, a.duration);
		sk.setupPose();
		if (a) applyAnimation(sk, a, t, 1, false, undefined, this.lastTime);
		this.lastTime = t;
		sk.updateWorldTransform(this.playing ? "update" : "pose");
		this.draw();
		this.frame = requestAnimationFrame((x) => this.tick(x));
	}

	private draw(): void {
		const { canvas, ctx } = this;
		const dpr = window.devicePixelRatio || 1;
		const cw = Math.max(1, Math.round(canvas.clientWidth * dpr));
		const ch = Math.max(1, Math.round(canvas.clientHeight * dpr));
		if (canvas.width !== cw || canvas.height !== ch) {
			canvas.width = cw;
			canvas.height = ch;
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, cw, ch);
		const v = this.view;
		const scale = Math.min(cw / v.w, ch / v.h);
		const ox = (cw - v.w * scale) / 2 - v.x * scale;
		// World is y-up; the canvas is y-down.
		const oy = (ch + v.h * scale) / 2 + v.y * scale;
		const world = (x: number, y: number): [number, number] => [ox + x * scale, oy - y * scale];
		const sk = this.skeleton;
		let clipEnd: number | null = null;
		for (const slot of sk.drawOrder) {
			const att = slot.attachment;
			if (att?.kind === "clipping") {
				if (clipEnd !== null) ctx.restore();
				const pts = toScreen(slotVertices(sk, slot, att), world);
				ctx.save();
				ctx.beginPath();
				pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
				ctx.closePath();
				ctx.clip();
				clipEnd = att.end;
			} else if (att?.kind === "region" || att?.kind === "mesh") {
				const alpha = sk.color[3] * slot.color[3] * att.color[3];
				if (alpha > 0) {
					ctx.globalAlpha = Math.min(1, alpha);
					ctx.globalCompositeOperation = BLEND[slot.data.blend] ?? "source-over";
					const img = this.images.get(shownPath(att, slot));
					if (img) {
						if (att.kind === "region") this.drawRegion(img, slot, att, world);
						else this.drawMesh(img, slot, att, world);
					}
					ctx.globalAlpha = 1;
					ctx.globalCompositeOperation = "source-over";
				}
			}
			if (clipEnd !== null && slot.data.index === clipEnd) {
				ctx.restore();
				clipEnd = null;
			}
		}
		if (clipEnd !== null) ctx.restore();
	}

	private drawRegion(img: HTMLImageElement, slot: Slot, r: RegionData, world: (x: number, y: number) => [number, number]): void {
		// Corners: bottom-left, top-left, top-right, bottom-right; the image's top-left goes to the region's top-left.
		const [bl, tl, tr] = toScreen(regionVertices(slot, r), world);
		const w = img.naturalWidth;
		const h = img.naturalHeight;
		const ctx = this.ctx;
		ctx.save();
		ctx.setTransform((tr[0] - tl[0]) / w, (tr[1] - tl[1]) / w, (bl[0] - tl[0]) / h, (bl[1] - tl[1]) / h, tl[0], tl[1]);
		ctx.drawImage(img, 0, 0);
		ctx.restore();
	}

	private drawMesh(img: HTMLImageElement, slot: Slot, m: MeshData, world: (x: number, y: number) => [number, number]): void {
		const pts = toScreen(slotVertices(this.skeleton, slot, m), world);
		const w = img.naturalWidth;
		const h = img.naturalHeight;
		const ctx = this.ctx;
		const t = m.triangles;
		for (let i = 0; i < t.length; i += 3) {
			const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
			const q = [pts[a], pts[b], pts[c]];
			const p = [a, b, c].map((k) => [m.uvs[k * 2] * w, m.uvs[k * 2 + 1] * h]);
			const tr = affine(p, q);
			if (!tr) continue;
			ctx.save();
			ctx.beginPath();
			// Grow each triangle a little so neighbours overlap and no seams show.
			const cx = (q[0][0] + q[1][0] + q[2][0]) / 3;
			const cy = (q[0][1] + q[1][1] + q[2][1]) / 3;
			q.forEach(([x, y], k) => {
				const d = Math.hypot(x - cx, y - cy) || 1;
				const gx = x + ((x - cx) / d) * 0.6;
				const gy = y + ((y - cy) / d) * 0.6;
				k ? ctx.lineTo(gx, gy) : ctx.moveTo(gx, gy);
			});
			ctx.closePath();
			ctx.clip();
			ctx.setTransform(...tr);
			ctx.drawImage(img, 0, 0);
			ctx.restore();
		}
	}
}

function toScreen(v: number[], world: (x: number, y: number) => [number, number]): [number, number][] {
	const out: [number, number][] = [];
	for (let i = 0; i < v.length; i += 2) out.push(world(v[i], v[i + 1]));
	return out;
}

/** Affine transform taking three image points to three screen points. */
function affine(p: number[][], q: [number, number][]): [number, number, number, number, number, number] | null {
	const [p0, p1, p2] = p;
	const [q0, q1, q2] = q;
	const ux = p1[0] - p0[0];
	const uy = p1[1] - p0[1];
	const vx = p2[0] - p0[0];
	const vy = p2[1] - p0[1];
	const det = ux * vy - vx * uy;
	if (Math.abs(det) < 1e-9) return null;
	const ix = [vy / det, -uy / det];
	const iy = [-vx / det, ux / det];
	const qx = [q1[0] - q0[0], q2[0] - q0[0]];
	const qy = [q1[1] - q0[1], q2[1] - q0[1]];
	const a = qx[0] * ix[0] + qx[1] * ix[1];
	const c = qx[0] * iy[0] + qx[1] * iy[1];
	const b = qy[0] * ix[0] + qy[1] * ix[1];
	const d = qy[0] * iy[0] + qy[1] * iy[1];
	return [a, b, c, d, q0[0] - a * p0[0] - c * p0[1], q0[1] - b * p0[0] - d * p0[1]];
}

(globalThis as unknown as { rydspine: unknown }).rydspine = { Player };
