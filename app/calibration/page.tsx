"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { eyeAspectRatio, LEFT_EYE, RIGHT_EYE } from "@/lib/ear";
import { useCalibration } from "@/hooks/useCalibration";
import CameraView from "@/components/CameraView";
import styles from "./calibration.module.css";
import { skipCalibration } from "@/lib/settingsStorage";

const MAX_FAILURES = 3;

export default function CalibrationPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const { status, progress, result, error, failures, start, addSample } =
    useCalibration();

  const [ear, setEar] = useState<number | null>(null);
  const [modelStatus, setModelStatus] = useState("Chargement du modèle...");
  const [ready, setReady] = useState(false);

  // La boucle MediaPipe ne tourne qu'une fois : on lui donne toujours
  // la dernière version de addSample via une ref.
  const addSampleRef = useRef(addSample);
  useEffect(() => {
    addSampleRef.current = addSample;
  }, [addSample]);

  useEffect(() => {
    let landmarker: FaceLandmarker | null = null;
    let raf = 0;
    let stream: MediaStream | null = null;
    let cancelled = false;

    async function init() {
      const fileset = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
      );
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        },
        runningMode: "VIDEO",
        numFaces: 1,
      });

      stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (cancelled || !videoRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        landmarker?.close();
        return;
      }
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setModelStatus("Caméra prête");
      setReady(true);

      const loop = () => {
        const video = videoRef.current;
        if (video && landmarker && video.readyState >= 2) {
          const res = landmarker.detectForVideo(video, performance.now());
          const lm = res.faceLandmarks[0];

          if (lm) {
            const right = eyeAspectRatio(RIGHT_EYE.map((i) => lm[i]));
            const left = eyeAspectRatio(LEFT_EYE.map((i) => lm[i]));
            const avg = (left + right) / 2;
            setEar(avg);
            addSampleRef.current(avg); // ← LA LIGNE QUE TU AVAIS FORWARDÉE
          } else {
            setEar(null);
            addSampleRef.current(null);
          }
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    }

    init().catch(() =>
      setModelStatus("Erreur : caméra ou modèle indisponible"),
    );

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
    };
  }, []);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Calibration de vos yeux</h1>

      <CameraView
        videoRef={videoRef}
        ear={ear}
        closedFor={0}
        noFaceFor={0}
        status={modelStatus}
      />

      {status === "idle" && (
        <>
          <p className={styles.text}>
            Placez-vous face à la caméra, bien éclairé, et regardez devant vous
            normalement (clignez naturellement) pendant 15 secondes.
          </p>
          <button
            type="button"
            className={styles.button}
            onClick={start}
            disabled={!ready}
          >
            Démarrer la calibration
          </button>
        </>
      )}

      {status === "collecting" && (
        <>
          <p className={styles.text}>
            Regardez devant vous, ne bougez pas trop...
          </p>
          <div className={styles.bar}>
            <div className={styles.fill} style={{ width: `${progress}%` }} />
          </div>
        </>
      )}

      {status === "saving" && <p className={styles.text}>Enregistrement...</p>}

      {status === "done" && result && (
        <>
          <p className={styles.text}>
            Calibration terminée. EAR yeux ouverts :{" "}
            <strong>{result.baselineEar.toFixed(3)}</strong> · seuil
            personnalisé : <strong>{result.earThreshold.toFixed(3)}</strong>
          </p>
          <button
            type="button"
            className={styles.button}
            onClick={() => router.push("/monitor")}
          >
            Aller à la surveillance
          </button>
        </>
      )}

      {status === "error" && (
        <>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button type="button" className={styles.button} onClick={start}>
            Recommencer
          </button>

          {failures >= MAX_FAILURES && (
            <>
              <p className={styles.text}>
                La calibration a échoué {failures} fois. Vous pouvez continuer
                avec les valeurs par défaut, mais la détection sera moins
                précise pour votre visage. Vous pourrez recalibrer plus tard
                depuis les réglages.
              </p>
              <button
                type="button"
                className={styles.button}
                onClick={() => {
                  skipCalibration();
                  router.push("/monitor");
                }}
              >
                Continuer avec les valeurs par défaut
              </button>
            </>
          )}
        </>
      )}
    </main>
  );
}
