// Structure comparison of a skeleton against Spine's own export of it.
import { expect, it } from "vitest";
import { compareStructure } from "../src/compare.js";
import { readSkeleton } from "../src/engine/index.js";

const base = { skeleton: { spine: "4.3.26" }, bones: [{ name: "root" }], animations: {} };

it("ignores an empty skin Spine leaves out of its export", () => {
	const ours = readSkeleton({ ...base, skins: [{ name: "default", attachments: {} }] });
	const spine = readSkeleton(base);
	expect(compareStructure(ours, spine)).toEqual([]);
});

it("still reports a skin with attachments that went missing", () => {
	const doc = { ...base, slots: [{ name: "s", bone: "root" }] };
	const ours = readSkeleton({ ...doc, skins: [{ name: "default", attachments: { s: { p: { type: "point" } } } }] });
	const spine = readSkeleton(doc);
	expect(compareStructure(ours, spine)).toEqual(["skins: [default] became []"]);
});
