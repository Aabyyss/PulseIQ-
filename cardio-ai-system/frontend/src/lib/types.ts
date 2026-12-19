export type DiagnosisResponse = {
  text: string;
  symptoms: string[];
  features: number[];
  prediction: number;
  probability: number;
  risk_level: "Low" | "Medium" | "High";
  patient_name?: string;
};

export type DiagnosisHistoryItem = DiagnosisResponse & {
  id?: number;
  createdAt: string;
};

export type AiInsightsResponse = {
  diagnosis?: DiagnosisResponse;
  insights?: string;
  error?: string;
};

export type PainPoint = {
  symptom: string;
  x: number;
  y: number;
  z: number;
  label: string;
};

export type RealtimeConsultationEvent = {
  speaker: "doctor" | "patient";
  transcript: string;
  original_transcript?: string;
  symptoms: string[];
  diagnosis?: DiagnosisResponse | null;
  pain_points: PainPoint[];
  cardiac_regions: {
    region: string;
    likelihood: "low" | "moderate" | "high";
    clinical_note: string;
    marker: { x: number; y: number; z: number };
  }[];
  doctor_next_questions: string[];
  patient_recommendations: string[];
  medical_entities?: {
    medications: { name: string; dose_mg?: string | null; matched: string }[];
    durations: string[];
    risk_factors: string[];
  };
  /**
   * 1-based line number on this connection. Both the `line_ack` and the
   * `analysis` frame for a line carry it, so a client can tell a copilot plan
   * that landed late from a current one.
   */
  line_seq?: number;
  /**
   * Deterministic risk scores for this line (ADR-020): HEART, GRACE and
   * CHA₂DS₂-VASc, graded from the visit details, the transcript and the report
   * text — the same block the medication review's urgency comes from.
   */
  risk_scores?: RiskScores;
  /**
   * Live medication safety screen (ADR-018): rebuilt from the visit details
   * and every line spoken so far, so options, blocks and interactions move
   * with the consultation instead of being recomputed at the end. It rides the
   * instant `line_ack` and is refreshed by the `analysis` frame.
   */
  medication_review?: MedicationReview;
  ai_copilot?: {
    doctor_questions: string[];
    recommended_tests: string[];
    next_steps: string[];
    diagnostic_impression: string[];
    urgency: "low" | "moderate" | "high";
    safety_note: string;
    /** Guideline/reason behind each exact suggestion string. */
    suggestion_sources?: Record<string, string>;
    /** Honest plan-level confidence, including the not-enough-info state. */
    confidence?: {
      confidence: "low" | "moderate" | "high";
      insufficient_information: "true" | "false";
      reason: string;
    };
  };
  uncertainty?: {
    confidence_score: number;
    confidence_bucket: string;
  };
  causal_hypotheses?: string[];
  multimodal_fusion?: Record<string, unknown>;
  guideline_alignment?: string[];
  knowledge_graph_links?: Record<string, string[]>;
  evidence_snippets?: { topic: string; summary: string }[];
  fairness_snapshot?: Record<string, unknown>;
  robustness_checks?: Record<string, unknown>;
  human_feedback_stub?: Record<string, unknown>;
  evaluation_snapshot?: Record<string, unknown>;
  error?: string;
};

export type ResearchAgent = {
  name: string;
  focus: string;
};

// Self-learning — per-clinician taught vocabulary
export type LearnedPhrase = {
  id: number;
  concept: string;
  phrase: string;
  origin: "feedback" | "manual";
  created_at: string;
};

export type LearnedSuppression = {
  id: number;
  pattern: string;
  note: string;
  created_at: string;
};

export type LearnedVocabulary = {
  phrases: LearnedPhrase[];
  suppressions: LearnedSuppression[];
  generation: number;
  valid_concepts: string[];
};

export type FinalReport = {
  title: string;
  summary: string;
  probable_diagnosis: string[];
  doctor_advice: string[];
  medical_treatment_plan: string[];
  follow_up_plan: string[];
  red_flags: string[];
};

// Medication recommendation & safety review (POST /medication-review)
export type MedicationRecommendation = {
  drug: string;
  drug_class: string;
  status: "recommended" | "alternative" | "already-documented";
  priority: number;
  indications: string[];
  triggered_by: string[];
  dose_note: string;
  monitoring: string[];
  review_flags: string[];
  evidence: string;
  action: string;
};

export type MedicationBlock = {
  kind: "allergy" | "condition" | "lab";
  severity: "absolute" | "relative";
  trigger: string;
  note: string;
};

export type MedicationContraindication = {
  drug: string;
  drug_class: string;
  status: "contraindicated" | "review-before-use";
  severity: "absolute" | "relative";
  blocks: MedicationBlock[];
  already_documented: boolean;
  note: string;
  evidence: string;
};

export type MedicationAllergyAlert = {
  drug: string;
  drug_class: string;
  matched_terms: string[];
  action: string;
  alternative: string;
};

export type MedicationInteractionAlert = {
  pair: string[];
  drugs: string[];
  severity: "major" | "moderate";
  note: string;
  action: string;
};

// Deterministic risk scores (ADR-020). A score with a missing input reports
// `score: null` and names the gap instead of scoring the patient as low risk.
export type RiskScoreComponent = { points: number; detail: string };

export type HeartScore = {
  name: "HEART";
  score: number | null;
  known_points: number;
  max_score: number;
  complete: boolean;
  band: "low" | "intermediate" | "high" | null;
  components: Record<string, RiskScoreComponent>;
  mace_risk_6_weeks: string | null;
  missing: string[];
  source: string;
};

export type GraceScore = {
  name: "GRACE";
  score: number | null;
  known_points: number;
  max_score: number;
  complete: boolean;
  band: "low" | "intermediate" | "high" | null;
  in_hospital_mortality: { percent: number | null; interpolated: boolean; anchor: string } | null;
  components: Record<string, RiskScoreComponent>;
  missing: string[];
  source: string;
  note: string;
};

export type Cha2ds2VascScore = {
  name: "CHA2DS2-VASc";
  score: number | null;
  known_points: number;
  max_score: number;
  complete: boolean;
  annual_stroke_risk_pct: number | null;
  anticoagulation_tier: "none" | "consider" | "recommended" | null;
  components: Record<string, RiskScoreComponent>;
  missing: string[];
  source: string;
  note: string;
  applies_to?: string;
};

// The pooled cohort equations report a probability, not points: every term of
// the published model is returned as its own coefficient x value contribution so
// the sum can be checked by hand.
export type AscvdTerm = {
  coefficient: number;
  value: number;
  contribution: number;
  detail: string;
};

export type AscvdScore = {
  name: "ASCVD-PCE";
  score: number | null;
  risk_pct: number | null;
  complete: boolean;
  category: "low" | "borderline" | "intermediate" | "high" | null;
  statin_indicated: boolean;
  /** Which of the four published models produced the number. */
  group: string | null;
  race_captured: boolean | null;
  /** The other sex-matched model, always shown because no ethnicity group is recorded. */
  alternative: { group: string; risk_pct: number } | null;
  linear_predictor: { sum: number; mean: number; baseline_survival: number } | null;
  in_range: boolean;
  out_of_range: string[];
  components: Record<string, AscvdTerm>;
  missing: string[];
  source: string;
  applies_to: string;
  note: string;
};

export type RiskScores = {
  heart: HeartScore;
  grace: GraceScore;
  cha2ds2_vasc: Cha2ds2VascScore;
  /** Absent on payloads stored before the equation was added. */
  ascvd?: AscvdScore;
  inputs: {
    age: number | null;
    sex: string | null;
    total_cholesterol_mg_dl?: number | null;
    hdl_mg_dl?: number | null;
    bp_treated?: boolean;
    current_smoker?: boolean | null;
    diabetes_status?: boolean | null;
    condition_tags: string[];
    heart_risk_factors: string[];
    established_ascvd: string[];
    vitals: {
      heart_rate: number | null;
      systolic_bp: number | null;
      diastolic_bp: number | null;
      killip: string | null;
    };
    creatinine_mg_dl: number | null;
    ecg: "normal" | "repolarisation" | "st_deviation" | null;
    ecg_detail: string;
    history_detail: string;
    history_features: string[];
    cardiac_arrest: boolean;
    elevated_markers: boolean | null;
    atrial_fibrillation: boolean;
  };
  missing: string[];
};

export type MedicationReview = {
  pathway: {
    urgency: "emergency" | "urgent" | "routine";
    statement: string;
    rationale: string[];
    /** Which instrument decided the urgency: a score, the band or the presentation. */
    drivers?: string[];
  };
  /** The deterministic scores this review's urgency was graded from. */
  risk_scores?: RiskScores | null;
  indications: { name: string; triggered_by: string }[];
  patient_profile: {
    age: number | null;
    sex: string | null;
    /** Recorded body weight in kg; null = not recorded (reported as a gap). */
    weight_kg?: number | null;
    conditions: string[];
    condition_text: string[];
    allergies: string[];
    current_medications: string[];
    current_medication_classes: string[];
    /** null = not recorded (which is itself reported under missing_information). */
    pregnancy: boolean | null;
    labs_considered: Record<string, number>;
  };
  recommendations: MedicationRecommendation[];
  contraindicated: MedicationContraindication[];
  allergy_alerts: MedicationAllergyAlert[];
  interaction_alerts: MedicationInteractionAlert[];
  monitoring_plan: string[];
  missing_information: string[];
  summary: string;
  disclaimer: string;
  symptoms?: string[];
  diagnosis?: DiagnosisResponse | null;
  extracted?: { labs_used: Record<string, number> };
  error?: string;
};

// FHIR R4 export (POST /fhir-export) — the structured findings as an
// EHR-shaped Bundle (ADR-019).
export type FhirExportResult = {
  /** A FHIR R4 Bundle of Patient / Encounter / Condition / Observation … resources. */
  bundle: Record<string, unknown>;
  fhir_version: string;
  resource_counts: Record<string, number>;
  /** What the export could not represent (no age, no allergy list, …). */
  missing_information: string[];
  /** What the export derived rather than observed (e.g. birth year from age). */
  caveats: string[];
  medication_summary?: string;
  disclaimer: string;
  error?: string;
};

export type ReportImageAnalysis = {
  summary: string;
  key_findings: string[];
  possible_diagnosis: string[];
  recommended_tests: string[];
  next_steps: string[];
  red_flags: string[];
};
