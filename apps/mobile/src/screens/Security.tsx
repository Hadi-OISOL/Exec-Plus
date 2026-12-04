/* Use case: Account security on the phone: the person's own sign-in settings.
What it does: Shows the shareable account ID and sign-in kind, whether the email address is confirmed (with a new-link button and a dismissible reminder when the server asks for confirmation), changes the password (storing the fresh session securely), lists recent account activity and disables the account after password proof and an explicit two-step confirmation. */

import { useEffect, useState } from "react";
import { Share, Text } from "react-native";
import { api, saveToken } from "../api";
import { verificationOf } from "../account-values";
import { resendLink } from "./Verify";
import { useNav } from "../nav";
import { color, font } from "../theme";
import { Button, Disclosure, Field, ListItem, Loading, Notice, P, Receipt, Screen, Toggle, when, why } from "../ui";

type Account = {
  user_id: string;
  kind: "local_password" | "external_google" | "operator";
  email_verified: boolean;
  email_verified_at?: string | null;
  email_verification?: string;
  password_changed_at: string | null;
};
type AccountEvent = { id: string; action: string; created_at: string };

export function SecurityScreen() {
  const nav = useNav();
  const [account, setAccount] = useState<Account | null>(null);
  const [events, setEvents] = useState<AccountEvent[]>([]);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    Promise.all([api<Account>("/auth/account"), api<{ events: AccountEvent[] }>("/auth/account/events")])
      .then(([value, history]) => {
        setAccount(value);
        setEvents(history.events);
      })
      .catch((cause) => setError(why(cause, "Could not load account settings.")));
  }, []);

  async function changePassword() {
    if (next !== again) return setError("The two new passwords do not match. Please enter them again.");
    if (next.length < 15) return setError("Use 15–128 characters for the new password.");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const value = await api<{ token: string } | undefined>("/auth/password", { body: { current_password: current, new_password: next } });
      if (value?.token) await saveToken(value.token);
      setCurrent("");
      setNext("");
      setAgain("");
      setMessage("Password changed. Your other sessions and issued access keys were revoked. This phone stays signed in.");
    } catch (cause) {
      setError(why(cause, "Could not change the password."));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError("");
    setMessage("");
    const result = await resendLink();
    (result.ok ? setMessage : setError)(result.text);
    setBusy(false);
  }

  async function disable() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/disable", { body: { password, confirmed: true } });
      setPassword("");
      await saveToken(null);
      nav.signOut();
    } catch (cause) {
      setError(why(cause, "Could not disable the account."));
      setArmed(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen kicker="Account" title="Sign-in & security" onBack={nav.back}>
      <Notice tone="error" text={error} />
      <Notice tone="success" text={message} />
      {!account ? (
        error ? null : <Loading label="Loading your account…" />
      ) : (
        <>
          <Receipt title="Your account ID" stamp={account.kind === "external_google" ? "Google" : account.kind === "operator" ? "Operator" : "Password"}>
            <Text selectable style={{ fontFamily: font.mono, fontSize: 14, color: color.text }}>
              {account.user_id}
            </Text>
            <P muted>Share this ID with your workspace manager when they check an invitation. An email address alone does not prove account ownership.</P>
            <Button kind="ghost" label="Share my account ID" onPress={() => Share.share({ message: account.user_id }).catch(() => undefined)} />
          </Receipt>
          {account.kind === "local_password" && verificationOf(account) === "notice" && !account.email_verified && !dismissed ? (
            <>
              <Notice text="Please confirm your email address. Open the link we emailed you, or send a new one below." />
              <Button kind="ghost" label="Dismiss reminder" onPress={() => setDismissed(true)} />
            </>
          ) : null}
          {account.kind === "local_password" && verificationOf(account) !== "off" ? (
            <Receipt title="Email address" stamp={account.email_verified ? "Confirmed" : "Not confirmed"}>
              {account.email_verified ? (
                <P muted>{account.email_verified_at ? `Confirmed ${when(account.email_verified_at)}.` : "Confirmed."}</P>
              ) : (
                <>
                  <P muted>Your email address is not confirmed yet. Open the link we emailed you, or ask for a new one.</P>
                  <Button kind="secondary" label="Send a new confirmation link" onPress={resend} disabled={busy} />
                </>
              )}
            </Receipt>
          ) : null}
          {account.kind === "operator" ? <P muted>Your access is managed by the local operator. Password controls apply to local password accounts.</P> : null}
          {account.kind === "external_google" ? (
            <P muted>You sign in with Google. Manage your password in your Google account; Osalytix does not store a local password for this account.</P>
          ) : null}
          {account.kind === "local_password" ? (
            <>
              <Disclosure title="Change your password">
                {account.password_changed_at ? <P muted>Last changed {when(account.password_changed_at)}.</P> : null}
                <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" maxLength={128} />
                <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" maxLength={128} />
                <Field label="Confirm new password" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" maxLength={128} />
                <P muted>Use 15–128 characters. This also revokes your other sessions, customer API keys and embedded access.</P>
                <Button label="Change password" onPress={changePassword} busy={busy} disabled={!current || !next || !again} />
              </Disclosure>
              <Disclosure title="Disable your account">
                <P>This stops your access and revokes your sessions and issued keys. Your workspace data and history stay saved. A local operator must check account control before recovery.</P>
                <Field label="Password to disable account" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" maxLength={128} />
                <Toggle label="I understand that I will be signed out and will need operator help to restore access." value={understood} onChange={setUnderstood} />
                {!armed ? (
                  <Button kind="danger" label="Disable my account" onPress={() => setArmed(true)} disabled={!password || !understood} />
                ) : (
                  <>
                    <Notice tone="error" text="Last check: tap the button below to disable your account now." />
                    <Button kind="danger" label="Yes, disable my account now" onPress={disable} busy={busy} />
                    <Button kind="ghost" label="Keep my account" onPress={() => setArmed(false)} />
                  </>
                )}
              </Disclosure>
            </>
          ) : null}
          {account.kind !== "operator" ? (
            <Disclosure title="Recent account activity">
              {events.length ? null : <P muted>No account activity yet.</P>}
              {events.map((e) => (
                <ListItem key={e.id} title={e.action.replace(/\./g, " ")} meta={when(e.created_at).toUpperCase()} />
              ))}
            </Disclosure>
          ) : null}
        </>
      )}
    </Screen>
  );
}
