# AGENTS.md guidance per component

Repository guidance for agents: one AGENTS.md per substantial component plus a root entry point with a roster and lazy-loading rules.

Branch: `issue/agents-guidance` · Source request: L1

## Specs

- S1: "Identify substantial components by their actual responsibilities and boundaries. Create an AGENTS.md at the root of each substantial component; skip trivial directories."
- S2: "MUST keep each component guide LLM-first, concise and actionable. Include its purpose, relevant structure, local conventions, verified development and test commands, and important interfaces or constraints. MUST NOT invent commands or duplicate global guidance."
- S3: "Preserve global instructions in the root AGENTS.md. Add a compact roster with each component guide's path, responsibility, and concrete triggers for reading it, such as affected paths, task types, or cross-component dependencies."
- S4: "Specify lazy loading: read the root AGENTS.md when starting a task. Read a component's AGENTS.md only when the task touches that component or requires understanding its interface. For cross-component work, read only the relevant guides. Never load every guide by default."
- S5: "MUST preserve valid instructions in existing AGENTS.md files. Verify that every roster path exists and that the guides do not contradict one another to consider the task DONE."
- S6: "ya revise el trabajo, pero quiero que los archivos 'AGENTS.md' esten en ingles." — the five AGENTS.md files are written in English. This supersedes L3 and applies to every guide, including the roster and the component guides; repository documents (README.md, docs/*.md, odd/tasks/*.md) stay in Spanish.

## Tasks

- T1 — root AGENTS.md: global instructions, lazy-loading protocol, roster (S3, S4) — commit: eae4482
- T2 — backend/AGENTS.md (S1, S2) — commit: eae4482
- T3 — frontend/AGENTS.md (S1, S2) — commit: eae4482
- T4 — design/AGENTS.md (S1, S2) — commit: eae4482
- T5 — docs/AGENTS.md (S1, S2) — commit: eae4482
- T6 — rewrite the five AGENTS.md guides in English, reopening T1-T5 (S6) — commit: ce9a058

## Log

- L1: "Act as a repository maintenance agent. Inspect this large, multi-component repository and organize its AGENTS.md guidance.

1. Identify substantial components by their actual responsibilities and boundaries. Create an AGENTS.md at the root of each substantial component; skip trivial directories.
2. MUST keep each component guide LLM-first, concise and actionable. Include its purpose, relevant structure, local conventions, verified development and test commands, and important interfaces or constraints. MUST NOT invent commands or duplicate global guidance.
3. Preserve global instructions in the root AGENTS.md. Add a compact roster with each component guide's path, responsibility, and concrete triggers for reading it, such as affected paths, task types, or cross-component dependencies.
4. Specify lazy loading: read the root AGENTS.md when starting a task. Read a component's AGENTS.md only when the task touches that component or requires understanding its interface. For cross-component work, read only the relevant guides. Never load every guide by default.
5. MUST preserve valid instructions in existing AGENTS.md files. Verify that every roster path exists and that the guides do not contradict one another to consider the task DONE,

Make the changes in the repository. Then summarize the files created or modified and how you determined component boundaries."
- L2: Parent component-boundary decision: guides for `backend/`, `frontend/`, `design/`, `docs/`. No guide for `scripts/` (one .bat wrapper), `data/` (runtime data, out of git), `odd/` (workflow tracking, covered by the root), `.github/` (one CI workflow, facts belong to the root), `.agents/` (agent skill tooling).
- L3: Parent language decision: AGENTS.md files are written in Spanish because every existing repository document (README.md, docs/*.md, odd/tasks/*.md) is Spanish; this is the existing project convention. [superseded by L4/S6: guides are now in English]
- L4: "ya revise el trabajo, pero quiero que los archivos 'AGENTS.md' esten en ingles."
