"use client";

import { useState } from "react";
import { dismissNtfyReveal } from "@/app/auth/actions";
import styles from "@/app/auth/auth.module.css";

export default function NtfyModal({ topic }: { topic: string }) {
  const [open, setOpen] = useState(true);

  if (!open) return null;

  async function close() {
    setOpen(false);
    await dismissNtfyReveal();
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.7)",
        display: "grid",
        placeItems: "center",
        zIndex: 1000,
        padding: 16,
      }}
    >
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        style={{ maxHeight: "90vh", overflowY: "auto" }}
      >
        <h1 className={styles.title}>Ton canal d&apos;alertes</h1>

        <p className={styles.text}>
          Voici ton canal ntfy personnel. Il ne sera affiché{" "}
          <strong>qu&apos;une seule fois</strong> : note-le maintenant.
        </p>

        <code className={styles.code}>{topic}</code>

        <ol className={styles.steps}>
          <li>
            Installe l&apos;application <strong>ntfy</strong> sur ton téléphone.
          </li>
          <li>
            Appuie sur <strong>+</strong> (s&apos;abonner à un canal).
          </li>
          <li>Colle le nom ci-dessus, puis valide.</li>
        </ol>

        <p className={styles.text}>
          Ne le partage qu&apos;avec les personnes qui doivent recevoir les
          alertes.
        </p>

        <button
          className={styles.button}
          type="button"
          onClick={close}
          style={{ width: "100%" }}
        >
          J&apos;ai noté mon canal, continuer
        </button>
      </div>
    </div>
  );
}