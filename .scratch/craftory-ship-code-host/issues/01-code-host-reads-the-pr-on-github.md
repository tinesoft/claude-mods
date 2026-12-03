# 01: The code host reads the PR on GitHub

Spec: `.scratch/craftory-ship-code-host/spec.md`

**What to build:** Craftory reads the integration branch's pull request from the **Code host**, the host behind the `origin` remote, no longer from the tracker. This ticket brings the Code host module and its GitHub adapter. With a Local tracker and a GitHub remote, Ship follows the PR: ready or merged makes it done, a draft shows "still a draft", and closed keeps it not done. A GitHub tracker behaves exactly as before. An unknown host, no remote, or a missing or logged-out `gh` stays on Mark done, quietly. This is the tracer bullet the other tickets build on.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A Code host module, picked from the `origin` remote URL, answers the integration branch's PR (the existing `PullRequest` shape, or null) and the host's default branch (or null), as a pure plan of reads and a pure parse of their results run by the existing shell executor
- [ ] It recognises GitHub remotes over https and ssh, and gives no host for anything else, including no remote
- [ ] The GitHub adapter reads the PR with the existing `gh pr view` call and parser, moved out of the GitHub tracker along with the guard against a branch that looks like an option, and reads the default branch with `gh repo view --json defaultBranchRef`
- [ ] The tracker snapshot no longer carries a PR. The Flow facts take it from the Code host for every tracker, and Ship's evidence rule is unchanged
- [ ] A failed or missing `gh`, unparseable output or no match give a null PR, with no error shown
- [ ] The Code host is re-read with the tracker, and after a Bash call that runs `gh pr` or `git push`
- [ ] Harness tests (feature world with a GitHub remote and the `gh` stub): Local tracker through no PR, draft, ready, merged and closed; a PR merged in the session offers the retro on a Local tracker; an unknown remote and no remote stay on Mark done; the existing GitHub-tracker tests (retro on PR, archive, evidence) pass unchanged
- [ ] Pure tests: the remote-URL recogniser, and the GitHub PR and default-branch parsers on recorded output
- [ ] **Code host** is in Craftory's glossary. The README's Ship row, and its Archiving and History notes, say the PR is read from the Code host
