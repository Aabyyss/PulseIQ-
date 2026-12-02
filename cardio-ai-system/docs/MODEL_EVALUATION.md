# Model evaluation

> What the screening model was measured on, what the numbers mean, and where they stop being
> true. The published card lives in [`models/heart_model_meta.json`](../models/heart_model_meta.json);
> this document explains it and the external evaluation in
> [`models/site_evaluation.json`](../models/site_evaluation.json).

## The estimator

`RandomForestClassifier(n_estimators=300, random_state=42)` over 13 features of the UCI Heart
Disease (Cleveland) cohort — age, sex, chest-pain type, resting blood pressure, cholesterol,
fasting blood sugar, resting ECG, maximum heart rate, exercise angina, ST depression, ST slope,
vessels coloured by fluoroscopy, and thalassaemia.

`target = 1` when the source `num` field is greater than 0 (any angiographic disease). Categorical
values follow the source codebook — `cp` 1–4, `thal` 3/6/7, `slope` 1–3 — and training *asserts*
the polarity from feature means (disease carries a lower peak heart rate, deeper ST depression and
more affected vessels) instead of trusting the column.

## Protocol

1. **De-duplicate before splitting.** `load_dataset()` removes exact duplicate feature vectors
   before any split. This export has none (297 distinct rows from 303 records, 6 dropped for a
   missing `ca` or `thal`), but the guard stays because the previous file had 723 duplicates in
   1,025 rows.
2. **One stratified split.** 80/20, stratified on the label, `random_state=42` — 237 train / 60
   test. Training asserts that no profile appears on both sides, and `backend/test_train_model.py`
   re-asserts it on every run.
3. **Metrics on the held-out split**, with a 10-fold stratified CV alongside for stability.
4. **Calibration on out-of-fold predictions** — one prediction per distinct patient (n = 297), so
   the probability is judged on rows the model did not fit.

Reproduce all of it:

```bash
python backend/train_model.py          # rewrites the pickle and heart_model_meta.json
python -m backend.site_evaluation      # rewrites models/site_evaluation.json
python -m pytest backend/test_train_model.py backend/test_calibration.py \
                 backend/test_feature_encoding.py -q
```

## Holdout performance (n = 60)

| Metric | Value |
|---|---|
| Accuracy | 0.867 |
| Precision | 0.885 |
| Recall | 0.821 |
| F1 | 0.852 |
| ROC-AUC | 0.943 |
| Brier score | 0.105 |
| Mean predicted probability | 0.433 |
| Observed disease rate | 0.467 |
| 10-fold CV accuracy | 0.825 ± 0.069 |
| 10-fold CV ROC-AUC | 0.906 ± 0.057 |

Sixty rows is a small holdout: one patient moves accuracy by about 1.7 points, which is why the CV
figures are reported next to it rather than behind it.

## Calibration

ROC-AUC only says the ordering is right. The application displays the number and bands it at 0.45
and 0.75, so the value has to mean something.

| Measure | Out-of-fold (n = 297) | Holdout (n = 60) |
|---|---|---|
| Brier score | 0.129 | 0.105 |
| Expected calibration error (10 bins) | 0.046 | 0.108 |
| Mean predicted | 0.462 | 0.433 |
| Observed rate | 0.461 | 0.467 |

Reference point: always predicting 0.5 scores a Brier of 0.25. On out-of-fold rows the model is
close to calibrated in the large and slightly under-confident at the top of the range.

| Predicted bin | n | Mean predicted | Observed rate |
|---|---|---|---|
| 0.0–0.1 | 47 | 0.045 | 0.021 |
| 0.1–0.2 | 31 | 0.142 | 0.065 |
| 0.2–0.3 | 45 | 0.249 | 0.289 |
| 0.3–0.4 | 25 | 0.345 | 0.280 |
| 0.4–0.5 | 19 | 0.450 | 0.368 |
| 0.5–0.6 | 20 | 0.560 | 0.600 |
| 0.6–0.7 | 22 | 0.651 | 0.636 |
| 0.7–0.8 | 19 | 0.739 | 0.842 |
| 0.8–0.9 | 27 | 0.855 | 0.926 |
| 0.9–1.0 | 42 | 0.946 | 0.952 |

`backend/test_calibration.py` pins this arithmetic, including an overconfident model that must
score *worse* — so a change that makes the check vacuous fails.

## External validation — the other three UCI cohorts

The model is trained on Cleveland only. The other sites are scored as they arrive. Missingness is
severe and published rather than filled silently: only **1 of 294** Hungarian and **1 of 200** VA
records are complete, and **none** of the 123 Swiss ones are. Missing features are filled from the
Cleveland *training* split (medians and modes), `chol = 0` and `trestbps = 0` are treated as
unmeasured, and every site is also scored on the subset needing at most **two** fills, so the
imputation cannot carry the result.

| Cohort | Rows | Complete | Disease | AUC (all) | AUC (≤2 filled) | n (≤2) | Recall (all) | Brier (all) | Mean predicted |
|---|---|---|---|---|---|---|---|---|---|
| Cleveland holdout | 60 | 60 | 46.7% | 0.943 | — | — | 0.821 | 0.105 | 0.433 |
| Hungarian | 294 | 1 | 36.1% | 0.873 | 0.824 | 112 | 0.462 | 0.153 | 0.273 |
| Switzerland | 123 | 0 | 93.5% | 0.733 | 0.702 | 43 | 0.426 | 0.293 | 0.479 |
| VA Long Beach | 200 | 1 | 74.5% | 0.729 | 0.726 | 79 | 0.423 | 0.282 | 0.414 |

**What this says.** Ranking transfers moderately (AUC 0.73–0.87), and restricting to the
low-imputation subset barely moves it, so the transfer is not an artefact of filling. **What it
does not say:** the *probability* transfers. At the Swiss prevalence of 93.5% the model's mean
prediction stays at 0.48, recall falls to 0.43, and Brier rises to 0.293 against 0.105 internally.
Any use on another site's population needs local recalibration and a local threshold — the numbers
are in `models/site_evaluation.json`.

## Why the card no longer says 1.000

The repository previously trained on the widely circulated Kaggle copy of the same cohort: 1,025
rows of which only 302 were distinct, with the target column inverted. Splitting before
de-duplicating put identical patients in train and test, so recall and ROC-AUC both read 1.000.
That copy was replaced with the UCI original (ADR-037) and the figure is withdrawn, not reproduced
here. The table above is what the model generalises to.

## What this evaluation cannot establish

- **Clinical validity.** There is no prospective study, no external adjudication, and no
  comparison against clinician judgement on the same narratives.
- **Narrative-level accuracy.** The metrics describe the 13 structured inputs after extraction;
  they do not measure whether free text produced the right inputs. That path is covered by
  direction tests (symptom text → expected band) rather than by a labelled corpus.
- **Fairness across groups.** The agent modules include fairness checks, but the cohort is small
  and historically skewed; subgroup performance is not reported because it would be
  underpowered, not because it was measured and looked fine.
- **Anything about deployment.** The numbers come from one machine, one Python version and one
  seed. The pinned toolchain records what produced them.

Anything here that looks like a limitation is one: this is experimental decision support, not a
medical device, and it must not be used to rule disease in or out.
