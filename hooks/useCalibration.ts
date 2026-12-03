"use client";

import { useCallback, useRef, useState } from "react";
import { computeCalibration, type CalibrationResult } from "@/lib/calibration";
import type { Thresholds } from "@/lib/types";

const DURATION_MS = 15_000; // 30 secondes de calibration

export type CalibrationStatus =
  | "idle"
  | "collecting"
  | "saving"
  | "done"
  | "error";

export function useCalibration() {
  const [status, setStatus] = useState<CalibrationStatus>("idle");
  const [progress, setProgress] = useState(0); // 0 à 100
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusRef = useRef<CalibrationStatus>("idle");
  const samples = useRef<number[]>([]);
  const startedAt = useRef(0);
  const [failures, setFailures] = useState(0);

  const changeStatus = (s: CalibrationStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  const start = useCallback(() => {
    samples.current = [];
    startedAt.current = Date.now();
    setProgress(0);
    setResult(null);
    setError(null);
    changeStatus("collecting");
  }, []);

const finish = useCallback(async () => {
  changeStatus("saving");

  const fail = (message: string) => {
    setError(message);
    setFailures((n) => n + 1);
    changeStatus("error");
  };

  const res = computeCalibration(samples.current);
  if (!res) {
    fail(
      "Visage mal détecté. Placez-vous face à la caméra, avec une bonne lumière, et recommencez.",
    );
    return;
  }

  try {
    const getRes = await fetch("/api/settings");
    if (!getRes.ok) throw new Error("Lecture des réglages impossible.");
    const { thresholds } = (await getRes.json()) as {
      thresholds: Thresholds;
    };

    const putRes = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        thresholds: { ...thresholds, earThreshold: res.earThreshold },
        calibrated: true,
      }),
    });
    if (!putRes.ok) {
      const data = await putRes.json().catch(() => null);
      throw new Error(data?.error ?? "Sauvegarde impossible.");
    }

    setFailures(0);
    setResult(res);
    changeStatus("done");
  } catch (e) {
    fail(e instanceof Error ? e.message : "Erreur inconnue.");
  }
}, []);

  // À appeler à chaque frame avec l'EAR courant (ou null si pas de visage)
  const addSample = useCallback(
    (ear: number | null) => {
      if (statusRef.current !== "collecting") return;

      if (ear !== null && Number.isFinite(ear)) samples.current.push(ear);

      const elapsed = Date.now() - startedAt.current;
      setProgress(Math.min(100, Math.round((elapsed / DURATION_MS) * 100)));

      if (elapsed >= DURATION_MS) void finish();
    },
    [finish],
  );

return { status, progress, result, error, failures, start, addSample };
}