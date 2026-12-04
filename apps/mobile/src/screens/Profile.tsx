/* Use case: Asks a new Osalytix user the short get-to-know-you questions on the phone.
What it does: Loads the live 18-question profile, resumes at the saved question, shows one skippable question at a time, saves progress after each answer (quietly skipped on servers without drafts) and saves or skips it through /me/profile. */

import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api, ApiError } from "../api";
import { resumeIndex } from "../account-values";
import { color, space } from "../theme";
import { Button, Chip, ErrorText, Field, H, Loading, P, Screen, s } from "../ui";

type Question = { id: string; prompt: string; kind: "text" | "single" | "multi"; options: string[]; hint: string };
type Profile = { version: number; preferred_name: string; answers: Record<string, unknown>; status: string; resume_at?: string | null; questionnaire: Question[] };

export function ProfileScreen({ onDone }: { onDone: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  const drafts = useRef<Promise<void>>(Promise.resolve());
  const draftsWork = useRef(true);

  useEffect(() => {
    api<Profile>("/me/profile")
      .then((value) => {
        version.current = value.version;
        setProfile(value);
        setAnswers({ ...value.answers, preferred_name: value.preferred_name });
        setIndex(resumeIndex(value.questionnaire.map((q) => q.id), value.resume_at));
      })
      .catch((cause) => setError(cause.message));
  }, []);

  function payload(from: Record<string, unknown>) {
    const { preferred_name, ...rest } = from;
    const kept = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => (Array.isArray(v) ? v.length : typeof v === "string" ? v.trim() : v)),
    );
    return { preferred_name: String(preferred_name ?? "").trim(), answers: kept };
  }

  function saveDraft(from: Record<string, unknown>, resumeAt: string) {
    if (!draftsWork.current) return;
    drafts.current = drafts.current.then(async () => {
      if (!draftsWork.current) return;
      try {
        const saved = await api<Profile>("/me/profile", {
          method: "PUT",
          body: { expected_version: version.current, ...payload(from), status: "in_progress", resume_at: resumeAt },
        });
        version.current = saved.version;
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 422) draftsWork.current = false;
      }
    });
  }

  async function finish(status: "completed" | "skipped") {
    if (!profile) return;
    setBusy(true);
    setError("");
    await drafts.current;
    const chosen = payload(answers);
    try {
      await api("/me/profile", {
        method: "PUT",
        body: {
          expected_version: version.current,
          preferred_name: chosen.preferred_name,
          answers: status === "completed" ? chosen.answers : {},
          status,
        },
      });
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save.");
      setBusy(false);
    }
  }

  if (!profile)
    return (
      <Screen title="A few questions about you">
        {error ? <ErrorText text={error} /> : <Loading label="Loading questions" />}
        {error ? <Button label="Continue" onPress={onDone} /> : null}
      </Screen>
    );

  const questions = profile.questionnaire;
  const q = questions[index];
  const value = answers[q.id];
  const set = (v: unknown) => setAnswers({ ...answers, [q.id]: v });
  const last = index === questions.length - 1;
  const advance = (from: Record<string, unknown>) => {
    if (last) return finish("completed");
    setIndex(index + 1);
    saveDraft(from, questions[index + 1].id);
  };
  const next = () => advance(answers);
  const skipQuestion = () => {
    const cleared = { ...answers, [q.id]: undefined };
    setAnswers(cleared);
    advance(cleared);
  };

  return (
    <Screen
      kicker={`Question ${index + 1} of ${questions.length}`}
      title="Let's get to know you."
      right={<Button kind="ghost" label="Skip all" onPress={() => finish("skipped")} style={{ minHeight: 32 }} />}
    >
      <View style={{ height: 6, backgroundColor: color.surfaceSunken, borderRadius: 3 }}>
        <View style={{ height: 6, width: `${((index + 1) / questions.length) * 100}%`, backgroundColor: color.primary, borderRadius: 3 }} />
      </View>
      <View style={[s.row, { justifyContent: "flex-end" }]}>
        <Button kind="ghost" label="Skip this question ›" onPress={skipQuestion} disabled={busy} style={{ minHeight: 32 }} />
      </View>
      <H>{q.prompt}</H>
      {q.hint ? <P muted>{q.hint}</P> : null}
      {q.kind === "text" ? (
        <Field label="Your answer" value={String(value ?? "")} onChangeText={set} onSubmitEditing={next} />
      ) : (
        <View style={s.row}>
          {q.options.map((option) => {
            const list = Array.isArray(value) ? (value as string[]) : [];
            const active = q.kind === "single" ? value === option : list.includes(option);
            return (
              <Chip
                key={option}
                label={option}
                active={active}
                onPress={() =>
                  q.kind === "single"
                    ? set(active ? undefined : option)
                    : set(active ? list.filter((x) => x !== option) : [...list, option])
                }
              />
            );
          })}
        </View>
      )}
      <P muted>Your answers only change how Osalytix words things for you — never the numbers.</P>
      <ErrorText text={error} />
      <Button label={last ? "Finish" : "Next"} onPress={next} busy={busy} />
      <Button kind="ghost" label="‹ Back" onPress={() => setIndex(Math.max(0, index - 1))} disabled={index === 0} />
      <View style={{ height: space(4) }} />
    </Screen>
  );
}
