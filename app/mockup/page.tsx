import type { Metadata } from "next";
import LifecyclePreview from "./lifecycle-preview";

export const metadata: Metadata = {
  title: "Match Lifecycle Mock-up | Did Hamza Play?",
  description: "Interactive design preview of the proposed match lifecycle for Did Hamza Play.",
  robots: {
    index: false,
    follow: false
  }
};

export default function MockupPage() {
  return <LifecyclePreview />;
}
