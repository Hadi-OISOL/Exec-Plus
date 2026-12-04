/* Use case: Provides a conversation with grounded answers about the selected upload.
What it does: Keeps paired turns, renders exact results and record tables, and exposes execution evidence. */

import { CompoundResults } from "./compound-results";
import type { AdditionalNumericalAnswer } from "./compound-results";
import { VerifiedNarrative } from "./verified-narrative";
import type { VerifiedNarrativeValue } from "./verified-narrative";
import { ResultExportActions } from "./result-export-actions";
import chatStyles from "./ask-panel.module.css";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import { Icon, RecordTable } from "./explore-components";
import { displayMetric } from "./visualization-values";
import { AnswerVisualization } from "./answer-visualization";
import type { Cell } from "./explore-components";
import { SaveControl } from "./saved-panel";
import type { ApiRequest } from "./profile-panel";
import { ConversationEvidence } from "./conversation-evidence";
import type { Citation } from "./conversation-evidence";
import { ConversationActivity } from "./conversation-activity";
import { RequestProgress } from "./request-progress";
import { DataExplanation } from "./data-explanation";
import { PatternResults } from "./pattern-results";
import { DiagramResults } from "./diagram-results";
import type { DatasetDiagram } from "./diagram-results";
import { AnswerPdfDownload } from "./answer-pdf-download";
import { ChatSidebar, useChatSidebar } from "./chat-history";
import { belongsToSource } from "./chat-history-values";
import type { ChatSummary } from "./chat-history-values";
import type { PdfDownload } from "./answer-pdf-download";
import type { PatternResult, PatternEvidence } from "./pattern-results";
import {
  isTerminalJob,
  mergeJobEvents,
  pollPause,
  reconcileJob,
} from "./conversation-job";
import type { ConversationJob, JobEvent, JobEvents } from "./conversation-job";

type Lineage = {
  query_id: string;
  metric: string;
  aggregation: string;
  records_analyzed: number;
  sql: string;
  filters: string[];
  model_route: string | null;
  receipt?: { sources: { revision_id: string; understanding_id?: string }[] };
};
type Answer = {
  narrative?: VerifiedNarrativeValue;
  additional_data?: AdditionalNumericalAnswer[];
  derived?: { formula: string; columns: string[]; rows: Cell[][] };
  kind?: string;
  message?: string;
  label?: string;
  value?: string | number;
  columns?: string[];
  rows?: Cell[][];
  records_analyzed?: number;
  matched_records?: number | null;
  lineage?: Lineage;
  data?: Answer | null;
  citations?: Citation[];
  limitations?: string[];
  coverage?: string;
  patterns?: PatternResult;
  pattern_evidence?: PatternEvidence;
  diagram?: DatasetDiagram;
  report?: { thread_id: string; turn_id: string; label: string; format: "pdf"; download_url: string };
  guidance?: {
    focus?: string;
    columns: string[];
    suggestions: string[];
    definition_state: string;
    actions?: { tool: string; label: string; metric?: string; scenario_mode?: "daily_change" }[];
  };
  sources?: { revision_id: string; understanding_id?: string }[];
  presentation?: {
    chart?: { type: string } | null;
    share_of_total?: { label: string; percent: string }[];
    follow_ups?: string[];
  };
};
type Turn = {
  id: number | string;
  kind?: string;
  question: string;
  answer: Answer | null;
  answerLoaded?: boolean;
  message: string;
  failed?: boolean;
  requestId?: string;
  serverId?: string;
  status?: string;
  jobId?: string;
  job?: ConversationJob;
  events?: JobEvent[];
  unavailable?: boolean;
  clarification?: { choices: string[] } | null;
  review?: string | null;
};
type SavedTurn = {
  id: string;
  question: string;
  kind: string;
  message: string | null;
  request_id: string | null;
  status: string;
  job_id?: string | null;
  clarification?: { choices: string[] } | null;
  review?: string | null;
};
type JobResult = { turn: SavedTurn; answer: Answer | null };
export function reviewNote(review: string | null | undefined): string {
  if (review === "passed") return "Checked: numbers match the data, filters applied.";
  if (review?.startsWith("replanned:")) return "Checked: I corrected my plan to match your question before answering.";
  return "";
}
const flatten = (answer: Answer | null): Answer | null =>
  answer?.data ? { ...answer, ...answer.data, data: undefined } : answer;
function requestIdentifier(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
export type ChatHandle = { ask: (question: string) => void; focus: () => void };
const post = (body: object): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function AskPanel({
  root,
  request,
  filename,
  starterQuestions = [],
  expert = false,
  onTool,
  downloadPdf,
  openThread = "",
  onOpenChat,
  ref,
}: {
  root: string;
  request: ApiRequest;
  filename: string;
  starterQuestions?: string[];
  expert?: boolean;
  onTool?: (action: { tool: string; metric?: string; scenario_mode?: "daily_change" }) => void;
  downloadPdf?: PdfDownload;
  openThread?: string;
  onOpenChat?: (chat: ChatSummary) => void;
  ref?: Ref<ChatHandle>;
}) {
  const [threadId, setThreadId] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [draftNotice, setDraftNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [activeJob, setActiveJob] = useState<ConversationJob | null>(null);
  const [activityEvents, setActivityEvents] = useState<JobEvent[]>([]);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const serial = useRef(0);
  const inFlight = useRef(false);
  const operation = useRef<AbortController | null>(null);
  const lastActivity = useRef<{
    job: ConversationJob;
    events: JobEvent[];
  } | null>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const shownTurns = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const sidebarToggle = useRef<HTMLButtonElement>(null);
  const sidebar = useChatSidebar();
  const workspaceRoot = root.split("/datasets/")[0];

  useEffect(() => () => {
    operation.current?.abort();
    inFlight.current = false;
  }, [root, request]);

  function beginOperation() {
    const controller = new AbortController();
    operation.current = controller;
    inFlight.current = true;
    lastActivity.current = null;
    setBusy(true);
    setCancelError("");
    setCancelPending(false);
    return controller;
  }

  function finishOperation(controller: AbortController) {
    if (controller.signal.aborted || operation.current !== controller) return;
    controller.abort();
    operation.current = null;
    inFlight.current = false;
    setBusy(false);
    setPending("");
    setActiveJob(null);
    setCancelPending(false);
    input.current?.focus({ preventScroll: true });
  }

  async function observeJob(
    initial: ConversationJob,
    turn: Turn,
    controller: AbortController,
  ) {
    let events: JobEvent[] = [];
    let sequence = 0;
    setActiveJob(initial);
    setActivityEvents(events);
    lastActivity.current = { job: initial, events };
    const path = `${workspaceRoot}/jobs/${initial.id}`;
    while (!controller.signal.aborted) {
      const [observedJob, activity] = await Promise.all([
        request<ConversationJob>(path, { signal: controller.signal }),
        request<JobEvents>(`${path}/events?after=${sequence}`, {
          signal: controller.signal,
        }),
      ]);
      if (controller.signal.aborted) return;
      const job = reconcileJob(lastActivity.current?.job, observedJob);
      events = mergeJobEvents(events, activity.events);
      sequence = Math.max(sequence, activity.next_sequence);
      lastActivity.current = { job, events };
      setActiveJob(job);
      setActivityEvents(events);
      if (isTerminalJob(job)) {
        const finalActivity = await request<JobEvents>(
          `${path}/events?after=${sequence}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        events = mergeJobEvents(events, finalActivity.events);
        lastActivity.current = { job, events };
        const result = await request<JobResult>(`${path}/result`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setTurns((previous) => [
          ...previous.filter((item) => item.id !== turn.id),
          {
            ...turn,
            serverId: result.turn.id,
            kind: result.turn.kind,
            status: result.turn.status,
            clarification: result.turn.clarification,
            review: result.turn.review,
            answer: flatten(result.answer),
            answerLoaded: true,
            message: result.turn.message ?? "",
            failed: ["failed", "expired"].includes(job.status),
            jobId: job.id,
            job,
            events,
          },
        ]);
        return;
      }
      await pollPause(controller.signal, document.hidden ? 3000 : 1000);
    }
  }

  function interruptedTurn(turn: Turn, cause: unknown) {
    const status = (cause as { status?: number })?.status;
    const unavailable = status === 401 || status === 403 || status === 404;
    const activity = lastActivity.current;
    setTurns((previous) => [
      ...previous.filter((item) => item.id !== turn.id),
      {
        ...turn,
        failed: true,
        unavailable,
        jobId: activity?.job.id ?? turn.jobId,
        job: activity?.job,
        events: activity?.events,
        message:
          unavailable || (status && !activity)
            ? cause instanceof Error
              ? cause.message
              : "This request is unavailable."
            : "The connection was interrupted. Your request may still be running. Resume or check the same request before starting another.",
      },
    ]);
  }

  async function cancelJob() {
    const job = activeJob;
    const controller = operation.current;
    if (!job || !controller || cancelPending || isTerminalJob(job)) return;
    setCancelPending(true);
    setCancelError("");
    try {
      const result = await request<ConversationJob>(
        `${workspaceRoot}/jobs/${job.id}/cancel`,
        {
          method: "POST",
          signal: controller.signal,
        },
      );
      if (!controller.signal.aborted) {
        const current = reconcileJob(lastActivity.current?.job, result);
        lastActivity.current = {
          job: current,
          events: lastActivity.current?.events ?? [],
        };
        setActiveJob(current);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setCancelPending(false);
        setCancelError(
          cause instanceof Error
            ? cause.message
            : "Cancellation could not be requested. The request may still be running.",
        );
      }
    }
  }

  async function savedAnswer(turn: Turn, thread: string, signal: AbortSignal): Promise<Turn> {
    const answer = await request<Answer | null>(
      `${workspaceRoot}/threads/${thread}/turns/${turn.serverId}/answer`,
      { signal },
    );
    const activity = turn.jobId
      ? await request<JobEvents>(`${workspaceRoot}/jobs/${turn.jobId}/events?after=0`, { signal })
      : null;
    const job = turn.jobId
      ? await request<ConversationJob>(`${workspaceRoot}/jobs/${turn.jobId}`, { signal })
      : null;
    return {
      ...turn,
      answer: flatten(answer),
      answerLoaded: true,
      failed: false,
      job: job ?? undefined,
      events: activity?.events,
      message: answer
        ? "Reopened historical evidence. A follow-up will check for source changes."
        : turn.message,
    };
  }

  function startNewChat() {
    setThreadId("");
    setTurns([]);
    setQuestion("");
    setDraftNotice(false);
  }

  function chooseChat(chat: ChatSummary) {
    if (belongsToSource(chat, root) || !onOpenChat) void openHistory(chat.id);
    else onOpenChat(chat);
  }

  const openRequested = useEffectEvent((id: string) => void openHistory(id));
  useEffect(() => {
    if (openThread) openRequested(openThread);
  }, [openThread]);

  async function openHistory(selectedThread: string) {
    if (!selectedThread || inFlight.current) return;
    const controller = beginOperation();
    setHistoryError("");
    try {
      const result = await request<{ turns: SavedTurn[] }>(
        `${workspaceRoot}/threads/${selectedThread}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setThreadId(selectedThread);
      const savedTurns: Turn[] = result.turns.map((turn) => ({
        id: turn.id,
        serverId: turn.id,
        kind: turn.kind,
        clarification: turn.clarification,
        review: turn.review,
        requestId: turn.request_id ?? undefined,
        status: turn.status,
        jobId: turn.job_id ?? undefined,
        question: turn.question,
        answer: null,
        failed: turn.status === "failed",
        message:
          turn.message ??
          (turn.status === "running"
            ? "This request is still running."
            : "Saved answer — load its evidence below."),
      }));
      setTurns(savedTurns);
      const reopenable = savedTurns
        .filter((turn) => ["complete", "partial"].includes(turn.status ?? "") && !["ambiguous", "unsupported"].includes(turn.kind ?? ""))
        .slice(-10);
      const queue = [...reopenable];
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
        for (let turn = queue.shift(); turn; turn = queue.shift()) {
          const current = turn;
          try {
            const loaded = await savedAnswer(current, selectedThread, controller.signal);
            if (controller.signal.aborted) return;
            setTurns((items) => items.map((item) => (item.id === current.id ? loaded : item)));
          } catch (cause) {
            if (controller.signal.aborted) return;
            setTurns((items) => items.map((item) => item.id === current.id ? { ...item, failed: true, message: cause instanceof Error ? cause.message : "The evidence is unavailable." } : item));
          }
        }
      }));
      if (controller.signal.aborted) return;
      const running = savedTurns.find(
        (turn) => turn.status === "running" && turn.jobId,
      );
      if (running) {
        setPending(running.question);
        setTurns(savedTurns.filter((turn) => turn.id !== running.id));
        try {
          const job = await request<ConversationJob>(
            `${workspaceRoot}/jobs/${running.jobId}`,
            { signal: controller.signal },
          );
          if (!controller.signal.aborted)
            await observeJob(job, running, controller);
        } catch (cause) {
          if (!controller.signal.aborted) interruptedTurn(running, cause);
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setHistoryError(
          cause instanceof Error ? cause.message : "Conversation unavailable.",
        );
    } finally {
      finishOperation(controller);
    }
  }

  async function loadAnswer(turn: Turn) {
    if (!turn.serverId || inFlight.current) return;
    const controller = beginOperation();
    try {
      const loaded = await savedAnswer(turn, threadId, controller.signal);
      if (controller.signal.aborted) return;
      setTurns((items) => items.map((item) => (item.id === turn.id ? loaded : item)));
    } catch (cause) {
      if (controller.signal.aborted) return;
      setTurns((items) =>
        items.map((item) =>
          item.id === turn.id
            ? {
                ...item,
                failed: true,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "The evidence is unavailable.",
              }
            : item,
        ),
      );
    } finally {
      finishOperation(controller);
    }
  }

  useEffect(() => {
    const log = conversation.current;
    if (!log) return;
    const added = turns.length !== shownTurns.current;
    shownTurns.current = turns.length;
    if (!added && !pending) {
      if (following.current) log.scrollTop = log.scrollHeight;
      return;
    }
    const reading = log.querySelector('.conversationTurn:last-of-type .explanationCard[data-kind="meaning"], .conversationTurn:last-of-type .patternOverview, .conversationTurn:last-of-type [aria-label="Data organisation diagram"]');
    if (reading && !pending) {
      log.scrollTo({
        top: Math.max(0, log.scrollTop + reading.getBoundingClientRect().top - log.getBoundingClientRect().top - 16),
        behavior: "instant",
      });
    } else log.scrollTop = log.scrollHeight;
  }, [turns, pending]);

  async function ask(text: string, retry?: Turn) {
    if (!text.trim()) return;
    if (inFlight.current) {
      setQuestion(text);
      setDraftNotice(true);
      return;
    }
    setDraftNotice(false);
    const controller = beginOperation();
    setPending(text);
    setQuestion("");
    const id = retry?.id ?? ++serial.current;
    const requestId = retry?.requestId ?? requestIdentifier();
    const turn: Turn = {
      id,
      question: text,
      requestId,
      answer: null,
      message: "",
      jobId: retry?.jobId,
    };
    if (retry) setTurns((items) => items.filter((item) => item.id !== id));
    try {
      if (retry?.jobId) {
        const job = await request<ConversationJob>(
          `${workspaceRoot}/jobs/${retry.jobId}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) await observeJob(job, turn, controller);
        return;
      }
      const thread =
        threadId ||
        (
          await request<{ id: string }>(`${root}/threads`, {
            method: "POST",
            signal: controller.signal,
          })
        ).id;
      if (controller.signal.aborted) return;
      setThreadId(thread);
      const job = await request<ConversationJob>(
        `${workspaceRoot}/threads/${thread}/jobs`,
        {
          ...post({ question: text, request_id: requestId }),
          signal: controller.signal,
        },
      );
      if (!controller.signal.aborted) await observeJob(job, turn, controller);
    } catch (cause) {
      if (controller.signal.aborted) return;
      interruptedTurn(turn, cause);
      setQuestion((draft) => draft || text);
    } finally {
      finishOperation(controller);
    }
  }
  useImperativeHandle(ref, () => ({
    focus: () => {
      input.current?.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      input.current?.focus({ preventScroll: true });
    },
    ask: (text) => {
      input.current?.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      void ask(text);
    },
  }));

  async function generateSummary() {
    if (inFlight.current) return;
    const controller = beginOperation();
    setPending("Summarize the verified insights");
    const id = ++serial.current;
    try {
      const result = await request<{ summary: string }>(
        `${root}/dashboard/summary`,
        { ...post({ filters: [] }), signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setTurns((previous) => [
        ...previous,
        {
          id,
          question: "Summarize the verified insights",
          answer: null,
          message: result.summary,
        },
      ]);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setTurns((previous) => [
        ...previous,
        {
          id,
          question: "Summarize the verified insights",
          answer: null,
          message:
            cause instanceof Error
              ? cause.message
              : "Could not generate a summary.",
          failed: true,
        },
      ]);
    } finally {
      finishOperation(controller);
    }
  }

  return (
    <section className="panel askPanel" aria-label="Ask a question" data-history={sidebar.open && !sidebar.phone ? "open" : undefined}>
      {sidebar.open && (
        <ChatSidebar
          workspaceRoot={workspaceRoot}
          request={request}
          activeThread={threadId}
          refreshKey={`${threadId}:${turns.length}:${turns.filter((turn) => turn.answer).length}`}
          busy={busy}
          phone={sidebar.phone}
          onOpen={chooseChat}
          onNewChat={startNewChat}
          onClose={() => {
            sidebar.setOpen(false);
            sidebarToggle.current?.focus();
          }}
          onRemoved={(id) => {
            if (id !== threadId) return;
            setThreadId("");
            setTurns([]);
          }}
        />
      )}
      <header className="chatHeader">
        <button
          ref={sidebarToggle}
          type="button"
          className="quietButton chatSidebarToggle"
          aria-label={sidebar.open ? "Hide chat history" : "Show chat history"}
          aria-expanded={sidebar.open}
          aria-controls="chat-sidebar"
          title={sidebar.open ? "Hide chat history" : "Show chat history"}
          onClick={sidebar.toggle}
        >
          <Icon name="sidebar" />
        </button>
        <div className="assistantAvatar">
          <Icon name="sparkle" />
        </div>
        <div>
          <h2>Ask Osalytix</h2>
          <span>Your data, in conversation</span>
        </div>
        {!sidebar.open && (
          <button className="quietButton" type="button" title="Start a new conversation" disabled={busy} onClick={startNewChat}>
            New chat
          </button>
        )}
      </header>
      {historyError && <p role="alert" className="errorNotice">{historyError}</p>}
      <div className="chatSource">
        <span className="liveDot" />
        <span>{filename}</span>
        <span>Selected file</span>
      </div>
      <div
        className="conversationLog"
        ref={conversation}
        onScroll={(event) => {
          const log = event.currentTarget;
          following.current = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
        }}
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions text"
      >
        <div className={`assistantMessage welcomeMessage ${chatStyles.assistantCard}`}>
          <span className="messageAuthor">Osalytix</span>
          <h3>What would you like to discover?</h3>
          <p>
            You’re exploring <strong>{filename}</strong>. Ask what a column
            means, find patterns, or compare the values that matter to you.
          </p>
        </div>
        {!turns.length && (
          <div className="suggestionChips">
            {[
              ...new Set([
                "Help me understand my data",
                ...starterQuestions.slice(0, 2),
                "Show the first 10 records",
              ]),
            ].map((item) => (
              <button
                type="button"
                key={item}
                disabled={busy}
                onClick={() => void ask(item)}
              >
                {item}
                <Icon name="arrow" size={14} />
              </button>
            ))}
          </div>
        )}
        {turns.map((turn) => (
          <article className="conversationTurn" key={turn.id}>
            <div className={`userMessage ${chatStyles.userBubble}`}>
              <span className="messageAuthor">You</span>
              <p>{turn.question}</p>
            </div>
            <div className={`assistantMessage ${chatStyles.assistantCard}`}>
              <span className="messageAuthor">
                Osalytix{" "}
                {turn.answer?.lineage && (
                  <span className="verifiedBadge">
                    <Icon name="check" size={12} /> Double-checked
                  </span>
                )}
              </span>
              {turn.answer?.lineage && reviewNote(turn.review) && <p className="reviewNote">{reviewNote(turn.review)}</p>}
              {turn.answer?.narrative && <VerifiedNarrative narrative={turn.answer.narrative} />}
              {turn.answer?.diagram ? (
                <DiagramResults diagram={turn.answer.diagram} sources={turn.answer.sources} />
              ) : turn.answer?.report ? (
                <section aria-label="Requested PDF report"><h3>Your answer, ready to download</h3><p>{turn.answer.report.label}</p><p>The PDF uses the saved answer and its original source evidence.</p>{downloadPdf && <AnswerPdfDownload path={turn.answer.report.download_url} download={downloadPdf} />}</section>
              ) : turn.answer?.patterns ? (
                <PatternResults result={turn.answer.patterns} evidence={turn.answer.pattern_evidence} sources={turn.answer.sources} onAsk={question => void ask(question)} busy={busy} />
              ) : turn.answer?.guidance?.focus === "conversation" ? (
                <p>{turn.answer.message}</p>
              ) : turn.answer?.guidance ? (
                <div className="datasetGuidance" aria-label="Data explanation">
                  <DataExplanation message={turn.answer.message ?? ""} />
                  <div
                    className="suggestionChips"
                    aria-label="Explore this explanation"
                  >
                    {onTool && turn.answer.guidance.actions?.map(action => <button key={action.tool} type="button" disabled={busy} onClick={() => onTool(action)}>{action.label}</button>)}
                    {turn.answer.guidance.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        disabled={busy}
                        onClick={() => void ask(suggestion)}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                  <details className="answerEvidence">
                    <summary>What this explanation is based on</summary>
                    <p>
                      Selected-file profile and saved workspace definitions.
                      Naming-based interpretations are tentative.
                    </p>
                    <p>
                      Definition status:{" "}
                      {turn.answer.guidance.definition_state.replaceAll(
                        "_",
                        " ",
                      )}
                    </p>
                    {turn.answer.sources?.map((source) => (
                      <p key={source.revision_id}>
                        Source revision: {source.revision_id}
                        {source.understanding_id
                          ? ` · Definition version: ${source.understanding_id}`
                          : ""}
                      </p>
                    ))}
                  </details>
                </div>
              ) : turn.answer?.message ? (
                <p>{turn.answer.message}</p>
              ) : (
                turn.message && (
                  <p
                    role={turn.failed ? "alert" : undefined}
                    className={turn.failed ? "errorNotice" : undefined}
                  >
                    {turn.message}
                  </p>
                )
              )}
              {!!turn.clarification?.choices.length && (
                <div className="suggestionChips" role="group" aria-label="Clarify your request">
                  {turn.clarification.choices.map(choice => (
                    <button key={choice} type="button" disabled={busy} onClick={() => void ask(choice)}>{choice}</button>
                  ))}
                </div>
              )}
              {turn.answer?.value !== undefined && (
                <div className="answerCard">
                  <span className="kpiLabel">{turn.answer.label}</span>
                  <strong className="kpiValue" data-long-value={displayMetric(turn.answer.value).length > 24} title={String(turn.answer.value)}>
                    {displayMetric(turn.answer.value)}
                  </strong>
                </div>
              )}
              {turn.status === "partial" && (
                <p role="status" className="errorNotice">
                  Partial answer — review the limitations below.
                </p>
              )}
              {turn.answer?.citations && turn.answer.coverage !== "data" && (
                <ConversationEvidence
                  citations={turn.answer.citations}
                  limitations={turn.answer.limitations ?? []}
                  coverage={turn.answer.coverage ?? "missing"}
                  request={request}
                />
              )}
              {turn.serverId &&
                !turn.answer &&
                !turn.answerLoaded &&
                !["ambiguous", "unsupported"].includes(turn.kind ?? "") &&
                ["complete", "partial"].includes(turn.status ?? "") && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void loadAnswer(turn)}
                  >
                    Load saved answer
                  </button>
                )}
              {turn.failed &&
                !turn.unavailable &&
                turn.requestId &&
                (!turn.job || !isTerminalJob(turn.job)) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void ask(turn.question, turn)}
                  >
                    {turn.jobId
                      ? "Resume activity"
                      : "Check or retry this request"}
                  </button>
                )}
              {turn.failed &&
                turn.job &&
                isTerminalJob(turn.job) &&
                !turn.unavailable && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void ask(turn.question)}
                  >
                    Try as a new request
                  </button>
                )}
              {turn.answer?.derived && (
                <section aria-label="Combined result">
                  <h4>{turn.answer.derived.formula}</h4>
                  <RecordTable data={{ columns: turn.answer.derived.columns, rows: turn.answer.derived.rows, records_analyzed: turn.answer.records_analyzed ?? 0 }} />
                </section>
              )}
              {turn.answer?.rows && (
                <>
                  <p>
                    {turn.answer.lineage?.aggregation === "rows"
                      ? "Here are the matching records."
                      : "Here's the breakdown."}
                  </p>
                  {turn.answer.lineage &&
                    turn.answer.lineage.aggregation !== "rows" &&
                    turn.answer.columns?.length === 2 ? (
                    <AnswerVisualization
                      title={turn.answer.label ?? turn.question}
                      columns={turn.answer.columns.map((column, index) =>
                        column === "__value" && index === turn.answer!.columns!.length - 1
                          ? turn.answer!.lineage!.metric === "*" && turn.answer!.lineage!.aggregation === "count" ? "Records" : "Calculated value" : column,
                      )}
                      rows={turn.answer.rows}
                      recordsAnalyzed={turn.answer.records_analyzed ?? turn.answer.lineage.records_analyzed}
                      matchedRecords={turn.answer.matched_records}
                      recommendedChart={turn.answer.presentation?.chart?.type}
                    />
                  ) : (
                    <RecordTable
                      data={{
                        columns: turn.answer.columns ?? [],
                        rows: turn.answer.rows,
                        records_analyzed: turn.answer.records_analyzed ?? 0,
                        matched_records: turn.answer.matched_records,
                      }}
                    />
                  )}
                </>
              )}
              {turn.answer?.additional_data && <CompoundResults results={turn.answer.additional_data} />}
              {turn.answer?.lineage && !!turn.answer.presentation?.follow_ups?.length && (
                <div className="suggestionChips" aria-label="Suggested follow-up questions">
                  {turn.answer.presentation.follow_ups.map((suggestion) => (
                    <button key={suggestion} type="button" disabled={busy} onClick={() => void ask(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              {turn.answer?.lineage && (
                <>
                  <span className="kpiFootnote">
                    Checked against{" "}
                    {turn.answer.lineage.records_analyzed.toLocaleString()}{" "}
                    source records
                  </span>
                  <details className="answerEvidence">
                    <summary>How this answer was verified</summary>
                    <p>
                      {turn.answer.lineage.filters.length
                        ? turn.answer.lineage.filters.join("; ")
                        : "All source records included."}
                    </p>
                    <code>{turn.answer.lineage.sql}</code>
                    <p>
                      Model route:{" "}
                      {turn.answer.lineage.model_route ?? "Structured query"}
                    </p>
                    {turn.answer.lineage.receipt?.sources.map((source) => (
                      <p key={source.revision_id}>
                        Source revision: {source.revision_id}
                        {source.understanding_id
                          ? ` · Confirmed definition: ${source.understanding_id}`
                          : " · Profile-based interpretation"}
                      </p>
                    ))}
                  </details>
                  <div className="answerSaveActions">
                    <SaveControl
                      root={root}
                      request={request}
                      kind="analysis"
                      payload={{ query_id: turn.answer.lineage.query_id }}
                      name="conversation result"
                    />
                  </div>
                </>
              )}
              {turn.job && (
                <details className="answerEvidence">
                  <summary>Request activity</summary>
                  <ConversationActivity
                    job={turn.job}
                    events={turn.events ?? []}
                    expert={expert}
                  />
                </details>
              )}
              {threadId && turn.serverId && turn.answer && !turn.answer.report && turn.answer.guidance?.focus !== "conversation" && (turn.answer.lineage || turn.answer.guidance || turn.answer.diagram || turn.answer.patterns) && <ResultExportActions path={`${workspaceRoot}/threads/${threadId}/turns/${turn.serverId}/export`} charts={turn.answer.diagram ? ["Data map"] : turn.answer.patterns ? ("target" in turn.answer.patterns ? [] : "pooled" in turn.answer.patterns ? (turn.answer.patterns.pooled ? ["Pooled relationship"] : []) : [...turn.answer.patterns.findings, ...(turn.answer.patterns.exploratory ?? [])].filter(value => value.chart.points.length > 0).map(value => value.title)) : turn.answer.rows && turn.answer.columns?.length === 2 ? ["Recorded comparison"] : []} />}
              <details className="saveQuestion">
                <summary>Save question</summary>
                <SaveControl
                  root={root}
                  request={request}
                  kind="question"
                  payload={{ question: turn.question }}
                  name="question"
                />
              </details>
            </div>
          </article>
        ))}
        {pending && (
          <>
            <div className={`userMessage ${chatStyles.userBubble}`}>
              <span className="messageAuthor">You</span>
              <p>{pending}</p>
            </div>
            {!activeJob && (
              <RequestProgress
                title={pending === "Summarize the verified insights" ? "Requesting your summary" : "Sending your message"}
                detail="Waiting for the server to confirm your request."
              />
            )}
          </>
        )}
      </div>
      {activeJob && (
        <ConversationActivity
          job={activeJob}
          events={activityEvents}
          expert={expert}
          cancelPending={cancelPending}
          error={cancelError}
          onCancel={() => void cancelJob()}
        />
      )}
      <div className={`chatComposer ${chatStyles.composer}`}>
        {draftNotice && <p role="status" className="nextQuestionNotice">Your next question is saved below. Send it when the current answer finishes.</p>}
        <span className="monoLabel composerLabel" aria-hidden="true">Ask a question</span>
        <button
          className="summaryAction"
          type="button"
          disabled={busy}
          onClick={() => void generateSummary()}
        >
          <Icon name="sparkle" size={14} /> Summarize dataset insights
        </button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void ask(question);
          }}
        >
          <label className="srOnly" htmlFor="chat-question">
            Your question
          </label>
          <span className="composerSpark" aria-hidden="true"><Icon name="sparkle" size={15} /></span>
          <textarea
            id="chat-question"
            ref={input}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask anything about this dataset…"
            required
            maxLength={500}
            rows={2}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void ask(question);
              }
            }}
          />
          <button
            type="submit"
            aria-label="Ask"
            disabled={busy || !question.trim()}
          >
            <Icon name="arrow" />
          </button>
        </form>
        <small>
          Answers use your selected file. Unclear questions get a clarification.
        </small>
      </div>
    </section>
  );
}
