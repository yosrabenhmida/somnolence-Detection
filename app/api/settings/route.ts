import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getUserThresholds,
  isUserCalibrated,
  parseThresholds,
  saveUserThresholds,
} from "@/lib/settings";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "non autorisé" }, { status: 401 });
  }
  const thresholds = await getUserThresholds(session.userId);
  const calibrated = await isUserCalibrated(session.userId);
  return NextResponse.json({ thresholds, calibrated });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "non autorisé" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 });
  }

  const b = body as { thresholds?: unknown; calibrated?: unknown } | null;
  const parsed = parseThresholds(b?.thresholds);
  if (typeof parsed === "string") {
    return NextResponse.json({ error: parsed }, { status: 400 });
  }

  await saveUserThresholds(session.userId, parsed, b?.calibrated === true);
  return NextResponse.json({ ok: true });
}