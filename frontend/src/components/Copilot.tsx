import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import { translateMessage } from "../i18n";
import { LONGEST_QUESTION, useCopilot } from "../lib/copilot";
import type { CopilotMessage } from "../lib/types";
import { Icon } from "./Icon";

const PANEL_GAP_PX = 6;
const SCREEN_EDGE_GAP_PX = 8;
const QUESTION_ROWS = 2;
const SHOWN_FORMATTING = ["p", "strong", "em", "ul", "ol", "li", "br", "code"];

const keepOpen = (event: Event) => event.preventDefault();

function showNewest(list: HTMLElement | null) {
  if (list) list.scrollTop = list.scrollHeight;
}

type QuestionBox = RefObject<HTMLTextAreaElement | null>;

export function Copilot() {
  const { t } = useTranslation();
  const titleId = useId();
  const questionBox = useRef<HTMLTextAreaElement>(null);
  const focusQuestion = () => questionBox.current?.focus();
  return (
    <Popover.Root>
      <Popover.Trigger className="copilot-button" aria-label={t("copilot.title")}>
        <Icon name="copilot" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="menu copilot"
          align="end"
          sideOffset={PANEL_GAP_PX}
          collisionPadding={SCREEN_EDGE_GAP_PX}
          aria-labelledby={titleId}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusQuestion();
          }}
          onFocusOutside={keepOpen}
        >
          <CopilotHeader titleId={titleId} focusQuestion={focusQuestion} />
          <Conversation focusQuestion={focusQuestion} />
          <QuestionForm questionBox={questionBox} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CopilotHeader({ titleId, focusQuestion }: { titleId: string; focusQuestion: () => void }) {
  const { t } = useTranslation();
  const { startNew } = useCopilot();
  return (
    <div className="flex items-center gap-2">
      <h2 id={titleId} className="flex-1 text-[16px] font-semibold text-strong">
        {t("copilot.title")}
      </h2>
      <button
        className="btn ghost small"
        onClick={() => {
          startNew();
          focusQuestion();
        }}
      >
        {t("copilot.newChat")}
      </button>
      <Popover.Close className="btn ghost small" aria-label={t("common.close")}>
        <Icon name="x" />
      </Popover.Close>
    </div>
  );
}

function Conversation({ focusQuestion }: { focusQuestion: () => void }) {
  const { t } = useTranslation();
  const { messages, isWaiting, error, tryAgain } = useCopilot();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => showNewest(list.current), [messages, isWaiting, error]);
  useEffect(() => {
    const resizing = new ResizeObserver(() => showNewest(list.current));
    if (list.current) resizing.observe(list.current);
    return () => resizing.disconnect();
  }, []);
  return (
    <div ref={list} className="copilot-messages">
      {messages.length === 0 && <p className="empty my-auto">{t("copilot.empty")}</p>}
      <div className="flex flex-col gap-3" role="log" aria-label={t("copilot.title")}>
        {messages.map((message, position) => (
          <Message key={position} message={message} />
        ))}
        {isWaiting && <p className="text-muted">{t("copilot.waiting")}</p>}
      </div>
      {error && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <span className="text-over">{translateMessage(error)}</span>
          <button
            className="btn ghost small"
            onClick={() => {
              tryAgain();
              focusQuestion();
            }}
          >
            {t("common.tryAgain")}
          </button>
        </div>
      )}
    </div>
  );
}

function Message({ message }: { message: CopilotMessage }) {
  if (message.role === "user") return <div className="copilot-question">{message.content}</div>;
  return (
    <div className="copilot-answer">
      <Markdown allowedElements={SHOWN_FORMATTING} unwrapDisallowed>
        {message.content}
      </Markdown>
    </div>
  );
}

function QuestionForm({ questionBox }: { questionBox: QuestionBox }) {
  const { t } = useTranslation();
  const { draft, setDraft, send, isWaiting } = useCopilot();
  const sendOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
        questionBox.current?.focus();
      }}
    >
      <textarea
        ref={questionBox}
        className="input resize-none"
        rows={QUESTION_ROWS}
        maxLength={LONGEST_QUESTION}
        placeholder={t("copilot.question")}
        aria-label={t("copilot.question")}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={sendOnEnter}
      />
      <button className="btn primary" type="submit" disabled={isWaiting || !draft.trim()}>
        {t("copilot.send")}
      </button>
    </form>
  );
}
