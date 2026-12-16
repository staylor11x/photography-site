# Agents

NEVER ACCESS FILES OUT OF THE "C:\Dev" directory

## New issue preflight

Before picking up any new issue, agents must load and follow the `start-new-issue` skill at `C:\Dev\agent-tools\skills\start-new-issue\SKILL.md`.

- Run the preflight script before editing files, creating commits, or delegating implementation work.
- Do not start work from a stale base branch, a dirty worktree, an ambiguous or blocked issue, or an existing feature branch.
- Do not commit, push, or create a PR as part of the preflight. GitOps handles git operations after implementation.
- For this repository, the GitHub Project is `staylor11x` project `14` ("Photography Site").
