# BDIS experiment app

Research instrument for a bachelor's thesis. Each participant is randomly assigned to one of five conditions (C0-C4), plays a multi-round stock-ordering task, and every decision is recorded.

Read `BUILD_BRIEF.md` fully before writing code. `docs/thesis-ch1-4.md` (text of "Thesis_Revised_Chapters_1-4_Draft.docx") is the source of truth for the research design. If the brief and the thesis conflict, follow the thesis and record the conflict in `docs/OPEN_DECISIONS.md`.

## Hard rules
- Ignore everything else in the parent folder: `BDIS/`, `BDIS Prototype.html`, `archive.zip` (M5 data) and the other .docx files. They describe other designs. Never modify anything outside this folder.
- One model function calculates both the recommendation and the analysis benchmark (FR-08). Framing and explanation only display its output. No AI-generated numbers or text at runtime.
- Participants must never receive another condition's content, future demand, a flawed-round flag or, in C0, the benchmark. Check API responses and page source, not only the screen.
- Values marked PROVISIONAL stay marked in the config, the researcher screens and the export until the student confirms them. Research mode stays locked while any remain.
- Never invent participant data, results, approvals or citations. Report a test as passed only after running it.
- Test records never mix with research records.
- Keep it small: no dashboards, public accounts, billing, teams or other business modules.

## Working style
- Work through every phase in the brief without stopping for approval. For an open choice, use the brief's default and log it in `docs/OPEN_DECISIONS.md`.
- Commit locally after each phase. Do not add a remote, push, deploy or publish.
- Stop and ask only if something would delete user data, cost money, or need a password or account.
