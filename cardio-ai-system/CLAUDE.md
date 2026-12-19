# CLAUDE.md — AI workspace rules for PulseIQ

Read this before editing anything. These rules keep AI-generated changes
consistent with the architecture documented in `docs/`.

## Project in one line

Local-first clinical screening workspace: FastAPI backend (port 8000) +
React 18/Vite frontend (port 5173). Per-clinician accounts and local SQLite
storage (backend/data/pulseiq.db). No API keys required; optional AI providers
are Ollama, Google Gemini or an OpenAI-compatible cloud API (Settings → AI
engine or env vars). 20 rule-grounded agent modules + a sklearn helper.

## Non-negotiables

1. **Never require an API key or network.** Every LLM feature must keep its
   `_local_*` fallback in `backend/ai_assistant.py`. New LLM features follow
   the same tiered pattern (local → Ollama → Gemini / OpenAI-compatible when
   configured).
2. **Never make the pipeline depend on spaCy.** The dictionary matcher in
   `agents/nlp_symptom_agent.py` is the contract (ADR-007). spaCy is optional
   garnish — some machines block its native wheels.
3. **Routes go through the orchestrator.** `api_server.py` handlers call
   `orchestrator.run_diagnosis_from_text`; they never import clinical agents
   directly. Risk banding lives only in `orchestrator.risk_from_probability`
   (>0.75 High / >0.45 Medium / else Low).
4. **Agents never import sibling agents.** Only the orchestrator, realtime
   service, and API layer import agent modules.
5. **Contract changes update docs in the same PR.** New/changed endpoints →
   `docs/API_SPEC.md`. New dependency/version → `docs/TECH_STACK.md`.
   Behaviour change → relevant `docs/*.md` + `docs/ADR.md` entry if it
   reverses a decision.
6. **The dataset is built, not copied.** `data/heart.csv` comes from
   `scripts/import_uci_heart.py` (UCI Cleveland, CC BY 4.0, checksum-pinned),
   with attribution in `data/ATTRIBUTION.md`. Never hand-edit either file.
   `train_model.py` asserts label polarity from feature means and de-duplicates
   before splitting — never drop those assertions. Categorical values must stay
   in the UCI codebook (`cp` 1–4, `thal` 3/6/7, `slope` 1–3);
   `test_feature_encoding.py` enforces it for everything the symptom mapper
   emits.
7. **Privacy:** no patient identifiers in new persistence. Saved visits,
   screenings and notes stay in the owner-scoped SQLite store
   (`backend/data/pulseiq.db`, gitignored); the browser keeps only the session
   token and cached profile. New storage surfaces need a new ADR.

## Where things live

```
backend/api_server.py        routes + CORS + WS loop        (edit routes here)
backend/orchestrator.py      5-stage pipeline               (pipeline changes here)
backend/ai_assistant.py      3-tier LLM + local fallbacks   (LLM features here)
backend/realtime_service.py  per-line WS fusion             (copilot behaviour here)
backend/encounter_context.py shared medication context      (both review paths)
backend/risk_score_context.py shared score inputs           (HEART/GRACE/VASc/ASCVD-PCE, both layers)
backend/fhir_export.py       FHIR R4 bundle builder        (EHR-shaped export)
agents/*.py                  20 rule-grounded modules       (one concern per file)
models/                      heart_model.pkl + metadata     (never hand-edit)
data/heart.csv               training data                  (training only)
frontend/src/pages/          route screens
frontend/src/components/     app shell, body map, 3D heart, ui/ kit
docs/                        ARCHITECTURE · DATA_FLOW · API_SPEC · ADR · DESIGN ·
                             FEATURES · VERIFICATION · MEDICATIONS · CI ·
                             TECH_STACK · COMPATIBILITY · CONVENTIONS · SECURITY
frontend/src/lib/navigation.ts  the one destination list (bar, rail, palette)
```

## Commands

```bash
# from cardio-ai-system/
.venv/Scripts/python -m uvicorn backend.api_server:app --port 8000   # backend (Windows)
.venv/Scripts/python -m pytest backend -q                            # backend tests
cd frontend && npm run dev        # :5173
cd frontend && npm run typecheck  # tsc --noEmit
cd frontend && npm run build      # tsc -b && vite build
cd frontend && npm run ui-audit   # contrast/layout/states/PWA sweep (signed in)
cd frontend && npm run e2e        # full journey against real servers
cd .. && python scripts/verify_sources.py --network   # citations resolve
make test / make run-backend ...  # Makefile shortcuts (WSL/Git-Bash+make)
```

## Code style

- Python: stdlib + project patterns; no new heavyweight deps without an ADR.
  Type hints welcome, not enforced. Tests are plain pytest-style scripts in
  `backend/test_*.py` runnable both via pytest and directly.
- TS/React: functional components + hooks, `@/` path alias, existing
  shadcn/Radix components from `components/ui`, Tailwind classes (no inline
  style objects for layout), lucide-react icons.
- Errors: domain failures return `200 {"error": "…"}` (see API_SPEC
  conventions) — match that, don't introduce HTTP error codes ad hoc.

## Known device quirk (this laptop)

Windows Application Control blocks `sklearn.svm._liblinear` and spacy
`levenshtein` (content-based). A venv-local shim
(`.venv/Lib/site-packages/sitecustomize.py`) stubs the blocked module so the
model loads and the API serves; spacy degrades to the dictionary matcher.
Recreate the shim if the venv is rebuilt. Do not "fix" by removing
sklearn/shap — see `docs/COMPATIBILITY.md` §Device constraints.
