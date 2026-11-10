import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Reset password - DEVE Initiative",
  robots: { index: false, follow: false },
};

// Static shell: the form is interactive only, no session lookup is needed here.
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
