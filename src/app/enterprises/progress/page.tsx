import { ProgressView } from "@/components/ProgressView";

// Waits for the signed-in team to load in the browser, so it cannot appear instantly.
export const instant = false;

export default function ProgressPage() {
  return <ProgressView />;
}
