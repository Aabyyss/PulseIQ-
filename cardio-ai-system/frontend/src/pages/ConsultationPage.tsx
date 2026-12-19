import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePageMeta } from "@/lib/usePageMeta";
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Ban,
  CheckCircle2,
  HeartPulse,
  ImageUp,
  Info,
  ListChecks,
  LoaderCircle,
  MapPin,
  Mic,
  MicOff,
  Pill,
  Radio,
  Save,
  ScanLine,
  Share2,
  ShieldAlert,
  Send,
  Sparkles,
  Stethoscope,
  Trash2,
  User,
  Wand2
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { LearningPanel } from "@/components/app/learning-panel";
import { RiskPill } from "@/components/app/risk-pill";
import { RiskScoresStrip } from "@/components/app/risk-scores";
import { StatTile } from "@/components/app/stat-tile";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { BodyPainDiagram } from "@/components/BodyPainDiagram";
import { analyzeReportImage, diagnoseText, fetchAiInsights, fetchSoapNote, screenReportText, teachSuppression, type ScreenReportResult, type SoapNote } from "@/lib/api";
import { finishConsultation } from "@/lib/consultationSession";
import { exportFhirBundle, type FhirExportOutcome } from "@/lib/fhirExport";
import {
  LANGUAGE_OPTIONS,
  useConsultationCapture,
  type CardiacRegionEntry
} from "@/lib/useConsultationCapture";
import { RACE_HINT, RACE_OPTIONS } from "@/lib/patientGroups";
import type { DiagnosisResponse, ReportImageAnalysis } from "@/lib/types";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  { chip: "Exertional chest pressure", text: "I feel chest pressure and shortness of breath when walking upstairs." },
  { chip: "Palpitations with dizziness", text: "Occasional palpitations and dizziness, especially after standing up." },
  { chip: "Fatigue and tightness", text: "Unusual fatigue and mild chest tightness after climbing stairs." },
  { chip: "Pleuritic chest pain", text: "Sharp chest pain when breathing deeply, worse when lying down." }
];

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-inset px-3 text-sm text-fg transition-colors placeholder:text-faint hover:border-line2 focus:border-accent/45";

const URGENCY_TONE = {
  emergency: "destructive",
  urgent: "warn",
  routine: "ok"
} as const;

/**
 * Speaker control: Auto lets the copilot attribute each line from the
 * wording (symptom-telling = patient, clinical/informing = doctor);
 * the manual roles take over attribution when picked.
 */
function SpeakerControl({
  auto,
  speaker,
  onAuto,
  onPick
}: {
  auto: boolean;
  speaker: "doctor" | "patient";
  onAuto: () => void;
  onPick: (role: "doctor" | "patient") => void;
}) {
  const option = (active: boolean) =>
    cn(
      "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
      active ? "bg-elev text-fg" : "text-muted hover:text-fg"
    );
  return (
    <div className="flex rounded-lg border border-line bg-inset p-1">
      <button type="button" onClick={onAuto} className={option(auto)} title="Detect who is speaking from the wording">
        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
        Auto
      </button>
      <button type="button" onClick={() => onPick("patient")} className={option(!auto && speaker === "patient")}>
        <User className="h-3.5 w-3.5" strokeWidth={1.75} />
        Patient
      </button>
      <button type="button" onClick={() => onPick("doctor")} className={option(!auto && speaker === "doctor")}>
        <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.75} />
        Doctor
      </button>
    </div>
  );
}

export function ConsultationPage() {
  usePageMeta(
    "Consultation",
    "Live consultation capture: symptoms, risk, body map and guideline-sourced guidance update as you speak."
  );
  const navigate = useNavigate();

  // Patient details — declared before the capture hook because every spoken
  // line is screened against them: the medication safety review is rebuilt
  // from this visit's recorded facts, and a field filled mid-consultation
  // applies to the next line rather than waiting for a reconnect.
  const [patientName, setPatientName] = useState("");
  const [patientAge, setPatientAge] = useState("");
  const [patientGender, setPatientGender] = useState("");
  const [patientRace, setPatientRace] = useState("");
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [doctorName, setDoctorName] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [allergies, setAllergies] = useState("");
  const [conditions, setConditions] = useState("");
  const [currentMedications, setCurrentMedications] = useState("");
  const [pregnancy, setPregnancy] = useState<"" | "yes" | "no">("");
  const [bpSystolic, setBpSystolic] = useState("");
  const [bpDiastolic, setBpDiastolic] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [killip, setKillip] = useState("");

  const capture = useConsultationCapture(() => ({
    age: patientAge,
    sex: patientGender,
    race: patientRace,
    conditions,
    allergies,
    currentMedications,
    pregnancy,
    vitals: { systolicBp: bpSystolic, diastolicBp: bpDiastolic, heartRate, killip }
  }));
  const {
    speaker,
    setSpeaker,
    autoSpeaker,
    setAutoSpeaker,
    language,
    changeLanguage,
    isListening,
    toggleListening,
    micState,
    lines,
    interimText,
    listeningHint,
    micLevel,
    micPeak,
    micHint,
    speechActive,
    lastHeard,
    draft,
    setDraft,
    submitDraft,
    clearTranscript,
    reportText,
    setReportText,
    connected,
    awaitingCopilot,
    error,
    symptoms,
    riskLevel,
    bodyInsights,
    doctorQuestions,
    recommendedTests,
    diagnosticImpression,
    nextSteps,
    safetyNote,
    cardiacRegions,
    medicationReview
  } = capture;

  const [mode, setMode] = useState<"quick" | "full">("quick");

  // Patient consent must be explicitly granted before the mic may start;
  // the recorded consent also travels with the saved visit (Area 1).
  const [consentGiven, setConsentGiven] = useState(false);
  const [consentNotice, setConsentNotice] = useState("");
  const handleConsentToggle = useCallback(() => {
    setConsentGiven((prev) => {
      const next = !prev;
      setConsentNotice(
        next
          ? ""
          : "Consent withdrawn — recording stays off until consent is confirmed again."
      );
      return next;
    });
  }, []);
  const handleMicToggle = useCallback(() => {
    if (!isListening && !consentGiven) {
      setConsentNotice(
        "Confirm the patient consents to recording before starting the microphone."
      );
      return;
    }
    setConsentNotice("");
    toggleListening();
  }, [isListening, consentGiven, toggleListening]);

  // Self-learning: one-line correction state for the concept chips.
  const [correcting, setCorrecting] = useState("");
  const [correctedNotice, setCorrectedNotice] = useState("");
  const {
    lastLineReading,
    refreshLearned,
  } = capture;

  /** Teach a suppression for this line's matched phrase, then drop the concept. */
  const markNotASymptom = useCallback(
    async (symptom: string, matchedPhrase: string) => {
      setCorrecting(symptom);
      try {
        // matched_phrases marks learned hits with a " (learned)" display
        // suffix — strip it so the suppression regex matches the line as
        // actually spoken, then escape regex metacharacters.
        const spokenPhrase = matchedPhrase.replace(/ \(learned\)$/, "");
        await teachSuppression(
          spokenPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          `taught from a line: ${spokenPhrase}`
        );
        await refreshLearned();
        setCorrectedNotice(`Learned. "${matchedPhrase}" will no longer count as ${symptom}.`);
        window.setTimeout(() => setCorrectedNotice(""), 5000);
      } catch (err) {
        setCorrectedNotice(err instanceof Error ? err.message : "Could not learn that correction.");
      } finally {
        setCorrecting("");
      }
    },
    [refreshLearned]
  );

  // Visit details live at the top of the component (the capture hook reads
  // them); only the save state belongs here.
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedId, setSavedId] = useState<number | null>(null);
  const [voiceNotice, setVoiceNotice] = useState("");

  // Latest values for the voice-command effect without re-subscribing it.
  const savingRef = useRef(saving);
  const linesCountRef = useRef(lines.length);
  const saveFnRef = useRef<() => Promise<void>>(async () => {});
  savingRef.current = saving;
  linesCountRef.current = lines.length;

  // Hands-free: "save visit" runs the same guarded save as the button;
  // "clear transcript" is wiped inside the hook, so only a notice is due.
  useEffect(() => {
    const event = capture.lastVoiceCommand;
    if (!event) return;
    if (event.command === "save-visit") {
      if (savingRef.current) {
        setVoiceNotice("Save already in progress…");
        return;
      }
      if (linesCountRef.current === 0) {
        setVoiceNotice("Nothing to save yet — the transcript is empty.");
        return;
      }
      setVoiceNotice("Voice command heard — saving the visit…");
      void saveFnRef.current();
    } else if (event.command === "clear-transcript") {
      setSavedId(null);
      setSaveError("");
      setVoiceNotice("Transcript cleared by voice command.");
    }
  }, [capture.lastVoiceCommand]);

  // The notice is momentary; nothing should stick around for a minute.
  useEffect(() => {
    if (!voiceNotice) return;
    const timer = window.setTimeout(() => setVoiceNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [voiceNotice]);

  // Narrative screening (the old screening page, folded in here).
  const [screenText, setScreenText] = useState("");
  const [screenResult, setScreenResult] = useState<DiagnosisResponse | null>(null);
  const [screenLoading, setScreenLoading] = useState(false);
  const [screenError, setScreenError] = useState("");
  const [insights, setInsights] = useState("");
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState("");

  // Report image reading.
  const [reportImageFile, setReportImageFile] = useState<File | null>(null);
  const [imageAnalysis, setImageAnalysis] = useState<ReportImageAnalysis | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState("");

  // Reference-range report screening (lab values against normal bands).
  const [labResult, setLabResult] = useState<ScreenReportResult | null>(null);
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState("");

  // Structured SOAP note from the captured encounter.
  const [soapNote, setSoapNote] = useState<SoapNote | null>(null);
  const [soapLoading, setSoapLoading] = useState(false);
  const [soapError, setSoapError] = useState("");

  // FHIR export: the same findings as a Bundle for an EHR to import.
  const [fhirExporting, setFhirExporting] = useState(false);
  const [fhirError, setFhirError] = useState("");
  const [fhirOutcome, setFhirOutcome] = useState<FhirExportOutcome | null>(null);

  async function handleScreenReport() {
    const source = reportText.trim() || screenText.trim();
    if (!source) {
      setLabError("Paste report values (e.g. “Troponin I: 0.05 ng/mL”) into the report context box first.");
      return;
    }
    setLabError("");
    setLabLoading(true);
    setLabResult(null);
    try {
      setLabResult(await screenReportText(source));
    } catch {
      setLabError("Report screening needs the backend running on localhost:8000.");
    } finally {
      setLabLoading(false);
    }
  }

  async function handleSoapNote() {
    if (lines.length === 0) {
      setSoapError("Capture the encounter first — the SOAP note is built from what was said.");
      return;
    }
    setSoapError("");
    setSoapLoading(true);
    setSoapNote(null);
    try {
      setSoapNote(
        await fetchSoapNote({
          transcript: lines.map((line) => ({ speaker: line.speaker, text: line.text })),
          symptoms,
          reportText,
          riskLevel
        })
      );
    } catch {
      setSoapError("SOAP note needs the backend running on localhost:8000.");
    } finally {
      setSoapLoading(false);
    }
  }

  async function handleFhirExport() {
    setFhirError("");
    setFhirOutcome(null);
    setFhirExporting(true);
    try {
      setFhirOutcome(
        await exportFhirBundle({
          patientName: patientName.trim(),
          patientAge: patientAge.trim(),
          patientGender: patientGender.trim(),
          visitDate,
          doctorName: doctorName.trim(),
          chiefComplaint: chiefComplaint.trim() || symptoms.join(", "),
          narrative: lines.map((line) => line.text).join("\n"),
          reportText,
          riskLevel,
          symptoms,
          conditions,
          allergies,
          currentMedications,
          pregnancy
        })
      );
    } catch {
      setFhirError("FHIR export needs the backend running on localhost:8000.");
    } finally {
      setFhirExporting(false);
    }
  }

  async function handleSaveVisit() {
    if (saving) return;
    setSaveError("");
    setSaving(true);
    try {
      const result = await finishConsultation({
        meta: {
          patientName: patientName.trim() || "Unnamed patient",
          patientAge: patientAge.trim() || "—",
          patientGender: patientGender.trim() || "—",
          visitDate,
          doctorName: doctorName.trim() || "—",
          chiefComplaint: chiefComplaint.trim() || symptoms.join(", ") || "—",
          consentObtained: consentGiven
        },
        riskLevel,
        lines,
        symptomNotes: symptoms,
        doctorQuestions,
        recommendedTests,
        diagnosticImpression,
        nextSteps,
        reportText,
        lastHeardText: lastHeard,
        spokenLanguage: language
      });
      setSavedId(result.savedId ?? (result.saved ? 0 : null));
      if (!result.saved) {
        setSaveError(
          "The report downloaded, but saving to your records failed. Check that the backend is running and try Save again."
        );
      } else {
        // Saved cleanly → confirmation page with the follow-up actions.
        navigate("/thank-you", { replace: false });
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Saving the visit failed. Try again once the engine is reachable.");
    } finally {
      setSaving(false);
    }
  }
  // Voice commands invoke the latest save closure (fresh patient fields).
  saveFnRef.current = handleSaveVisit;

  async function handleScreen(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = screenText.trim();
    if (!trimmed) {
      setScreenError("Enter a symptom description before running a screening.");
      return;
    }
    setScreenError("");
    setScreenLoading(true);
    setScreenResult(null);
    setInsights("");
    try {
      setScreenResult(
        await diagnoseText(trimmed, patientName.trim(), {
          age: patientAge,
          sex: patientGender,
          reportText,
          vitals: { systolicBp: bpSystolic, diastolicBp: bpDiastolic, heartRate, killip }
        })
      );
    } catch {
      setScreenError("The screening engine did not respond. Confirm the PulseIQ backend is listening on localhost:8000.");
    } finally {
      setScreenLoading(false);
    }
  }

  async function handleInterpret() {
    if (!screenText.trim()) return;
    setInsightsLoading(true);
    setInsightsError("");
    try {
      const response = await fetchAiInsights(screenText.trim());
      if (response.error) {
        setInsightsError(response.error);
        return;
      }
      setInsights(response.insights ?? "");
    } catch {
      setInsightsError("Interpretation could not be generated right now.");
    } finally {
      setInsightsLoading(false);
    }
  }

  async function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        resolve(result.split(",")[1] ?? "");
      };
      reader.onerror = () => reject(new Error("Failed to read file."));
      reader.readAsDataURL(file);
    });
  }

  async function handleAnalyzeImage() {
    if (!reportImageFile) {
      setImageError("Select a report image first.");
      return;
    }
    setImageError("");
    setImageLoading(true);
    try {
      const base64 = await fileToBase64(reportImageFile);
      setImageAnalysis(await analyzeReportImage(base64, reportImageFile.type || "image/png"));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Failed to analyze report image.");
    } finally {
      setImageLoading(false);
    }
  }

  // ------------------------------------------------------------------
  // Shared sections (rendered inside whichever mode is active)
  // ------------------------------------------------------------------

  const captureCard = (
    <Card>
      <CardHeader>
        <CardTitle>Capture</CardTitle>
        <CardDescription>
          One tap starts the microphone. The copilot attributes each line automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SpeakerControl
          auto={autoSpeaker}
          speaker={speaker}
          onAuto={() => setAutoSpeaker(true)}
          onPick={setSpeaker}
        />
        {autoSpeaker ? (
          <p className="text-2xs leading-relaxed text-faint">
            Auto: lines that tell symptoms are marked <span className="font-medium text-muted">patient</span>; clinical
            or informing lines are marked <span className="font-medium text-muted">doctor</span>.
          </p>
        ) : null}

        <div className="space-y-1.5">
          <label className="label block" htmlFor="consult-language">Input language</label>
          <select
            id="consult-language"
            value={language}
            onChange={(e) => changeLanguage(e.target.value)}
            className={inputClass}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-2xs text-faint">Output is normalised to English.</p>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-inset px-3 py-2.5">
          <input
            type="checkbox"
            checked={consentGiven}
            onChange={handleConsentToggle}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--color-accent,#6d9ee8)]"
            aria-label="Patient consents to recording"
          />
          <span className="text-2xs leading-relaxed text-muted">
            <span className="font-medium text-fg">Patient consent obtained</span> — the patient agrees to this
            consultation being recorded and analysed on this device. Audio is transcribed in the browser; transcripts
            are de-identified before storage.
          </span>
        </label>
        {consentNotice ? (
          <p className="text-2xs font-medium leading-relaxed text-danger-strong">{consentNotice}</p>
        ) : null}

        <Button
          onClick={handleMicToggle}
          variant={isListening ? "destructive" : "default"}
          size="lg"
          className={cn("w-full", isListening && "animate-ring-pulse")}
          title={!consentGiven && !isListening ? "Confirm patient consent first" : undefined}
        >
          {isListening ? (
            <MicOff className="h-4 w-4" strokeWidth={1.9} />
          ) : (
            <Mic className="h-4 w-4" strokeWidth={1.9} />
          )}
          {isListening ? "Stop listening" : "Start listening"}
        </Button>

        {isListening ? (
          <>
            <p className="flex items-center gap-2 text-2xs text-danger-strong">
              <Radio className="h-3 w-3 animate-pulse-soft" strokeWidth={2} />
              {speechActive ? "Hearing you — keep going" : "Capturing audio — speak naturally"}
            </p>
            {/* Two readings on one track: the fill is the smoothed level the
                recogniser is working with, the hairline after it is the peak
                of the current frame, so a clipped plosive is visible even
                when the average stays low. */}
            <div
              className="relative h-1.5 w-full overflow-hidden rounded-full border border-line bg-inset"
              role="meter"
              aria-label="Microphone level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(micLevel * 100)}
              aria-valuetext={`${Math.round(micLevel * 100)} percent, peak ${Math.round(micPeak * 100)} percent`}
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-75",
                  speechActive ? "bg-ok" : "bg-accent/70"
                )}
                style={{ width: `${Math.max(2, Math.round(micLevel * 100))}%` }}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-y-0 w-px transition-[left] duration-75",
                  micPeak >= 0.92 ? "bg-danger" : "bg-fg/40"
                )}
                style={{ left: `${Math.round(micPeak * 100)}%` }}
              />
            </div>
            {micHint ? (
              <p className="text-2xs leading-relaxed text-warn-strong">{micHint}</p>
            ) : null}
          </>
        ) : null}

        {micState === "denied" ? (
          <p className="text-2xs leading-relaxed text-danger-strong">
            Microphone blocked. Allow it in browser site settings, then start listening again.
          </p>
        ) : null}

        {lastHeard ? (
          <div className="rounded-lg border border-line bg-inset px-3 py-2.5">
            <p className="label">Last captured</p>
            <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted">{lastHeard}</p>
          </div>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Stream status</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );

  const manualCard = (
    <Card>
      <CardHeader>
        <CardTitle>Manual entry</CardTitle>
        <CardDescription>Lines typed here join the same transcript and analysis as the audio.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          placeholder="Type a transcript line instead of speaking…"
          className="min-h-[84px]"
        />
        <Button type="button" variant="outline" className="w-full" disabled={!draft.trim()} onClick={submitDraft}>
          <Send className="h-4 w-4" strokeWidth={1.9} />
          Submit line
        </Button>

        <div className="space-y-2 border-t border-line pt-4">
          <label className="label block" htmlFor="consult-report">Test / report context</label>
          <Textarea
            id="consult-report"
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            rows={3}
            placeholder="e.g. Troponin I: 0.05 ng/mL, LDL 168 mg/dL, LVEF 35%"
            className="min-h-[80px]"
          />
          <Button type="button" variant="outline" size="sm" onClick={handleScreenReport} disabled={labLoading}>
            {labLoading ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ScanLine className="h-3.5 w-3.5" strokeWidth={1.9} />
            )}
            {labLoading ? "Screening…" : "Check against reference ranges"}
          </Button>
          {labError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Report screening</AlertTitle>
              <AlertDescription>{labError}</AlertDescription>
            </Alert>
          ) : null}
          {labResult ? (
            <div className="animate-fade-up space-y-2 rounded-lg border border-line bg-inset p-3">
              <p className="text-2xs font-medium leading-relaxed text-muted">{labResult.message}</p>
              {[...labResult.text_flags, ...labResult.values].map((flag) => (
                <div
                  key={flag.key}
                  className={cn(
                    "rounded-md border p-2.5",
                    flag.severity === "critical"
                      ? "border-danger/50 bg-danger/[0.07]"
                      : flag.severity === "abnormal"
                        ? "border-warn/50 bg-warn/[0.06]"
                        : "border-line bg-elev/50"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-fg">
                      {flag.name}
                      {flag.value_text ? (
                        <span className="num ml-1.5 text-muted">{flag.value_text} {flag.unit ?? ""}</span>
                      ) : null}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {flag.computed ? (
                        <Badge
                          variant="outline"
                          title="Worked out from the values the report printed — the report did not print this number."
                        >
                          computed
                        </Badge>
                      ) : null}
                      <Badge variant={flag.severity === "critical" ? "destructive" : flag.severity === "abnormal" ? "warn" : "ok"} dot>
                        {flag.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  </div>
                  {flag.reference ? (
                    <p className="mt-0.5 text-2xs text-faint">Reference: {flag.reference}</p>
                  ) : null}
                  {flag.explanation ? (
                    <p className="mt-1 text-2xs leading-relaxed text-muted">{flag.explanation}</p>
                  ) : null}
                  {flag.computed && flag.derivation ? (
                    <p className="mt-1 text-2xs italic text-faint" title={flag.derivation}>
                      Derived: {flag.derivation}
                    </p>
                  ) : flag.matched_text ? (
                    <p className="mt-1 truncate text-2xs italic text-faint" title={flag.matched_text}>
                      From: “{flag.matched_text}”
                    </p>
                  ) : null}
                </div>
              ))}
              {!labResult.summary.parsed ? null : (
                <p className="pt-1 text-2xs leading-relaxed text-faint">
                  Flags are reference-range checks, not diagnoses — interpret with the clinical picture.
                </p>
              )}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );

  const visitDetailsCard = (
    <Card>
      <CardHeader>
        <CardTitle>Patient details</CardTitle>
        <CardDescription>
          Head the exported report and sharpen the live medication safety screen — allergies, history and current
          medications are screened against every line as it is spoken. Fields left blank are reported as gaps.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          className={inputClass}
          value={patientName}
          onChange={(e) => setPatientName(e.target.value)}
          placeholder="Patient name"
          aria-label="Patient name"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputClass}
            value={patientAge}
            onChange={(e) => setPatientAge(e.target.value)}
            placeholder="Age"
            aria-label="Patient age"
            inputMode="numeric"
          />
          <select
            className={inputClass}
            value={patientGender}
            onChange={(e) => setPatientGender(e.target.value)}
            aria-label="Patient gender"
          >
            <option value="">Gender…</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
          </select>
        </div>
        <select
          className={inputClass}
          value={patientRace}
          onChange={(e) => setPatientRace(e.target.value)}
          aria-label="Patient race or ethnicity"
          title={RACE_HINT}
        >
          <option value="">Race / ethnicity…</option>
          {RACE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputClass}
            type="date"
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
            aria-label="Visit date"
          />
          <input
            className={inputClass}
            value={doctorName}
            onChange={(e) => setDoctorName(e.target.value)}
            placeholder="Doctor name"
            aria-label="Doctor name"
          />
        </div>
        <input
          className={inputClass}
          value={chiefComplaint}
          onChange={(e) => setChiefComplaint(e.target.value)}
          placeholder="Chief complaint (auto: detected concepts)"
          aria-label="Chief complaint"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputClass}
            value={allergies}
            onChange={(e) => setAllergies(e.target.value)}
            placeholder="Allergies (aspirin…)"
            aria-label="Known allergies"
          />
          <select
            className={inputClass}
            value={pregnancy}
            onChange={(e) => setPregnancy(e.target.value as "" | "yes" | "no")}
            aria-label="Pregnancy status"
          >
            <option value="">Pregnancy status…</option>
            <option value="no">Not pregnant</option>
            <option value="yes">Pregnant / breastfeeding</option>
          </select>
        </div>
        <input
          className={inputClass}
          value={conditions}
          onChange={(e) => setConditions(e.target.value)}
          placeholder="Conditions & history (prior MI, stent 2023, asthma…)"
          aria-label="Conditions and history"
        />
        <input
          className={inputClass}
          value={currentMedications}
          onChange={(e) => setCurrentMedications(e.target.value)}
          placeholder="Current medications (names or brands)"
          aria-label="Current medications"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputClass}
            value={bpSystolic}
            onChange={(e) => setBpSystolic(e.target.value)}
            placeholder="Systolic BP (mmHg)"
            inputMode="numeric"
            aria-label="Systolic blood pressure in mmHg"
          />
          <input
            className={inputClass}
            value={bpDiastolic}
            onChange={(e) => setBpDiastolic(e.target.value)}
            placeholder="Diastolic BP (mmHg)"
            inputMode="numeric"
            aria-label="Diastolic blood pressure in mmHg"
          />
          <input
            className={inputClass}
            value={heartRate}
            onChange={(e) => setHeartRate(e.target.value)}
            placeholder="Heart rate (bpm)"
            inputMode="numeric"
            aria-label="Heart rate in beats per minute"
          />
          <select
            className={inputClass}
            value={killip}
            onChange={(e) => setKillip(e.target.value)}
            aria-label="Killip class"
          >
            <option value="">Killip class…</option>
            <option value="I">Killip I</option>
            <option value="II">Killip II</option>
            <option value="III">Killip III</option>
            <option value="IV">Killip IV</option>
          </select>
        </div>
      </CardContent>
    </Card>
  );

  const saveCard = (
    <Card>
      <CardHeader>
        <CardTitle>Finish &amp; save</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button onClick={handleSaveVisit} size="lg" className="w-full" disabled={saving || lines.length === 0}>
          {saving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.9} />
          ) : savedId !== null ? (
            <BadgeCheck className="h-4 w-4" strokeWidth={1.9} />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} />
          )}
          {saving ? "Saving visit…" : savedId !== null ? "Visit saved" : "Save visit & export PDF"}
        </Button>
        {voiceNotice ? <p className="text-2xs font-medium text-accent">{voiceNotice}</p> : null}
        <Button type="button" variant="outline" className="w-full" onClick={handleSoapNote} disabled={soapLoading}>
          {soapLoading ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" strokeWidth={1.9} />
          )}
          {soapLoading ? "Structuring note…" : "Generate SOAP note"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={handleFhirExport}
          disabled={fhirExporting}
          title="Download the structured findings as a FHIR R4 Bundle (Patient, Encounter, Condition, Observation, AllergyIntolerance, MedicationStatement, DetectedIssue, DocumentReference)"
        >
          {fhirExporting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Share2 className="h-4 w-4" strokeWidth={1.9} />
          )}
          {fhirExporting ? "Building FHIR bundle…" : "Export FHIR JSON"}
        </Button>
        {fhirError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>FHIR export</AlertTitle>
            <AlertDescription>{fhirError}</AlertDescription>
          </Alert>
        ) : null}
        {fhirOutcome ? (
          <div className="animate-fade-up space-y-1.5 rounded-lg border border-line bg-inset p-3">
            <p className="text-xs font-medium text-fg">
              {fhirOutcome.fileName} downloaded —{" "}
              {Object.entries(fhirOutcome.counts)
                .map(([resourceType, count]) => `${count} ${resourceType}`)
                .join(", ")}
            </p>
            {fhirOutcome.missing.map((gap) => (
              <p key={gap} className="text-2xs leading-relaxed text-faint">
                Not represented: {gap}
              </p>
            ))}
            {fhirOutcome.caveats.map((caveat) => (
              <p key={caveat} className="text-2xs leading-relaxed text-faint">
                Caveat: {caveat}
              </p>
            ))}
            <p className="border-t border-line pt-1.5 text-2xs italic leading-relaxed text-faint">
              {fhirOutcome.disclaimer}
            </p>
          </div>
        ) : null}
        {soapError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>SOAP note</AlertTitle>
            <AlertDescription>{soapError}</AlertDescription>
          </Alert>
        ) : null}
        {soapNote ? (
          <div className="animate-fade-up space-y-2.5 rounded-lg border border-line bg-inset p-3">
            {(
              [
                ["S — Subjective", soapNote.subjective],
                ["O — Objective", soapNote.objective],
                ["A — Assessment", soapNote.assessment],
                ["P — Plan", soapNote.plan]
              ] as [string, string[]][]
            ).map(([section, items]) => (
              <div key={section}>
                <p className="label">{section}</p>
                <ul className="mt-1 space-y-0.5">
                  {items.map((item) => (
                    <li key={item} className="text-2xs leading-relaxed text-muted">• {item}</li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="border-t border-line pt-2 text-2xs italic leading-relaxed text-faint">{soapNote.note}</p>
          </div>
        ) : null}
        <p className="text-2xs leading-relaxed text-faint">
          One click downloads the structured report as a PDF and stores the visit in your records — transcript, detected
          concepts, guidance and body map included. A patient name makes it findable on the Patients page.
        </p>

        {savedId !== null ? (
          <Alert variant="success">
            <BadgeCheck />
            <AlertTitle>Visit saved</AlertTitle>
            <AlertDescription>
              The PDF downloaded and the record is in your account. Open History → Consultations to review or re-export it.
            </AlertDescription>
          </Alert>
        ) : null}

        {saveError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Save failed</AlertTitle>
            <AlertDescription>{saveError}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );

  const transcriptCard = (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 border-b border-line pb-4">
        <div>
          <CardTitle>Transcript</CardTitle>
          <CardDescription className="mt-1">
            <span className="num">{lines.length}</span> line{lines.length === 1 ? "" : "s"} captured
            {awaitingCopilot ? (
              <span className="ml-2 inline-flex items-center gap-1 text-accent">
                <LoaderCircle className="h-3 w-3 animate-spin" strokeWidth={2} />
                copilot refining…
              </span>
            ) : null}
          </CardDescription>
        </div>
        <Button size="icon" variant="ghost" aria-label="Clear transcript" onClick={clearTranscript}>
          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="h-[320px] space-y-3 overflow-y-auto pr-1">
          {lines.length === 0 && !interimText ? (
            <EmptyState
              icon={Mic}
              title="Waiting for the first line"
              description="Speak into the microphone or type an entry. Concepts, risk and the body map update after every line."
              className="h-full"
            />
          ) : (
            <>
              {lines.map((line) => (
                <div
                  key={line.id}
                  className={cn(
                    "max-w-[86%] animate-slide-in rounded-xl border px-3.5 py-2.5",
                    line.speaker === "patient"
                      ? "ml-auto border-accent/20 bg-accent/[0.07]"
                      : "mr-auto border-line bg-elev/70"
                  )}
                >
                  <div className="mb-1 flex items-center gap-2">
                    <span
                      className={cn(
                        "text-[10px] font-semibold uppercase tracking-[0.12em]",
                        line.speaker === "patient" ? "text-accent" : "text-faint"
                      )}
                    >
                      {line.speaker}
                    </span>
                    <span className="num text-[10px] text-faint">{line.timestamp}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-muted">{line.text}</p>
                </div>
              ))}
              {interimText ? (
                <div className="ml-auto max-w-[86%] rounded-xl border border-dashed border-accent/30 bg-accent/[0.04] px-3.5 py-2.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">listening</span>
                  <p className="mt-1 text-sm italic leading-relaxed text-muted">{interimText}</p>
                </div>
              ) : null}
              {!interimText && listeningHint && isListening ? (
                <p className="text-center text-2xs italic leading-relaxed text-faint">{listeningHint}</p>
              ) : null}
            </>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          {symptoms.length === 0 ? (
            <p className="text-2xs text-faint">Detected concepts appear here the moment a line is captured.</p>
          ) : (
            symptoms.map((symptom) => {
              const fromThisLine = lastLineReading?.symptoms.includes(symptom);
              const matchedPhrase = fromThisLine ? lastLineReading?.matched?.[symptom] : undefined;
              const canCorrect = Boolean(matchedPhrase && !matchedPhrase.startsWith("(learned"));
              return (
                <span key={symptom} className="inline-flex items-center overflow-hidden rounded-md">
                  <Badge variant="secondary" dot>
                    {symptom}
                  </Badge>
                  {canCorrect ? (
                    <button
                      type="button"
                      title={`Mark "${matchedPhrase}" as not a symptom — PulseIQ stops matching it for your account`}
                      aria-label={`Mark ${matchedPhrase} as not a symptom`}
                      disabled={correcting === symptom}
                      onClick={() => void markNotASymptom(symptom, matchedPhrase as string)}
                      className="-ml-1.5 rounded-md border border-line bg-elev px-1.5 py-0.5 text-2xs text-faint transition-colors hover:border-danger/40 hover:text-danger-strong"
                    >
                      ×
                    </button>
                  ) : null}
                </span>
              );
            })
          )}
          {lastLineReading?.learnedHit ? (
            <Badge variant="info" className="items-center">
              {Object.values(lastLineReading.matched).some((m) => m.endsWith("(learned)"))
                ? "learned phrase used"
                : "suppressed by learned rule"}
            </Badge>
          ) : null}
        </div>
        {correctedNotice ? (
          <p className="mt-1 text-2xs font-medium text-ok-strong">{correctedNotice}</p>
        ) : null}
      </CardContent>
    </Card>
  );

  const guidancePanels: { title: string; icon: typeof Mic; items: string[] }[] = [
    { title: "Suggested questions", icon: Stethoscope, items: doctorQuestions },
    { title: "Recommended tests", icon: ListChecks, items: recommendedTests },
    { title: "Diagnostic direction", icon: HeartPulse, items: diagnosticImpression },
    { title: "Next steps", icon: CheckCircle2, items: nextSteps }
  ];

  const confidence = capture.planConfidence;
  const sources = capture.suggestionSources;

  const confidenceBadge = confidence ? (
    <span
      title={confidence.reason}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium",
        confidence.insufficient_information === "true"
          ? "border-danger/40 bg-danger/10 text-danger-strong"
          : confidence.confidence === "high"
            ? "border-ok/40 bg-ok/10 text-ok-strong"
            : confidence.confidence === "moderate"
              ? "border-accent/40 bg-accent/10 text-accent"
              : "border-line2 bg-elev text-muted"
      )}
    >
      {confidence.insufficient_information === "true"
        ? "Not enough information yet"
        : `Confidence: ${confidence.confidence}`}
    </span>
  ) : null;

  const guidanceGrid = (
    <div className="grid gap-4 sm:grid-cols-2">
      {guidancePanels.map((panel) => (
        <Card key={panel.title}>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2">
                <panel.icon className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                {panel.title}
              </span>
              {panel.title === "Suggested questions" ? confidenceBadge : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {panel.items.length === 0 ? (
              <p className="text-2xs text-faint">Awaiting input…</p>
            ) : (
              <ul className="space-y-2.5">
                {panel.items.map((item) => (
                  <li key={item} className="flex gap-2 text-xs leading-relaxed text-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-line2" />
                    <span className="min-w-0">
                      {item}
                      {sources[item] ? (
                        <span
                          className="mt-0.5 block text-2xs leading-snug text-faint"
                          title="The guideline or reason behind this suggestion"
                        >
                          <Sparkles className="mr-1 inline h-2.5 w-2.5" strokeWidth={2} />
                          {sources[item]}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {panel.title === "Next steps" && safetyNote ? (
              <p className="mt-3 border-t border-line pt-3 text-2xs italic leading-relaxed text-faint">{safetyNote}</p>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );

  // Live medication safety screen: the same deterministic rules as the
  // Medication review page, recomputed server-side for every line from the
  // visit details recorded above plus everything said so far — so a drug named
  // out loud, a condition mentioned in passing or a lab value read from the
  // note changes the screen while the consultation is still happening.
  const medicationSafetyCard = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Pill className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          Medication safety
          {awaitingCopilot ? <LoaderCircle className="h-3 w-3 animate-spin text-faint" strokeWidth={2} /> : null}
        </CardTitle>
        <CardDescription className="mt-1">
          Options, blocks and interactions for this patient, rebuilt with every line from what has been said and the
          details recorded above. Nothing here is stored.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!medicationReview ? (
          <p className="text-2xs italic leading-relaxed text-faint">
            {awaitingCopilot
              ? "Screening this line against the visit details — the safety screen lands with the line, the copilot plan follows."
              : "Record a symptom, drug, condition, allergy or laboratory line and the screen fills from the encounter."}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={URGENCY_TONE[medicationReview.pathway.urgency]} dot>
                {medicationReview.pathway.urgency}
              </Badge>
              <span className="text-2xs text-muted">
                {medicationReview.recommendations.length} option(s) · {medicationReview.contraindicated.length} blocked ·{" "}
                {medicationReview.interaction_alerts.length} interaction(s)
              </span>
            </div>

            {/* Deterministic scores (ADR-020): the urgency above is graded from
                these, so they are shown with the block they produced. */}
            <RiskScoresStrip scores={medicationReview.risk_scores} />
            {medicationReview.pathway.drivers?.length ? (
              <p className="text-2xs text-faint">
                Decided by: {medicationReview.pathway.drivers.join(" · ")}
              </p>
            ) : null}

            {medicationReview.allergy_alerts.map((alert) => (
              <Alert key={alert.drug} variant="destructive">
                <Ban />
                <AlertTitle>
                  {alert.drug} blocked — reported allergy: {alert.matched_terms.join(", ")}
                </AlertTitle>
                <AlertDescription>{alert.alternative}</AlertDescription>
              </Alert>
            ))}

            {medicationReview.contraindicated.slice(0, 2).map((item) => (
              <Alert
                key={item.drug}
                variant={item.severity === "absolute" ? "destructive" : "warning"}
              >
                <ShieldAlert />
                <AlertTitle className="flex flex-wrap items-center gap-2">
                  {item.drug}
                  <Badge variant={item.severity === "absolute" ? "destructive" : "warn"}>
                    {item.severity === "absolute" ? "Do not use" : "Review first"}
                  </Badge>
                  {item.already_documented ? <Badge variant="secondary">already documented</Badge> : null}
                </AlertTitle>
                <AlertDescription>
                  {item.blocks[0] ? <p>{item.blocks[0].note}</p> : <p>{item.note}</p>}
                  {item.already_documented ? (
                    <p className="mt-1">Already on this list — review and consider stopping, don't re-start.</p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ))}
            {medicationReview.contraindicated.length > 2 ? (
              <p className="text-2xs text-faint">
                + {medicationReview.contraindicated.length - 2} more blocked — open Medication review for the full list.
              </p>
            ) : null}

            {medicationReview.interaction_alerts.slice(0, 2).map((alert) => (
              <Alert
                key={alert.pair.join("-")}
                variant={alert.severity === "major" ? "destructive" : "warning"}
              >
                <AlertTriangle />
                <AlertTitle className="flex flex-wrap items-center gap-2">
                  {alert.pair.map((side) => side.replace(/_/g, " ")).join(" + ")}
                  <Badge variant={alert.severity === "major" ? "destructive" : "warn"}>{alert.severity}</Badge>
                </AlertTitle>
                <AlertDescription>{alert.note}</AlertDescription>
              </Alert>
            ))}
            {medicationReview.interaction_alerts.length > 2 ? (
              <p className="text-2xs text-faint">
                + {medicationReview.interaction_alerts.length - 2} more interaction(s).
              </p>
            ) : null}

            {medicationReview.recommendations.length ? (
              <div>
                <p className="label">Options so far</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {medicationReview.recommendations.slice(0, 4).map((rec) => (
                    <Badge
                      key={rec.drug}
                      variant={rec.status === "already-documented" ? "secondary" : "info"}
                      title={[rec.dose_note, ...rec.triggered_by.map((reason) => `Because: ${reason}`)].join("\n")}
                    >
                      {rec.drug}
                      {rec.status === "already-documented" ? " (on record)" : ""}
                    </Badge>
                  ))}
                  {medicationReview.recommendations.length > 4 ? (
                    <span className="self-center text-2xs text-faint">
                      +{medicationReview.recommendations.length - 4} more
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {medicationReview.missing_information.length ? (
              <ul className="space-y-1 border-t border-line pt-2.5">
                {medicationReview.missing_information.slice(0, 3).map((line) => (
                  <li key={line} className="flex gap-1.5 text-2xs leading-relaxed text-faint">
                    <Info className="mt-px h-2.5 w-2.5 shrink-0" strokeWidth={2} />
                    {line}
                  </li>
                ))}
              </ul>
            ) : null}

            <p className="border-t border-line pt-2 text-2xs italic leading-relaxed text-faint">
              {medicationReview.disclaimer}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );

  const bodyMapColumn = (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Body pain map</CardTitle>
          <CardDescription className="mt-1">Accumulates every location reported across the encounter.</CardDescription>
        </CardHeader>
        <CardContent>
          <BodyPainDiagram insights={bodyInsights} gender={patientGender} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <MapPin className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
            Detected regions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {bodyInsights.length === 0 ? (
            <p className="text-2xs text-faint">No pain location described yet.</p>
          ) : (
            bodyInsights.map((insight) => (
              <div key={insight.region} className="rounded-lg border border-line bg-inset p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-fg">{insight.label}</p>
                  <Badge variant={insight.urgency === "high" ? "destructive" : insight.urgency === "moderate" ? "warn" : "ok"} dot>
                    {insight.urgency}
                  </Badge>
                </div>
                <p className="mt-1.5 text-2xs leading-relaxed text-muted">{insight.possibleFactors[0]}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListChecks className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
            Pain characteristics
          </CardTitle>
          <CardDescription className="mt-1">
            Character, duration, triggers and radiation — extracted from the patient's own words.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(
            [
              ["Character", capture.painCharacteristics.character],
              ["Duration", capture.painCharacteristics.duration],
              ["Triggers / relief", capture.painCharacteristics.triggers],
              ["Radiation", capture.painCharacteristics.radiation]
            ] as [string, string[]][]
          ).map(([label, values]) => (
            <div key={label} className="rounded-lg border border-line bg-inset p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-faint">{label}</p>
                {values.length === 0 ? (
                  <span className="text-2xs italic text-faint">not stated yet</span>
                ) : null}
              </div>
              {values.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {values.map((value) => (
                    <Badge key={value} variant="secondary">{value}</Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          <p className="text-2xs leading-relaxed text-faint">
            Empty means the transcript hasn't covered it yet — ask, don't assume.
          </p>
        </CardContent>
      </Card>

      {medicationSafetyCard}

      {capture.medicalEntities.medications.length > 0 ||
      capture.medicalEntities.durations.length > 0 ||
      capture.medicalEntities.risk_factors.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <BadgeCheck className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
              Extracted entities
            </CardTitle>
            <CardDescription className="mt-1">Medications, durations and risk factors heard in the transcript.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {capture.medicalEntities.medications.length > 0 ? (
              <div>
                <p className="label">Medications</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {capture.medicalEntities.medications.map((med) => (
                    <Badge key={med.name} variant="info">
                      {med.name}{med.dose_mg ? ` ${med.dose_mg} mg` : ""}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
            {capture.medicalEntities.risk_factors.length > 0 ? (
              <div>
                <p className="label">Risk factors</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {capture.medicalEntities.risk_factors.map((factor) => (
                    <Badge key={factor} variant="warn" dot>{factor}</Badge>
                  ))}
                </div>
              </div>
            ) : null}
            {capture.medicalEntities.durations.length > 0 ? (
              <div>
                <p className="label">Durations</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {capture.medicalEntities.durations.map((duration) => (
                    <Badge key={duration} variant="secondary">{duration}</Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {cardiacRegions.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Cardiac hypotheses</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {cardiacRegions.map((entry: CardiacRegionEntry) => (
              <div key={entry.region} className="rounded-lg border border-line bg-inset p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-fg">{entry.region}</p>
                  <Badge
                    variant={entry.likelihood === "high" ? "destructive" : entry.likelihood === "moderate" ? "warn" : "ok"}
                    dot
                  >
                    {entry.likelihood}
                  </Badge>
                </div>
                <p className="mt-1.5 text-2xs leading-relaxed text-muted">{entry.clinical_note}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );

  // Narrative screening + report image — the old screening page, folded in.
  const assessRow = (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-accent" strokeWidth={1.75} />
            Assess a narrative
          </CardTitle>
          <CardDescription className="mt-1">
            Paste or dictate the whole story for a scored risk estimate with the reasoning attached.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleScreen} className="space-y-4">
            <Textarea
              value={screenText}
              onChange={(e) => setScreenText(e.target.value)}
              placeholder="e.g. Tightness in the centre of my chest for two days, brought on by climbing stairs and relieved within a few minutes of resting."
              rows={4}
              className="min-h-[104px]"
            />
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((example) => (
                <button
                  key={example.chip}
                  type="button"
                  title={example.text}
                  onClick={() => setScreenText(example.text)}
                  className="rounded-full border border-line bg-elev/60 px-3 py-1.5 text-xs text-muted transition-colors duration-150 hover:border-accent/40 hover:bg-accent/10 hover:text-accent"
                >
                  {example.chip}
                </button>
              ))}
            </div>

            {screenError ? (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Screening</AlertTitle>
                <AlertDescription>{screenError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex justify-end border-t border-line pt-4">
              <Button type="submit" disabled={screenLoading}>
                {screenLoading ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" strokeWidth={1.9} />
                )}
                {screenLoading ? "Scoring…" : "Run screening"}
              </Button>
            </div>
          </form>

          {screenResult ? (
            <div className="animate-fade-up space-y-4 border-t border-line pt-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile
                  label="Probability"
                  value={`${(screenResult.probability * 100).toFixed(1)}%`}
                  tone={screenResult.risk_level === "High" ? "danger" : screenResult.risk_level === "Medium" ? "warn" : "accent"}
                />
                <StatTile label="Band" value={screenResult.risk_level} hint="Escalation guidance" />
                <StatTile
                  label="Verdict"
                  value={screenResult.prediction === 1 ? "Flagged" : "Clear"}
                  tone={screenResult.prediction === 1 ? "danger" : "ok"}
                />
                <StatTile label="Concepts" value={screenResult.symptoms.length} hint="Normalised terms" />
              </div>

              {screenResult.symptoms.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {screenResult.symptoms.map((symptom) => (
                    <Badge key={symptom} variant="secondary" dot>
                      {symptom}
                    </Badge>
                  ))}
                </div>
              ) : null}

              <div className="rounded-lg border border-line bg-inset p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-xs text-muted">
                    <Sparkles className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                    Written interpretation of this result
                  </p>
                  <Button onClick={handleInterpret} disabled={insightsLoading} variant="outline" size="sm">
                    {insightsLoading ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                    )}
                    {insightsLoading ? "Writing…" : "Interpret"}
                  </Button>
                </div>
                {insightsError ? (
                  <Alert variant="destructive" className="mt-3">
                    <AlertCircle />
                    <AlertTitle>Interpretation unavailable</AlertTitle>
                    <AlertDescription>{insightsError}</AlertDescription>
                  </Alert>
                ) : null}
                {insights ? (
                  <p className="mt-3 animate-fade-in whitespace-pre-wrap border-t border-line pt-3 text-sm leading-relaxed text-muted">
                    {insights}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ImageUp className="h-4 w-4 text-accent" strokeWidth={1.75} />
            Read a lab report or scan
          </CardTitle>
          <CardDescription className="mt-1">
            Upload a photograph of a report to pull out findings, suggested tests and red flags.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp"
              onChange={(e) => setReportImageFile(e.target.files?.[0] ?? null)}
              className="block w-full cursor-pointer rounded-lg border border-line bg-inset px-3 py-2 text-xs text-muted transition-colors file:mr-3 file:rounded-md file:border-0 file:bg-elev file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-fg hover:border-line2"
            />
            <Button onClick={handleAnalyzeImage} disabled={imageLoading} variant="outline" className="shrink-0">
              {imageLoading ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <ScanLine className="h-4 w-4" strokeWidth={1.9} />
              )}
              Analyze image
            </Button>
          </div>

          <p className="flex items-start gap-2 text-2xs leading-relaxed text-faint">
            <Info className="mt-px h-3 w-3 shrink-0" strokeWidth={1.75} />
            Image reading needs a vision model through Ollama or a Gemini key. Everything else works without either.
          </p>

          {imageError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Image analysis</AlertTitle>
              <AlertDescription>{imageError}</AlertDescription>
            </Alert>
          ) : null}

          {imageAnalysis ? (
            <div className="animate-fade-up space-y-4 rounded-lg border border-line bg-inset p-4">
              <div>
                <p className="label">Summary</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{imageAnalysis.summary}</p>
              </div>
              {imageAnalysis.key_findings.length > 0 ? (
                <div>
                  <p className="label">Key findings</p>
                  <ul className="mt-1.5 space-y-1">
                    {imageAnalysis.key_findings.map((item) => (
                      <li key={item} className="flex gap-2 text-xs leading-relaxed text-muted">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-line2" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {imageAnalysis.recommended_tests.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {imageAnalysis.recommended_tests.map((item) => (
                    <Badge key={item} variant="info">
                      {item}
                    </Badge>
                  ))}
                </div>
              ) : null}
              {imageAnalysis.red_flags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {imageAnalysis.red_flags.map((item) => (
                    <Badge key={item} variant="destructive" dot>
                      {item}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        icon={Stethoscope}
        title="Consultation"
        description="One screen for the whole encounter: speak or type, watch concepts, risk and the body map update instantly, screen a narrative, then save the visit in one click."
        actions={
          <>
            <Badge variant={connected ? "ok" : "destructive"} dot>
              {connected ? "Realtime connected" : "Offline"}
            </Badge>
            <RiskPill level={riskLevel} />
          </>
        }
      />

      <Tabs value={mode} onValueChange={(value) => setMode(value as "quick" | "full")}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="quick">
              <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
              Quick consult
            </TabsTrigger>
            <TabsTrigger value="full">
              <User className="h-3.5 w-3.5" strokeWidth={1.75} />
              Full consult
            </TabsTrigger>
          </TabsList>
          {mode === "quick" ? (
            <p className="text-2xs text-faint">
              Audio-first: everything typed here is already in the transcript. Switch to Full consult for patient details.
            </p>
          ) : (
            <p className="text-2xs text-faint">Synced with Quick consult — the transcript and analysis are the same.</p>
          )}
        </div>

        <TabsContent value="quick">
          <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)_288px]">
            <div className="space-y-5">
              {captureCard}
              {manualCard}
              {saveCard}
              <LearningPanel />
            </div>
            <div className="space-y-5">
              {transcriptCard}
              {guidanceGrid}
            </div>
            {bodyMapColumn}
          </div>
        </TabsContent>

        <TabsContent value="full">
          <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)_288px]">
            <div className="space-y-5">
              {visitDetailsCard}
              {manualCard}
              {saveCard}
              <LearningPanel />
            </div>
            <div className="space-y-5">
              {transcriptCard}
              {guidanceGrid}
            </div>
            {bodyMapColumn}
          </div>
        </TabsContent>
      </Tabs>

      <div className="mt-5">{assessRow}</div>
    </div>
  );
}
