# Craftory Ship reads the code host

Status: ready-for-agent

Source: an ask-matt thread on what the Ship phase should run when the tracker is a Local one but the repo is on GitHub (or GitLab, or CodeCommit). It builds on the Ship evidence and the tracker adapters in Craftory. The commit `fix(craftory): show no command on a Flow row whose phase has none` already stopped the Flow tab showing `/pr` on Ship's row.

## Problem Statement

My issue tracker is Local (`.scratch/`), but my repo lives on GitHub. My PRs target `develop` there. When a Feature reaches Ship, Craftory can never see it shipped:

- Craftory reads the pull request only through the tracker. The Local tracker never reports one, and neither does the GitLab tracker. Even when I open the PR myself and it's ready for review or merged, Ship stays on "no pull request yet", and I have to press Mark done.
- `/implement-spec` opens a draft PR only "if the issue tracker closes work through PRs, or the user asks for one". A Local tracker closes tickets with `Status: done`, so no draft PR is opened, and there is nothing for `/implement-spec` to mark ready at its close-out.
- Once Review is done, Ship's card has nothing to press: no command, and only Mark done.
- Everything that hangs on Ship being done falls back to manual marking: the retro offer on a merged PR, archiving, the Forecast's history, and the Spend summary.

The same is true for a team on GitLab or AWS CodeCommit, whatever their tracker.

## Solution

Craftory reads the integration branch's pull request from the repo's **Code host**, the host behind the `origin` remote, not from the issue tracker. GitHub, GitLab and CodeCommit are recognised. Any other host, or no remote, keeps today's behaviour: Ship is marked done by hand.

- With a Local tracker on a known Code host, a ready-for-review or merged PR from the integration branch makes Ship done, exactly as it does today for a GitHub tracker.
- A new setting, **Ask for a draft PR on Build** (off by default), makes Build's `/implement-spec` ask for a draft PR into the host's default branch. Matt's skill then opens it and marks it ready at its close-out, so Ship completes without a press.
- When Review is done, the host is known and no PR exists, Ship's card offers **Open the PR**. It asks the agent, through Matt's `pr` skill, to open a PR ready for review from the integration branch into the host's default branch. The agent picks the CLI, so what Craftory asks for names no host.
- With hard gates on, opening a CodeCommit pull request before Review is done is refused, as `gh pr create` and `glab mr create` already are.

## User Stories

1. As a developer with a Local tracker and a GitHub repo, I want Ship to turn done when the integration branch's PR is ready for review, so that I don't have to mark it done by hand.
2. As a developer with a Local tracker and a GitHub repo, I want Ship to show "still a draft" while the PR is a draft, so that the rail tells me what's left.
3. As a developer with a Local tracker and a GitHub repo, I want a merged PR to count as shipped, so that the History and the Forecast see the Feature as finished.
4. As a developer with a Local tracker and a GitHub repo, I want a closed, unmerged PR to keep Ship not done and say so, so that a dropped PR isn't counted as shipped.
5. As a developer with a GitHub tracker, I want Ship to behave exactly as it does today, so that moving the PR read to the Code host changes nothing I can see.
6. As a developer with a GitLab tracker, I want Craftory to see my merge request, so that Ship can turn done there too.
7. As a developer with a Local tracker and a GitLab repo, I want a merge request that isn't a draft to make Ship done, so that GitLab works the same as GitHub.
8. As a developer on GitLab, I want a draft merge request to read as a draft, so that Ship waits for it to be marked ready.
9. As a developer on AWS CodeCommit, I want an open pull request from the integration branch to make Ship done, so that CodeCommit, which has no drafts, ships when the PR exists.
10. As a developer on AWS CodeCommit, I want a merged pull request to count as merged, so that the retro offer and the History work there.
11. As a developer on AWS CodeCommit, I want the remote recognised in each of its forms (`codecommit::` helper URLs, https and ssh), so that it works however I cloned.
12. As a developer whose remote is on a host Craftory doesn't know, I want Ship to stay on Mark done, so that nothing pretends to know my PR.
13. As a developer with no remote at all, I want Ship to stay on Mark done, so that a local-only repo keeps working.
14. As a developer whose host CLI is missing or not logged in, I want Ship to fall back to Mark done, not show an error state, so that a missing `gh`, `glab` or `aws` doesn't break the rail.
15. As a developer, I want the PR target to be the host's default branch, so that a repo whose PRs go to `develop` gets them there, not to `main`.
16. As a developer, I want a setting that makes Build ask `/implement-spec` for a draft PR, so that Matt's skill opens the PR and marks it ready at its close-out.
17. As a developer, I want that setting off by default, so that nothing pushes a PR I didn't ask for.
18. As a developer with that setting on and a known host, I want the Build card's command to carry the draft-PR request with the spec, so that I can see what will be asked before I press it.
19. As a developer whose tracker already closes work through PRs, I want the setting to add nothing to Build's command, so that `/implement-spec` isn't told twice.
20. As a developer on CodeCommit, I want the setting to add nothing to Build's command, so that the agent isn't asked for a draft the host can't make.
21. As a developer whose Review is done with no PR yet, I want Ship's card to offer **Open the PR**, so that the phase has something to press.
22. As a developer pressing **Open the PR**, I want the agent to open a PR ready for review from the integration branch into the default branch, with the body written by Matt's `pr` skill, so that the PR carries evidence and a merge-danger call.
23. As a developer pressing **Open the PR**, I want to be able to add context first, as the existing **Rewrite the body with /pr** does, so that I can tell the agent what to stress.
24. As a developer with an unknown host, I want **Open the PR** not to appear, so that I'm not offered something Craftory can't confirm.
25. As a developer with a PR already open, I want **Rewrite the body with /pr** to stay as Ship's secondary button, so that I can still improve the body.
26. As a developer seeing the Flow tab, I want Ship's row to carry the same **Open the PR** button as the card, so that both places agree.
27. As a developer with hard gates on, I want `aws codecommit create-pull-request` refused until Review is done, so that CodeCommit gets the same guardrail as GitHub and GitLab.
28. As a developer, I want Craftory to re-read the PR after a Bash call that runs `gh pr`, `glab mr`, `aws codecommit` or `git push`, so that the rail updates in the turn I opened or merged the PR.
29. As a developer with the retro offer on, I want a PR merged on any known host to offer a retro, so that the automation isn't GitHub-only.
30. As a developer with automatic archiving on, I want a Feature archived once its PR is seen merged on any known host, so that shipped work leaves the rail.
31. As a developer reading the README, I want the Ship row and the settings table to say the PR is read from the Code host, so that I know why Ship turns done.
32. As a developer reading the glossary, I want **Code host** defined, so that the term means one thing across the docs and the UI.

## Implementation Decisions

- **Code host is a new deep module, separate from the tracker.** It is picked from the `origin` remote URL and answers two questions for the active Feature: the integration branch's pull request (the existing `PullRequest` shape: ref, url, branch, base, isDraft, state, or null) and the host's default branch (or null). It follows the tracker's pattern: a pure plan of reads (commands to run) and a pure parse of their results, run by the existing shell executor. The rest of Craftory sees only the answer, never which host gave it.
- **Recognising the host.** GitHub: `github.com`, https or ssh. GitLab: `gitlab.com`, or a self-managed host whose name contains `gitlab`. CodeCommit: `codecommit::<region>://<repo>` (with or without a profile), and `git-codecommit.<region>.amazonaws.com/v1/repos/<repo>` over https or ssh. Anything else is no host.
- **GitHub adapter.** Reads the PR with the existing `gh pr view <branch>` call and its parser, moved out of the GitHub tracker. Reads the default branch with `gh repo view --json defaultBranchRef`. The guard that never hands `gh` a branch that git would read as an option moves with it.
- **GitLab adapter.** Reads the merge request with `glab mr view <branch> -F json`. `draft` (or `work_in_progress`) maps to `isDraft`, and `opened`/`merged`/`closed`/`locked` map to `open`/`merged`/`closed`/`closed`. The ref is the MR's `!iid`. Reads the default branch from `glab repo view -F json`.
- **CodeCommit adapter.** Reads two steps deep: `aws codecommit list-pull-requests --repository-name <repo> --pull-request-status OPEN`, then `get-pull-request` on each id until one has a target whose `sourceReference` is the integration branch. When no open one matches, it does the same over `CLOSED`, where `mergeMetadata.isMerged` tells merged from closed. `isDraft` is always false. The region comes from the remote URL and is passed with `--region`. Reads the default branch with `aws codecommit get-repository`. A cap on how many PRs it inspects keeps one refresh bounded.
- **Failure is quiet.** A missing CLI, a non-zero exit, unparseable output or no match all give a null PR. A null PR leaves Ship where it is today (not done, Mark done available). The Code host never shows an error of its own.
- **Evidence takes the PR from the Code host for every tracker.** The Flow facts' `pr` comes from the Code host's answer, no longer from the tracker snapshot. The GitHub tracker stops reading the PR, and the tracker snapshot's `pr` field goes away. Ship's evidence rule is unchanged: no PR → not done; closed → not done; open draft → "still a draft"; otherwise done. Everything downstream (the retro offer on a merged PR, recording when a Feature shipped, auto-archive, Forecast history, the Spend summary) keeps reading the same `pr` and so works on every known host.
- **Refresh.** The Code host is re-read when the tracker is, and after a Bash call that runs `gh pr`, `glab mr`, `aws codecommit` or `git push`.
- **New setting `automation.draftPrOnBuild`**, default `false`, in Settings › Automation as "Ask for a draft PR on Build". When it is on, the host is known and supports drafts (GitHub, GitLab), and the tracker doesn't already close work through PRs (a Local or Other tracker), Build's command arguments get a short request after the spec reference: open a draft PR into the default branch. The wording names no CLI. With the default branch unknown, it asks without naming a base.
- **Ship's primary button.** When Review is done, the Code host is known and the PR is null, Ship's card and its Flow row get a primary **Open the PR**. Pressing it asks for optional context, as **Rewrite the body with /pr** does, then runs Matt's `pr` skill. The arguments ask for a PR ready for review from the integration branch into the default branch, plus the context. It is a new action beside the existing `write-pr` action, sharing its request path. With the host unknown, Ship keeps only Mark done. Ship stays a phase with no command.
- **Hard gates.** The deny rules' review-outflow matcher also recognises `aws codecommit create-pull-request`. CodeCommit has no drafts, so it is always refused before Review is done when hard gates or the outflow rule are on, and the refusal names it the way it names `gh pr create`.
- **Glossary.** **Code host** is added to Craftory's glossary: the service behind the `origin` remote that holds the integration branch's pull request (GitHub, GitLab or CodeCommit), distinct from the issue tracker.

## Testing Decisions

- A good test checks what a user sees or what Craftory sends out: Ship's state and text on the rail and the Flow tab, the buttons offered and the skill and arguments a press runs, the Build command's arguments, whether a Bash call is refused. It never checks which adapter was picked or what an internal field holds.
- **Main seam: the whole mod through the test harness's feature world.** The harness already stubs `git remote get-url origin` and `gh`. It gains stubs for `glab` and `aws` in the same shape. Scenarios: Local tracker × GitHub, GitLab, CodeCommit and unknown remotes, through no PR, draft, ready, merged and closed; GitHub tracker unchanged; GitLab tracker now seeing its MR; `draftPrOnBuild` on and off on each host; **Open the PR** shown, hidden and pressed; a PR merged in the session refreshing Ship and offering the retro. Prior art: the retro-on-PR, archive, evidence and pane-tabs tests.
- **Second seam: each adapter's pure parse**, from recorded CLI output to a `PullRequest` (or null) and a default branch, plus the remote-URL recogniser. This covers the many output shapes (each state, drafts, GitLab's `locked`, CodeCommit's list-then-get and its several remote forms, garbage and empty output) without a world per shape. Prior art: the GitHub tracker and GitHub map parse tests.
- **Deny rules** keep their existing tests and gain the CodeCommit command. Prior art: the deny-rules and hard-gates tests.
- Every test runs on the pinned Claude Code version through the existing `test` target. No test talks to a real host.

## Out of Scope

- Hosts other than GitHub, GitLab and CodeCommit (Bitbucket, Azure DevOps, Gitea), which stay on Mark done.
- Merging the PR, or watching CI and review comments. Merging stays with the user.
- Changing Matt's skills. Craftory only passes arguments to `/implement-spec` and `pr`.
- A setting to pick the PR's base branch. It is always the host's default branch.
- Reading PRs from a remote other than `origin`, or forks.
- The GitLab tracker reading issues differently. Only the merge request read is new for it.

## Further Notes

- What the agent is asked to do stays host-agnostic, as Matt's skills are: they say "open a draft PR" and leave the CLI to the agent. Only Craftory's own reading of the PR needs to know the host.
- `/implement-spec`'s "or the user asks for one" clause is what the new setting relies on. If a later `mattpocock-skills` version changes when it opens a draft PR, the setting's wording should follow.
- CodeCommit has no draft pull requests, so on CodeCommit the setting does nothing and **Open the PR** is how the PR gets opened.
