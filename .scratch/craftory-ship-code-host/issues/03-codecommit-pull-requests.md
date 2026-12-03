# 03: CodeCommit pull requests and their hard gate

Spec: `.scratch/craftory-ship-code-host/spec.md`

**What to build:** With an AWS CodeCommit remote, Ship follows the integration branch's pull request. CodeCommit has no drafts, so an open PR makes Ship done and a merged one counts as shipped. With hard gates on, opening a CodeCommit PR before Review is done is refused, as `gh pr create` and `glab mr create` already are.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The Code host recognises `codecommit::<region>://<repo>` (with or without a profile) and `git-codecommit.<region>.amazonaws.com/v1/repos/<repo>` over https and ssh, taking the region and the repository name from the URL
- [ ] The CodeCommit adapter lists the repository's `OPEN` pull requests, then gets each until one targets the integration branch as its source; with none open it does the same over `CLOSED`, where `mergeMetadata.isMerged` tells merged from closed. It passes `--region`, never reports a draft, and caps how many PRs one refresh inspects. The default branch comes from `aws codecommit get-repository`
- [ ] A failed or missing `aws`, or no match within the cap, gives a null PR, with no error shown
- [ ] The Code host is re-read after a Bash call that runs `aws codecommit`
- [ ] The deny rules' review-outflow matcher recognises `aws codecommit create-pull-request` and refuses it before Review is done, naming it in the refusal
- [ ] The test harness gains an `aws` stub in the shape of the `gh` one
- [ ] Harness tests: a Local tracker on a CodeCommit remote, through no PR, open, merged and closed; a merged PR offers the retro; hard gates refuse `aws codecommit create-pull-request` before Review and let it through after
- [ ] Pure tests: each CodeCommit remote form, and the list-then-get parse on recorded output, including the cap and no match
