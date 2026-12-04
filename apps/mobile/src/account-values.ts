/* Use case: Plain account helpers for the Osalytix phone app's sign-in, reset, email confirmation and profile screens, checkable without React Native.
What it does: Pulls a confirmation token out of a pasted link or raw text, picks the friendly reply for a resend status, reads the server's password-recovery and verification modes, and finds the question to resume the profile at. */

export type Recovery = "email_code" | "operator_reset_code" | "website";
export type Verification = "off" | "notice" | "required";

const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;

export function tokenFrom(text: string): string | null {
  const value = text.trim();
  if (TOKEN.test(value)) return value;
  const match = /[?&]token=([^&#\s]+)/.exec(value);
  if (!match) return null;
  let token: string;
  try {
    token = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return TOKEN.test(token) ? token : null;
}

export function recoveryOf(options: unknown): Recovery {
  const value = (options as { password_recovery?: unknown } | null)?.password_recovery;
  return value === "email_code" || value === "operator_reset_code" ? value : "website";
}

export function verificationOf(value: unknown): Verification {
  const mode = (value as { email_verification?: unknown } | null)?.email_verification;
  return mode === "notice" || mode === "required" ? mode : "off";
}

export function resendReply(status: number, serverMessage?: string): string {
  if (status === 202) return serverMessage || "If your address still needs confirming, we've sent a new link.";
  if (status === 429) return "You asked for several links in a short time. Please wait a few minutes, then try again.";
  if (status === 503) return "We can't send email right now. Please try again later or contact support.";
  return serverMessage || "Could not send a new link. Please try again.";
}

export function resumeIndex(ids: string[], resumeAt: unknown): number {
  const found = typeof resumeAt === "string" ? ids.indexOf(resumeAt) : -1;
  return found < 0 ? 0 : found;
}
