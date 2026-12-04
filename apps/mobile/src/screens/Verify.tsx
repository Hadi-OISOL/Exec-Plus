/* Use case: Shown when the Osalytix server says the signed-in person must confirm their email address before continuing.
What it does: Shows the account email, sends a new confirmation link, re-checks the session after the person confirms on the website, accepts a pasted confirmation link or token (or an osalytix:// link opened on the phone) and lets the person sign out. */

import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { resendReply, tokenFrom } from "../account-values";
import { Button, Field, Notice, P, Screen, why } from "../ui";

export async function resendLink(): Promise<{ ok: boolean; text: string }> {
  try {
    const sent = await api<{ message?: string }>("/auth/verify-email/resend", { method: "POST" });
    return { ok: true, text: resendReply(202, sent?.message) };
  } catch (cause) {
    const status = cause instanceof ApiError ? cause.status : 0;
    return { ok: false, text: status === 429 || status === 503 ? resendReply(status) : why(cause, resendReply(status)) };
  }
}

export function VerifyScreen({ onCheck, onSignOut }: { onCheck: () => Promise<void> | void; onSignOut: () => void }) {
  const [email, setEmail] = useState("");
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const url = Linking.useURL();

  useEffect(() => {
    api<{ email?: string }>("/auth/me")
      .then((me) => setEmail(me?.email ?? ""))
      .catch(() => undefined);
  }, []);

  const confirm = useCallback(
    async (token: string) => {
      setBusy(true);
      setError("");
      setMessage("");
      try {
        await api("/auth/verify-email", { body: { token } });
        setPasted("");
        await onCheck();
      } catch (cause) {
        setError(why(cause, "This confirmation link did not work. Ask for a new link and try again."));
      } finally {
        setBusy(false);
      }
    },
    [onCheck],
  );

  useEffect(() => {
    const token = url ? tokenFrom(url) : null;
    if (token) confirm(token);
  }, [url, confirm]);

  async function resend() {
    setBusy(true);
    setError("");
    setMessage("");
    const result = await resendLink();
    (result.ok ? setMessage : setError)(result.text);
    setBusy(false);
  }

  async function check() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await onCheck();
      setMessage("Not confirmed yet. Open the link in the email, then check again.");
    } finally {
      setBusy(false);
    }
  }

  function submitPasted() {
    const token = tokenFrom(pasted);
    if (!token) return setError("Paste the whole link from the email, or just the code after token=.");
    confirm(token);
  }

  return (
    <Screen kicker="One more step" title="Confirm your email to continue">
      <P>
        {email ? `We emailed a confirmation link to ${email}.` : "We emailed you a confirmation link."} Open it, then come back here. The link
        expires after 24 hours.
      </P>
      <Notice text={message} />
      <Notice tone="error" text={error} />
      <Button label="I've confirmed — check again" onPress={check} busy={busy} />
      <Button kind="secondary" label="Send a new link" onPress={resend} disabled={busy} />
      <Field
        label="Or paste the link from the email"
        value={pasted}
        onChangeText={setPasted}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={submitPasted}
        help="Useful when the email opens on another device."
      />
      <Button kind="secondary" label="Confirm with this link" onPress={submitPasted} disabled={busy || !pasted.trim()} />
      <Button kind="ghost" label="Sign out" onPress={onSignOut} disabled={busy} />
    </Screen>
  );
}
