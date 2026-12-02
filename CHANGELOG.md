# Changelog

All notable changes to rydspine are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added — Agensi package

- `npm run agensi:pack` packages the rigging skill for the Agensi skill marketplace as `dist/agensi/rydspine-rigging.zip`: the skill body unchanged, Agensi frontmatter with trigger phrases, a requirements section and a README. It checks the package against Agensi's published submission rules (folder and name, description, text files only, size, no secrets, environment variables, risky commands or unexplained URLs). See `dev-notes/AGENSI.md`.
- The rigging skill ends with a fixed report format: what was built, checks, files, next step.

### Fixed

- `npm run spine:check` finds the Spine Editor at its default install location, as `validate` and `spine_open` already did, instead of skipping when `SPINE_CLI` is unset.

### Changed — no Spine Runtimes

Esoteric Software ruled that a tool which replaces the Spine Editor for making or editing skeletons must not contain the Spine Runtimes, and that a tool which only reads and writes Spine data is not bound by its licenses ([forum thread](https://esotericsoftware.com/forum/d/30895)). rydspine now ships no Esoteric code:

- `@esotericsoftware/spine-core` and `@esotericsoftware/spine-player` are removed, from dependencies and devDependencies.
- A new pose engine (`src/engine`), written for rydspine, reads Spine 4.3 JSON and poses bones, IK, transform, path, physics and slider constraints, every timeline, meshes, sequences and clipping. Every tool that checked or posed a skeleton through spine-core uses it. `test/golden` compares it frame by frame with poses recorded from Spine.
- `export` writes an HTML page that plays the skeleton with rydspine's own canvas player; the studio (`ui_open`, `npm run ui`) uses it too and no longer loads a player from a CDN.
- `validate` takes `editor: true` to check a project with your own Spine Editor: Spine imports the JSON and exports it again, every frame is compared, and Spine renders a contact sheet per animation. Set `SPINE_CLI`, or keep Spine at its default install location. rydspine never downloads or activates Spine.
- `spine_open` opens a project in your own Spine Editor: rydspine exports it, Spine imports the JSON into `<project>/spine/<name>.spine`, and the Editor window opens with it. `open: false` only writes the .spine file. Edits made in the Editor come back through Spine's JSON export and `project_sync`.
- The Editor check no longer reports an empty default skin as missing (Spine leaves empty skins out of its export).
- README: a Licensing section. Using the output with the Spine Runtimes needs your own Spine Essential, Professional or Enterprise license (Spine Trial does not count); import the JSON into the Spine Editor and export from there, since Esoteric supports only data exported by the Editor; rydspine is not affiliated with or endorsed by Esoteric Software.

### Migration

- **Binary `.skel` import is gone.** `project_import` and `project_sync` reject `.skel` with a message: export JSON from the Spine Editor instead. `npm run skel:examples` is removed.
- **The HTML player is rydspine's.** It draws regions, meshes, sequences, clipping, alpha and blend modes; it does not draw tint colours (rgb and dark colour). For pixel-exact playback, open the export in the Spine Editor.
- **Physics is approximate.** Without physics, the engine matches poses recorded from Spine within 0.05 px on all eight acceptance assets and on 252 of 253 animations in Esoteric's 42 examples (the exception, vine `grow` at frame 0, is a zero-scale bone whose direction is undefined). With physics, 9 of 24 example animations match exactly; the others follow Spine's model but drift, because Spine's step timing is not reproduced. Use `validate` with `editor: true` to see physics as Spine plays it.

## [0.1.0] — unreleased

The first public version: 49 MCP tools that build, animate, check and export Spine 4.3 skeletons. See [TOOLS.md](TOOLS.md) for the full reference.

### Input

- `project_create`, and `project_import` for existing Spine 4.3 exports: skeleton JSON or binary `.skel`, with a folder of images or an atlas (packed pages are unpacked, including rotated, trimmed and premultiplied regions).
- `image_import` for separate PNG parts; `psd_import` for layered PSDs, keeping position, order, opacity and blend mode. `<name>[pivot]` marker layers create bones, nested like the PSD groups.
- `image_inspect` and `image_split` for flat pictures: split separate islands automatically or cut one polygon per part, paint in hidden areas (`overlap`) and remove anti-aliased halos on plain backgrounds (`matte`).
- `sequence_import` for frame-by-frame image sequences.

### Rigging

- Bones, slots and attachments placed in world coordinates (`bone_add`, `bone_update` with `compensate`, `slot_update` with `keepWorld`, `attachment_update`).
- `rig_template`: chain/wing (with mesh and physics), hinge, wheel, two-bone IK limb, biped, quadruped.
- `mesh_generate`: meshes that follow the image outline or a grid, automatic weights, `smooth` weights for paper and cloth, rebuilding a mesh in place.
- `constraint_add`: IK, transform, physics, path (from points on the art, optionally weighted to control bones) and slider.
- `shape_add`: point attachments, bounding boxes and clipping masks, from points or traced around a slot.
- `mirror_bones` and `mirror_animation` (`swap` or `mirror`); skins with `skin_create`, `skin_variant`, `skin_remove`.

### Animation

- `anim_oscillate` (with follow-through), `anim_tween` (with anticipation), `anim_bounce`, `anim_gait` (walk and run cycles that report travel speed and foot contacts), `anim_set_keys`.
- Slot, constraint, event, draw order, image sequence and deform keys (`anim_slot_keys`, `anim_constraint_keys`, `event_define` + `anim_event_keys`, `anim_draw_order_keys`, `anim_sequence_keys`, `anim_deform_keys`).
- Every `ease` takes a preset or a CSS-style cubic bezier; `property: "scale"` keys both axes.

### Checks, preview and output

- `validate` loads every result in the official Spine 4.3 runtime and reports broken references, missing images, loop seams and folded, squashed or stretched meshes; `motion_check` finds sliding feet.
- `preview` renders frames to SVG or PNG; `export` writes JSON, atlas, PNG, an `images/` folder for the Spine Editor's Import Data, and a self-contained HTML player.
- Every edit is a version: `history_list`, `history_diff`, `history_revert`, `lock_set`, and `project_sync` to bring back edits made in the Spine Editor.
- The rydspine studio web view (`npm run ui`, `ui_open`).
- Installers for macOS and Windows that set up Claude Code, Claude Desktop and Codex (`docs/index.html`).

### Verification

- Acceptance suites that build eight assets entirely through the tools, rig real art from Spine's examples, and round-trip everything through the real Spine Editor 4.3 (`npm run acceptance`, `npm run real:art`, `npm run spine:check`).
- `.skel` reading checked against the official Spine examples (`npm run skel:examples`).
