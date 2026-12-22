"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  ClipboardCheck,
  FilePlus,
  FileText,
  IndianRupee,
  Link as LinkIcon,
  type LucideIcon,
  Mic,
  Paperclip,
  Plus,
  ScanSearch,
  Sparkles,
  Square,
} from "lucide-react";
import { t } from "@/lib/strings";
import { FIRST_MESSAGE_KEY, type Message, type Source, type Suggestion } from "@/lib/types";
import { Markdown } from "@/components/Markdown";
import { Button, cn, ErrorText, IconButton, Spinner } from "@/components/ui";
import { ENTERPRISES_CHANGED } from "@/components/EnterpriseSidebar";
import { useTeam } from "@/components/Team";
import type { WorkspaceData } from "./useWorkspace";
import { ProblemCard, SolutionList } from "./ProblemsPanel";
import type { Actions } from "./Workspace";
import { FeedbackButtons } from "./FeedbackButtons";

type StreamEvent =
  | { type: "user"; message: Message }
  | { type: "text"; text: string }
  | { type: "done"; message: Message | null }
  | { type: "extracted"; extraction?: { proposalCount?: number; outcomeRecorded?: boolean; error?: string } }
  | { type: "error"; error: string };

/** How many user messages between automatic problem analyses. */
const ANALYSE_EVERY = 3;

export function ChatPanel({ ws, actions }: { ws: WorkspaceData; actions: Actions }) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failedText, setFailedText] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [ws.messages.length, streaming, pendingUser, ws.proposals.length]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setError("");
    setFailedText(null);
    if (!navigator.onLine) {
      setError(t.offline);
      setFailedText(message);
      return;
    }
    setBusy(true);
    ws.setSending(true);
    setPendingUser(message);
    setStreaming("");
    setInput("");
    let ok = false;
    try {
      const res = await fetch(`/api/enterprises/${ws.id}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "user") {
            ws.addMessage(ev.message);
            setPendingUser(null);
          } else if (ev.type === "text") {
            setStreaming(ev.text);
          } else if (ev.type === "done") {
            // The reply is in: stop showing "thinking" while notes are still being saved.
            if (ev.message) ws.addMessage(ev.message);
            ok = true;
            setStreaming(null);
            setBusy(false);
            ws.setSending(false);
            window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
          } else if (ev.type === "extracted") {
            void ws.loadProposals();
            void ws.loadFacts();
            if (ev.extraction?.outcomeRecorded) {
              void ws.loadProblems();
              void ws.loadOutcomes();
            }
          } else if (ev.type === "error") {
            throw new Error(ev.error);
          }
        }
      }
      if (!ok) throw new Error("The reply was interrupted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setFailedText(message);
    } finally {
      // After "done" these were already reset, and a newer message may be in progress.
      if (!ok) {
        setBusy(false);
        ws.setSending(false);
        setStreaming(null);
        setPendingUser(null);
      }
    }

    if (ok) {
      // Dynamic problem identification after every few messages.
      const count = ws.messages.filter((m) => m.role === "user" && !m.metadata?.kind).length + 1;
      if (count % ANALYSE_EVERY === 0) void actions.findProblems(true);
    }
  }

  // A newly created enterprise sends its description as the first message.
  useEffect(() => {
    if (ws.loading || startedRef.current) return;
    startedRef.current = true;
    const key = FIRST_MESSAGE_KEY(ws.id);
    const first = sessionStorage.getItem(key);
    if (first && ws.messages.length === 0) {
      sessionStorage.removeItem(key);
      // Deferred so it runs outside the effect body.
      setTimeout(() => void send(first), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once after load
  }, [ws.loading]);

  const lastAssistant = [...ws.messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-3 py-4 md:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          {ws.loading && (
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <Spinner /> {t.loadingWorkspace}
            </span>
          )}
          {ws.messages.length === 0 && !pendingUser && !ws.loading && (
            <div className="px-4 pb-8 pt-[18vh] text-center">
              <p className="text-2xl font-medium tracking-tight md:text-3xl">{t.chatEmptyTitle}</p>
              <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">{t.chatEmptyHelp}</p>
            </div>
          )}
          {ws.messages.map((m) => (
            <MessageBubble
              key={m.id}
              m={m}
              ws={ws}
              actions={actions}
              showSuggestions={m.id === lastAssistant?.id && !busy}
              onSuggestion={(s) => send(s.prompt)}
            />
          ))}
          {pendingUser && <UserBubble text={pendingUser} />}
          {streaming !== null && (
            <div className="max-w-full text-base">
              {streaming ? (
                <Markdown>{streaming}</Markdown>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm text-muted">
                  <Spinner /> {t.thinking}
                </span>
              )}
            </div>
          )}
          {actions.working && (
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <Spinner /> {actions.working}
            </span>
          )}
          {ws.proposals.length > 0 && !busy && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <span className="inline-flex items-center gap-2.5 text-sm font-medium">
                <Sparkles size={16} className="shrink-0 text-accent" /> {t.proposalsPending(ws.proposals.length)}</span>
              <Button size="sm" onClick={actions.openProposals}>
                {t.review}
              </Button>
            </div>
          )}
          {error && (
            <div className="flex flex-col gap-2">
              <ErrorText>{error}</ErrorText>
              {failedText && (
                <Button variant="secondary" size="sm" className="self-start" onClick={() => send(failedText)}>
                  {t.retry}
                </Button>
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="bg-bg px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 md:px-6 md:pb-5">
        <form
          className="mx-auto max-w-3xl rounded-[26px] border border-line bg-surface p-2 transition-colors focus-within:border-muted/60"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={Math.min(5, Math.max(1, input.split("\n").length))}
            placeholder={t.inputPlaceholder}
            aria-label={t.inputPlaceholder}
            className="w-full resize-none bg-transparent px-3 pb-1 pt-2 text-base placeholder:text-muted focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="relative flex items-center gap-1">
              <IconButton label="More actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
                <Plus size={20} />
              </IconButton>
              {menuOpen && (
                <div className="absolute bottom-12 left-0 z-20 flex w-60 flex-col rounded-2xl border border-line bg-surface-2 p-1.5 shadow-2xl shadow-black">
                  {([
                    [t.uploadDocument, Paperclip, () => actions.pickDocument()],
                    [t.addLink, LinkIcon, () => actions.addLink()],
                    [t.marketPrices, IndianRupee, () => actions.openMarketPrices()],
                    [t.findProblems, ScanSearch, () => actions.findProblems(false)],
                    [t.makeOutput, FilePlus, () => actions.openCreateOutput(null)],
                    [t.recordOutcome, ClipboardCheck, () => actions.openOutcome(null, null)],
                    [t.summary, FileText, () => actions.makeSummary()],
                  ] satisfies [string, LucideIcon, () => void][]).map(([label, Icon, fn]) => (
                    <button
                      key={label}
                      type="button"
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-line"
                      onClick={() => {
                        setMenuOpen(false);
                        fn();
                      }}
                    >
                      <Icon size={17} className="shrink-0 text-fg-2" /> {label}
                    </button>
                  ))}
                </div>
              )}
              <IconButton label={t.uploadDocument} onClick={actions.pickDocument} disabled={!!actions.working}>
                <Paperclip size={18} />
              </IconButton>
              <MicButton onText={(txt) => setInput((v) => (v ? v + " " : "") + txt)} />
            </div>
            <IconButton
              type="submit"
              label={t.send}
              disabled={busy || !input.trim()}
              className="bg-fg text-bg hover:bg-white/85 hover:text-bg disabled:bg-surface-2 disabled:text-muted disabled:opacity-100"
            >
              {busy ? <Spinner /> : <ArrowUp size={19} strokeWidth={2.4} />}
            </IconButton>
          </div>
        </form>
      </div>
    </div>
  );
}

/** A team member's message. `author` is shown when someone else wrote it. */
function UserBubble({ text, id, author }: { text: string; id?: string; author?: string }) {
  return (
    <div className="flex flex-col items-end gap-1">
      {author && <span className="mr-4 text-xs text-muted">{author}</span>}
      <div id={id} className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-surface-2 px-4 py-2.5 text-base leading-relaxed">
        {text}
      </div>
    </div>
  );
}

function MessageBubble({
  m,
  ws,
  actions,
  showSuggestions,
  onSuggestion,
}: {
  m: Message;
  ws: WorkspaceData;
  actions: Actions;
  showSuggestions: boolean;
  onSuggestion: (s: Suggestion) => void;
}) {
  const { me, members } = useTeam();
  const [openSource, setOpenSource] = useState<string | null>(null);
  if (m.role === "user") {
    const author = m.created_by && m.created_by !== me ? (members.find((x) => x.user_id === m.created_by)?.name ?? t.teamMember) : undefined;
    return <UserBubble id={`msg-${m.id}`} text={m.content} author={author} />;
  }
  const meta = m.metadata ?? {};
  const sources = meta.sources ?? [];
  const output = meta.output_id ? ws.outputs.find((o) => o.id === meta.output_id) : undefined;
  const problems = meta.problem_ids?.length ? ws.problems.filter((p) => meta.problem_ids!.includes(p.id)) : [];
  const solutionProblem = meta.kind === "solutions" ? ws.problems.find((p) => p.id === meta.problem_id) : undefined;
  const document = meta.document_id ? ws.documents.find((d) => d.id === meta.document_id) : undefined;

  return (
    <div id={`msg-${m.id}`} className="flex max-w-full flex-col gap-2 text-base">
      <Markdown onCite={sources.length ? (id) => setOpenSource(openSource === id ? null : id) : undefined}>{m.content}</Markdown>
      {sources.length > 0 && <SourceList sources={sources} open={openSource} onOpen={setOpenSource} />}
      {problems.length > 0 && (
        <div className="flex flex-col gap-2">
          {problems.map((p) => (
            <ProblemCard key={p.id} problem={p} ws={ws} actions={actions} compact />
          ))}
        </div>
      )}
      {solutionProblem && <SolutionList problem={solutionProblem} ws={ws} actions={actions} />}
      {output && (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => actions.openOutput(output.id)}>
          <FileText size={15} className="shrink-0" /> {output.title}
        </Button>
      )}
      {document && (
        <Button variant="secondary" size="sm" className="self-start" onClick={actions.showFiles}>
          <FileText size={15} className="shrink-0" /> {document.name}
        </Button>
      )}
      <div className="flex items-center gap-3">
        <FeedbackButtons ws={ws} messageId={m.id} />
        {meta.kind === "chat" && m.content.length > 400 && (
          <button type="button" className="text-xs text-muted transition-colors hover:text-fg" onClick={() => actions.saveAsOutput(m.content)}>
            Save as output
          </button>
        )}
      </div>
      {showSuggestions && meta.suggestions && meta.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {meta.suggestions.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onSuggestion(s)}
              className="rounded-full border border-line px-3.5 py-2 text-sm text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg"
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What a reply was based on. Tapping a number in the text, or a row here, shows the source. */
function SourceList({ sources, open, onOpen }: { sources: Source[]; open: string | null; onOpen: (id: string | null) => void }) {
  const [expanded, setExpanded] = useState(false);
  const show = expanded || open !== null;
  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={() => {
          setExpanded(!show);
          if (show) onOpen(null);
        }}
        className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-fg"
        aria-expanded={show}
      >
        <BookOpen size={13} /> {t.sourcesUsed(sources.length)}
      </button>
      {show && (
        <ol className="mt-2 flex flex-col gap-1.5">
          {sources.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(open === s.id ? null : s.id)}
                className={cn(
                  "flex w-full gap-2.5 rounded-xl border border-line px-3 py-2 text-left transition-colors hover:bg-surface-2",
                  open === s.id && "bg-surface-2",
                )}
              >
                <span className="source-chip mt-0.5 shrink-0">{s.id.slice(1)}</span>
                <span className="min-w-0">
                  <span className="block font-medium text-fg-2">{s.label}</span>
                  <span className={cn("block whitespace-pre-line text-[13px] text-muted", open !== s.id && "line-clamp-1")}>{s.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Voice input

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function MicButton({ onText }: { onText: (text: string) => void }) {
  const [lang, setLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognition | null>(null);

  function toggle() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      alert(t.micUnsupported);
      return;
    }
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) onText(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <>
      <IconButton
        label={listening ? "Stop voice input" : "Voice input"}
        onClick={toggle}
        className={cn(listening && "bg-red-500/20 text-red-300 hover:bg-red-500/30 hover:text-red-200")}
      >
        {listening ? <Square size={15} fill="currentColor" /> : <Mic size={18} />}
      </IconButton>
      <button
        type="button"
        className="h-9 min-w-9 rounded-full px-2 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        onClick={() => setLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))}
        aria-label="Voice language"
        title="Voice language"
      >
        {lang === "en-IN" ? "EN" : "हि"}
      </button>
    </>
  );
}

