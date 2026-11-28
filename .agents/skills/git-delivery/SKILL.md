---
name: git-delivery
description: Apply OrangeFamily Git delivery rules for selective staging, scoped commits, authorized pushes and protected main integration.
---

# Git delivery

Delegate generic preflight, commit identity/signature, delivery and closeout to the installed global `git-lifecycle` skill. This file supplies OrangeFamily's branch and production adapter: `main` is production, and effective permission is the intersection of the lifecycle profile, Task Contract operations and project gates.

For feature work, use a task branch and PR targeting `main`; `main` remains production. Use the global skill for generic staging, commit, push and closeout steps. Never reset, clean, force-push, or push `main` through a normal task.

The documented main integration path requires Task Contract authorization for
`git.push_main`, an integration lifecycle profile, approved review, passing
mandatory checks, ahead>0/behind=0, and fast-forward viability. Keep reset,
`clean -fd`, unrequested rebase, force push, and unauthorized amend
prohibited.

Current limitation: `.codex/hooks.json` invokes `guard-dangerous-git.mjs`, whose
pattern rejects every `git push ... main` command without reading the Task
Contract. Do not bypass that guard; authorized main integration remains
blocked until the hook policy is separately reviewed and changed.
