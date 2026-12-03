<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/images/craftory-dark.svg">
  <img alt="craftory — an SDLC framework, built on top of Matt Pocock's skills, as a Claude Code mod" src="../../assets/images/craftory-light.svg" width="128">
</picture>

# Craftory

[![CI](https://github.com/tinesoft/claude-mods/actions/workflows/ci.yml/badge.svg)](https://github.com/tinesoft/claude-mods/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-%E2%89%A52.1.299-D97757.svg)](https://claude.com/claude-code)

</div>

An SDLC framework, built on top of Matt Pocock's skills, as a Claude Code mod. It guides a feature from idea to merged PR in seven phases: Align, Spec, Tickets, Build, Review, Ship and Retro. Each phase is backed by one of Matt Pocock's skills from the [`mattpocock-skills`](https://github.com/mattpocock/skills) plugin. Craftory does not do the work itself. A phase rail above the prompt shows where the active feature is and what to run next, the `/craftory` pane holds the tickets, worktrees, glossary and settings, and Craftory steers the parallel agents that `/implement-spec` starts.

```text
 ⊟ Triage 3 │ Export invoices as CSV                                                                                ⚙
 ✓ Align ─ ✓ Spec #42 ─ ✓ Tickets 5 ─ ◐ Build 1/5 ─ ⊘ Review ─ Ship ─ Retro
╭──────────────────────────────────────────────────────────────────────────────────────────────────────────────────╮
│ > _                                                                                                              │
╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
  Export invoices as CSV · Build 1/5 · /craftory
```

---

## 📸 Screenshots

### Terminal

![Craftory in the terminal: the phase rail above the prompt, the Triage and map chips and the Build and Review phase cards open above it, then /craftory opens the pane with its Flow, Tickets, Worktrees, Glossary and Settings tabs](../../assets/screenshots/craftory.gif)

### Claude Desktop app

![Craftory in the Claude Desktop app: the same band with icons and rounded chips, the Triage, Billing v2 and Build cards open above the prompt and scrolled in full, then /craftory opens the pane beside the transcript, with each of its tabs scrolled down and back up](../../assets/screenshots/craftory-desktop.gif)

---

## ✨ Features

- 🧭 **An SDLC rail for the active feature.** Seven phases from idea to retro, each backed by one of Matt's skills, with a state glyph, a text badge and what it produced, such as `#42` or `1/5`.
- 🔍 **A card per phase.** Press a phase to see what the phase does, the command that starts it, the skills it uses, what it wrote, and its gate.
- 🚦 **Soft gates.** Starting a phase whose gated predecessor is not done asks first, with **Run anyway** and **Diagnose**. Nothing is refused unless you turn on a deny rule or **Hard gates**.
- 🤖 **Build steering.** One git worktree and branch per implementer, at most `maxParallel` at a time, and a token budget per agent with a live Agents list.
- 📋 **A full pane.** `/craftory` opens Flow, Tickets with a triage Inbox, Worktrees, Glossary, Settings and Spend.
- 💰 **Spend for every feature.** Every step's tokens and dollars are charged to the feature, phase and ticket, and shown on the status line, the phase cards, the Build agents and a Spend tab. Each session commits its own file, so a feature's spend adds up across sessions and teammates.
- 🎯 **Budgets.** Optional dollar budgets for a feature and for each phase, off until set. A figure turns amber at **Near budget** and red at **Over budget**, and a band notice offers **Raise budget**, **Continue** and **Diagnose**. Nothing is refused unless you turn on `deny.overBudget`.
- ⏱️ **Rate-limit windows.** The Build card shows the account's windows and when they reset, and Build starts fewer agents at once while one is nearly full.
- 🔀 **Routing.** A model and an effort for each phase's subagents, `session` until set, and **Retry on opus** for a stuck ticket. Routing the main session by phase is a separate opt-in.
- 🔮 **Forecast and retro.** From the repo's finished features, the Tickets card forecasts what Build will cost and warns when that would use up a rate-limit window. The Retro card, `/retro` and a committed `spend.md` get a summary of what the feature cost.
- ⚙️ **Settings that edit the repo's own files.** The tracker, triage labels, docs layout and glossary are written where Matt's skills read them, exactly as `/setup-matt-pocock-skills` writes them.
- 🗺️ **Wayfinder maps.** A map chip in the rail and a frontier card list the tickets you can take next, with **Take** and **Work next ticket**, and a switcher when several maps are open.
- 🗄️ **Archiving.** A shipped feature leaves the switcher and the rail, and can be brought back.
- 🔔 **Opt-in automations.** Offer `/handoff` at 80% of the context window, `/retro` when the PR merges, a weekly architecture check, and a nudge when a phase's Done when is unmet. All off by default.
- 📖 **Glossary in replies.** On Desktop and mobile, glossary terms in Claude's replies link to `/wait-what` and have a hover card. The terminal never rewrites a reply.
- 🔎 **Glossary drift.** When Review or Ship starts, Craftory flags words the glossary says to avoid in the lines the integration branch adds.
- ♿ **Never colour alone.** Every state is also a word, and `ascii_glyphs` draws the rail with plain characters.

---

## 📦 Installation

Requires Claude Code 2.1.299 or later. On an older version the mod draws nothing and says to run `claude update`. Tested with 2.1.325.

Install the mod from `main`, which holds released code only:

```sh
claude plugin install craftory --marketplace tinesoft/claude-mods@main
```

Craftory needs `mattpocock-skills` 1.3.x. If the plugin is missing, the band shows **Craftory needs mattpocock-skills 1.3.x** with **Install** and **Not now**. **Install** runs `claude plugin install mattpocock-skills@claude-plugins-official` after you press it, then asks you to restart. A version outside 1.3.x shows the same notice with **Update**. You can also install it yourself:

```sh
claude plugin install mattpocock-skills@claude-plugins-official
```

The first time Craftory runs in a repo without `docs/agents/`, the band offers **Set up Craftory**. It opens Settings pre-filled from the repo (its remote, `CLAUDE.md` or `AGENTS.md`, `GLOSSARY.md`, `CONTEXT.md`). **Save setup** writes the same files `/setup-matt-pocock-skills` would, plus `.craftory/config.json` and a `.claude/worktrees/` line in `.gitignore`.

### Surfaces

| Surface                               | What you get                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Terminal (`claude`, editor terminals) | The rail and card above the prompt, drawn with glyphs, the pane and the status line                |
| Claude Desktop app, Code tab          | The same with `Svg` icons, exact colours, hover and clicks, and glossary links and hover cards     |
| Mobile                                | The pane, whose Flow tab starts with the rail, and glossary links. Settings are read-only. No band |
| VS Code                               | The band and the pane, drawn in VS Code's theme with no `Svg`. Live-checked on extension 2.1.323   |
| claude.ai/code cloud, `claude -p`     | Text only: `/craftory` replies with the active feature's phases, its spend and the next command    |
| claude.ai chat                        | Nothing. Mods do not run there                                                                     |

With no feature in flight the text reply says so and points at `/grill-with-docs`. Without mattpocock-skills it names the version to install, and on a Claude Code older than 2.1.299 it asks you to run `claude update`.

---

## 🚀 Usage

### The phases

| #   | Phase   | Command                                     | Helper skills                                  | Done when                                                                | Gate |
| --- | ------- | ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ | ---- |
| 1   | Align   | `/grill-with-docs` (or `/grill-me`)         | grilling, domain-modeling, prototype, research | The grill ended and a later phase started, or you marked it done         | On   |
| 2   | Spec    | `/to-spec` (or `/wayfinder` for large work) |                                                | A spec issue exists on the tracker                                       | On   |
| 3   | Tickets | `/to-tickets`                               |                                                | Child tickets of the spec exist                                          | Off  |
| 4   | Build   | `/implement-spec` (or `/implement` for one) | tdd, diagnosing-bugs, codebase-design          | Every ticket meant for an agent is merged into the integration branch    | On   |
| 5   | Review  | None: the close-out of `/implement-spec`    | code-review                                    | `code-review` ran on the integration branch after the last ticket merged | On   |
| 6   | Ship    | None: **Open the PR** or `pr` on the draft  | pr                                             | The PR from the integration branch, read from the Code host, is ready    | Off  |
| 7   | Retro   | `/retro`                                    |                                                | `retro` ran after Ship                                                   | Off  |

The rail shows commands short (`/to-spec`) and runs them namespaced (`/mattpocock-skills:to-spec`). A typed command is recognised in either form. The short form counts only when no built-in, project or other plugin command has the same name, so Craftory never gates a command that is not Matt's. The namespaced form is always Matt's. Craftory works out each phase's state from evidence: the tracker, the Code host, git, and which skills ran. It stores only the facts it cannot work out again.

Ship reads the integration branch's pull request from the **Code host**, the host behind the `origin` remote, not from the tracker, so a Local tracker on a GitHub repo sees its PR too. GitHub is recognised over https and ssh, and so is GitLab: `gitlab.com` or a self-managed host whose name contains `gitlab`, its merge request read with `glab`. With a GitHub or GitLab tracker, `gh` or `glab` is asked whatever the remote looks like. AWS CodeCommit is recognised as a `codecommit::<region>://` helper URL (with or without a profile) and as `git-codecommit.<region>.amazonaws.com` over https and ssh; Craftory looks through the repository's open pull requests, then its closed ones, for one from the integration branch, at most 20 a refresh. CodeCommit has no drafts, so an open PR makes Ship done. A draft reads as "still a draft", a ready or merged PR makes Ship done, and a closed one (or a locked MR) keeps it not done. On another host, with no remote, or when `gh`, `glab` or `aws` is missing or logged out, Ship stays on **Mark done**. The PR is read again with the tracker and after a Bash call that runs `gh pr`, `glab mr`, `aws codecommit` or `git push`. Once Review is done on a known Code host with no PR yet, Ship's card and its Flow row offer **Open the PR**: it asks for anything to add, then runs `pr` for a PR ready for review from the integration branch into the host's default branch. Once the Code host sees a PR from the integration branch, in any state, **Open the PR** goes, and Ship offers **Rewrite the body with /pr** as a secondary button, whatever Review's state.

A spec is an issue with `type: spec` in its front matter, or a body with the `to-spec` template's `## Problem Statement` and `## User Stories` headings. `to-spec` 1.3.1 applies no spec label.

### Phase states

| State       | Terminal | Meaning                                                                                   |
| ----------- | -------- | ----------------------------------------------------------------------------------------- |
| Done        | `✓`      | Its evidence exists. The badge names what it produced                                     |
| Up next     | `▸`      | The suggested next phase. Its card has the command ready                                  |
| Running     | `◐◓◑◒`   | A skill is working, with progress such as `1/5`                                           |
| Needs you   | `?`      | A grill waits for your answer, or a ticket is ready for a human                           |
| Gated       | `⊘`      | The gate is on and the phase before is not done. It runs after you confirm                |
| Failed      | `▲`      | Its card offers `diagnosing-bugs` instead of moving on                                    |
| Over budget | `▲`      | An agent reached its token budget and was stopped, or the phase spent its dollar budget   |
| Skipped     | `–`      | Off in Settings, skipped for this feature, or before the phase a triaged issue entered at |

An agent's Over budget keeps its worktree. A dollar Over budget shows only on a phase that is running, up next or needs you, with a meta such as `$12.4 / $12`; done, skipped and gated phases keep their state, and the phase's command and gate are unchanged (see Budgets).

With `ascii_glyphs` on, the rail uses `>`, `x`, `!`, `v` and `|/-\` instead.

The rail reads left to right: the triage button (`Inbox 3` when items wait), the seven phases, the feature title (a switcher when several features are in flight), and a gear that opens Settings. The active feature is the one whose integration branch is checked out, else the one you last chose in this repo, else the most recently touched. Press a phase to open its card above the rail. Press it again, or **Close**, to close it. When the band is narrow, or `rail_layout` is `summary`, the rail becomes one chip such as `Export invoices as CSV · Build 2/5`. The status line under the prompt shows the same text.

When the plugin is missing, setup has not run, or no feature is in flight, a notice takes the rail's place.

### Gates

A gate is soft. When you start a phase whose gated predecessor is not done, Craftory drops the command and asks in the band, for example "Review is gated: #44 has 2 failing tests. Run anyway?". **Run anyway** runs the command once. **Diagnose** runs `/diagnosing-bugs`. When Claude itself reaches for `code-review` before Build is done, Craftory asks in a dialog instead. If the dialog cannot be shown, the call goes ahead.

Craftory asks in the band, so it gates a typed command only where a band is drawn: the terminal and Claude Desktop. On mobile and in VS Code a typed command always runs. On mobile, a gated button in the pane shows the same question, with **Run anyway** and **Diagnose**, at the top of the Flow tab. Align gates the next phase only until it has run. A grill ends when you move on, so typing `/to-spec` after a grill that ran is not gated, and Spec stays gated if no grill ran.

Hard gates and three deny rules, off by default, turn a soft check into a refusal. Each denial names its rule and the switch that turns it off (Settings › Automation, or `"deny"` in `.craftory/config.json`).

- `deny.hardGates` is the one switch for a team that wants the order enforced. It turns on the three rules below, whatever their own values (they show on and locked in Settings), removes **Run anyway** so a press in the rail or the pane is refused like a typed command (**Diagnose** stays), and refuses `gh pr create`, `gh pr ready`, `glab mr create`, `glab mr update --ready` and `aws codecommit create-pull-request` until Review is done. A draft is let through, since Build opens one; CodeCommit has no drafts, so its pull request is always refused before Review. There is no per-command override: the denial names `deny.hardGates` and the one switch that turns it off. It refuses only when Craftory can see that the phase before is not done; an unreadable tracker, an invalid `config.json`, no feature or Review turned off lets the call through. The check reads the command through `rtk`, `sudo`, `env` and `VAR=value` prefixes and across `&&`, `;` and pipes; it does not follow quoted text, `gh api` or `glab api` calls, or any host other than GitHub, GitLab and CodeCommit. It is a guard for people and agents in Claude Code, not a security boundary: branch protection and required reviews on the host are.

- `deny.skipGate` refuses a gated phase's skill until the phase before it is done: Claude's `Skill` call for it, and a slash command you type for it, on every surface. A press in the rail or the pane still asks, and its **Run anyway** still runs, unless `deny.hardGates` is on.
- `deny.editOnIntegrationBranch` refuses `Edit` and `Write` in the main checkout while it is on the integration branch (`worktrees.integrationBranch`, `feat/{spec-slug}` by default). Ticket worktrees and files outside the repo are left alone.
- `deny.overBudget` refuses a phase's skill once that phase or the feature is Over budget (see Budgets): Claude's `Skill` call and a typed command on every surface, and a press in the rail or the pane, whether or not the phase is gated. It also refuses a new Build implementer once Build or the feature is Over budget. The phase is checked before the feature. A denial reads `Craftory denied mattpocock-skills:implement-spec: Build is at $12.40 of $12, over its budget.`, then names the switch. A refused press shows `Build is at $12.40 of $12 · deny.overBudget refuses /implement-spec` in the band, with **Raise budget** (not for a draft) and **Diagnose**. It refuses only on a positive Over budget: no cost ledger, no budget or an invalid `config.json` lets the call through. Work already running goes on; an agent is stopped only by its own token budget.

### Build

`/implement-spec` starts one implementer per ticket. Craftory steers each one:

- It gives the implementer its own worktree, `.claude/worktrees/<ticket>-<slug>` (the `folder` setting, which must be a relative path inside the repo), on the branch `craftory/<ticket>-<slug>`, cut from the integration branch. When you start Build with a typed or rail command, Craftory tells Claude which branch to integrate on and where the worktrees live. If that branch does not exist when the first implementer starts, Craftory creates it from your checkout's `HEAD`. It copies the files listed in `copy` and runs the `setup` command there. `copy` takes relative paths inside the repo and never `.git`. Craftory skips any other entry and says so on the card. The first time a `setup` command other than the built-in `pnpm install --frozen-lockfile` is about to run on your machine, Craftory asks **Run** or **Skip**, and remembers a **Run**. After a **Skip**, or when nobody can answer, the agent starts without the setup and the card says so.
- At most `maxParallel` implementers run at once. Craftory refuses an extra spawn with a reason that names the running tickets and asks Claude to start the ticket after one of them returns.
- **Throttled.** While any of the account's rate-limit windows is at or above `rateLimits.throttleAt` (80% by default), at most `rateLimits.throttledParallel` implementers run (1 by default, never more than `maxParallel`). A held spawn's reason names the fullest window, its use and its reset: `Craftory holds csv/03: the 5-hour window is at 84% (resets 18:40), so at most 1 implementer runs at once. Start it after csv/01 returns, and do not call Agent for csv/03 again before then.` `throttleAt` 100 turns throttling off. With `throttledParallel` at or above `maxParallel` throttling is not in force: the plain queue reason stands, and neither the agents summary nor the warning says Throttled, though the window on the Limits row still does. Throttling never stops a running agent and never waits for a reset itself.
- Starting `/implement-spec` or `/implement` while a window is Throttled shows a notice first, such as `5-hour window at 84% · Build runs 1 implementer at a time until it resets at 18:40`, with **Dismiss**. It never drops or delays the command. It is raised from a rail or pane press and from a typed command, on every surface: the band shows it, and so does the pane, which is where it shows where no band is drawn.
- With Build or the feature Over budget and `deny.overBudget` on, a new implementer is refused, not queued (see Gates).
- Tickets that are blocked or ready for a human never get an agent.
- **Routing.** An implementer spawns on Build's model and runs every step at Build's effort, when they are set (see Routing).
- **Retry on opus.** A Failed or Over budget ticket's row in the agents list offers **Retry on opus** (the `routing.escalateTo` model) once its attempt has finished. It shows only when that model differs from the one the ticket's last agent ran on, where an alias and a full id of its family, such as `opus` and `claude-opus-4-5`, count as the same. The press runs `/implement <ticket>` like any pressed command, so gates and budget checks apply, with a line of context telling Claude to retry the ticket. Its next implementer spawns on the escalation model, over Build's routing and over a model the Agent call names (unless it forks or resumes a run, which keeps its model), in the ticket's kept worktree and branch, so it carries on from what is committed there. The pending retry is kept for this session only and cleared once used. `routing.escalateTo` set to `session` (Off in Settings) hides the button.
- Each agent has a token budget, 80k by default, counted as input, cache-creation and output tokens. The bar turns amber at 80%. At 100% Craftory stops the agent and ends its turn with a note: the agent's next step is answered without a request, and the note goes to Claude as the Agent result, saying the ticket ran out of budget, that its worktree is kept, and not to restart it. The ticket is marked over budget. An agent that finishes by itself on the step that crossed the budget is marked done. The card offers **Raise budget** and **Diagnose**.
- When the integration branch moves, Craftory tells the running agents to merge it. It never rebases a worktree under an agent. A merge conflict stops the agent the same way, with a note about the conflict, and the band offers **Resolve**.
- An agent recorded as running by a session that has since ended is marked stopped when the next session starts, so its worktree is kept as stopped work and not defended as a running agent.
- With `worktrees.test` set, Craftory runs that command in the ticket's worktree after the implementer's turn ends with its answer, off the turn, once per turn end. The command is split into words (quotes group them) and run without a shell. A non-zero exit marks the ticket Failed with the tail of the output on the card. A run still going after `worktrees.testTimeoutSec` (600 by default, at most 600) is stopped and the ticket is Failed, timed out. A later turn of that implementer runs it again and clears Failed when it passes. With `worktrees.test` empty, the default, nothing runs: Craftory never guesses a command.
- Craftory refuses a `git worktree remove` or an `rm` of a worktree it keeps (running, failed, stopped or over budget). The check reads the command's words and is best-effort. It does not follow variables, globs or a preceding `cd`.

The Build card has a **Limits** row with each rate-limit window, such as `5-hour 72% · resets 18:40`, `7-day 31% · resets Mon 09:00` or `Spend limit 40%`. Use is rounded down to a whole percent, times are local and 24-hour, with a weekday when the reset is not today, and a Throttled window is amber and ends with `· Throttled`. Off a subscription the account reports no windows, so there is no row and nothing is throttled. While throttling is in force the agents summary ends with `· Throttled`.

The Build card lists every agent with its ticket, status, TDD step when the agent reports one, token bar, time, worktree, branch, `+added −removed` lines and commits. **Pause all** stops new spawns and sends the running agents a message to finish their current step, commit and report. **Open panel** opens the Worktrees tab.

### Automations

Four opt-in automations, all off by default, each turned on in Settings › Automation. Each one shows a band notice before it does anything, only while no turn is running, with one action and **Dismiss**. A dismissed notice stays gone for its scope.

- **Handoff at 80%** (`automation.handoffAt80`). When the main session's context window reaches 80%, the notice offers **Write handoff**, which submits `/handoff`. Once per session, never for a subagent. The handoff document it writes is linked from the active feature's card.
- **Retro on PR** (`automation.retroOnPr`). When the active feature's PR merges, during the session or while you were away, the notice offers `/retro`. Once per feature. Retro is done when `/retro` has produced its ranked suggestions, or reported that it has none.
- **Weekly architecture check** (`automation.weeklyArchitecture`). At session start, when the last run is over 7 days old and no feature is mid-Build, the notice offers `/improve-codebase-architecture`. Its findings land in the Inbox as `needs-triage` items. The date of the last finished run is kept in `.craftory/state.json`, so a cancelled run does not count.
- **Nudge on unmet Done when** (`automation.nudgeUnmetDone`). When a turn ends in a running phase whose Done when is not met, the notice names the phase and what is missing, with no action but **Dismiss**. Once per phase per feature.

### Archiving features

A shipped feature can leave the switcher and the rail. Once its Ship is done and its pull request, read from the Code host, is no longer open, an **Archive** button appears at the right end of the band, before the gear. On the mobile pane it heads the Flow tab, and on other surfaces the Flow tab also shows **Archive feature**. If an agent of the feature has not finished cleanly (running, stopped, failed or over budget), Craftory asks first; its worktrees stay in the Worktrees tab either way.

The flag is stored on the feature's record in `.craftory/features/`, so it is shared with your team. Archived features are listed at the bottom of the Flow tab with **Unarchive**. New work on an archived feature (a phase running, an agent starting) brings it back, except a retro, which normally runs after Ship. When the active feature is archived, the rail shows the next most recent one.

Turn on `automation.archiveOnShip` (Settings › Automation) to archive by itself once Ship is done, and once the retro is too when one was offered. It happens once per feature, so unarchiving one is final.

### Spend

Craftory counts what each feature costs. Tracking is always on and never refuses anything; budgets, below, can.

- **What is counted.** Every step Claude answers, in the main session and in agents: its fresh tokens (input, cache-write and output, the count the agent budget uses), its cache reads, and its share of the session's dollars. The dollars come from the session's own cost total, as `/cost` reports it; Craftory keeps no price table.
- **Where it is charged.** An implementer's steps go to its ticket under Build. Any other step goes to the phase running in the main session, or to **Between phases** when none is. With no feature in flight it is **Outside features**.
- **Where it shows.**
  - The status line and the summary chip end with the feature's total, such as `Export invoices as CSV · Build 2/5 · $4.12`.
  - Each phase card has a Spend row, such as `$2.14 · 318k fresh · 61% cache`.
  - Each Build agent shows its ticket's dollars beside its tokens.
  - The Spend tab of the pane has the full breakdown.
  - On text surfaces, `/craftory` adds `Spend: $4.12 (318k fresh tokens) across 3 sessions`.
- **`≈`.** When one cost reading covers steps of several agents at once, the dollars are shared out by tokens and each agent's share is marked `≈`. A phase's dollars are exact: they are the sum of the readings.
- **Where it is stored.** Each session writes `.craftory/spend/<spec>/<session>.json` when a main turn ends, when the session ends, and within 30 seconds of an agent's step. Only that session writes its file, so two people never conflict. Commit the files with the feature records. A feature's total is the sum of every file in its folder. A file that cannot be read is skipped and named in the Spend tab.
- **Before a spec exists,** a draft's spend (the grill, and Spec until it binds) is kept on your machine, in the repo the draft was started in, so another repo never shows it. When the spec binds, it moves into the feature's file. Outside features is kept on your machine for 30 days and never committed.
- **Without a cost ledger.** Where Claude Code keeps no cost total, Craftory shows tokens only and says "$ unavailable on this surface". It never shows `$0`.

### Budgets

A feature and each of its phases can have a budget in dollars. All are off until set, and they apply only where Claude Code keeps a cost ledger.

- **Where a budget comes from.** The feature's budget is its own, set in the Flow tab or by **Raise budget**, else `budgets.featureUsd` from Settings › Pipeline. A phase's budget is the feature's own for that phase, set by **Raise budget**, else `budgets.phaseUsd.<phase>`. Budgets are whole dollars, and `0` is none at every level. A draft has no record, so it gets the defaults only. The feature's own budgets are kept on its record in `.craftory/features/`, so the team shares them.
- **Levels.** A figure under `budgets.warnAtPercent` (80% by default) of its budget is plain. From there it is amber and ends with `· Near budget`, and from 100% it is red and ends with `· Over budget`, so a level is never told by colour alone.
- **Where it shows.**
  - A phase card's Spend row reads `$9.80 of $12 · 318k fresh · 61% cache` once the phase has a budget.
  - The status line and the summary chip read `Export invoices as CSV · Build 2/5 · $9.80 of $20` once the feature has one.
  - The Spend tab's feature total and phase lines, and the text reply's `Spend: $9.80 of $20 (318k fresh tokens) across 3 sessions`, follow the same rule.
  - A phase that is running, up next or needs you and is Over budget shows **Over budget** with `▲` on the rail (see Phase states).
- **The notice.** When a phase or the feature reaches its budget, the band says `Build is at $12.40 of $12` or `Export invoices as CSV is at $20.10 of $20`.
  - **Raise budget** sets the feature's own budget for that phase, or for the feature, to half again its current one, rounded up to a whole dollar, writes the record and drops the notice. A draft's notice has no **Raise budget**.
  - **Continue** drops the notice and keeps, on your machine, the budget it was pressed at. That budget never raises it again.
  - **Diagnose** submits `/diagnosing-bugs` with the notice's text.
  - It is raised once per budget per feature, across sessions (kept in `$.store`), and again only after the budget changes and is reached again. It is checked after every step that moved the feature's dollars.
- **Refusals.** Only `deny.overBudget` refuses anything (see Gates). Without it, an Over budget phase still runs.

### Routing

Each phase has a **model** and an **effort** for its subagents, in Settings › Pipeline. Both are `session` by default, which sets nothing, so nothing changes until you choose.

- **Which phase a subagent belongs to.** An implementer belongs to Build. Any other subagent, such as a `code-review` agent, belongs to the phase running in the main session when it spawns. A subagent spawned between phases gets no routing.
- **Model.** Set once, when the agent spawns, and never on a later step, so its prompt cache is kept. The choices are `haiku`, `sonnet` and `opus`, or a full model id typed in the field below them, such as `claude-sonnet-4-5`.
- **Effort.** `low`, `medium`, `high`, `xhigh` or `max`, given to every step of the agent. The route is fixed at spawn, so changing a setting mid-run does not change a running agent.
- **Left alone.** An Agent call where Claude named a model, a fork (it inherits) and a resumed run keep what they have, model and effort.
- **Where it shows.** Once a phase routes something, its card has a **Runs on** row, such as `sonnet · medium`, `sonnet` or `high effort`.
- **The main session.** Turn on Settings › Automation › Route the main session by phase (`routing.mainThread`) and, while a phase runs, each main step gets that phase's model and effort. A grill waiting for your answer is still running, so its next turn stays routed. Steps between phases are left alone, so the session's own model comes back by itself. While it applies, the band says `Align runs on opus · high` (or `Build runs on low effort`); the note goes when the phase ends and has no **Dismiss**, and the pane shows it too. Switching the main model re-reads the context window once, so the first step after each switch costs more.

### Forecast

From this repo's finished features, Craftory forecasts what a Build ticket and each phase usually cost: the median and the p90.

- **History.** A finished feature is one whose Ship is done (marked done, its PR seen merged on the Code host, or its retro ran) or that is archived. Craftory notes on the feature's record when it first sees the PR merged, while that feature is active, so it still counts once another feature is. Each of its Build tickets gives one sample, that ticket's spend across every session, and each phase it spent on gives one. A forecast needs 2 finished features that gave it a sample; the feature being forecast is never one of them.
- **The Tickets card.** A **Forecast** row reads `Build ≈ $9.20 (p90 $14) for 5 tickets`: the per-ticket forecast times the tickets meant for an agent (not ready for a human). It shows cents below $10 and whole dollars from there. Until there is enough history it reads `No forecast yet: it needs 2 finished features`, and while there is a forecast but no ticket meant for an agent to scale it by, the row is left out.
- **The Spend tab.** By Phase, each phase line carries its forecast beside its spend, such as `forecast ≈ $2.10 (p90 $3.40)`.
- **Saved at Build start.** When Build starts (typed, pressed, or its first implementer spawning), the forecast is saved on the feature's record, once, so Retro can compare it with what Build cost. With no forecast yet nothing is saved, and a later start saves one.
- **The window warning.** Craftory reads the session's cost beside each rate-limit window's use, and once at least $0.50 and 2 points of a window have moved since it last reset, it estimates the points that window uses per dollar. When Build starts and its p90 would use more of a window than is left, the band (or the pane, where no band is drawn) says `Build is forecast at up to $14, about 35% of the 5-hour window · 22% is left, resets 18:40`, with **Dismiss**, naming the window with least left. It never drops the command. With no estimate yet, or a forecast in tokens, there is no warning; the Throttled notice still shows as before.
- **Without a cost ledger.** The samples are fresh tokens and the row reads `Build ≈ 410k fresh (p90 620k) for 5 tickets`. It never shows `$0`.

### Retro summary

The Retro card gains the feature's spend summary, as rows:

- **Total**, in dollars and fresh tokens.
- **Build**, its actual against the saved forecast, rounded as the forecast is, such as `$11 against a forecast of $9.20 (p90 $14)`, ending with `· above the p90` past it, or `· no forecast was saved`.
- **Tickets** and **Phases**, the three costliest of each.
- **Cache**, the cache-hit %.
- **Models**, the spend by model.

Costliest is by dollars, or by fresh tokens without a cost ledger, where every figure is in tokens. Between phases counts in the total but is not a phase. A feature that spent nothing has no summary.

When `/retro` is submitted, typed, pressed or through the Retro on PR automation, Craftory adds the same summary as Markdown context, once (see Limits for a pressed one), for Matt's skill to weigh cost-saving suggestions against. Once the feature is through (Retro done, or Ship done with Retro skipped), Craftory writes it to `.craftory/spend/<spec>/spend.md`, once. A file already there, edited or not, is never rewritten. Commit it with the feature's spend files.

### The pane

Open it with `/craftory`, the gear, **Open panel** or a card button. The tabs have hotkeys `1` to `6`.

- **Flow** (`1`). The seven phases with their command and a one-line result. On mobile the tab starts with the rail. A **Budget** row shows the active feature's spend of its budget, such as `$9.80 of $20`, and says where the budget comes from. Its field, with **Set**, writes the feature's own budget in whole dollars; `0` gives the feature no budget, even over a default, and an empty field drops its own budget, so the default applies again. A draft shows the default and "set once the spec binds".
- **Tickets** (`2`). The tracker header, the **Inbox**, then the spec's tickets with status, blocking edges and `/implement <ticket>` on ready ones, and `/implement-spec <spec> · run all in parallel`. On a Local tracker the argument is the file's path, such as `.scratch/csv/issues/01-button.md`; on GitHub it is `#n`. In the Inbox, a `needs-triage` item offers `/triage <issue>`, a `ready-for-agent` item offers **Start feature**, and so does a `ready-for-agent` spec that no feature points at, which enters at Tickets, and a `ready-for-human` item gets no agent. A started feature enters at the phase set in Settings › Entry points. By default a bug enters at Build and anything else at Align. GitLab and Other trackers show links only.
- **Worktrees** (`3`). Your checkout, the integration worktree, one per agent and stale ones, each with its branch and sync state. **Diff** shows the change size, **Open terminal** copies `cd '<path>'`, quoted for the shell (a mod cannot open a terminal), **Remove** asks first for a kept worktree, and **Prune** removes stale ones.
- **Glossary** (`4`). Search, the terms added this session, **Used in last reply**, then every term with its definition and the words to avoid. **Edit** jumps to Settings › Glossary. In a repo with a `GLOSSARY-MAP.md`, the terms are grouped under each context's name, filter chips (All, then one per context) narrow them, search spans every context, and a term defined in several contexts shows each definition labelled with its context. The chip you pick is kept on your machine, per repo.
- **Settings** (`5`). See below.
- **Spend** (`6`). The active feature's total, broken down by **Phase** (tickets under Build and Review), **Model** or **Person** (git's `user.name <user.email>`). Then the other features, archived ones last, then Outside features and any spend file that could not be read. The choice of breakdown is kept on your machine. Read-only on mobile, by phase.

### Glossary in replies

On Desktop and mobile, the first mention of each glossary term in Claude's reply is a link that runs `/wait-what <term>`. A row of terms under the reply has a hover card on Desktop with the definition (every context's definition, each labelled, when the term is defined in more than one context), the words to avoid, `/wait-what` and **Edit term**. The terminal never rewrites a reply. Use **Used in last reply** in the Glossary tab instead. Turn this off with Settings › Automation › Underline glossary terms.

When Review or Ship starts, Craftory scans the lines the integration branch adds for words the glossary says to avoid. In a multi-context repo a file is checked against the avoid-words of the context whose folder holds it, so one context's avoid-list never flags another's correct usage. A file outside every context's folder, such as a root doc or `tools/`, is checked against every context's avoid-words. A hit shows a toast such as `Glossary drift · the diff says "line item" 4 times` and a **Rename** action in the band.

---

### Glossary in a multi-context repo

If `GLOSSARY-MAP.md` exists at the repo root, Craftory reads it and treats each context's `GLOSSARY.md` as its own glossary. A repo without a map is one context and works as before.

- **Settings › Glossary.** List, add, edit and delete work in each context's file, and the rest of each file is left byte for byte as it was. **Add term** asks which context. It suggests the context whose folder holds most of the active Feature's changed lines, or the first in the map when there is no diff. The map is shown read-only: its contexts and relationships.
- **A context with no glossary yet.** It shows "No glossary yet", and **Add term** there creates the file in Matt's format (title, the map's one-line description, `## Language`).
- **A file that does not parse.** It shows a problem line and stays read-only, so Craftory never overwrites it. A map entry that points outside the repo, or a line that does not match the map's format, is reported the same way and the rest of the map still loads.
- **Saving Settings.** The `## Agent skills` block keeps its multi-context line instead of turning the repo back into a single-context one.

## ⚙️ Settings

The Settings tab writes each value where it belongs and saves as you go. The first change to a file that Matt's skills or your teammates also edit asks first and shows what changes. **Reset to defaults** resets `.craftory/config.json` and your personal settings only. **Re-run /setup-matt-pocock-skills** runs Matt's setup skill.

| Section       | Values                                                                                                                                                                                   | Written to                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Entry points  | Triage on or off and the phase a ready-for-agent item enters at, the wayfinder suggestion, which fires after `afterQuestions` (12) Align questions                                       | `.craftory/config.json`                                                 |
| Issue tracker | Local Markdown, GitHub, GitLab or Other with their fields, and the label for each triage role                                                                                            | `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`          |
| Docs layout   | Glossary file, ADR folder, research notes, steering file (`CLAUDE.md` by default, or `AGENTS.md`)                                                                                        | `docs/agents/domain.md` and the steering file's `## Agent skills` block |
| Glossary      | Add, edit and delete terms in each context, and import terms from `CONTEXT.md`                                                                                                           | `GLOSSARY.md`                                                           |
| Pipeline      | Feature budget, Near budget at, then each phase on or off, its command, its gate, its model, its effort and its budget, then Retry stuck tickets on. Helper skills are shown, not edited | `.craftory/config.json`                                                 |
| Worktrees     | Folder, integration branch, ticket branch, parallel limit, Throttle at, While throttled, token budget, setup command, files to copy, test command and timeout, and four switches         | `.craftory/config.json`                                                 |
| Automation    | Suggest the next phase, live agents, underline glossary terms, the four automations, Route the main session by phase, Hard gates and the three deny rules                                | `.craftory/config.json`                                                 |
| Personal      | The options below                                                                                                                                                                        | `$.store`, on your machine                                              |

The budgets offer Off, $5, $10, $20 or $50 for the feature and Off, $1, $5, $10 or $25 per phase. Near budget at offers 70%, 80% or 90%, with no Off. Throttle at offers 70%, 80%, 90% or Off, and While throttled 1, 2 or 3. These, the parallel limit, token budget and test timeout each have a field under their choices for a value of your own, such as `$15`, `85%`, `12`, `250k` or `90 s`. It is checked against the bounds the file is clamped to. Where this session has no cost ledger, each budget row says "Needs a cost ledger: budgets do not apply on this surface."

A phase's model offers Session, `haiku`, `sonnet` or `opus`, with a field for a full model id of your own, and its effort Session, `low`, `medium`, `high`, `xhigh` or `max`. Retry stuck tickets on offers the same models, with Off in place of Session. The field refuses anything that does not look like a model id.

These `.craftory/config.json` keys sit behind the Pipeline, Worktrees and Automation rows. Each is also editable in the file.

| Key                             | Default     | Effect                                                                                      |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| `budgets.featureUsd`            | `0`         | Every feature's budget in dollars unless its own is set. `0` is none (0 to 100000)          |
| `budgets.phaseUsd.<phase>`      | `0`         | That phase's budget in dollars for every feature unless its own is set. `0` is none         |
| `budgets.warnAtPercent`         | `80`        | Share of a budget at which its figure turns amber and says Near budget (50 to 95)           |
| `phases.<phase>.model`          | `"session"` | The model the phase's subagents spawn on: an alias or a full model id. `session` sets none  |
| `phases.<phase>.effort`         | `"session"` | The effort of the phase's subagents' steps: `low` to `max`. `session` sets none             |
| `routing.mainThread`            | `false`     | Also route the main session's steps while a phase runs (see Routing)                        |
| `routing.escalateTo`            | `"opus"`    | The model **Retry on …** offers a stuck ticket. `session` hides the button                  |
| `rateLimits.throttleAt`         | `80`        | Use of any rate-limit window at which Build is Throttled (50 to 100). `100` is off          |
| `rateLimits.throttledParallel`  | `1`         | Implementers at once while Throttled (1 to 16), never more than `worktrees.maxParallel`     |
| `worktrees.test`                | `""`        | Test command run in a ticket's worktree after its implementer's turn. Empty runs nothing    |
| `worktrees.testTimeoutSec`      | `600`       | Seconds before a test run is stopped and the ticket is Failed, timed out (10 to 600)        |
| `automation.handoffAt80`        | `false`     | Offer `/handoff` at 80% of the context window                                               |
| `automation.retroOnPr`          | `false`     | Offer `/retro` when the feature's PR merges                                                 |
| `automation.weeklyArchitecture` | `false`     | Offer `/improve-codebase-architecture` when the last run is over 7 days old                 |
| `automation.nudgeUnmetDone`     | `false`     | Say what is missing when a turn ends in a running phase whose Done when is not met          |
| `automation.archiveOnShip`      | `false`     | Archive a feature by itself once its Ship is done (see Archiving features)                  |
| `automation.draftPrOnBuild`     | `false`     | Build asks `/implement-spec` for a draft PR into the default branch, on GitHub or GitLab    |
| `deny.hardGates`                | `false`     | Hard gates: the rules below, no Run anyway, and no ready PR or MR before Review (see Gates) |
| `deny.skipGate`                 | `false`     | Refuse a gated phase's skill until the phase before it is done (see Gates)                  |
| `deny.editOnIntegrationBranch`  | `false`     | Refuse `Edit` and `Write` in the main checkout on the integration branch (see Gates)        |
| `deny.overBudget`               | `false`     | Refuse phase skills and new Build agents once over budget (see Gates)                       |

The Local Markdown tracker keeps its files under `.scratch/` by default, the same place `/setup-matt-pocock-skills` puts local issues. It reads the layout Matt's skills write, in place: `.scratch/<feature>/spec.md` and `.scratch/<feature>/issues/NN-*.md`, with `Status:` and `Blocked by:` lines. A feature is its folder name (`csv`) and a ticket is `csv/01`; a bare number in `Blocked by:` names a ticket of the same feature and `other/02` one of another. An issue file in a folder with no `spec.md` is a standalone issue for the Inbox, and a folder with a `map.md` and no `spec.md` is a wayfinder map, not a feature. A spec counts as created when its file last changed, which is how a draft finds it. Setup writes Matt's own Local tracker doc.

The Map readers are tested against fixture sets of what `/wayfinder` writes, under `mods/craftory/tests/fixtures/wayfinder/<range>/<source>/<scenario>/`. The tested `mattpocock-skills` range is 1.3.x, so the sets live in `1.3/`. When the supported range moves to 1.4, add a sibling `1.4/` set and run both side by side until `1.3/` is dropped. Each fixture file's first line says whether it was captured from the real skill or hand-made.

The personal options are plugin options (`/config`, or `pluginConfigs` in settings). Changes made in the pane override them and persist across sessions.

| Option         | Default | Effect                                                                                                                                                                                                 |
| -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rail`         | `true`  | Show the phase rail above the prompt                                                                                                                                                                   |
| `rail_layout`  | `row`   | `row` of phases, or one `summary` chip                                                                                                                                                                 |
| `theme`        | `auto`  | `light` or `dark` colours in the terminal, or `auto` to follow the Claude Code theme, then the terminal, then the system. Desktop and mobile always follow the system appearance                       |
| `ascii_glyphs` | `false` | Draw the rail with plain characters for terminals that draw symbols two cells wide                                                                                                                     |
| `hook_events`  | `true`  | Watch `skill.prompt`. Turn it off if your organization's security guard skips it (see Limits; Craftory offers to after two skipped starts); skill starts then come from Skill calls and typed commands |

The Personal tab also has **Ask what to add before a button runs a command**, on by default. It is set in the pane only. Turn it off and a button that runs a skill skips the "Anything to add for /<command>?" question.

---

## 🔒 Data, programs and permissions

The mod makes no network calls of its own. The `gh` and `claude` commands below reach GitHub and the plugin catalog the way they do when you run them yourself.

**What it reads**

- The events Claude Code raises: the skills that run, typed commands, the Agent, Skill and Bash tool calls, agent spawns and steps (for token use), the session's cost total and the account's rate-limit windows (`$.session.usage()` at session start and `session.measure`), and the end of each turn and of the session. It keeps the skill names, ticket ids, token counts, the last rate-limit reading (each window's kind, use and reset time, in memory only), this session's readings of the cost beside the windows' use (in memory only, for the forecast warning), the models that answered, the model each implementer spawned on and the last reply's text (to find glossary terms), not the conversation.
- The repo files listed below, the files under `.scratch/` of a Local tracker, and `CONTEXT.md` when you import terms from it.
- The `COLORFGBG` environment variable, to guess whether the terminal is light or dark. No other variable and no credential is read.

**What it writes**

Craftory writes only these files, and checks each write against this list:

| Path                                                                                                            | Shared with                          |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `docs/agents/issue-tracker.md`, `triage-labels.md`, `domain.md`                                                 | `/setup-matt-pocock-skills`          |
| The `## Agent skills` block of `CLAUDE.md` or `AGENTS.md`                                                       | `/setup-matt-pocock-skills`          |
| `GLOSSARY.md` (or the glossary file set in Settings)                                                            | `grill-with-docs`, `domain-modeling` |
| `.gitignore` (the `.claude/worktrees/` line)                                                                    | Your repo                            |
| `.craftory/config.json`, `.craftory/features/<spec>.json` (with a feature's own budgets and its saved forecast) | Craftory, committed                  |
| `.craftory/spend/<spec>/<session>.json`                                                                         | Craftory, committed, one per session |
| `.craftory/spend/<spec>/spend.md` (the Retro summary)                                                           | Craftory, committed, written once    |
| `.craftory/state.json` (the last architecture check)                                                            | Craftory, git-ignored, one per repo  |

It never writes under `.git/`, and the glossary file must end in `.md`. It never writes issue files: Matt's skills do. It never touches content outside the sections it owns. A write to a shared file, or to `.craftory/config.json`, fails and reloads if the file changed since Craftory read it. A setting is applied to `config.json` as it is after you confirm any question, so an edit made while the question was open is kept. Personal settings, pre-spec drafts and their spend, Outside features spend, the Spend tab's breakdown and the budgets **Continue** was pressed at are saved with `$.store`, on your machine. Feature records are written as soon as they change. Commit them so teammates see the same rail.

**What it runs**

| When                                | Command                                                                                                                                                                                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session start                       | `claude plugin list --json`, to read the `mattpocock-skills` version, and `git config user.name` and `git config user.email`, to name who ran the session in its spend file                                                                   |
| A Build implementer's turn ends     | Your `worktrees.test` command in the ticket's worktree, when it is set, stopped after `worktrees.testTimeoutSec`                                                                                                                              |
| You press **Install** or **Update** | `claude plugin install mattpocock-skills@claude-plugins-official` (or `update`)                                                                                                                                                               |
| A GitHub tracker refresh            | `gh issue list`, `gh api …/sub_issues`, `gh api …/dependencies/blocked_by`                                                                                                                                                                    |
| A Code host refresh                 | On GitHub, `gh pr view <branch>` and `gh repo view`; on GitLab, `glab mr view <branch>` and `glab repo view`; on CodeCommit, `aws codecommit get-repository`, `list-pull-requests` and `get-pull-request`, at most 20 pull requests a refresh |
| A Build agent starts                | `git branch <integration> HEAD` when the integration branch is missing, `git worktree add -b <branch> <path> <base>`, `cp` for each file in `copy`, then your `setup` command once you approve it                                             |
| Worktrees tab, cleanup, drift scan  | `git worktree list`, `git status`, `git diff`, `git rev-list`, `git rev-parse`, `git log`, `git branch`, `git remote get-url origin`, `git worktree remove`, `git worktree prune`                                                             |
| Every five seconds                  | The system appearance probe that session-activity runs (`defaults`, `gsettings` or `reg`), 1.5 s timeout                                                                                                                                      |

It starts no other program. The `setup` and `test` commands are the ones in `.craftory/config.json`, which your team commits. Craftory asks before it runs a `setup` command you have not approved on this machine. The `test` command runs without asking, since you set it to be run after every implementer.

**What its hooks decide**

- `prompt.submit` drops a gated command, where a band can show **Run anyway**. With `deny.skipGate` or `deny.hardGates` on, it drops a typed gated command on every surface, with the denial, and with `deny.overBudget` on it drops a typed phase command whose phase or feature is Over budget. For a typed or rail `/implement-spec` or `/implement` it adds a line of context naming the integration branch and the worktree folder, and on every surface it raises the Throttled notice and the forecast window warning. A `/implement` from **Retry on …** also gets the retry line, and `/retro` gets the spend summary as context. It answers nothing else.
- `tool.call` on `Agent` gives a Build implementer its name and drops `isolation`, or refuses it when the queue is full, a rate-limit window is Throttled and the throttled limit is reached, the ticket is blocked, the ticket is for a human, or, with `deny.overBudget` on, Build or the feature is Over budget. Other Agent calls pass through.
- `agent.spawn` points a Build implementer at its worktree with `cwd`. It passes on a `model` when the subagent's phase routes one and the call names none, or the escalation model for a ticket pressed **Retry on …**. A fork and a resumed run get no `model`.
- `turn.step` ends an agent's step only after that agent passed its token budget or stopped on a merge conflict. It gives each step of a routed subagent its phase's `effort`, never a `model`, and with `routing.mainThread` on gives each main step while a phase runs that phase's `model` and `effort`. Every step's result is passed through unchanged; Craftory only counts its tokens and cost.
- `session.measure` and `session.end` pass through unchanged. Craftory reads the cost and the rate-limit windows from the first, and writes the session's spend file at the second.
- `tool.call` on `Skill` asks before a gated `code-review`, with `deny.skipGate` or `deny.hardGates` on refuses any gated phase's skill, and with `deny.overBudget` on refuses any phase's skill whose phase or feature is Over budget. `tool.call` on `Edit` and `Write` refuses an edit in the main checkout on the integration branch when `deny.editOnIntegrationBranch` is on. `tool.call` on `Bash` refuses `git worktree remove` and `rm` of a kept worktree, best-effort, and with `deny.hardGates` on refuses a ready PR or MR before Review is done.
- `skill.prompt`, `turn.complete`, the other `tool.call`s and `ui.render` pass their result through unchanged. On Desktop and mobile, `ui.render` on `AssistantMessage` adds glossary links to the drawing only. The stored reply never changes.
- `/craftory` is the only command the mod registers.

---

## ⚠️ Limits

- Craftory reads the tracker and git on a short timer after the session starts and after a turn or an agent ends, so the first draw may show the previous state for about a second. It never holds a turn or the session start for those reads.
- The kept-worktree guard on Bash is best-effort. A command that builds the path with a variable, a glob or a `cd` is not caught.
- VS Code passes no light or dark appearance a mod can read, so Craftory draws there with Claude Code's theme colours unless the `theme` setting names one. The 2.1.325 type declarations still list the band for the terminal, desktop and mobile only, though VS Code draws it.
- On Team and Enterprise plans, or under managed settings, Claude Code's security guard can send `skill.prompt` past every plugin and print a notice such as `its skill.prompt hook was skipped` for each hook this plugin registers, and phases started by a skill are then missed. After two Matt skill starts in one session whose turn ends with no `skill.prompt`, the band offers **Turn off hook events**, which sets `hook_events` to `false` as `/config` would (run `/reload-plugins` to apply; a locked row says where to change it), and **Not now**, which asks again next session. Setting `hook_events` to `false` registers none: Craftory then notes a skill start from the Skill tool call and from a typed `/skill` instead. A typed skill that runs as a fork raises no prompt event and is seen only through the tracker.
- A toast cannot carry a button, so each toast's action sits in the band or the pane.
- The `Q6 of ~14` progress of a grill is not visible to a mod. The phase shows Needs you without a count.
- An agent's TDD step shows only when the agent writes it as `red · test 4 of 5`.
- The token budget counts input, cache-creation and output tokens. It may differ from Claude Code's own per-agent total.
- An agent's dollars are an estimate (`≈`) whenever one cost reading covered steps of several agents: the session's cost is a single total, so Craftory shares it out by tokens. Cost from a compaction, or from a mod's own model call before any step, is not charged to a feature.
- A refused spawn relies on Claude waiting as the reason asks. Claude may try again sooner.
- Budgets and `deny.overBudget` are a check inside Claude Code, not an account spend limit. They refuse new phase skills and new agents, never work already running, and do nothing where Claude Code keeps no cost ledger.
- The budget notice is checked when the status line's spend text changes, so a phase that crosses its budget while the feature's total text stands still is noticed at the next change.
- The rate-limit windows are read at session start and whenever Claude Code reports a new reading, so the Limits row and throttling can lag the account by a step. Craftory never waits for a window to reset.
- Routing applies at spawn only: a running agent keeps its model and effort when the setting changes, and the main session's model changes only at a phase's start and end.
- The forecast needs 2 finished features with a sample, and reads only this repo's spend files. It does not look at a ticket's size or text.
- The window warning needs a session that has moved at least $0.50 and 2 points of a window, and is an estimate from this session alone.
- A command Craftory runs itself (a press, an automation) gets its context (the integration line, the retry line, `/retro`'s summary) in `prompt.submit`, which Claude Code raises for a plugin's `$.command.run` and whose context reaches the turn (checked on Claude Code 2.1.328 with a skill command).
- `spend.md` is written only for the active feature (or one being archived by itself), so an older finished feature gains none until it is active again.
- Copying files into a worktree uses `cp`, which Windows lacks outside WSL.
- Glyphs such as `▲`, `◐` and `–` are one cell wide in Claude Code's layout. A terminal that draws them two cells wide misaligns the rail. Turn on `ascii_glyphs`.
- GitLab and Other trackers show links only, so their Spec, Tickets and Build states come from the skills that ran and from **Mark done**.
- `GLOSSARY-MAP.md` is read-only: Craftory shows its contexts and relationships but never adds, renames or removes a context. Do that with `/domain-modeling`.

---

## 🛠️ Development

From the repository root:

```sh
pnpm nx dev craftory                    # claude --plugin-dir mods/craftory
pnpm nx run-many -t lint typecheck validate test
```

---

## 🤝 Contributing

Contributions are welcome! See the [repository README](../../README.md#development) for setup, branch flow, commit conventions and releases.

---

## 📄 License

[MIT](../../LICENSE) © 2026 Tine Kondo. Not affiliated with or endorsed by Anthropic.
