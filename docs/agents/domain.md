# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root (`Single-context` layout)
- **`docs/adr/`**: read ADRs that touch the area you're about to work in
- **`CODING_STANDARDS.md`** at the repo root (especially before `/code-review` or implementation)
- **`docs/agents/orchestration.md`** for multi-agent worktree & verification execution rules

If any optional doc doesn't exist yet in a subfolder, **proceed silently**. `/domain-modeling` updates `GLOSSARY.md` and `docs/adr/` lazily as domain terms or hard-to-reverse decisions crystallize.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── CODING_STANDARDS.md
├── docs/
│   ├── adr/
│   │   └── 0001-local-first-drafts-and-anonymous-guest-identification.md
│   └── agents/
│       ├── issue-tracker.md
│       ├── triage-labels.md
│       ├── domain.md
│       └── orchestration.md
└── src/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a spec, a refactor proposal, a hypothesis, a test name), use the canonical term defined in `GLOSSARY.md`. Do not drift to synonyms listed under `_Avoid_`.

## Flag ADR conflicts

If a change contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0001 (...), worth reopening because..._
