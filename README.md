<h1 align="center">rydspine</h1>

<p align="center">
  <b>Rig and animate Spine 4.3 skeletons by asking your AI.</b><br>
  An MCP server that turns PSDs, PNG parts or a flat picture into bones, meshes, constraints and animations,<br>
  and checks every edit with its own Spine 4.3 pose engine.
</p>

<p align="center">
  <a href="https://github.com/ryderdinh/rydspine-mcp/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/ryderdinh/rydspine-mcp/actions/workflows/test.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Spine 4.3" src="https://img.shields.io/badge/Spine-4.3-ff4000.svg">
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-339933.svg">
  <a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/MCP-server-6e56cf.svg"></a>
</p>

<p align="center">
  <a href="https://ryderdinh.github.io/rydspine-mcp/"><b>Install</b></a> ·
  <a href="TOOLS.md">Tool reference</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src=".github/readme/showcase.gif" width="680" alt="Four skeletons animated by rydspine: a character running then swinging a sword, a dragon flapping its wings, a chest opening with a glow, a crab waving a claw">
  <br><sub>Rigged and animated entirely through rydspine's tools: run, stop and swing with IK legs; wing flap with neck and tail out of phase; lid bounce with a fading glow; a crab built from a PSD with pivot markers, its right half mirrored from the left.</sub>
</p>

## Why rydspine

Rigging a 2D character in Spine takes hours of placing bones, weighting meshes and keying curves. rydspine gives an AI assistant (Claude Code, Claude Desktop, Codex or any MCP client) a set of precise, typed tools for that work, so you can say *"rig this dragon and make it fly"* and get a real Spine project back.

- **The AI reasons, the server executes.** The model reads your art and picks bones and motions; rydspine performs each step as a validated, undoable operation. It never calls a model itself.
- **Checked on every edit.** Every edit is loaded and played in rydspine's own pose engine before it is saved, and rejected if it breaks the skeleton. The engine is tested frame by frame against poses recorded from Spine, and `validate` with `editor: true` checks the result in your own Spine Editor.
- **Spine 4.3 files.** Skeleton JSON, atlas and PNG, plus a self-contained HTML player. Open the JSON in the Spine Editor with *Import Data*, keep working by hand, and export from there for your game (see [Licensing](#licensing)).
- **Not just characters.** Templates and tools for limbs, wings, tails, hinges, wheels, plants, logos and props.

## Features

| | |
|---|---|
| **Input** | Layered PSDs (with `[pivot]` marker layers for joints), separate PNG parts, flat pictures split by polygon, existing Spine 4.3 JSON exports, image sequences |
| **Rigging** | Bones in world coordinates, rig templates (chain, hinge, wheel, IK limb, biped, quadruped), outline-following meshes with automatic weights, IK, transform, path, physics and slider constraints, skins, left/right mirroring, points, hit boxes and clipping masks |
| **Animation** | Motion primitives (oscillate with follow-through, tween with anticipation, bounce, walk and run cycles), hand keys, slot, constraint, event, draw order, sequence and mesh deform keys, CSS-style bezier easing |
| **Checks** | Validation in rydspine's pose engine and, optionally, in your Spine Editor; loop seam checks, folded or stretched mesh detection, foot sliding, frame previews |
| **Editing** | Every change is a version: diff, revert, lock approved parts, re-import edits made in the Spine Editor |
| **Output** | Spine 4.3 JSON, atlas, PNG, an `images/` folder for the Spine Editor, an HTML page with rydspine's own player, and the rydspine studio web view |

50 tools in all; see the [tool reference](TOOLS.md).

## Quick start

### Installer (macOS, Windows)

Download the installer from the [install page](https://ryderdinh.github.io/rydspine-mcp/) and double-click it. It needs [Node.js 20+](https://nodejs.org), downloads rydspine into `~/.rydspine/app` and connects it to the apps it finds: Claude Code (with the rigging skill), Claude Desktop and Codex. Run it again to update.

### From source

```bash
git clone https://github.com/ryderdinh/rydspine-mcp
cd rydspine-mcp
npm install
npx playwright install chromium   # optional: PNG previews
npm run setup                     # connect Claude Code, Claude Desktop and Codex
```

Opening this folder in Claude Code picks up the bundled `.mcp.json` automatically. Any other MCP client can run the server over stdio (desktop apps may not see your shell's `PATH`; `npm run setup` writes absolute paths for that reason):

```json
{
  "mcpServers": {
    "rydspine": {
      "command": "npx",
      "args": ["tsx", "/path/to/rydspine-mcp/src/index.ts"],
      "env": { "RYDSPINE_WORKSPACES": "/path/to/workspaces" }
    }
  }
}
```

### First request

```text
Create a Spine project from character.psd. Rig it as a biped with IK legs,
make a looping walk and a one-shot wave, check for foot sliding, then export.
```

The assistant imports the layers, places the joints, binds and meshes the parts, adds constraints, keys the animations, looks at the previews and exports `character.json`, `character.atlas`, `character.png` and `character.html`.

## How it works

A typical session goes through these tools; the [tool reference](TOOLS.md) has every parameter.

| Step | Tools |
|---|---|
| 1. Start | `project_create`, or `project_import` for an existing Spine 4.3 export |
| 2. Bring in art | `psd_import`, `image_import`, `sequence_import`; for one flat picture `image_inspect` then `image_split` |
| 3. Bones | `rig_template` for common structures, or `bone_add` / `bone_update` at joints read off the art |
| 4. Bind and bend | `slot_update` (art stays in place), `mesh_generate`, `constraint_add`, `shape_add`, `mirror_bones`, skins |
| 5. Animate | `anim_create`, then `anim_gait`, `anim_oscillate`, `anim_tween`, `anim_bounce`, `anim_set_keys` and the slot, constraint, event, draw order, sequence and deform key tools |
| 6. Check | `validate`, `motion_check`, `preview` |
| 7. Deliver | `export`; `spine_open` opens the project in your Spine Editor, and `project_sync` brings back edits made there |

Every edit runs on a copy of the project, is checked by the pose engine and only then saved as a new version, so a rejected edit changes nothing. `history_list`, `history_diff` and `history_revert` move through versions; `lock_set` protects parts you have approved.

**Conventions.** World space is y-up, units are pixels, rotations are degrees counter-clockwise. Animation values are offsets from the setup pose; `scalex` and `scaley` are multipliers.

**Rigging skill.** [`.claude/skills/spine-rigging`](.claude/skills/spine-rigging/SKILL.md) teaches agents to rig the way Esoteric's own example projects do: which constraint to use where, typical physics settings, and the rules the Spine Editor is strict about. Claude Code loads it in this repo, and the installer copies it to `~/.claude/skills/`.

**Studio.** `npm run ui` (or the `ui_open` tool) serves the rydspine studio on http://127.0.0.1:5180: every project's animations in rydspine's player, with check results, the bone tree, version history and frame strips.

## Verification

rydspine is tested against Spine itself, not only against its own expectations. `test/golden` holds poses recorded from Spine for every frame of the acceptance assets and of a skeleton the Spine Editor wrote; the pose engine must match them within 0.05 px.

| Command | What it checks |
|---|---|
| `npm test` | Unit and end-to-end tests that drive the server through a real MCP client, and the pose engine against the recorded Spine poses |
| `npm run acceptance` | Builds eight assets (character, dragon, tree, chest, car, logo, lantern, crab) entirely through the tools, then validates, previews and exports them |
| `npm run spine:check` | Round-trips those assets through the real Spine Editor and compares every bone, slot and vertex frame by frame (needs the Spine Editor) |
| `npm run real:art` | Rigs the dragon from Spine's examples from a PSD built like an artist's delivery and compares it with the original pixel by pixel |

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `RYDSPINE_WORKSPACES` | `./workspaces` (`~/.rydspine/workspaces` when installed) | Where projects and their version history are stored |
| `RYDSPINE_SPINE_VERSION` | `4.3.26` | Spine version written into new skeletons, to match your editor |
| `SPINE_CLI` | Spine's default install location | Path to your Spine Editor executable, for `validate` with `editor: true`, `spine_open`, `npm run spine:check` and `npm run real:art`. rydspine runs only the copy you installed and licensed |
| `SPINE_ACTIVATION_CODE` | — | Maintainers and CI only, Linux: lets `spine:check` download and activate the Spine Editor. Read from the environment, never stored or printed |

## Status

rydspine is young (0.1, unreleased) and its tools may still change. Known gaps:

- The Windows installer has not been tried on a Windows machine yet.
- Splitting a flat picture fills hidden areas by spreading edge colors; it does not redraw detail.
- Spine's own `.spine` project format is not written directly; use the Spine Editor's *Import Data* on the exported JSON.
- Binary `.skel` files are not read; export JSON from the Spine Editor instead.
- Physics in the pose engine, the previews and the HTML player is approximate: it follows Spine's model but not its exact step timing, so long physics chains can drift from what Spine shows. The Spine Editor (`validate` with `editor: true`) is the reference.

Plans and the development log are in [`dev-notes/`](dev-notes/).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the code layout and the checks to run; report security problems privately as described in [SECURITY.md](SECURITY.md).

## Acknowledgements

- [Esoteric Software](https://esotericsoftware.com) for Spine, whose example projects shaped the rigging recipes, and for clarifying how tools like rydspine may work with Spine data.
- The community Spine MCP projects listed in [REFERENCES.md](REFERENCES.md), for ideas.
- [ag-psd](https://github.com/Agamnentzar/ag-psd), [Delaunator](https://github.com/mapbox/delaunator) and [constrainautor](https://github.com/kninnug/Constrainautor) for PSD reading and triangulation.

## Licensing

rydspine reads and writes Spine skeleton data (JSON, atlas and images). It contains no [Spine Runtimes](https://github.com/EsotericSoftware/spine-runtimes) code: posing, validation, previews and the HTML player run on rydspine's own engine (`src/engine`), written for this project. Esoteric Software has confirmed that a tool which only reads and writes this data is not bound by its licenses, so rydspine and its output can be used commercially ([forum thread](https://esotericsoftware.com/forum/d/30895)).

What this means for you:

- **Using the data in a game or app with the Spine Runtimes** needs your own [Spine license](https://esotericsoftware.com/spine-purchase): Spine Essential or Professional (within its revenue limit) or Spine Enterprise. Spine Trial does not count. This is required by the [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license), not by rydspine.
- **Import into the Spine Editor first.** Esoteric supports only data exported by the Spine Editor. Open rydspine's JSON with *Import Data* (or `validate` with `editor: true`), check it, and export from the Editor before you ship it.
- **The Spine Editor is optional.** rydspine never downloads or activates Spine for you; with `SPINE_CLI` it runs the copy you installed.

rydspine is an independent project. It is not affiliated with, endorsed by or supported by Esoteric Software. Spine is a trademark of Esoteric Software LLC.

## License

rydspine's own code is released under the [MIT License](LICENSE).

It has no Spine Runtimes dependency; see [Licensing](#licensing) for what using its output with Spine involves.

The tests download Esoteric Software's coin sample, whose images may not be used commercially (see its `license.txt`); `npm run real:art` uses art that is for demonstration only. Neither is stored in this repo. The showcase above is drawn in code by `acceptance/build.ts` and rendered with `npm run showcase`.
