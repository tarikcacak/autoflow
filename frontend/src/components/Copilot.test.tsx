import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Link, Outlet, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_LANGUAGE, setLanguage } from "../i18n";
import { LONGEST_QUESTION } from "../lib/copilot";
import { mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Copilot } from "./Copilot";

const UNAVAILABLE = 503;
const ANSWER = "Click **Add car**:\n\n- make\n- model";
const UNSAFE_ANSWER = "See [the page](https://example.com) ![a photo](https://example.com/a.png)";
const EMPTY_LINE = "Ask about a car, a deal or how to do something.";
const UNREACHABLE = "The copilot can't be reached. Try again in a moment.";
const NOT_SET_UP = "The copilot isn't set up. Ask the person who manages AutoFlow.";

const failure = (code: string) =>
  reply(UNAVAILABLE, { error: { code, message: "From the server" } });

function Pages() {
  return (
    <Routes>
      <Route
        element={
          <>
            <Copilot />
            <Outlet />
          </>
        }
      >
        <Route index element={<Link to="/other">Other page</Link>} />
        <Route path="other" element={<h1>The other page</h1>} />
      </Route>
    </Routes>
  );
}

const button = () => screen.getByRole("button", { name: "Copilot" });
const chat = () => screen.getByRole("dialog", { name: "Copilot" });
const questionBox = () => within(chat()).getByRole("textbox", { name: "Your question" });
const expectClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

async function openChat(answer: unknown = { answer: ANSWER }) {
  const mock = mockApi({ "POST /copilot": answer });
  const view = renderWithApp(<Pages />);
  await view.user.click(button());
  return { ...view, calls: () => mock.callsTo("POST", "/copilot") };
}

describe("Copilot", () => {
  afterEach(() => act(() => setLanguage(DEFAULT_LANGUAGE)));

  it("opens with the cursor in the question and says what it can be asked", async () => {
    await openChat();
    expect(questionBox()).toHaveFocus();
    expect(within(chat()).getByText(EMPTY_LINE)).toHaveClass("empty");
    expect(within(chat()).getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("closes with Escape and returns to the button", async () => {
    const { user } = await openChat();
    await user.keyboard("{Escape}");
    await expectClosed();
    expect(button()).toHaveFocus();
  });

  it("closes with the header button and with the close button", async () => {
    const { user } = await openChat();
    await user.click(button());
    await expectClosed();
    await user.click(button());
    await user.click(within(chat()).getByRole("button", { name: "Close" }));
    await expectClosed();
  });

  it("stays open for a click inside, and a click outside closes it and still works", async () => {
    const { user } = await openChat();
    await user.click(within(chat()).getByText(EMPTY_LINE));
    expect(chat()).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Other page" }));
    await expectClosed();
    expect(screen.getByRole("heading", { name: "The other page" })).toBeInTheDocument();
  });

  it("keeps the conversation and the unsent question on another page", async () => {
    const { user } = await openChat();
    await user.keyboard("How do I add a car?{Enter}");
    await screen.findByText("make");
    await user.keyboard("Half a question");
    await user.click(screen.getByRole("link", { name: "Other page" }));
    await expectClosed();
    await user.click(button());
    expect(within(chat()).getByText("How do I add a car?")).toBeInTheDocument();
    expect(questionBox()).toHaveValue("Half a question");
  });

  it("sends with Enter and starts a new line with Shift+Enter", async () => {
    const { user, calls } = await openChat();
    await user.keyboard("First line{Shift>}{Enter}{/Shift}second line");
    expect(questionBox()).toHaveValue("First line\nsecond line");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(calls()).toHaveLength(1));
    expect(calls()[0].body).toEqual({
      messages: [{ role: "user", content: "First line\nsecond line" }],
    });
    expect(questionBox()).toHaveValue("");
  });

  it("does not send while a letter is still being composed", async () => {
    const { user, calls } = await openChat();
    await user.keyboard("Où");
    fireEvent.keyDown(questionBox(), { key: "Enter", isComposing: true });
    expect(questionBox()).toHaveValue("Où");
    expect(calls()).toHaveLength(0);
  });

  it("limits the length of a question", async () => {
    await openChat();
    expect(questionBox()).toHaveAttribute("maxlength", String(LONGEST_QUESTION));
  });

  it("says that it is looking, and shows the answer with its formatting", async () => {
    let release: (answer: unknown) => void = () => {};
    const { user } = await openChat(() => new Promise((resolve) => (release = resolve)));
    await user.keyboard("How do I add a car?");
    await user.click(within(chat()).getByRole("button", { name: "Send" }));
    const conversation = within(chat()).getByRole("log");
    expect(within(conversation).getByText("Looking for the answer…")).toBeInTheDocument();
    expect(questionBox()).toHaveFocus();
    await user.keyboard("Next");
    expect(within(chat()).getByRole("button", { name: "Send" })).toBeDisabled();
    await act(async () => release({ answer: ANSWER }));
    expect(within(conversation).getAllByRole("listitem")).toHaveLength(2);
    expect(within(conversation).getByText("Add car").tagName).toBe("STRONG");
    expect(within(conversation).queryByText("Looking for the answer…")).toBeNull();
  });

  it("shows no links or images in an answer", async () => {
    const { user } = await openChat({ answer: UNSAFE_ANSWER });
    await user.keyboard("Where?{Enter}");
    expect(await within(chat()).findByText(/the page/)).toBeInTheDocument();
    expect(within(chat()).queryByRole("link")).toBeNull();
    expect(within(chat()).queryByRole("img")).toBeNull();
  });

  it.each([
    ["copilot_unavailable", UNREACHABLE],
    ["copilot_not_set_up", NOT_SET_UP],
  ])("explains %s and keeps the question", async (code, text) => {
    const { user } = await openChat(failure(code));
    await user.keyboard("Where is the Golf?{Enter}");
    expect(await within(chat()).findByRole("alert")).toHaveTextContent(text);
    expect(within(chat()).getByText("Where is the Golf?")).toBeInTheDocument();
  });

  it("asks again with Try again and puts the cursor back", async () => {
    let attempts = 0;
    const { user } = await openChat(() => {
      attempts += 1;
      return attempts === 1 ? failure("copilot_unavailable") : { answer: ANSWER };
    });
    await user.keyboard("How do I add a car?{Enter}");
    await user.click(await within(chat()).findByRole("button", { name: "Try again" }));
    expect(await within(chat()).findByText("Add car")).toBeInTheDocument();
    expect(within(chat()).queryByRole("alert")).toBeNull();
    expect(questionBox()).toHaveFocus();
  });

  it("clears the conversation with New chat", async () => {
    const { user } = await openChat();
    await user.keyboard("How do I add a car?{Enter}");
    await screen.findByText("Add car");
    await user.click(within(chat()).getByRole("button", { name: "New chat" }));
    expect(within(chat()).queryByText("How do I add a car?")).toBeNull();
    expect(within(chat()).getByText(EMPTY_LINE)).toBeInTheDocument();
    expect(questionBox()).toHaveFocus();
  });

  it("shows a failure in the language that is picked afterwards", async () => {
    const { user } = await openChat(failure("copilot_unavailable"));
    await user.keyboard("Where is the Golf?{Enter}");
    await within(chat()).findByRole("alert");
    await act(() => setLanguage("de"));
    expect(within(chat()).getByRole("alert")).toHaveTextContent(
      "Der Copilot ist nicht erreichbar.",
    );
  });
});
