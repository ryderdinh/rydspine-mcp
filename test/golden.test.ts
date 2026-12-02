// rydspine's pose engine against reference poses ("golden" data) recorded from Spine: every bone's world
// transform, slot colour, visible attachment, attachment vertices and the draw order at every frame (30 fps).
// The skeletons are the acceptance assets and features.json, which the Spine Editor wrote (transform, path and
// slider constraints, image sequences and a linked mesh in another slot).
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { compare, type Golden, TOLERANCE } from "../acceptance/golden.js";
import { readSkeleton } from "../src/engine/index.js";

const GOLDEN = "test/golden";
const skeletons = [
	...["car", "chest", "crab", "dragon", "hero", "lantern", "logo", "tree"].map((n) => join(GOLDEN, "skeletons", `${n}.json`)),
	"test/fixtures/features/features.json",
];
/** Physics is approximate: Spine's own step timing is not reproduced exactly. Largest difference allowed (px). */
const PHYSICS_TOLERANCE: Record<string, number> = { "lantern sway": 2.5 };

describe.each(skeletons)("%s", (file) => {
	const name = basename(file, ".json");
	const golden: Golden = JSON.parse(readFileSync(join(GOLDEN, `${name}.json`), "utf8"));
	const results = compare(readSkeleton(JSON.parse(readFileSync(file, "utf8"))), golden);
	it.each(results.map((r) => [`${r.animation}${r.physics ? " (physics)" : ""}`, r] as const))("%s", (_, r) => {
		expect(r.problems).toEqual([]);
		const limit = r.physics ? (PHYSICS_TOLERANCE[`${name} ${r.animation}`] ?? TOLERANCE) : TOLERANCE;
		expect(r.worst, r.where).toBeLessThanOrEqual(limit);
	});
});
