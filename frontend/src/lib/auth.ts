import { GoTrueClient, isAuthApiError, isAuthRetryableFetchError } from "@supabase/auth-js";
import { useSyncExternalStore } from "react";
import type { AppConfig } from "./types";

export type AuthStatus = "loading" | "signedOut" | "signedIn";
export type AuthState = { status: AuthStatus; wasSignedOut: boolean };
export type SignInResult = "ok" | "wrongDetails" | "unreachable" | "failed";

export const SESSION_STORAGE_KEY = "autoflow-session";

const CONFIG_URL = "/config.json";
const AUTH_PATH = "/auth/v1";
const BAD_REQUEST = 400;

const LOADING: AuthState = { status: "loading", wasSignedOut: false };
const SIGNED_IN: AuthState = { status: "signedIn", wasSignedOut: false };
const SIGNED_OUT: AuthState = { status: "signedOut", wasSignedOut: false };
const REFUSED: AuthState = { status: "signedOut", wasSignedOut: true };

let state = LOADING;
let pendingClient: Promise<GoTrueClient> | null = null;
const listeners = new Set<() => void>();

function setState(next: AuthState): void {
  state = next;
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const currentState = () => state;

export const useAuth = (): AuthState => useSyncExternalStore(subscribe, currentState);

function hasSavedSession(): boolean {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function forgetSavedSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    return;
  }
}

async function loadConfig(): Promise<AppConfig> {
  const response = await fetch(CONFIG_URL, { cache: "no-store" });
  if (!response.ok) throw new Error(`${CONFIG_URL}: ${response.status}`);
  return (await response.json()) as AppConfig;
}

function followSessionEvents(client: GoTrueClient): void {
  client.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && state.status === "signedIn") setState(REFUSED);
    if (event === "SIGNED_IN" && state.status === "signedOut") setState(SIGNED_IN);
  });
}

async function createClient(): Promise<GoTrueClient> {
  const config = await loadConfig();
  const client = new GoTrueClient({
    url: `${config.supabase_url}${AUTH_PATH}`,
    headers: { apikey: config.supabase_publishable_key },
    storageKey: SESSION_STORAGE_KEY,
    detectSessionInUrl: false,
  });
  followSessionEvents(client);
  return client;
}

function authClient(): Promise<GoTrueClient> {
  pendingClient ??= createClient().catch((error: unknown) => {
    pendingClient = null;
    throw error;
  });
  return pendingClient;
}

async function savedToken(): Promise<string | null> {
  const client = await authClient();
  const { data, error } = await client.getSession();
  if (isAuthRetryableFetchError(error)) throw error;
  return data.session?.access_token ?? null;
}

async function hasUsableSession(): Promise<boolean> {
  try {
    return (await savedToken()) !== null;
  } catch {
    return hasSavedSession();
  }
}

export async function startAuth(): Promise<void> {
  setState((await hasUsableSession()) ? SIGNED_IN : SIGNED_OUT);
}

export async function accessToken(): Promise<string | null> {
  return state.status === "signedIn" ? savedToken() : null;
}

function toSignInResult(error: unknown): SignInResult {
  if (!isAuthApiError(error)) return "unreachable";
  return error.status === BAD_REQUEST ? "wrongDetails" : "failed";
}

export async function signIn(email: string, password: string): Promise<SignInResult> {
  try {
    const client = await authClient();
    const { error } = await client.signInWithPassword({ email, password });
    if (error) return toSignInResult(error);
  } catch {
    return "unreachable";
  }
  setState(SIGNED_IN);
  return "ok";
}

async function endSession(): Promise<void> {
  try {
    const client = await authClient();
    await client.signOut({ scope: "local" });
  } catch {
    forgetSavedSession();
  }
}

export async function signOut(): Promise<void> {
  setState(SIGNED_OUT);
  await endSession();
}

export function refuseSignIn(): void {
  if (state.status !== "signedIn") return;
  setState(REFUSED);
  void endSession();
}
