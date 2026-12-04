/* Use case: The public email-confirmation route opened from the welcome email.
What it does: Sets page metadata and renders the one-time confirmation step. */

import type { Metadata } from "next";
import { VerifyEmail } from "./verify-email";

export const metadata: Metadata = { title: "Confirm your email — Osalytix" };

export default function Page() {
  return <VerifyEmail />;
}
