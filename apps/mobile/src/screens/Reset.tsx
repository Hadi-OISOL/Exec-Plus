/* Use case: Lets a person who forgot their Osalytix password set a new one from the phone.
What it does: Reads how the server recovers passwords; emails a one-time code (email_code) or explains that an operator gives the code (operator_reset_code), then resets the password with that code. Servers that do not say how recovery works get the website reset page instead. */

import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { api, SITE } from "../api";
import { Recovery, recoveryOf } from "../account-values";
import { Button, Field, Loading, Notice, P, Screen, why } from "../ui";

export function ResetScreen({ initialEmail, onBack, onDone }: { initialEmail: string; onBack: () => void; onDone: (notice: string) => void }) {
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [step, setStep] = useState<"request" | "code">("request");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("/auth/options")
      .then((options) => recoveryOf(options))
      .catch(() => "website" as const)
      .then((mode) => {
        if (mode === "website") {
          WebBrowser.openBrowserAsync(`${SITE}/reset`).catch(() => undefined);
          return onBack();
        }
        setRecovery(mode);
        if (mode === "operator_reset_code") setStep("code");
      });
  }, [onBack]);

  async function requestCode() {
    if (!email.trim()) return setError("Enter the email address you sign in with.");
    setBusy(true);
    setError("");
    try {
      const sent = await api<{ message?: string }>("/auth/reset-password/request", { body: { email: email.trim() } });
      setMessage(sent?.message || "If an account uses this address, we've emailed it a one-time reset code. The code expires in 30 minutes.");
      setStep("code");
    } catch (cause) {
      setError(why(cause, "Could not send a code right now. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!email.trim() || !code.trim()) return setError("Enter your email and the reset code.");
    if (password !== again) return setError("The two new passwords do not match. Please enter them again.");
    if (password.length < 15) return setError("Use 15–128 characters for the new password.");
    setBusy(true);
    setError("");
    try {
      await api("/auth/reset-password", { body: { email: email.trim(), code: code.trim(), new_password: password } });
      onDone("Password changed. Sign in with your new password.");
    } catch (cause) {
      setError(why(cause, "Could not reset the password. Check the code and try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!recovery)
    return (
      <Screen kicker="Forgot password" title="Reset your password." onBack={onBack}>
        <Loading label="Checking how to reset…" />
      </Screen>
    );

  return (
    <Screen kicker="Forgot password" title="Reset your password." onBack={onBack}>
      {recovery === "operator_reset_code" ? (
        <P>Password resets here go through your local operator. Ask them for a one-time reset code, then enter it below with a new password.</P>
      ) : step === "request" ? (
        <P>Enter the email you sign in with. We'll email you a one-time code to set a new password.</P>
      ) : null}
      <Notice text={message} />
      <Notice tone="error" text={error} />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" maxLength={254} />
      {step === "request" ? (
        <>
          <Button label="Email me a code" onPress={requestCode} busy={busy} />
          <Button kind="ghost" label="I already have a code" onPress={() => setStep("code")} disabled={busy} />
        </>
      ) : (
        <>
          <Field label="Reset code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} autoComplete="one-time-code" maxLength={64} />
          <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" maxLength={128} />
          <Field label="Confirm new password" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" maxLength={128} onSubmitEditing={reset} />
          <P muted>Use 15–128 characters.</P>
          <Button label="Set new password" onPress={reset} busy={busy} />
          {recovery === "email_code" ? <Button kind="ghost" label="Send a new code" onPress={() => setStep("request")} disabled={busy} /> : null}
        </>
      )}
    </Screen>
  );
}
