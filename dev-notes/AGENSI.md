# Listing rydspine on Agensi

[Agensi](https://agensi.io) is a marketplace for agent skills: a ZIP holding one folder with `SKILL.md` at its root, which buyers' agents load through Agensi's connector. It lists skills, not MCP servers, so what goes there is the rigging skill. rydspine itself stays free on GitHub, and the skill tells the agent to use it.

Rules below were read from agensi.io on 2026-12-03 (`/sell`, `/terms` updated 2026-12-02, `/security`, `/learn/skill-md-format-reference`, `/learn/skill-md-creator-checklist`, `/learn/how-agensi-security-scan-works`). Re-read them before submitting; they change.

## Build the package

```bash
npm run agensi:pack        # dist/agensi/rydspine-rigging/ and dist/agensi/rydspine-rigging.zip
```

The script takes the body of `.claude/skills/spine-rigging/SKILL.md` unchanged, adds Agensi frontmatter (`name: rydspine-rigging`, a description with trigger phrases), a "Before you start" section (needs the rydspine MCP server; independence from Esoteric) and a `README.md`. It then checks the folder against Agensi's published rules: folder and `name` match in lowercase-hyphen form, 1–3 sentence description with 3–5 trigger phrases, text files only, under 1,000 files and 50 MB, no bundled dependencies, symlinks, secrets, environment variables other than `SPINE_CLI`/`RYDSPINE_*`, risky shell commands, prompt-injection phrases, or URLs outside the two explained ones. `test/agensi.test.ts` keeps it passing. Agensi does not publish its scan patterns, so this approximates the scan; it does not guarantee a pass.

## Listing draft

- **Name:** rydspine-rigging (the folder and `name` must match; Agensi rejects names close to another live listing).
- **Category:** Create.
- **Short description:** Rig and animate 2D art as Spine 4.3 skeletons through the free rydspine MCP server.
- **What it does** (Terms 6.2: at least three things, each something the files do):
  1. Turns a layered PSD, PNG parts or a flat picture into a skeleton: bones on the joints, slots in draw order, outline meshes with automatic weights.
  2. Adds IK, transform, path, physics and slider constraints with the settings Esoteric's example projects use.
  3. Animates with follow-through, anticipation, bounce, walk and run cycles, and keys for slots, constraints, events, draw order, sequences and deforms.
  4. Checks each step, mirrors sides, exports JSON, atlas, PNG and an HTML player, and reports what was built in a fixed format.
- **Requirements line:** Needs the rydspine MCP server (free, MIT) connected to an agent that supports MCP: Claude Code, Claude Desktop, Codex, Cursor. Optional: your own Spine Editor.
- **Licensing line:** Shipping the output with the Spine Runtimes needs your own Spine license (not Trial). Not affiliated with or endorsed by Esoteric Software; Spine is a trademark of Esoteric Software LLC.
- The listing text may not link off Agensi (Terms 6.3a): no GitHub link in the listing. The package's README names the GitHub repository as the install source, which the security page asks to be explained; the script lists every URL with its reason.

## Open points for the maintainer

- **Price.** The same skill is MIT-licensed in this repository, and Agensi rejects "repackaged free skills"; a paid listing of identical content invites that. List it free for reach, or sell a separate premium skill whose content is not in the repository.
- **Account.** Agensi needs an account (18+), and a paid listing needs a payout method (Stripe Connect is not offered in Vietnam; payouts there go as USDC on Solana).
- **Testing.** Agensi's checklist asks for testing in at least two agents. Run the skill through Agensi's connector in Claude Code and in Codex before going live.
- **External dependency.** Agensi's rules do not say how a skill should state that it needs an external MCP server. The skill says so up front and tells the agent not to install anything itself; the reviewer may still ask.
