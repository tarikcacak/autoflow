import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { apiError, mockApi, type MockCall } from "../test/mock-api";
import { CopilotProvider, MAX_SENT_MESSAGES, useCopilot } from "./copilot";
import type { CopilotAnswer, CopilotMessage } from "./types";

const UNAVAILABLE = 503;
const ANSWER = "It is in **Paid**.";
const ROUTE = "POST /copilot";

const sentMessages = (call: MockCall) => (call.body as { messages: CopilotMessage[] }).messages;

function setup(answer: unknown = { answer: ANSWER }) {
  const mock = mockApi({ [ROUTE]: answer });
  const view = renderHook(() => useCopilot(), { wrapper: CopilotProvider });
  const ask = (question: string) => {
    act(() => view.result.current.setDraft(question));
    act(() => view.result.current.send());
  };
  const settled = () => waitFor(() => expect(view.result.current.isWaiting).toBe(false));
  return { ...view, ask, settled, calls: () => mock.callsTo("POST", "/copilot") };
}

function setupHeldAnswer() {
  let release: (answer: CopilotAnswer) => void = () => {};
  const held = new Promise<CopilotAnswer>((resolve) => (release = resolve));
  const view = setup(() => held);
  const answerLate = async () => {
    await waitFor(() => expect(view.calls()).toHaveLength(1));
    await act(async () => release({ answer: "Too late" }));
  };
  return { ...view, answerLate };
}

describe("useCopilot", () => {
  it("adds the question at once and the answer when it arrives", async () => {
    const { result, ask, settled } = setup();
    ask("  Where is the Golf? ");
    expect(result.current).toMatchObject({
      draft: "",
      isWaiting: true,
      messages: [{ role: "user", content: "Where is the Golf?" }],
    });
    await settled();
    expect(result.current.messages[1]).toEqual({ role: "assistant", content: ANSWER });
  });

  it("sends the conversation with a follow-up question", async () => {
    const { ask, settled, calls } = setup();
    ask("Where is the Golf?");
    await settled();
    ask("And its cost?");
    await settled();
    expect(sentMessages(calls()[1]).map((m) => m.content)).toEqual([
      "Where is the Golf?",
      ANSWER,
      "And its cost?",
    ]);
  });

  it("sends only the latest messages of a long conversation", async () => {
    const { result, ask, settled, calls } = setup();
    for (let round = 0; round <= MAX_SENT_MESSAGES / 2; round += 1) {
      ask(`Question ${round}`);
      await settled();
    }
    expect(result.current.messages.length).toBeGreaterThan(MAX_SENT_MESSAGES);
    const last = sentMessages(calls().at(-1)!);
    expect(last).toHaveLength(MAX_SENT_MESSAGES);
    expect(last.at(-1)!.content).toBe(`Question ${MAX_SENT_MESSAGES / 2}`);
  });

  it("sends nothing for a blank question or while an answer is on its way", async () => {
    const { ask, answerLate, calls, result } = setupHeldAnswer();
    ask("   ");
    expect(result.current.messages).toEqual([]);
    ask("First");
    ask("Second");
    expect(result.current).toMatchObject({ draft: "Second", messages: [{ content: "First" }] });
    await answerLate();
    expect(calls()).toHaveLength(1);
  });

  it("drops an answer that arrives after New chat", async () => {
    const { result, ask, answerLate } = setupHeldAnswer();
    ask("Where is the Golf?");
    act(() => result.current.setDraft("Half a question"));
    act(() => result.current.startNew());
    await answerLate();
    expect(result.current).toMatchObject({
      messages: [],
      draft: "",
      isWaiting: false,
      error: null,
    });
  });

  it("starts empty again after signing out, also when an answer was on its way", async () => {
    const { ask, answerLate, unmount } = setupHeldAnswer();
    ask("Where is the Golf?");
    unmount();
    await answerLate();
    const { result } = renderHook(() => useCopilot(), { wrapper: CopilotProvider });
    expect(result.current.messages).toEqual([]);
  });

  it("keeps the question after a failure and asks it again", async () => {
    let attempts = 0;
    const { result, ask, settled, calls } = setup(() => {
      attempts += 1;
      return attempts === 1 ? apiError(UNAVAILABLE, "Try later.") : { answer: ANSWER };
    });
    ask("Where is the Golf?");
    await settled();
    expect(result.current).toMatchObject({ error: "Try later.", messages: [{ role: "user" }] });
    act(() => result.current.tryAgain());
    expect(result.current.error).toBeNull();
    await settled();
    expect(result.current.messages).toHaveLength(2);
    expect(sentMessages(calls()[1])).toEqual(sentMessages(calls()[0]));
  });
});
