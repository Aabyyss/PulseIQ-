import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RiskLevel } from "@/components/app/risk-pill";
import {
  describeMicError,
  meterHint,
  openMicStream,
  readMicFrame
} from "@/lib/audioInput";
import { getToken } from "@/lib/authSession";
import {
  deriveLocalClinicalGuidance,
  extractPainCharacteristics,
  inferBodyPainInsights,
  mergeInsights,
  type BodyPainInsight,
  type PainCharacteristics
} from "@/lib/bodyPain";
import { getConsultationSocketCandidates } from "@/lib/realtime";
import { fetchLearnedVocabulary, vitalsPayload, type VitalsInput } from "@/lib/api";
import type { MedicationReview, RealtimeConsultationEvent } from "@/lib/types";

/**
 * The visit details that make the live medication safety screen specific to
 * this patient. Read fresh on every line, so filling a field mid-consultation
 * changes the next update instead of waiting for a reconnect.
 */
export type LiveVisitContext = {
  age?: string;
  sex?: string;
  /** The pooled cohort equations need the model group, not an inference from wording. */
  race?: string;
  conditions?: string;
  allergies?: string;
  currentMedications?: string;
  pregnancy?: "" | "yes" | "no";
  /** Measured blood pressure, heart rate and Killip class, when the doctor records them. */
  vitals?: VitalsInput;
};

function splitList(value?: string): string[] {
  return (value ?? "")
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Wire shape of that context. Empty fields are omitted rather than sent as
 * "none": a gap the review can report is worth more than a false negative,
 * and an unset pregnancy select means "not recorded", not "not pregnant".
 */
function buildLivePatientContext(visit?: LiveVisitContext) {
  if (!visit) return undefined;
  return {
    age: (visit.age ?? "").trim() || undefined,
    sex: (visit.sex ?? "").trim() || undefined,
    race: (visit.race ?? "").trim() || undefined,
    conditions: splitList(visit.conditions),
    allergies: splitList(visit.allergies),
    current_medications: splitList(visit.currentMedications),
    pregnancy: visit.pregnancy === "yes" ? true : visit.pregnancy === "no" ? false : undefined,
    vitals: vitalsPayload(visit.vitals)
  };
}

export type TranscriptLine = {
  id: string;
  speaker: "doctor" | "patient";
  text: string;
  timestamp: string;
};

export type CardiacRegionEntry = RealtimeConsultationEvent["cardiac_regions"][number];

export const LANGUAGE_OPTIONS = [
  { label: "English", code: "en-US" },
  { label: "Urdu", code: "ur-PK" },
  { label: "Hindi", code: "hi-IN" },
  { label: "Arabic", code: "ar-SA" },
  { label: "Korean", code: "ko-KR" },
  { label: "French", code: "fr-FR" },
  { label: "Spanish", code: "es-ES" },
  { label: "German", code: "de-DE" },
  { label: "Chinese (Mandarin)", code: "zh-CN" }
];

type LineAckEvent = {
  kind: "line_ack";
  speaker: "doctor" | "patient";
  transcript: string;
  original_transcript?: string;
  symptoms?: string[];
  /** 1-based line number on this connection (see RealtimeConsultationEvent). */
  line_seq?: number;
  /**
   * The medication safety screen for this line, computed on the instant ack
   * (ADR-018). The model-free half of the copilot, so it does not wait for the
   * tens-of-seconds plan the `analysis` frame follows with — which then
   * refreshes the same review with the diagnosis band and the translation.
   */
  medication_review?: MedicationReview;
  matched_phrases?: Record<string, string>;
  learned_generation?: number;
  learned_count?: number;
  learned_hit?: boolean;
};

/** What the extractor made of the most recent captured line — feeds the teach UI. */
export type LastLineReading = {
  text: string;
  symptoms: string[];
  matched: Record<string, string>;
  learnedHit: boolean;
};

const MAX_LINES = 200;

/*
 * Hands-free spoken commands. Matched against every final result BEFORE it
 * can become a transcript line, so a command is never documented as part of
 * the encounter. Urdu variants cover the phrasings an Urdu speaker would
 * naturally say ("save karo", "saf karo").
 */
type VoiceCommand = "save-visit" | "clear-transcript";

const VOICE_COMMANDS: { command: VoiceCommand; patterns: RegExp[] }[] = [
  {
    command: "save-visit",
    patterns: [
      /\bsave\s+(?:this\s+)?(?:the\s+)?visit\b/,
      /\bsave\s+(?:this\s+)?(?:the\s+)?consultation\b/,
      /\bfinish\s+(?:and\s+save|the\s+visit|the\s+consultation)\b/,
      /\bend\s+(?:the\s+)?visit\s+(?:and\s+save)\b/,
      /\bsave\s+(?:ye|yeh|this)?\s*(?:visit|karo|kar)\b/,
      /\bvisit\s+save\s+karo\b/
    ]
  },
  {
    command: "clear-transcript",
    patterns: [
      /\bclear\s+(?:the\s+)?transcript\b/,
      /\bstart\s+(?:a\s+)?(?:new|fresh)\s+(?:visit|consultation|transcript)\b/,
      /\bclear\s+(?:sab|karo|kar)\b/,
      /\bsaf\s+karo\b/, /\bsaaf\s+karo\b/
    ]
  }
];

function matchVoiceCommand(text: string): VoiceCommand | null {
  const normalized = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  for (const entry of VOICE_COMMANDS) {
    if (entry.patterns.some((pattern) => pattern.test(normalized))) return entry.command;
  }
  return null;
}

/*
 * Who-is-speaking heuristic: the patient tells or informs about symptoms in
 * the first person ("it pains in my heart", "mujhe chakkar aa rahe hain");
 * the clinician informs about the case ("the patient reports…", "on
 * examination…", "start a troponin"). Counted cues decide per line; a
 * symptom-style fragment with no cue at all reads as the patient.
 */
const PATIENT_SPEECH_CUES = [
  /\bi\b/, /\bim\b/, /\bi'm\b/, /\bive\b/, /\bi've\b/, /\bill\b/, /\bi'll\b/, /\bmy\b/, /\bme\b/, /\bmine\b/, /\bmyself\b/,
  /\bmujhe\b/, /\bmera\b/, /\bmeri\b/, /\bmeray\b/, /\bmere\b/, /\bmain(?:\s+(?:ne|ko|se))?\b/, /\bmera?\b/,
  /\bje\b/, /\bjeo\b/, /\bnae\b/, /\bnaui\b/, /\bmaneun\b/
];
const DOCTOR_SPEECH_CUES = [
  /\bpatient\b/, /\b(?:his|her|their)\s+history\b/, /\bpresents?\b/, /\bcomplain(?:s|ing)?\s+of\b/,
  /\bon\s+examination\b/, /\bauscultation\b/, /\bvitals?\b/, /\bbp\b/, /\bstethoscope\b/,
  /\bdiagnos(?:is|e)\b/, /\bimpression\b/, /\brecommend\b/, /\breferr?(?:al|ing)\b/, /\badmit\b/,
  /\bprescrib\w*/, /\bdosage\b/, /\bmg\s+daily\b/, /\borders?\b/, /\blet'?s\s+(?:start|check|order)\b/,
  /\byou\s+(?:should|need|have|can)\b/, /\bprint\b/, /\bsave\s+this\b/
];

function detectSpeaker(text: string, fallback: "doctor" | "patient"): "doctor" | "patient" {
  const lower = ` ${text.toLowerCase()} `;
  let patientScore = 0;
  let doctorScore = 0;
  PATIENT_SPEECH_CUES.forEach((cue) => {
    if (cue.test(lower)) patientScore += 1;
  });
  DOCTOR_SPEECH_CUES.forEach((cue) => {
    if (cue.test(lower)) doctorScore += 2; // clinical cues are rarer and more decisive
  });
  if (patientScore > 0 && doctorScore === 0) return "patient";
  if (doctorScore > 0 && patientScore === 0) return "doctor";
  if (patientScore > 0 && doctorScore > 0) return "patient"; // symptom-telling wins the tie
  return fallback;
}

/**
 * One capture engine for the whole consultation flow, replacing the two
 * near-duplicate implementations in the old live-copilot and workflow pages.
 *
 * Local-first: every line instantly appends to the transcript, the body map
 * accumulates across the whole encounter (a later line never wipes earlier
 * regions), and regex symptoms from the server's line ack appear without
 * waiting for the LLM. The full copilot plan arrives separately as an
 * analysis event once the local model finishes.
 */
export function useConsultationCapture(getVisitContext?: () => LiveVisitContext) {
  const visitContextRef = useRef(getVisitContext);
  visitContextRef.current = getVisitContext;

  const [speaker, setSpeakerState] = useState<"doctor" | "patient">("patient");
  const [autoSpeaker, setAutoSpeakerState] = useState(true);
  const [language, setLanguageState] = useState("en-US");
  const [isListening, setIsListening] = useState(false);
  const [micState, setMicState] = useState<"idle" | "granted" | "denied">("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [micPeak, setMicPeak] = useState(0);
  const [micHint, setMicHint] = useState("");
  const [speechActive, setSpeechActive] = useState(false);
  const [connected, setConnected] = useState(false);
  const [awaitingCopilot, setAwaitingCopilot] = useState(false);
  const [error, setError] = useState("");
  const [lastHeard, setLastHeard] = useState("");
  const [interimText, setInterimText] = useState("");
  const [listeningHint, setListeningHint] = useState("");
  const [lastVoiceCommand, setLastVoiceCommand] = useState<{ command: VoiceCommand; seq: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [reportText, setReportText] = useState("");

  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [bodyInsights, setBodyInsights] = useState<BodyPainInsight[]>([]);
  const [painCharacteristics, setPainCharacteristics] = useState<PainCharacteristics>({
    character: [],
    duration: [],
    triggers: [],
    radiation: []
  });
  const [riskLevel, setRiskLevel] = useState<RiskLevel>("Low");
  const [doctorQuestions, setDoctorQuestions] = useState<string[]>([]);
  const [recommendedTests, setRecommendedTests] = useState<string[]>([]);
  const [diagnosticImpression, setDiagnosticImpression] = useState<string[]>([]);
  const [nextSteps, setNextSteps] = useState<string[]>([]);
  const [patientRecommendations, setPatientRecommendations] = useState<string[]>([]);
  const [safetyNote, setSafetyNote] = useState("");
  const [cardiacRegions, setCardiacRegions] = useState<CardiacRegionEntry[]>([]);
  // Hallucination guard: source per suggestion + honest plan confidence.
  const [suggestionSources, setSuggestionSources] = useState<Record<string, string>>({});
  const [planConfidence, setPlanConfidence] = useState<{
    confidence: "low" | "moderate" | "high";
    insufficient_information: "true" | "false";
    reason: string;
  } | null>(null);
  const [medicalEntities, setMedicalEntities] = useState<{
    medications: { name: string; dose_mg?: string | null; matched: string }[];
    durations: string[];
    risk_factors: string[];
  }>({ medications: [], durations: [], risk_factors: [] });
  // Live medication safety screen — recomputed server-side per line from the
  // encounter so far plus this visit's recorded details.
  const [medicationReview, setMedicationReview] = useState<MedicationReview | null>(null);

  // The safety screen is rebuilt for every line, so a copilot plan that lands
  // after a newer line's screen must not rewind it — plans call the local model
  // and arrive seconds late. Line numbers only climb, which makes the order
  // decidable; clearing the transcript also drops anything still in flight.
  const seenLineSeqRef = useRef(0);
  const suppressedThroughSeqRef = useRef(0);

  const applyMedicationReview = useCallback(
    (review?: MedicationReview | null, seq?: number) => {
      if (typeof seq === "number") {
        seenLineSeqRef.current = Math.max(seenLineSeqRef.current, seq);
      }
      // A frame without a review never blanks the screen, and an older frame
      // never replaces a newer one.
      if (!review) return;
      if (typeof seq === "number") {
        if (seq < seenLineSeqRef.current || seq <= suppressedThroughSeqRef.current) return;
      }
      setMedicationReview(review);
    },
    []
  );

  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const keepListeningRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const linesRef = useRef<TranscriptLine[]>([]);
  const speakerRef = useRef(speaker);
  const autoSpeakerRef = useRef(autoSpeaker);
  const languageRef = useRef(language);
  const reportTextRef = useRef(reportText);
  const analysisSeqRef = useRef(0);

  speakerRef.current = speaker;
  autoSpeakerRef.current = autoSpeaker;
  languageRef.current = language;
  reportTextRef.current = reportText;

  const speechSupported = useMemo(
    () => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    []
  );

  // ------------------------------------------------------------------
  // Insight accumulation — over the FULL transcript, never just a line
  // ------------------------------------------------------------------
  const recomputeBodyInsights = useCallback(() => {
    const allText = linesRef.current.map((line) => line.text).join(" ");
    const incoming = inferBodyPainInsights(allText, reportTextRef.current);
    setBodyInsights((prev) => mergeInsights(prev, incoming, allText));
    // OPQRST characteristics follow the same accumulate-over-full-transcript
    // rule so a later line never wipes earlier answers.
    setPainCharacteristics(extractPainCharacteristics(`${allText} ${reportTextRef.current}`));
  }, []);

  // Self-learning state — refreshed from line acks and the vocabulary API.
  const [learnedCount, setLearnedCount] = useState(0);
  const [learnedGeneration, setLearnedGeneration] = useState(0);
  const [lastLineReading, setLastLineReading] = useState<LastLineReading | null>(null);

  const refreshLearned = useCallback(async () => {
    try {
      const vocab = await fetchLearnedVocabulary();
      setLearnedCount(vocab.phrases.length + vocab.suppressions.length);
      setLearnedGeneration(vocab.generation);
    } catch {
      /* learning indicator is cosmetic; never block capture */
    }
  }, []);

  const addSymptoms = useCallback((found: string[]) => {
    if (!found.length) return;
    setSymptoms((prev) => {
      const next = new Set(prev.map((s) => s.toLowerCase()));
      let changed = false;
      found.forEach((s) => {
        const key = s.toLowerCase();
        if (!next.has(key)) {
          next.add(key);
          changed = true;
        }
      });
      return changed ? Array.from(next) : prev;
    });
  }, []);

  // ------------------------------------------------------------------
  // Realtime socket — candidate fallback like the old workflow page
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let activeSocket: WebSocket | null = null;

  const handleAck = (payload: LineAckEvent) => {
    addSymptoms(payload.symptoms ?? []);
    // Show the safety screen with the line that produced it: the ack carries
    // the deterministic review, the analysis frame only refines it.
    applyMedicationReview(payload.medication_review, payload.line_seq);
    recomputeBodyInsights();
    setLastLineReading({
      text: payload.original_transcript?.trim() || payload.transcript,
      symptoms: payload.symptoms ?? [],
      matched: payload.matched_phrases ?? {},
      learnedHit: Boolean(payload.learned_hit)
    });
    if (typeof payload.learned_count === "number") setLearnedCount(payload.learned_count);
    if (typeof payload.learned_generation === "number") setLearnedGeneration(payload.learned_generation);
  };

    const handleAnalysis = (payload: RealtimeConsultationEvent) => {
      const seq = ++analysisSeqRef.current;
      setAwaitingCopilot(false);
      addSymptoms(payload.symptoms ?? []);
      recomputeBodyInsights();

      // Normalise the displayed line to the English translation.
      const original = payload.original_transcript?.trim();
      const english = payload.transcript?.trim();
      if (original && english && original.toLowerCase() !== english.toLowerCase()) {
        setLines((prev) => {
          const next = [...prev];
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].text.trim().toLowerCase() === original.toLowerCase()) {
              next[i] = { ...next[i], text: english };
              linesRef.current = next;
              break;
            }
          }
          return next;
        });
      }

      setRiskLevel(payload.diagnosis?.risk_level ?? "Low");
      setDoctorQuestions(payload.ai_copilot?.doctor_questions ?? payload.doctor_next_questions ?? []);
      setRecommendedTests(payload.ai_copilot?.recommended_tests ?? []);
      setDiagnosticImpression(payload.ai_copilot?.diagnostic_impression ?? []);
      setNextSteps(payload.ai_copilot?.next_steps ?? payload.patient_recommendations ?? []);
      setPatientRecommendations(payload.patient_recommendations ?? []);
      setSafetyNote(payload.ai_copilot?.safety_note ?? "");
      setCardiacRegions(payload.cardiac_regions ?? []);
      setSuggestionSources(payload.ai_copilot?.suggestion_sources ?? {});
      setPlanConfidence(payload.ai_copilot?.confidence ?? null);
      if (payload.medical_entities) setMedicalEntities(payload.medical_entities);
      applyMedicationReview(payload.medication_review, payload.line_seq);
      return seq;
    };

    const onMessage = (event: MessageEvent) => {
      let payload: (LineAckEvent | RealtimeConsultationEvent) & { kind?: string };
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!payload.kind && "error" in payload && payload.error) {
        setError(String(payload.error));
        setAwaitingCopilot(false);
        return;
      }
      if (payload.kind === "line_ack") {
        handleAck(payload as LineAckEvent);
      } else {
        handleAnalysis(payload as RealtimeConsultationEvent);
      }
    };

    const tryConnect = (candidates: string[]) => {
      if (cancelled || candidates.length === 0) {
        setConnected(false);
        setError(
          "Realtime engine offline — on-device triage guidance is active. Start the PulseIQ backend on port 8000 for the full copilot."
        );
        return;
      }
      const token = getToken();
      const ws = new WebSocket(candidates[0] + (token ? `?token=${encodeURIComponent(token)}` : ""));
      let opened = false;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        opened = true;
        activeSocket = ws;
        wsRef.current = ws;
        setConnected(true);
        setError(""); // a later reconnect must clear an earlier failure banner
        ws.onmessage = onMessage;
      };
      ws.onerror = () => {
        if (opened || cancelled) return;
        ws.close();
        tryConnect(candidates.slice(1));
      };
      ws.onclose = () => {
        if (cancelled || !opened) return;
        setConnected(false);
      };
    };

    tryConnect(getConsultationSocketCandidates());

    return () => {
      cancelled = true;
      activeSocket?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------
  // Sending lines
  // ------------------------------------------------------------------
  const pushLine = useCallback(
    (text: string, lineSpeaker: "doctor" | "patient") => {
      const entry: TranscriptLine = {
        id: crypto.randomUUID(),
        speaker: lineSpeaker,
        text,
        timestamp: new Date().toLocaleTimeString()
      };
      const next = [...linesRef.current, entry].slice(-MAX_LINES);
      linesRef.current = next;
      setLines(next);
      recomputeBodyInsights();
    },
    [recomputeBodyInsights]
  );

  const sendLine = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setInterimText("");
      setLastHeard(trimmed);
      setError("");

      // What was said before this line, as the clinician sees it (already
      // translated line by line). The server appends its own translation of
      // this line, so the medication screen reads the whole encounter — and a
      // cleared transcript sends nothing, which is exactly what it means.
      const priorTranscript = linesRef.current.map((line) => line.text).join("\n");
      // Attribute the line: auto-detected from the wording, or the manual
      // toggle when auto-detection is switched off.
      const lineSpeaker = autoSpeakerRef.current
        ? detectSpeaker(trimmed, speakerRef.current)
        : speakerRef.current;
      setSpeakerState(lineSpeaker);
      pushLine(trimmed, lineSpeaker);

      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        const localPlan = deriveLocalClinicalGuidance(
          inferBodyPainInsights(linesRef.current.map((l) => l.text).join(" "), reportTextRef.current)
        );
        setDoctorQuestions(localPlan.doctorQuestions);
        setRecommendedTests(localPlan.recommendedTests);
        setNextSteps(localPlan.nextSteps);
        setDiagnosticImpression(["Local mode: backend disconnected — showing on-device triage hints only."]);
        setError("Realtime engine offline — on-device triage guidance is active.");
        return;
      }
      setAwaitingCopilot(true);
      wsRef.current.send(
        JSON.stringify({
          speaker: lineSpeaker,
          text: trimmed,
          report_text: reportTextRef.current,
          language_code: languageRef.current,
          transcript: priorTranscript,
          patient: buildLivePatientContext(visitContextRef.current?.())
        })
      );
    },
    [pushLine]
  );

  const submitDraft = useCallback(() => {
    const value = draft.trim();
    if (!value) return;
    setDraft("");
    sendLine(value);
  }, [draft, sendLine]);

  const clearTranscript = useCallback(() => {
    linesRef.current = [];
    setLines([]);
    setSymptoms([]);
    setBodyInsights([]);
    setInterimText("");
    setListeningHint("");
    setAwaitingCopilot(false);
    setRiskLevel("Low");
    setPainCharacteristics({ character: [], duration: [], triggers: [], radiation: [] });
    setDoctorQuestions([]);
    setRecommendedTests([]);
    setDiagnosticImpression([]);
    setNextSteps([]);
    setPatientRecommendations([]);
    setSafetyNote("");
    setCardiacRegions([]);
    setSuggestionSources({});
    setPlanConfidence(null);
    setMedicalEntities({ medications: [], durations: [], risk_factors: [] });
    setMedicationReview(null);
    // Any plan still in flight belongs to a line that is no longer on screen.
    suppressedThroughSeqRef.current = seenLineSeqRef.current;
  }, []);

  // ------------------------------------------------------------------
  // Speech capture — permission, metering + interim results
  // ------------------------------------------------------------------
  /*
   * The microphone is opened once. This one stream serves the permission
   * prompt, the level meter and the "is the input working?" check; it used to
   * be two — a preflight stream that was closed immediately, then a second for
   * the analyser — and the browser is free to pick a different device for each
   * request, so the bar could be metering a microphone the recogniser was not
   * listening to. It also asks for the processed feed (echo cancellation,
   * noise suppression, automatic gain), which is what keeps a clinic room's
   * fan and keyboard out of the transcript.
   */
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterStreamRef = useRef<MediaStream | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const smoothLevelRef = useRef(0);
  const hintRef = useRef("");
  /** When a speech-level frame was last seen, for the "is it hearing me?" hint. */
  const lastSpeechAtRef = useRef(0);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    meterStreamRef.current?.getTracks().forEach((track) => track.stop());
    meterStreamRef.current = null;
    analyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close();
    }
    audioCtxRef.current = null;
    smoothLevelRef.current = 0;
    hintRef.current = "";
    setMicLevel(0);
    setMicPeak(0);
    setMicHint("");
    setSpeechActive(false);
  }, []);

  const startMeter = useCallback(async (): Promise<boolean> => {
    // Without an analyser the recogniser still opens the mic itself, so a
    // missing AudioContext is not a reason to refuse to listen.
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) return true;
    try {
      const stream = await openMicStream();
      setMicState("granted");
      const ctx = new AudioContext();
      // Chrome hands back a suspended context when the page has not been
      // interacted with yet; without this the analyser reads a flat zero.
      void ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      meterStreamRef.current = stream;
      analyserRef.current = analyser;

      const buffer = new Uint8Array(analyser.fftSize);
      lastSpeechAtRef.current = performance.now();
      const tick = () => {
        const node = analyserRef.current;
        if (!node) return;
        node.getByteTimeDomainData(buffer);
        const frame = readMicFrame(buffer);
        // Attack fast (a word shows immediately), decay slowly (no flicker).
        smoothLevelRef.current =
          frame.level > smoothLevelRef.current
            ? smoothLevelRef.current + (frame.level - smoothLevelRef.current) * 0.45
            : smoothLevelRef.current + (frame.level - smoothLevelRef.current) * 0.08;
        setMicLevel(smoothLevelRef.current);
        setMicPeak(frame.peak);
        const speaking = frame.state === "good" || frame.state === "hot";
        setSpeechActive(speaking);
        const now = performance.now();
        if (speaking) lastSpeechAtRef.current = now;
        // Only re-render when the reading changes class, not on every frame.
        const hint = meterHint(frame, now - lastSpeechAtRef.current);
        if (hint !== hintRef.current) {
          hintRef.current = hint;
          setMicHint(hint);
        }
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
      return true;
    } catch (error) {
      const { message, denied } = describeMicError(error);
      if (denied) setMicState("denied");
      setError(message);
      return false;
    }
  }, []);

  const startListening = useCallback(async () => {
    if (!speechSupported) {
      setError("Speech recognition is not supported in this browser. Use Chrome or Edge.");
      return;
    }
    if (!window.isSecureContext) {
      setError("Microphone access requires localhost or an HTTPS secure context.");
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    setError("");
    // Open and meter the microphone first: if it cannot be opened there is no
    // point starting a recogniser that will fail on its own error path.
    const micOk = await startMeter();
    if (!micOk) return;

    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = true; // show words as they are spoken
    recognition.lang = languageRef.current;

    recognition.onresult = (event) => {
      const evt = event as SpeechRecognitionEvent & { resultIndex: number };
      let interim = "";
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        const result = evt.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          const trimmed = text.trim();
          if (!trimmed) continue;
          // ASR noise produces junk finals ("uh", "a", "mmm") that would
          // otherwise become transcript lines and dilute the analysis.
          const wordCount = trimmed.split(/\s+/).length;
          if (wordCount < 2 && !/[\u0600-\u06ff\uac00-\ud7af]/.test(trimmed) && trimmed.length < 4) {
            setLastHeard(trimmed);
            setListeningHint(
              /[\u0600-\u06ff]/.test(trimmed) || languageRef.current === "ur-PK"
                ? "واضح سنائی دیجیے — یہ سطر شامل نہیں ہوئی۔"
                : "That wasn't clear enough to include — try speaking a little closer to the mic."
            );
            continue;
          }
          // Commands execute without entering the encounter record.
          const command = matchVoiceCommand(trimmed);
          if (command) {
            // A seq stamp makes repeated commands distinguishable.
            setLastVoiceCommand({ command, seq: Date.now() });
            setInterimText("");
            if (command === "clear-transcript") clearTranscript();
            return;
          }
          setListeningHint("");
          sendLine(trimmed);
        } else {
          interim += text;
          setListeningHint("");
        }
      }
      setInterimText(interim.trim());
    };

    recognition.onerror = (event) => {
      const errorName = (event as Event & { error?: string }).error;
      if (errorName === "not-allowed" || errorName === "service-not-allowed") {
        setError("Microphone permission denied. Allow mic access in your browser site settings.");
        keepListeningRef.current = false;
        setIsListening(false);
        return;
      }
      if (errorName === "no-speech" || errorName === "aborted") {
        // Normal pauses: keep the session alive, surface a gentle hint only.
        setInterimText("");
        return;
      }
      if (errorName === "network") {
        setError("Speech service unreachable — check internet connectivity, then start listening again.");
        keepListeningRef.current = false;
        setIsListening(false);
        return;
      }
      if (!keepListeningRef.current) {
        setError("Microphone error. Check permissions and the selected input device.");
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      setInterimText("");
      if (keepListeningRef.current) {
        if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          try {
            recognition.start();
          } catch {
            setIsListening(false);
          }
        }, 250);
        return;
      }
      setIsListening(false);
    };

    try {
      recognition.start();
    } catch {
      setError("Could not start the microphone. Close other apps using it and try again.");
      stopMeter();
      return;
    }
    recognitionRef.current = recognition;
    keepListeningRef.current = true;
    setIsListening(true);
  }, [sendLine, clearTranscript, startMeter, stopMeter, speechSupported]);

  const stopListening = useCallback(() => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    keepListeningRef.current = false;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setInterimText("");
    setListeningHint("");
    setIsListening(false);
    stopMeter();
  }, [stopMeter]);

  const toggleListening = useCallback(() => {
    if (keepListeningRef.current) stopListening();
    else void startListening();
  }, [startListening, stopListening]);

  const setSpeaker = useCallback((role: "doctor" | "patient") => {
    setSpeakerState(role);
    setAutoSpeakerState(false); // a manual pick takes over attribution
  }, []);

  const setAutoSpeaker = useCallback((enabled: boolean) => {
    setAutoSpeakerState(enabled);
    if (enabled) setSpeakerState("patient"); // re-detect from the next line
  }, []);

  const changeLanguage = useCallback(
    (code: string) => {
      languageRef.current = code;
      setLanguageState(code);
      if (keepListeningRef.current) {
        // The recognizer reads lang at start(); restart with the new locale.
        keepListeningRef.current = false;
        recognitionRef.current?.stop();
        recognitionRef.current = null;
        window.setTimeout(() => {
          void startListening();
        }, 350);
      }
    },
    [startListening]
  );

  useEffect(
    () => () => {
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      keepListeningRef.current = false;
      recognitionRef.current?.stop();
      meterStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close();
      }
    },
    []
  );

  // Prime the learning indicator once on mount (ack messages keep it fresh).
  useEffect(() => {
    void refreshLearned();
  }, [refreshLearned]);

  return {
    // session controls
    speaker,
    setSpeaker,
    autoSpeaker,
    setAutoSpeaker,
    language,
    changeLanguage,
    isListening,
    toggleListening,
    startListening,
    stopListening,
    micState,
    speechSupported,
    // capture state
    lines,
    interimText,
    listeningHint,
    lastVoiceCommand,
    micLevel,
    micPeak,
    micHint,
    speechActive,
    lastHeard,
    draft,
    setDraft,
    submitDraft,
    sendLine,
    clearTranscript,
    reportText,
    setReportText,
    // engine state
    connected,
    awaitingCopilot,
    error,
    // analysis
    symptoms,
    riskLevel,
    bodyInsights,
    painCharacteristics,
    doctorQuestions,
    recommendedTests,
    diagnosticImpression,
    nextSteps,
    patientRecommendations,
    safetyNote,
    cardiacRegions,
    suggestionSources,
    planConfidence,
    medicalEntities,
    medicationReview,
    // self-learning
    learnedCount,
    learnedGeneration,
    lastLineReading,
    refreshLearned
  };
}
