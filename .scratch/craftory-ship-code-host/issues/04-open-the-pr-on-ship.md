# 04: Open the PR on Ship

Spec: `.scratch/craftory-ship-code-host/spec.md`

**What to build:** Once Review is done, on a known Code host with no PR yet, Ship's card and its Flow row offer **Open the PR**. Pressing it asks for optional context, then runs Matt's `pr` skill, asking for a PR ready for review from the integration branch into the host's default branch. The wording names no CLI, so the agent picks the right one. With an unknown host, Ship keeps only Mark done. Once a PR exists, **Rewrite the body with /pr** stays as the secondary button. Ship stays a phase with no command.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] A new action beside the existing `write-pr` one, sharing its request path: ask for context, then run `pr` with arguments naming the integration branch and the default branch (no base named when the default branch is unknown), plus the context
- [ ] Ship's card has the **Open the PR** primary only when Review is done, the Code host is known and the PR is null
- [ ] Ship's Flow row carries the same button as the card
- [ ] Harness tests on a GitHub remote: the button is absent before Review is done, absent with an unknown or no remote, absent once a PR exists (where the rewrite button shows), present otherwise; pressing it runs `mattpocock-skills:pr` with the expected arguments; dismissing the context prompt runs nothing
- [ ] The README's Ship row mentions **Open the PR**
