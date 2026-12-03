// lib/calibration.ts

export type CalibrationResult = {
  baselineEar: number;   // EAR médian yeux ouverts
  earThreshold: number;  // seuil personnalisé
  samplesUsed: number;   // nb de valeurs gardées après filtrage
  samplesTotal: number;
};

function percentile(sorted: number[], p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Calcule le seuil EAR personnalisé à partir des valeurs collectées
 * pendant la phase de calibration. Renvoie null si les données
 * sont insuffisantes ou incohérentes.
 */
export function computeCalibration(
  samples: number[],
  ratio = 0.75,
): CalibrationResult | null {
  const valid = samples.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length < 100) return null; // pas assez de données

  const sorted = [...valid].sort((a, b) => a - b);

  // Filtre IQR : on retire les valeurs aberrantes
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const iqr = q3 - q1;
  const low = q1 - 1.5 * iqr;
  const high = q3 + 1.5 * iqr;
  const filtered = sorted.filter((v) => v >= low && v <= high);

  // Yeux ouverts = la partie haute de la distribution
  // (les clignements tirent vers le bas, on les ignore avec la médiane du haut)
  const upperHalf = filtered.slice(Math.floor(filtered.length / 2));
  const baselineEar = percentile(upperHalf, 0.5);

  // On borne pour respecter ta validation parseThresholds (0,05 – 0,5)
  const earThreshold = Math.min(0.4, Math.max(0.06, baselineEar * ratio));

  if (baselineEar < 0.1) return null; // visage mal détecté

  return {
    baselineEar,
    earThreshold,
    samplesUsed: filtered.length,
    samplesTotal: samples.length,
  };
}