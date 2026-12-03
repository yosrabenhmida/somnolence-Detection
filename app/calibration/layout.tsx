import { Suspense } from "react";
import { cookies } from "next/headers";
import NtfyModal from "@/components/NtfyModal";

async function NtfyReveal() {
  const topic = (await cookies()).get("ntfy_reveal")?.value;
  if (!topic) return null;
  return <NtfyModal topic={topic} />;
}

export default function CalibrationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <NtfyReveal />
      </Suspense>
    </>
  );
}
