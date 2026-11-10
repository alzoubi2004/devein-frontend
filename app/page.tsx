import type { Metadata } from "next";
import HomeForm from "@/components/HomeForm"; // إذا حاطه جوا مجلد فرعي عدل المسار مثلاً: @/components/home/HomeForm

export const metadata: Metadata = {
  title: "DEVE Initiative | Analytics Platform",
  description: "Executive intelligence and deep-dive analytics by DEVE Initiative.",
};

export default function HomePage() {
  return <HomeForm />;
}