// Packs workspace images into a single atlas page (shelf packing) in Spine's atlas text format.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const PAD = 2;
const MAX_WIDTH = 2048;

export interface PackedRegion {
	name: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Packed {
	pageName: string;
	width: number;
	height: number;
	regions: PackedRegion[];
	text: string;
}

export function readPng(path: string): PNG {
	return PNG.sync.read(readFileSync(path));
}

export function imageSize(path: string): { width: number; height: number } {
	const png = readPng(path);
	return { width: png.width, height: png.height };
}

export function pack(imagesDir: string, names: string[], pageName: string): Packed {
	const sized = names
		.map((name) => ({ name, ...imageSize(join(imagesDir, `${name}.png`)) }))
		.sort((a, b) => b.height - a.height || a.name.localeCompare(b.name));
	const widest = Math.max(0, ...sized.map((s) => s.width));
	const total = sized.reduce((sum, s) => sum + (s.width + PAD) * (s.height + PAD), 0);
	const rowWidth = Math.min(MAX_WIDTH, Math.max(widest + 2 * PAD, Math.ceil(Math.sqrt(total) * 1.2)));

	const regions: PackedRegion[] = [];
	let x = PAD;
	let y = PAD;
	let shelf = 0;
	let width = 0;
	for (const s of sized) {
		if (x + s.width + PAD > rowWidth && x > PAD) {
			x = PAD;
			y += shelf + PAD;
			shelf = 0;
		}
		regions.push({ name: s.name, x, y, width: s.width, height: s.height });
		x += s.width + PAD;
		width = Math.max(width, x);
		shelf = Math.max(shelf, s.height);
	}
	const height = y + shelf + PAD;
	width = Math.max(width, 1);

	const lines = [pageName, `size:${width},${height}`, "filter:Linear,Linear"];
	for (const r of [...regions].sort((a, b) => a.name.localeCompare(b.name)))
		lines.push(r.name, `bounds:${r.x},${r.y},${r.width},${r.height}`);
	return { pageName, width, height, regions, text: `${lines.join("\n")}\n` };
}

export function composePage(imagesDir: string, packed: Packed): Buffer {
	const page = new PNG({ width: packed.width, height: packed.height });
	for (const r of packed.regions) {
		const src = readPng(join(imagesDir, `${r.name}.png`));
		PNG.bitblt(src, page, 0, 0, r.width, r.height, r.x, r.y);
	}
	return PNG.sync.write(page);
}

export interface AtlasRegion {
	name: string;
	/** Position on the page and size of the stored pixels, before rotation. */
	x: number;
	y: number;
	width: number;
	height: number;
	/** Whitespace stripped when packing: offset from the bottom-left of the original image, and its size. */
	offsetX: number;
	offsetY: number;
	originalWidth: number;
	originalHeight: number;
	/** Counter-clockwise rotation on the page: 0 or 90 (also 180, 270 in newer atlases). */
	degrees: number;
	/** Frame number of an image sequence, -1 otherwise. */
	index: number;
}

export interface AtlasPage {
	name: string;
	pma: boolean;
	regions: AtlasRegion[];
}

/** Reads a Spine texture atlas (.atlas text, both the 4.x `bounds:` and the older `xy:`/`size:` layout). */
export function parseAtlas(text: string): AtlasPage[] {
	const pages: AtlasPage[] = [];
	let page: AtlasPage | null = null;
	let region: AtlasRegion | null = null;
	const nums = (v: string) => v.split(",").map((x) => Number(x.trim()));
	const finish = () => {
		if (region) {
			if (!region.originalWidth) region.originalWidth = region.width;
			if (!region.originalHeight) region.originalHeight = region.height;
		}
		region = null;
	};
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line) {
			finish();
			page = null;
			continue;
		}
		const colon = line.indexOf(":");
		if (colon < 0) {
			finish();
			if (!page) {
				page = { name: line, pma: false, regions: [] };
				pages.push(page);
			} else {
				region = { name: line, x: 0, y: 0, width: 0, height: 0, offsetX: 0, offsetY: 0, originalWidth: 0, originalHeight: 0, degrees: 0, index: -1 };
				page.regions.push(region);
			}
			continue;
		}
		const key = line.slice(0, colon).trim();
		const value = line.slice(colon + 1).trim();
		if (!region) {
			if (page && key === "pma") page.pma = value === "true";
			continue;
		}
		const r: AtlasRegion = region;
		switch (key) {
			case "bounds":
				[r.x, r.y, r.width, r.height] = nums(value);
				break;
			case "xy":
				[r.x, r.y] = nums(value);
				break;
			case "size":
				[r.width, r.height] = nums(value);
				break;
			case "offsets":
				[r.offsetX, r.offsetY, r.originalWidth, r.originalHeight] = nums(value);
				break;
			case "offset":
				[r.offsetX, r.offsetY] = nums(value);
				break;
			case "orig":
				[r.originalWidth, r.originalHeight] = nums(value);
				break;
			case "rotate":
				r.degrees = value === "true" ? 90 : value === "false" ? 0 : Number(value);
				break;
			case "index":
				r.index = Number(value);
				break;
		}
	}
	finish();
	return pages;
}
