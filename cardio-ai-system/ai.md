# ai.md — rules for any AI coding agent in this repo

(Mirror of CLAUDE.md and .cursorrules — keep all three in sync.)

## What this project is

PulseIQ: local-first cardiac screening + consultation workspace.
FastAPI backend on :8000, React 18 + Vite + TypeScript frontend on :5173.
Per-clinician accounts with a local SQLite store (backend/data/pulseiq.db).
No API keys required; the doctor may optionally plug in Ollama, Google Gemini
or an OpenAI-compatible cloud API (Settings → AI engine or env vars).
20 rule-grounded clinical modules under agents/ (plus a sklearn compatibility
helper). Model artifact under models/.

## Rules you must not break

1. Zero-key guarantee: every LLM-powered feature must degrade to the
   built-in rule engine (backend/ai_assistant.py `_local_*` functions).
   New LLM features implement the same tiered pattern
   (local → Ollama → Gemini / OpenAI-compatible when configured).
2. spaCy is optional. Symptom extraction is a curated dictionary
   (agents/nlp_symptom_agent.py). Never gate pipeline behaviour on spaCy.
3. Pipeline entry is orchestrator.run_diagnosis_from_text only. Routes in
   api_server.py never import agents directly. Risk banding thresholds
   (>0.75 High / >0.45 Medium) exist only in orchestrator.risk_from_probability.
4. No agent imports another agent.
5. heart.csv is built from the UCI Cleveland original (CC BY 4.0) by
   scripts/import_uci_heart.py; attribution ships in data/ATTRIBUTION.md.
   train_model.py asserts label polarity and de-duplicates before splitting.
   Never remove those assertions. Feature values must stay in the UCI codebook
   (cp 1-4, thal 3/6/7, slope 1-3), or the model sees values it never learned.
6. Patient data is stored only in the local, owner-scoped SQLite store
   (backend/data/pulseiq.db, gitignored) and the separate learned-vocabulary
   store. Never commit either file or write patient data anywhere else.
7. Domain errors: HTTP 200 + {"error": "..."} per docs/API_SPEC.md.
8. Doc sync: route/payload changes → docs/API_SPEC.md; dependency changes →
   docs/TECH_STACK.md; decision reversals → docs/ADR.md (new ADR at bottom).

## Verification checklist

- Backend tests: `.venv/Scripts/python -m pytest backend -q`
- Frontend: `cd frontend && npm run typecheck && npm run build`
- Optional UI sweep: `cd frontend && npm run ui-audit`
- If this machine blocks sklearn/spacy .pyd files (Windows Application
  Control), a venv-local shim (.venv/Lib/site-packages/sitecustomize.py)
  already stubs the blocked module so the model loads; recreate it if the
  venv is rebuilt — see docs/COMPATIBILITY.md. CI is green.

## Style summary

Python: stdlib-first, minimal deps. TypeScript/React: functional components,
hooks, `@/` alias, existing shadcn ui kit, Tailwind, lucide-react icons.
