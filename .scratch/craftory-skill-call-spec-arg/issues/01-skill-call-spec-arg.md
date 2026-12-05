# A phase skill Claude calls follows the active Feature, not the spec it names

Status: needs-triage

Source: retro of the fix for a stale active Feature (commit `4e4c1a1`, `fix(craftory): follow the spec a phase command names`), found in a watchdog session that ran `/implement-spec .scratch/scan-to-stack/spec.md` and was given the previous Feature's integration branch.

## What happens

A **typed** phase command that names a Spec, or a Ticket of one, now makes that Spec's Feature the Active feature before the gates, the Build context and Spend read it (`followNamedSpec` in `mods/craftory/hooks/shell/flow.ts`, called from `gatePrompt` on `prompt.submit`).

A phase skill **Claude starts through the Skill tool** is not followed. Craftory sees that start through `skill.prompt` (or, with `hook_events: false`, the Skill call), and `skillStarted` records `args: ''`: whatever the call named, the run, its Ran mark and its Spend go to the Feature that was already active. So `Skill({ skill: 'mattpocock-skills:implement-spec', args: '.scratch/scan/spec.md' })` while a finished Feature is active repeats the bug for that path.

## What to find out first

Whether the arguments reach Craftory on that path at all. Probe before designing (see `docs/agents/probing.md`):

- what `skill.prompt`'s event holds for a Skill call with `args`: an `args` field, or the arguments inside `text`;
- what the `tool.call` hook for the `Skill` tool holds, for `hook_events: false`;
- whether either fires before the skill's first turn reads the Build context.

## Done when

A phase skill started by the Skill tool with a Spec or Ticket argument follows that Spec's Feature, under the same rules as a typed command (an active draft keeps a Spec with no record), with a test that starts the skill naming a Spec other than the active one (`doneCsv` and `newScan` in `mods/craftory/tests/harness.ts`). If the arguments cannot be seen on that path, record that in the Active feature entry of `mods/craftory/GLOSSARY.md` instead.
