"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { eyeAspectRatio, LEFT_EYE, RIGHT_EYE } from "@/lib/ear";
import { ESCALATION } from "@/lib/escalation";
import { PERCLOSCalculator } from "@/lib/perclos";
import { DrowsinessClassifier } from "@/lib/classifier";
import { EscalationManager, type EscalationAction } from "@/lib/escalation";
import { alarm } from "@/lib/alarm";
import { useBackgroundGap, useWakeLock } from "@/lib/useKeepAwake";
import type { AlertLevel, Thresholds } from "@/lib/types";
import CameraView from "@/components/CameraView";
import { LEVEL_COLORS } from "@/components/StatusBadge";
import styles from "./dashboard.module.css";
import { useRouter } from "next/navigation";
import { isCalibrated, loadThresholds } from "@/lib/settingsStorage";
import { useVoiceConfirm } from "@/hooks/useVoiceConfirm";

type OpenEpisode = {
  startedAt: number;
  maxLevel: "DROWSY" | "SLEEPY";
  notified: boolean;
  urgent: boolean;
};

function saveEpisode(ep: OpenEpisode, acknowledged: boolean) {
  const endedAt = Date.now();
  if (endedAt - ep.startedAt < 3000) return; // ignore les micro-épisodes
  fetch("/api/episodes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...ep, endedAt, acknowledged }),
    keepalive: true,
  }).catch(() => {});
}

if (typeof window !== "undefined") {
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    if (
      typeof args[0] === "string" &&
      args[0].includes("TensorFlow Lite XNNPACK delegate")
    ) {
      return;
    }
    originalError(...args);
  };
}

type AlertStage = EscalationAction | "OK";

async function postAlert(stage: AlertStage): Promise<string> {
  try {
    const r = await fetch("/api/alerts/escalate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    if (r.ok) {
      if (stage === "OK") return "Ton proche a été prévenu que tu vas bien.";
      return stage === "NOTIFY"
        ? "Notification envoyée sur le téléphone."
        : "Alerte URGENTE envoyée sur le téléphone.";
    }
    if (r.status === 401) return "Session expirée : reconnecte-toi.";
    if (r.status === 429)
      return "Message déjà envoyé il y a peu (limite anti-spam).";
    return `Échec de l'envoi (code ${r.status}).`;
  } catch {
    return "Échec de l'envoi : serveur injoignable.";
  }
}

const RING_LENGTH = 628.3; // 2 * PI * 100

function VigilanceRing({ open, color }: { open: number; color: string }) {
  const value = Math.max(0, Math.min(1, open));
  return (
    <div className={styles.ring}>
      <svg
        width="230"
        height="230"
        viewBox="0 0 230 230"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="115" cy="115" r="100" stroke="#1d2530" strokeWidth="16" />
        <circle
          cx="115"
          cy="115"
          r="100"
          stroke={color}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${value * RING_LENGTH} ${RING_LENGTH}`}
          transform="rotate(-90 115 115)"
          style={{ transition: "stroke-dasharray 0.4s, stroke 0.3s" }}
        />
      </svg>
      <div className={styles.ringCenter}>
        <span className={styles.ringValue}>{Math.round(value * 100)} %</span>
        <span className={styles.ringLabel}>yeux ouverts</span>
      </div>
    </div>
  );
}

function statusText(level: AlertLevel, stage: EscalationAction | null) {
  if (stage === "URGENT")
    return {
      title: "Alerte urgente envoyée",
      text: "Ton proche a reçu une alerte urgente. Confirme dès que tu peux que tu vas bien.",
    };
  if (stage === "NOTIFY")
    return {
      title: "Ton proche a été prévenu",
      text:
        level === "NORMAL"
          ? "Tu sembles réveillé. Confirme pour le rassurer."
          : "Réveille-toi, puis confirme que tu vas bien.",
    };
  if (level === "SLEEPY")
    return {
      title: "Tu t'endors !",
      text: "Réveille-toi. Dis « je suis réveillé » ou appuie sur le bouton.",
    };
  if (level === "DROWSY")
    return {
      title: "Tu as l'air fatigué",
      text: "Pense à faire une pause. Confirme quand tu es de nouveau bien réveillé.",
    };
  return {
    title: "Tout va bien",
    text: "La surveillance est active. Rien à faire de ton côté.",
  };
}

export default function MonitorPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const calcRef = useRef<PERCLOSCalculator | null>(null);
  const escalationRef = useRef<EscalationManager | null>(null);
  const alertSentRef = useRef(false);
  const episodeRef = useRef<OpenEpisode | null>(null);
  const wakeLock = useWakeLock();
  const { gap, dismiss } = useBackgroundGap();

  const [ear, setEar] = useState<number | null>(null);
  const [perclos, setPerclos] = useState(0);
  const [closedFor, setClosedFor] = useState(0);
  const [noFaceFor, setNoFaceFor] = useState(0);
  const [level, setLevel] = useState<AlertLevel>("NORMAL");
  const [status, setStatus] = useState("Chargement du modèle...");
  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  const [active, setActive] = useState<Thresholds | null>(null);
  const [lastStage, setLastStage] = useState<EscalationAction | null>(null);
  const [audioReady, setAudioReady] = useState(false);

  // Bouton « Je vais bien » : coupe l'alarme, remet tout à zéro, prévient le proche
  const confirmAwake = async () => {
    calcRef.current?.reset();
    escalationRef.current?.reset();
    alarm.stop();
    if (episodeRef.current) {
      saveEpisode(episodeRef.current, true);
      episodeRef.current = null;
    }
    setLastStage(null);

    if (alertSentRef.current) {
      alertSentRef.current = false;
      setAlertMsg("Envoi de la confirmation...");
      setAlertMsg(await postAlert("OK"));
    } else {
      setAlertMsg(null);
    }
  };

  const voice = useVoiceConfirm(confirmAwake, "fr-FR");

  // Un seul geste de l'utilisateur suffit pour débloquer le son et le micro
  useEffect(() => {
    const unlock = () => {
      alarm.enable();
      setAudioReady(true);
      navigator.mediaDevices
        ?.getUserMedia({ audio: true })
        .then((s) => s.getTracks().forEach((t) => t.stop()))
        .catch(() => {});
    };
    const nav = navigator as Navigator & {
      userActivation?: { hasBeenActive: boolean };
    };
    let timer = 0;
    if (nav.userActivation?.hasBeenActive) {
      timer = window.setTimeout(unlock, 0); // déjà un clic avant (login, calibration)
    } else {
      window.addEventListener("pointerdown", unlock, { once: true });
      window.addEventListener("keydown", unlock, { once: true });
    }
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      alarm.disable();
    };
  }, []);

  useEffect(() => {
    let landmarker: FaceLandmarker | null = null;
    let raf = 0;
    let stream: MediaStream | null = null;
    let cancelled = false;

    async function init() {
      // Seuils de l'utilisateur, lus dans la base via /api/settings
      if (!(await isCalibrated())) {
        router.replace("/calibration");
        return;
      }

      const th = await loadThresholds();
      if (cancelled) return;
      setActive(th);

      const calc = new PERCLOSCalculator(th.windowSeconds * 1000);
      const classifier = new DrowsinessClassifier(th);
      const escalation = new EscalationManager(ESCALATION);
      calcRef.current = calc;
      escalationRef.current = escalation;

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
      setStatus("Détection en cours");

      let lastFace = performance.now();

      const loop = () => {
        const video = videoRef.current;
        if (video && landmarker && video.readyState >= 2) {
          const now = performance.now();
          const res = landmarker.detectForVideo(video, now);
          const lm = res.faceLandmarks[0];

          let effective: AlertLevel;
          let eyesClosedNow: boolean;

          if (lm) {
            lastFace = now;
            const right = eyeAspectRatio(RIGHT_EYE.map((i) => lm[i]));
            const left = eyeAspectRatio(LEFT_EYE.map((i) => lm[i]));
            const avg = (left + right) / 2;

            eyesClosedNow = avg < th.earThreshold;
            calc.add(now, eyesClosedNow);
            effective = classifier.classify(calc);

            setEar(avg);
            setPerclos(calc.perclos());
            setClosedFor(calc.closedSeconds());
            setNoFaceFor(0);
          } else {
            calc.reset();
            const missing = (now - lastFace) / 1000;
            // visage absent trop longtemps : on ne peut plus surveiller, donc alerte
            effective =
              missing >= ESCALATION.noFaceSeconds ? "SLEEPY" : "NORMAL";
            eyesClosedNow = true;

            setEar(null);
            setPerclos(0);
            setClosedFor(0);
            setNoFaceFor(missing);
          }

          setLevel(effective);
          alarm.set(effective);
          const ep = episodeRef.current;
          if (effective !== "NORMAL") {
            if (!ep) {
              episodeRef.current = {
                startedAt: Date.now(),
                maxLevel: effective,
                notified: false,
                urgent: false,
              };
            } else if (effective === "SLEEPY") {
              ep.maxLevel = "SLEEPY";
            }
          } else if (ep) {
            saveEpisode(ep, false);
            episodeRef.current = null;
          }

          const action = escalation.update(now, effective, eyesClosedNow);
          if (action) {
            alertSentRef.current = true;
            setLastStage(action);
            if (episodeRef.current) {
              episodeRef.current.notified = true;
              if (action === "URGENT") episodeRef.current.urgent = true;
            }
            postAlert(action).then(setAlertMsg);
          }
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    }

    init().catch(() => setStatus("Erreur : caméra ou modèle indisponible"));

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
      alarm.stop();
      if (episodeRef.current) {
        saveEpisode(episodeRef.current, false);
        episodeRef.current = null;
      }
    };
  }, [router]);

  const color = LEVEL_COLORS[level];
  const notified = lastStage === "NOTIFY" || lastStage === "URGENT";
  const urgent = lastStage === "URGENT";
  // Le bouton reste visible tant qu'une alarme sonne ou qu'une alerte n'a pas été confirmée
  const needsAck = level !== "NORMAL" || lastStage !== null;

  const { title: headline, text: detail } = statusText(level, lastStage);

  const steps = [
    { label: "Alarme sonore", on: needsAck },
    { label: "Proche prévenu", on: notified },
    { label: "Alerte urgente", on: urgent },
  ];

  // L'écoute vocale démarre toute seule pendant une alerte, et s'arrête après
  const {
    status: voiceStatus,
    error: voiceError,
    start: startVoice,
    stop: stopVoice,
  } = voice;
  useEffect(() => {
    if (!needsAck) {
      if (voiceStatus === "listening") stopVoice();
      return;
    }
    if (!audioReady || voiceStatus !== "idle" || voiceError) return;
    const t = setTimeout(startVoice, 400);
    return () => clearTimeout(t);
  }, [needsAck, audioReady, voiceStatus, voiceError, startVoice, stopVoice]);

  return (
    <main
      className={styles.page}
      style={{ "--accent": color } as CSSProperties}
    >
      <header className={styles.header}>
        <h1 className={styles.title}>Surveillance du conducteur</h1>
        <span className={styles.live}>
          <span className={styles.dot} />
          {status}
        </span>
      </header>

      {!audioReady && (
        <div className={styles.banner} role="status">
          <span>
            Touche l&apos;écran une fois pour activer l&apos;alarme sonore et le
            micro.
          </span>
        </div>
      )}

      {gap !== null && (
        <div className={styles.banner} role="alert">
          <span>
            Surveillance interrompue pendant {Math.round(gap)} s : la page était
            en arrière-plan. Garde cet onglet au premier plan.
          </span>
          <button
            type="button"
            onClick={dismiss}
            className={styles.bannerButton}
          >
            OK
          </button>
        </div>
      )}

      {(wakeLock === "unsupported" || wakeLock === "inactive") && (
        <div className={styles.banner} role="status">
          <span>
            {wakeLock === "unsupported"
              ? "Ce navigateur ne peut pas garder l'écran allumé : désactive la mise en veille de l'appareil."
              : "L'écran n'est plus maintenu allumé : il peut s'éteindre et arrêter la surveillance."}
          </span>
        </div>
      )}

      <div className={styles.grid}>
        <CameraView
          videoRef={videoRef}
          ear={ear}
          closedFor={closedFor}
          noFaceFor={noFaceFor}
          status={status}
        />

        <div className={styles.side}>
          <section className={styles.ringCard}>
            <VigilanceRing open={1 - perclos} color={color} />
            <h2 className={styles.headline}>{headline}</h2>
            <p className={styles.detail}>{detail}</p>
          </section>

          {needsAck && (
            <>
              <button
                type="button"
                onClick={confirmAwake}
                className={styles.ack}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 12 5 5L20 7" />
                </svg>
                {notified
                  ? "Je vais bien : rassurer mon proche"
                  : "Je vais bien"}
              </button>

              <div
                className={`${styles.voiceBox} ${
                  voice.status === "listening" ? styles.listening : ""
                } ${voice.error ? styles.voiceError : ""}`}
                role="status"
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
                <span>
                  {voice.error ??
                    (voice.status === "listening"
                      ? "Je t'écoute : dis « je suis réveillé » ou « ça va »"
                      : "Micro en attente…")}
                </span>
                {voice.error && (
                  <button
                    type="button"
                    onClick={voice.start}
                    className={styles.retry}
                  >
                    Réessayer
                  </button>
                )}
              </div>

              {voice.heard && (
                <p className={styles.heard}>Entendu : « {voice.heard} »</p>
              )}
            </>
          )}

          {alertMsg && (
            <p className={styles.msg} role="status">
              {alertMsg}
            </p>
          )}

          <section className={styles.chainCard}>
            <h3 className={styles.chainTitle}>Si tu ne réagis pas</h3>
            <ol className={styles.chainList}>
              {steps.map((s, i) => (
                <li
                  key={s.label}
                  className={`${styles.chainStep} ${
                    s.on ? styles.chainOn : ""
                  }`}
                >
                  <i>{i + 1}</i>
                  {s.label}
                </li>
              ))}
            </ol>
          </section>

          {active && (
            <details className={styles.tech}>
              <summary>Détails techniques</summary>
              <p>
                Seuil EAR : {active.earThreshold.toFixed(3)} · fenêtre{" "}
                {active.windowSeconds} s · somnolent ≥{" "}
                {Math.round(active.perclosDrowsy * 100)} % · endormi ≥{" "}
                {Math.round(active.perclosSleepy * 100)} % ou{" "}
                {active.closedSecondsSleepy} s yeux fermés
              </p>
            </details>
          )}
        </div>
      </div>
    </main>
  );
}
