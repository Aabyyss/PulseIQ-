# Contributing to PulseIQ

Thanks for taking the time. This is clinical decision-support software, so the bar for a change is
not only "does it run" but "can a reviewer see why it is safe to run". Everything below is the
short version of the rules the repository already enforces.

## Ways to contribute

- **Bug reports.** Use the [issue templates](.github/ISSUE_TEMPLATE); they ask for the version,
  the engine tier and a reproduction. Never attach real patient information.
- **Symptom vocabulary and capture languages.** The dictionary matcher in
  `agents/nlp_symptom_agent.py` is the contract — additions there reach every screen.
- **Clinical rules and sources.** The medication catalogue pins every drug and interaction rule to
  a registered source, and `scripts/verify_sources.py` fails on an uncited claim. A correction
  with a citation is the most valuable kind of pull request this project can receive.
- **Documentation.** If a paragraph sent you to the wrong file, that is a bug in the docs.
- **Not a good fit:** features that make a paid API key or a network connection mandatory, or that
  move patient text off the device by default.

## Ground rules

These keep the architecture intact. They come from [CLAUDE.md](cardio-ai-system/CLAUDE.md) and
[docs/CONVENTIONS.md](cardio-ai-system/docs/CONVENTIONS.md); read those before a large change.

1. **Never require a key or the network.** Every LLM capability keeps a rule-based
   `_local_*` implementation and degrades to it. A new tier follows local → Ollama → Gemini.
2. **Never make the pipeline depend on spaCy.** The dictionary matcher is the contract; spaCy is
   optional garnish (ADR-007).
3. **Routes go through the orchestrator.** Handlers call `run_diagnosis_from_text`; they never
   import clinical agents directly, and risk banding lives only in
   `orchestrator.risk_from_probability`.
4. **Agents never import sibling agents.** The orchestrator, the realtime service and the API
   layer import agents — nothing else.
5. **A contract change updates its document in the same PR.** Endpoints →
   `docs/API_SPEC.md`; dependencies or versions → `docs/TECH_STACK.md`; a reversed decision gets
   an entry in `docs/ADR.md`.
6. **The dataset is built, not copied.** `data/heart.csv` comes from the licensed UCI source via
   `scripts/import_uci_heart.py`; the provenance and attribution travel with it.
7. **Patient data never lands in the repository.** The SQLite database, notes and transcripts stay
   on the machine that made them; free text is de-identified before it is stored.
8. **A new destination is added to `frontend/src/lib/navigation.ts`, nowhere else** — the phone
   bar, the rail and the command palette all read that list.

## Set up

Windows (or double-click `Start-PulseIQ.cmd`):

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\setup.ps1
.\run-backend.ps1     # terminal 1  → 127.0.0.1:8000
.\run-frontend.ps1    # terminal 2  → 127.0.0.1:5173
```

macOS / Linux:

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python -m spacy download en_core_web_sm
uvicorn backend.api_server:app --port 8000          # terminal 1
cd cardio-ai-system/frontend && npm ci && npm run dev   # terminal 2
```

The first launch asks you to create a clinician account; it is a row in a local SQLite file, not a
sign-up. Use synthetic narratives while developing.

## Before you open a pull request

```bash
cd cardio-ai-system
python -m pytest backend -q                    # 601 cases, no network
cd frontend && npm run typecheck && npm run test && npm run lint && npm run build
```

`make test` runs the backend and frontend suites plus the typecheck; `make check` adds lint and the
production build. The two browser jobs need servers running and are optional locally:

```bash
# terminal 1: the API; then, from the repository root
node scripts/ui-audit.cjs          # contrast, layout, opened states, PWA — signed in
node scripts/e2e-save-visit.cjs    # the save-a-visit journey against the built bundle
```

[docs/CI.md](cardio-ai-system/docs/CI.md) reproduces every CI job exactly, including the
`--require-sign-in` and `--base-url` flags the jobs pass. CI runs six proving jobs and a `gate`
that requires all of them; require `Gate` in branch protection.

## Tests

- The suite is deterministic: no network, no real patient data, no reliance on a model server. A
  change that needs one of those belongs behind an opt-in flag.
- New pipeline behaviour needs a **directional** test — an exertional presentation should land in
  the High band, a reassuring one should not — not only a shape check on the response.
- A clinical threshold gets a boundary test at the value that changes the decision (149/150,
  499/500), because a case that only tests 700 passes with a digit typed one row high.
- Published tables, coefficients and band cut-offs are pinned to their source in
  `backend/test_score_sources.py`, with the paper and page named in the module docstring.
- Bug fixes come with the test that fails without the fix. Do not relax an assertion to make a
  change pass; fix the cause.

## Style

Python 3.12 in CI (3.10+ is supported), stdlib-first, one concern per module, type hints on new
public functions, and comments that explain *why*. Frontend: functional components and hooks,
`@/…` imports, the `@/components/ui` primitives before custom controls, Tailwind utilities,
no `any` in new code, and `npm run lint` clean without a warnings allowance. Documentation is
written in the present tense and distinguishes what is verified from what is assumed.

## Commits and pull requests

- Imperative, conventional subject lines ("Fix copilot fallback when Ollama times out").
- One concern per pull request; a rename bundled with a behaviour change is two reviews in one.
- The description should say what was wrong, what changes, and what you ran to check it — a
  screenshot or a log excerpt for anything visual.
- Expect review comments about owner scoping, degradation and documentation, not only about the
  diff. Those are the parts that fail quietly.

## Reporting bugs and security issues

Bugs: [open an issue](https://github.com/Aabyyss/PulseIQ-/issues/new/choose) with the template.
Security or privacy defects: **do not open a public issue** — [SECURITY.md](SECURITY.md) explains
private reporting, and [docs/SECURITY.md](cardio-ai-system/docs/SECURITY.md) states the boundaries
a report is judged against.

Be civil. Technical disagreement is welcome and expected in a clinical project; dismissing a
report because it is inconvenient is not.
