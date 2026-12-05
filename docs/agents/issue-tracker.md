# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `bang1lee/nature-lens`. Use the `gh` CLI for all operations.

## Environment notes

- Target repository: `bang1lee/nature-lens` (`gh repo view --json nameWithOwner`).
- Installed `gh` CLI version on this host: `2.92.0` (2026-04-28). Because `--parent` / `--blocked-by` flags may vary or fail depending on CLI/API support, prefer the explicit `gh api` REST calls below after creating child issues in a two-pass workflow (create issues first to obtain numeric database `.id`, then link edges).

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: Obtain child database id (`CHILD_DB_ID=$(gh api repos/bang1lee/nature-lens/issues/<child> --jq .id)`), then run `gh api --method POST repos/bang1lee/nature-lens/issues/<parent>/sub_issues -F sub_issue_id="$CHILD_DB_ID"`. Also include `Part of #<parent>` at the top of the child body as a readable fallback.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Obtain blocker's numeric **database id** (`BLOCKER_DB_ID=$(gh api repos/bang1lee/nature-lens/issues/<blocker> --jq .id)` — _not_ the `#number` or `node_id`), then link with `gh api --method POST repos/bang1lee/nature-lens/issues/<child>/dependencies/blocked_by -F issue_id="$BLOCKER_DB_ID"`. Always also keep a `Blocked by: #<n>` (or `None (can start immediately)`) line near the top of the child body as fallback. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/bang1lee/nature-lens/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; `0` means startable). `gh issue view <n> --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: post the explanation/evidence with `gh issue comment <number> --body "..."`, then `gh issue close <number>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits 0.

Infer the repo from `git remote -v`; `gh` does this automatically when run inside `.research/mvp-integration` or `.research/app-baseline`.

File issues only into `bang1lee/nature-lens`. Before the first `gh issue create` of a session, verify `gh repo view --json nameWithOwner`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(External PRs are not treated as triage requests by default; flip to `yes` if external contributors submit PRs directly.)_

## When a skill says "publish to the issue tracker"

Create a GitHub issue in `bang1lee/nature-lens`.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`).
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list open child issues, drop any with an open blocker or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
