import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "../i18n";
import { TOKEN_ROUTE, buildSession, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { SignIn } from "./SignIn";

const TOKEN_PATH = "/auth/v1/token";
const EMAIL = "ana@example.com";
const PASSWORD = "made-up";
const BAD_REQUEST = 400;
const TOO_MANY_REQUESTS = 429;
const WRONG_DETAILS = "The email or password is wrong. Check both and try again.";
const UNREACHABLE = "Sign-in can't be reached. Check your internet connection and try again.";
const SIGNED_OUT = "You were signed out. Sign in to continue.";

const buildRefusal = (status: number, code: string) =>
  reply(status, { code: status, error_code: code, msg: "Refused" });

function setup(tokenRoute: unknown = buildSession(), wasSignedOut = false) {
  const mock = mockApi({ [TOKEN_ROUTE]: tokenRoute });
  return { ...renderWithApp(<SignIn wasSignedOut={wasSignedOut} />), mock };
}

type User = ReturnType<typeof setup>["user"];

async function submit(user: User, email = EMAIL, password = PASSWORD) {
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("SignIn", () => {
  it("shows the brand, the form and who to ask for an account", async () => {
    setup();
    expect(screen.getByRole("heading", { name: "AutoFlow" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveFocus());
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(
      screen.getByText("No account yet? Ask the person who manages AutoFlow."),
    ).toBeInTheDocument();
    expect(screen.queryByText(SIGNED_OUT)).not.toBeInTheDocument();
  });

  it("asks for both fields before sending anything", async () => {
    const { user, mock } = setup();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(mock.callsTo("POST", TOKEN_PATH)).toHaveLength(0);
  });

  it("sends the details typed, without spaces around the email", async () => {
    const { user, mock } = setup();
    await submit(user, ` ${EMAIL} `, " made up ");
    await waitFor(() => expect(mock.callsTo("POST", TOKEN_PATH)).toHaveLength(1));
    expect(mock.callsTo("POST", TOKEN_PATH)[0].body).toMatchObject({
      email: EMAIL,
      password: " made up ",
    });
  });

  it.each([
    ["a wrong password", buildRefusal(BAD_REQUEST, "invalid_credentials"), WRONG_DETAILS],
    [
      "too many attempts",
      buildRefusal(TOO_MANY_REQUESTS, "over_request_rate_limit"),
      "Something went wrong. Try again.",
    ],
    [
      "no connection",
      () => {
        throw new TypeError("Failed to fetch");
      },
      UNREACHABLE,
    ],
  ])("explains %s and lets the person try again", async (_, route, message) => {
    const { user } = setup(route);
    await submit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Email")).toHaveValue(EMAIL);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
  });

  it("says when the person was signed out, until there is a newer problem", async () => {
    const { user } = setup(buildRefusal(BAD_REQUEST, "invalid_credentials"), true);
    expect(screen.getByText(SIGNED_OUT)).toHaveAttribute("role", "status");
    await submit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(WRONG_DETAILS);
    expect(screen.queryByText(SIGNED_OUT)).not.toBeInTheDocument();
  });

  it("changes language in place, keeping the message and what was typed", async () => {
    const { user } = setup(buildRefusal(BAD_REQUEST, "invalid_credentials"));
    await submit(user);
    await screen.findByRole("alert");
    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "de");
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("E-Mail oder Passwort ist falsch.");
    expect(screen.getByLabelText("E-Mail")).toHaveValue(EMAIL);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("de");
  });
});
