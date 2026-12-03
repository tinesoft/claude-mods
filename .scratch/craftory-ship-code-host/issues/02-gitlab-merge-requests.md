# 02: GitLab merge requests

Spec: `.scratch/craftory-ship-code-host/spec.md`

**What to build:** With a GitLab remote, Ship follows the integration branch's merge request, whatever the tracker: Local, GitLab or Other. A draft MR shows "still a draft", a ready or merged one makes Ship done, and a closed or locked one keeps it not done. A GitLab tracker, which never saw its MR before, now does.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The Code host recognises `gitlab.com` and self-managed hosts whose name contains `gitlab`, over https and ssh
- [ ] The GitLab adapter reads the MR with `glab mr view <branch> -F json`: `draft` (or `work_in_progress`) maps to a draft; `opened`/`merged`/`closed`/`locked` map to open/merged/closed/closed; the ref is the MR's `!iid`. The default branch comes from `glab repo view -F json`
- [ ] A failed or missing `glab` gives a null MR, with no error shown
- [ ] The Code host is re-read after a Bash call that runs `glab mr`
- [ ] The test harness gains a `glab` stub in the shape of the `gh` one
- [ ] Harness tests: Local and GitLab trackers on a GitLab remote, through no MR, draft, ready, merged and closed; a merged MR offers the retro
- [ ] Pure tests: GitLab remote URLs, and the MR and default-branch parsers on recorded output, including `locked` and `work_in_progress`
