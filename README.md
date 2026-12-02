<div align="center">

<img src="cardio-ai-system/docs/screenshots/01-overview.png" alt="PulseIQ overview screen" width="100%">

# 🫀 PulseIQ

### Cardiac screening that explains itself.

**An explainable, privacy-first AI clinical workspace for structured cardiac screening and
consultation support.**

PulseIQ turns a patient's own words into structured clinical concepts, an interpretable screening
estimate and a consultation report a clinician can act on — with every step of the reasoning on
screen. It runs on the clinician's own machine: no cloud account, no API key, and no patient
narrative leaving the device. The account the first launch asks for is a row in a SQLite file.

[![Test suite](https://github.com/Aabyyss/PulseIQ-/actions/workflows/tests.yml/badge.svg)](https://github.com/Aabyyss/PulseIQ-/actions/workflows/tests.yml)
[![Publish project page](https://github.com/Aabyyss/PulseIQ-/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Aabyyss/PulseIQ-/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-35d1ba?style=flat-square)](LICENSE)
![Local first](https://img.shields.io/badge/Local--first-no%20cloud%20account-35d1ba?style=flat-square)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.116%2B-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[**🌐 Live project page**](https://aabyyss.github.io/PulseIQ-/) · [**▶ Walkthrough**](cardio-ai-system/docs/demo/pulseiq-walkthrough.mp4) · [**📸 Screenshots**](cardio-ai-system/docs/screenshots) · [**📐 Architecture**](cardio-ai-system/docs/ARCHITECTURE.md) · [**📊 Model evaluation**](cardio-ai-system/docs/MODEL_EVALUATION.md) · [**🤝 Contributing**](CONTRIBUTING.md)

</div>

---

## Why PulseIQ

Healthcare software should not simply produce an AI-generated answer. It should make its
reasoning understandable, keep sensitive information on the machine it was typed into, and
support clinical judgement rather than imitate it. Three principles follow from that, and most
decisions in this repository are downstream of them:

- **Explainability.** There is no bare score anywhere. Every screening shows the concepts that
  were detected, the 13 model inputs they became, the per-feature attribution behind the number,
  and the questions and tests a clinician would reach for next.
- **Privacy.** Core functionality runs on the device: a built-in clinical language engine does all
  of the language work offline, and history is a local SQLite file rather than a service. Most
  medical-AI demos quietly depend on a paid LLM key — this one needs nothing, and an optional
  local model ([Ollama](https://ollama.com)) is an upgrade, never a prerequisite.
- **Modularity.** 20 rule-grounded clinical agents, each an isolated module imported only by the
  orchestrator, sit around one domain-focused model with a published card — so any component can
  be tested, replaced, or argued with on its own.

## ✨ Core features

| | Feature | What it does |
|---|---|---|
| 🩺 | **Symptom screening** | Free-text narrative → clinical concepts → 13 model inputs → an explained probability, with every step visible |
| 🎙️ | **Live copilot** | Realtime speech-to-text with speaker attribution, suggested questions, recommended investigations and red-flag escalation — plus hands-free voice commands ("save visit") and a live mic level meter |
| 🧍 | **Body pain mapping** | Described pain plots onto a front/back diagram as the encounter runs |
| 📄 | **Consultation reports** | Structured visit capture → one-click PDF export of summary, advice, plan and red flags |
| 🌍 | **Multilingual capture** | 9 capture languages — English, Urdu (script + Roman), Hindi, Arabic, Korean, French, Spanish, German, Mandarin — normalised to English for analysis |
| 🖼️ | **Report reading** | Lab reports and scans parsed for key findings (needs a vision model) |
| 🕘 | **History & review** | Screenings, notes and consultations kept in the local database (newest 200), with band distribution and mean probability |
| 📱 | **App shell on every device** | Five destinations plus More on a phone, a labelled rail from 1024px, one list behind both — with safe-area insets, 320–2560px audited, and both palettes |
| ⌨️ | **Command palette** | Ctrl/⌘ K jumps to any workspace screen, ranked for the words clinicians actually type ("drugs", "records", "privacy") |
| 📲 | **Installable, offline shell** | A manifest (with long-press shortcuts) and service worker cache the shell and its hashed bundle; `/api` and `/ws` are never cached, and an offline bar says what is still possible |
| 🖨️ | **Print-ready handouts** | Patient timeline and visit records print on white paper without the app chrome — the stylesheet hides what is marked, not every header and button |
| 🤖 | **20 clinical agents** | Guidelines, uncertainty, causality, fairness, robustness, explainability — each an isolated, replaceable module |

<div align="center">

| | |
|:---:|:---:|
| ![Screening result](cardio-ai-system/docs/screenshots/03-screening-result.png) | ![Live copilot](cardio-ai-system/docs/screenshots/04-live-copilot.png) |
| *Explained screening result* | *Live consultation copilot* |
| ![Consultation session](cardio-ai-system/docs/screenshots/06-consultation-session.png) | ![Mobile](cardio-ai-system/docs/screenshots/09-mobile-overview.png) |
| *Consultation capture* | *Narrow viewport* |

</div>

## 🧱 Technology

Python · FastAPI · TypeScript · React 18 · Vite · scikit-learn · spaCy · SQLite · local-first AI

Why each was chosen, with the versions, is in
[docs/TECH_STACK.md](cardio-ai-system/docs/TECH_STACK.md). The Python toolchain the gate installs
is pinned in [requirements.lock.txt](cardio-ai-system/requirements.lock.txt) and moved
deliberately rather than floated — [the runbook](cardio-ai-system/docs/CI.md#moving-it-deliberately)
says how, and a [weekly job](cardio-ai-system/docs/CI.md#the-weekly-drift-check) reports when the
released floors have moved past the pin.

## 🆓 The free-AI model (three tiers, none required)

| Tier | What it provides | Setup |
|---|---|---|
| **1 · Always on** | Built-in rule-based clinical engine — insights, copilot plans, reports, fully offline | **Nothing. It's the default.** |
| **2 · Optional** | [Ollama](https://ollama.com) local LLM — richer AI text, still free & local, auto-detected | `ollama pull llama3.2` |
| **3 · Optional** | Gemini free tier — used automatically if you already have a key | `GEMINI_API_KEY` env var |

## 🚀 Quickstart

**What you need:** a Windows, macOS or Linux machine — that's it. On Windows, `setup.ps1`
installs Python 3.12 and Node.js automatically (via winget) if they are missing. First launch
opens a sign-in screen: create your clinician account (it lives only on your machine), then
explore. Optional but recommended for richer AI text: install [Ollama](https://ollama.com) and
run `ollama pull llama3.2` — PulseIQ detects it and upgrades automatically.

**Windows** — or just double-click `Start-PulseIQ.cmd`:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\setup.ps1          # one-time: virtualenv, dependencies, spaCy model
.\run-backend.ps1    # terminal 1
.\run-frontend.ps1   # terminal 2  →  http://localhost:5173
```

<details>
<summary><b>macOS / Linux</b></summary>

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m spacy download en_core_web_sm

uvicorn backend.api_server:app --port 8000        # terminal 1

cd cardio-ai-system/frontend && npm install && npm run dev    # terminal 2
```
</details>

## 📲 Install it as an app

With the app open, use the browser's **Install** action (Chrome/Edge: the install icon in the
address bar; Safari on iOS: Share → *Add to Home Screen*). It launches standalone — no address
bar — and the shell it caches opens offline. Clinical responses are never cached by the service
worker: `/api` and `/ws` are excluded before any caching rule runs.

## 🧠 Model card

Random Forest over the **UCI Heart Disease (Cleveland)** dataset — 13 features, **297 patients**
(303 source records, 6 dropped for a missing `ca`/`thal`). The data is distributed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); attribution, citation and every
modification are in [data/ATTRIBUTION.md](cardio-ai-system/data/ATTRIBUTION.md).

> **How the split is made.** `load_dataset()` removes exact duplicate rows *before* the split
> (this export has none — the guard stays because the previous file had 723), then the 297
> distinct feature vectors are split 80/20, stratified on the label, `random_state=42` —
> 237 train / 60 test. No profile can appear on both sides: training asserts it and
> `test_train_model.py` re-asserts it on every run.

| Metric | Holdout (60 rows) |
|---|---|
| Accuracy | 0.867 |
| Precision | 0.885 |
| Recall | 0.821 |
| F1 | 0.852 |
| ROC-AUC | 0.943 |
| Brier score | 0.129 |
| Calibration error (ECE) | 0.046 |
| 10-fold CV | 0.825 ± 0.069 accuracy · 0.906 ± 0.057 ROC-AUC |

> **Is the probability real?** ROC-AUC only says the ordering is right, and the app displays
> the number and bands it at 0.45 / 0.75 — so the value has to mean something. On out-of-fold
> predictions (one per distinct patient, n = 297) the Brier score is 0.129 against 0.25 for
> always saying 0.5, and ECE is 0.046 over ten bins. Mean predicted probability 0.462 vs an
> observed disease rate of 0.461. The full reliability table is in `heart_model_meta.json`, and
> `test_calibration.py` pins the arithmetic including an overconfident model that scores worse.

> **Why this card used to say 1.000.** The repository previously trained on the widely
> circulated Kaggle copy of the same cohort: 1,025 rows of which only 302 were distinct, with
> the target column inverted. Splitting before de-duplicating put identical patients in train
> and test, so recall and ROC-AUC both read 1.000. That copy was replaced with the UCI original
> (ADR-037) and the figure is withdrawn — the table above is what the model generalises to.

> **External validation — the other three UCI cohorts.** The model is trained on Cleveland only;
the other sites are scored as they arrive. Missingness is severe and published rather than
> filled silently: only **1 of 294** Hungarian and **1 of 200** VA records are complete, and
> **none** of the 123 Swiss ones are — 291 Hungarian records lack `ca`, and every Swiss record
> stores an unmeasured cholesterol as `0`. Missing features are filled from the Cleveland
> *training* split (medians/modes), and each site is also scored on the subset needing at most
> two fills, so the imputation cannot carry the result.
>
> | Cohort | Rows | Complete | Disease | AUC (all rows) | AUC (≤2 filled) | n (≤2) | Brier (all) |
> |---|---|---|---|---|---|---|---|
> | Cleveland (internal holdout, 60 rows) | 303 | 297 | 46% | 0.943 | — | — | 0.105 |
> | Hungarian | 294 | 1 | 36% | 0.873 | 0.824 | 112 | 0.153 |
> | Switzerland | 123 | 0 | 93% | 0.733 | 0.702 | 43 | 0.293 |
> | VA Long Beach | 200 | 1 | 74% | 0.729 | 0.726 | 79 | 0.282 |
>
> **What this says, and what it does not.** The ranking transfers moderately (AUC 0.73–0.87) and
> the low-imputation subset barely moves it, so that is not a filling artefact. The *probability*
> does not transfer: at the Swiss prevalence of 93% the model's mean prediction is 0.48, recall
> falls to 0.43, and Brier rises to 0.293 versus 0.105 internally. Any clinical use on another
> site's population needs local recalibration and a local threshold — the numbers are in
> `models/site_evaluation.json`, regenerated by `python -m backend.site_evaluation`.

> **Label and code encoding.** `target = 1` when UCI `num > 0` (any angiographic disease).
> Categorical values follow the source codebook — `cp` 1–4, `thal` 3/6/7, `slope` 1–3 — and
> training asserts the polarity from feature means (disease carries a lower peak heart rate,
> deeper ST depression, more affected vessels). `test_feature_encoding.py` keeps the symptom
> mapper inside that codebook, because emitting values the dataset never contains is how a
> classic "crushing chest pain" presentation once scored Low.

> **Better data?** Provenance is now licensed and attributable, and the sample size is honest:
> 297 patients, not 1,025 rows. The other UCI sites are imported and evaluated above, but they
> cannot be training data — missingness leaves one complete Hungarian record and none in
> Switzerland. Statlog is these same patients, and genuinely different data is either a different
> prediction task (PTB-XL ECG) or access-controlled (MIMIC-IV, UK Biobank, Framingham). The
> licence review and per-site missingness are in
> [docs/DATA_SOURCES.md](cardio-ai-system/docs/DATA_SOURCES.md).

The full evaluation — protocol, reliability table, external validation and what it cannot establish —
is in [docs/MODEL_EVALUATION.md](cardio-ai-system/docs/MODEL_EVALUATION.md).

## 🏗️ Architecture

![PulseIQ system architecture: browser, FastAPI backend, SQLite store, clinical agents and the model artifact](cardio-ai-system/docs/screenshots/architecture.svg)

The diagram's source of truth is [docs/ARCHITECTURE.md](cardio-ai-system/docs/ARCHITECTURE.md) —
layers, the failure-and-degradation matrix, and the extension points. The tree below is the short
version:

```
frontend  React 18 · Vite · TypeScript · Tailwind
  ├── shell           one NAV list → phone bar + More sheet (< 1024px) · labelled rail (≥ 1024px)
  ├── /               overview (feed; aside from 1280px)
  ├── /consultation   live capture  WS /ws/consultation · POST /diagnose
  │                                POST /medication-review · POST /lab-report
  ├── /medications    narrative + record → POST /medication-review
  ├── /history        account-scoped screenings and saved consultations
  ├── /notes          private notes    /patients   per-patient timeline
  ├── /security       sessions, password, audit trail
  ├── /agents         GET /research-agents      /guidance   how to use it
  └── /login /privacy /terms /thank-you

backend  FastAPI (routes in api_server.py)
  ├── orchestrator.py       extraction → feature mapping → model → risk band
  ├── realtime_service.py   per-line fusion across the clinical agents
  ├── ai_assistant.py       three-tier reasoning, none of it required
  ├── auth_store.py         accounts, sessions, screenings, notes (SQLite)
  ├── risk_score_context.py record + wording → HEART · GRACE · CHA₂DS₂-VASc · ASCVD
  ├── lab_report.py         report text → reference-range flags (+ derived lipids)
  └── fhir_export.py        findings → a FHIR R4 Bundle, written to a file

agents/    20 rule-grounded clinical modules
models/    trained model + metadata
```

## 📁 Repository layout

```
cardio-ai-system/
├── backend/     FastAPI server, training script, pytest suite
├── agents/      20 rule-grounded clinical modules
├── frontend/    React application (vitest for the non-React logic)
├── models/      trained model and metadata (source, licence, metrics, calibration)
├── data/        dataset — UCI Cleveland (training), all four sites (validation), CC BY 4.0,
│               with ATTRIBUTION.md, hashes and preserved missing values
├── docs/        ADR, DESIGN (adaptive shell), FEATURES (roadmap), VERIFICATION (what the gate proves),
│               API spec, data flow, security, CI, compatibility, data sources (licences),
│               medication catalogue · screenshots · video
├── scripts/     E2E journey, UI audit (contrast/layout/states/PWA), source verifier, demo recording
└── setup.ps1 · run-*.ps1 · Start-PulseIQ.cmd
```

## 🧪 Quality gates

| Gate | Runs | What it proves |
|---|---|---|
| Backend pytest suite | CI · every push | 601 cases: clinical direction (symptom text → expected risk band), the published scores pinned row-by-row against their sources, the 36-option medication catalogue and its 53 interaction rules pinned to 12 citations, de-identification, the local stores, the login limiter, the FHIR bundle, the live medication screen, and the CI definition itself |
| Backend script checks | CI · every push | The older password-free runners, including the end-to-end pipeline walk (symptom text → mapped features → prediction) — nonzero exit fails the job |
| Frontend unit tests | CI · every push | `npm run test` (vitest + jsdom), 82 cases: extraction patterns, session and retry behaviour, page metadata, PDF pagination, theme and browser-chrome colour, navigation and palette ranking, and the service worker's caching policy |
| Frontend typecheck & build | CI · every push | `tsc -b` plus a production Vite build |
| UI contrast & layout audit | CI · every push | 22 opened states (account menu, consult tab, history tab, More sheet, command palette, theme switch) plus 12 routes × 4 widths × 2 palettes of WCAG AA contrast; 11 widths (320–2560px, both tablet orientations) of overflow/clipping/tap-target checks; WCAG 1.4.12 spacing overrides; 2.4.11 focus obscuring; manifest/icons/worker/offline shell — signed in, any violation fails the run |
| E2E journey | CI · every push | Playwright walks sign-in → adaptive navigation (rail, More sheet, Ctrl-K) → capture a line → save → PDF → thank-you → history against the **built bundle** served by `vite preview` and a live API, failing on any console error or failed API call |
| Catalogue sources | CI · every push | Every drug and rule cites a registered source and every source is cited; `make verify-sources NETWORK=1` additionally resolves the DOIs through Crossref |
| Lint | local | `npm run lint` — zero errors, zero warnings without a `--max-warnings` guard |

## 🤝 Contributing

Issues and pull requests are welcome — [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the
conventions that keep a change shippable, and the checks to run before opening a PR. Good first
areas: more symptom vocabulary, additional capture languages, and extending the agent registry.

Found a security or privacy problem? [SECURITY.md](SECURITY.md) says how to report it privately,
and [docs/SECURITY.md](cardio-ai-system/docs/SECURITY.md) states the boundaries it is judged
against. How the model was evaluated — and where it should not be trusted — is in
[docs/MODEL_EVALUATION.md](cardio-ai-system/docs/MODEL_EVALUATION.md).

Before submitting, run the suites that CI runs:

```bash
cd cardio-ai-system && make install-dev && python -m pytest backend -q   # 601 cases
cd frontend && npm ci && npm run typecheck && npm run test && npm run lint && npm run build
```

`npm run e2e` and `npm run ui-audit` (both need the servers up) cover the full journey and the
UI gates; `make check` chains the tests, typecheck, lint and build.

CI runs six jobs on `ubuntu-24.04` and a `Gate` job that requires all of them
([docs/CI.md](cardio-ai-system/docs/CI.md)); require `Gate` in branch protection rather than
remembering six checks. One of those jobs rebuilds `data/heart.csv` from the licensed UCI source
and fails if the committed values, provenance record or attribution notice have drifted; it
restores the pinned archive from cache, so a publisher outage only matters on a cold cache. [docs/VERIFICATION.md](cardio-ai-system/docs/VERIFICATION.md) states
what each check proves and what still needs a person (hosted CI, real devices, other browsers,
screen readers). The `ui-audit` job installs the runtime requirements, starts the API on
the port the built app forwards `/api` to, waits for `/health`, and then sweeps the app **signed
in** in both themes, failing if any route renders the sign-in page instead of itself, if a state
it opens never arrives, or if the workspace shell is missing. The `e2e` job builds the bundle,
serves it with `vite preview` and walks the save path against the real API. Both upload their
logs either way, so a red run can be diagnosed from its artifacts.

## ⚠️ Medical disclaimer

PulseIQ is experimental clinical decision-support software, **not a medical device**. It is a
screening and documentation aid: it does not diagnose or rule out cardiac disease, and its output
must be reviewed by a qualified clinician before informing care. Any presentation suggesting acute
coronary syndrome — ongoing chest pain, syncope or respiratory distress — must be escalated on
clinical grounds alone, regardless of what this software reports.

## 📄 License

MIT — see [LICENSE](LICENSE).

<div align="center">
<sub>Built as an open reference implementation of local-first clinical decision support.</sub>
</div>
