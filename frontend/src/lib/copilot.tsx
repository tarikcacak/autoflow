import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import type { CopilotAnswer, CopilotMessage } from "./types";

export const MAX_SENT_MESSAGES = 20;
export const LONGEST_QUESTION = 2000;

const UNKNOWN_ERROR_TEXT = "errors.genericRetry";
const ERROR_TEXTS: Record<string, string> = {
  copilot_unavailable: "copilot.unavailable",
  copilot_not_set_up: "copilot.notSetUp",
};

type Conversation = {
  messages: CopilotMessage[];
  draft: string;
  isWaiting: boolean;
  error: string | null;
  setDraft: (text: string) => void;
  send: () => void;
  tryAgain: () => void;
  startNew: () => void;
};

const NO_CONVERSATION: Conversation = {
  messages: [],
  draft: "",
  isWaiting: false,
  error: null,
  setDraft: () => {},
  send: () => {},
  tryAgain: () => {},
  startNew: () => {},
};

const CopilotContext = createContext(NO_CONVERSATION);
export const useCopilot = () => useContext(CopilotContext);

const errorText = (error: unknown): string =>
  error instanceof ApiError ? (ERROR_TEXTS[error.code] ?? error.message) : UNKNOWN_ERROR_TEXT;

async function answerTo(messages: CopilotMessage[], signal: AbortSignal): Promise<CopilotMessage> {
  const sent = { messages: messages.slice(-MAX_SENT_MESSAGES) };
  const { answer } = await api.post<CopilotAnswer>("/copilot", sent, signal);
  return { role: "assistant", content: answer };
}

export function CopilotProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [isWaiting, setIsWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const ask = async (conversation: CopilotMessage[]) => {
    const { signal } = (request.current = new AbortController());
    setMessages(conversation);
    setError(null);
    setIsWaiting(true);
    try {
      const answer = await answerTo(conversation, signal);
      if (!signal.aborted) setMessages([...conversation, answer]);
    } catch (failure) {
      if (!signal.aborted) setError(errorText(failure));
    }
    if (!signal.aborted) setIsWaiting(false);
  };

  const send = () => {
    const question = draft.trim();
    if (!question || isWaiting) return;
    setDraft("");
    void ask([...messages, { role: "user", content: question }]);
  };

  const startNew = () => {
    request.current?.abort();
    setMessages([]);
    setDraft("");
    setError(null);
    setIsWaiting(false);
  };

  const tryAgain = () => void ask(messages);
  const conversation = { messages, draft, isWaiting, error, setDraft, send, tryAgain, startNew };
  return <CopilotContext.Provider value={conversation}>{children}</CopilotContext.Provider>;
}
