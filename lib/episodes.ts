import "server-only";
import { sql } from "./db";

export type EpisodeRow = {
  id: number;
  startedAt: number; // ms depuis 1970
  endedAt: number;
  maxLevel: "DROWSY" | "SLEEPY";
  notified: boolean;
  urgent: boolean;
  acknowledged: boolean;
};

export function parseEpisode(input: unknown): Omit<EpisodeRow, "id"> | string {
  if (typeof input !== "object" || input === null) return "Épisode invalide.";
  const r = input as Record<string, unknown>;
  const { startedAt, endedAt, maxLevel } = r;
  if (typeof startedAt !== "number" || typeof endedAt !== "number")
    return "Dates invalides.";
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt))
    return "Dates invalides.";
  if (endedAt < startedAt) return "La fin précède le début.";
  if (endedAt - startedAt > 24 * 3600_000) return "Durée irréaliste.";
  if (maxLevel !== "DROWSY" && maxLevel !== "SLEEPY") return "Niveau invalide.";
  return {
    startedAt,
    endedAt,
    maxLevel,
    notified: r.notified === true,
    urgent: r.urgent === true,
    acknowledged: r.acknowledged === true,
  };
}

export async function addEpisode(userId: number, e: Omit<EpisodeRow, "id">) {
  await sql`
    INSERT INTO episodes
      (user_id, started_at, ended_at, max_level, notified, urgent, acknowledged)
    VALUES
      (${userId}, ${Math.round(e.startedAt)}, ${Math.round(e.endedAt)},
       ${e.maxLevel}, ${e.notified}, ${e.urgent}, ${e.acknowledged})
  `;
}

export async function listEpisodes(
  userId: number,
  limit = 100,
): Promise<EpisodeRow[]> {
  const rows = await sql`
    SELECT * FROM episodes
    WHERE user_id = ${userId}
    ORDER BY started_at DESC
    LIMIT ${limit}
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    startedAt: Number(r.started_at),
    endedAt: Number(r.ended_at),
    maxLevel: String(r.max_level) as "DROWSY" | "SLEEPY",
    notified: Boolean(r.notified),
    urgent: Boolean(r.urgent),
    acknowledged: Boolean(r.acknowledged),
  }));
}