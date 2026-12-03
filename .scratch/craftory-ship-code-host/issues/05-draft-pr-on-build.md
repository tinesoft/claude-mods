# 05: Ask for a draft PR on Build

Spec: `.scratch/craftory-ship-code-host/spec.md`

**What to build:** A new setting, **Ask for a draft PR on Build** (`automation.draftPrOnBuild`, off by default). When it is on, and the Code host is known and supports drafts (GitHub, GitLab), and the tracker doesn't already close work through PRs (Local or Other), Build's `/implement-spec` command carries a short request after the spec reference: open a draft PR into the host's default branch. Matt's skill then opens it and marks it ready at its close-out, so Ship turns done without a press.

**Blocked by:** 01

**Status:** done

- [x] `automation.draftPrOnBuild` exists, defaults to `false`, and is shown in Settings › Automation
- [x] With it on and the conditions met, Build's command arguments are the spec reference followed by the draft-PR request; the request names no CLI, and names no base when the default branch is unknown
- [x] With it off, on an unknown host, on CodeCommit, or with a GitHub or GitLab tracker, Build's arguments are unchanged
- [x] Harness tests on a Local tracker with a GitHub remote: the Build card's command with the setting on and off; with a GitHub tracker the setting adds nothing; with an unknown remote it adds nothing
- [x] The README's settings table lists it
