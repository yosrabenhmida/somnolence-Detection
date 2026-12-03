"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SRAlternative {
  transcript: string;
}
interface SREvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<SRAlternative>>;
}
interface SRInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type SRCtor = new () => SRInstance;

function getCtor(): SRCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SRCtor;
    webkitSpeechRecognition?: SRCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // enlève les accents
    .replace(/['’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Phrases qui valident « je suis réveillé » (comparées sans accents)
const PATTERNS = [
  "je vais bien",
  "ca va",
  "c est bon",
  "je suis reveille",
  "reveille",
  "je suis la",
  // si tu mets lang = "ar-TN" :
  "فايق",
  "فاقت",
  "راني فايق",
  "لاباس",
].map(normalize);

export type VoiceStatus = "idle" | "listening";

export function useVoiceConfirm(onConfirmed: () => void, lang = "fr-FR") {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [heard, setHeard] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SRInstance | null>(null);
  const cbRef = useRef(onConfirmed);

  useEffect(() => {
    cbRef.current = onConfirmed;
  }, [onConfirmed]);

  const stop = useCallback(() => {
    recRef.current?.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) {
      setError("Reconnaissance vocale non supportée : utilise Chrome.");
      return;
    }
    setError(null);
    setHeard("");

    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript + " ";
      }
      setHeard(text.trim());
      if (PATTERNS.some((p) => normalize(text).includes(p))) {
        rec.onend = null;
        rec.abort();
        recRef.current = null;
        setStatus("idle");
        cbRef.current();
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") {
        setError("Micro refusé : autorise-le dans le navigateur.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        setError(`Erreur micro : ${e.error}`);
      }
      setStatus("idle");
    };
    rec.onend = () => {
      recRef.current = null;
      setStatus("idle");
    };

    recRef.current = rec;
    rec.start();
    setStatus("listening");
  }, [lang]);

  const toggle = useCallback(() => {
    if (recRef.current) stop();
    else start();
  }, [start, stop]);

  useEffect(
    () => () => {
      const rec = recRef.current;
      if (rec) {
        rec.onend = null;
        rec.abort();
      }
    },
    [],
  );

return { status, heard, error, toggle, start, stop };
}