import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../components/Toast";
import { translate } from "../i18n";
import { api, ApiError } from "./api";
import type { Board, Car, Customer, Dashboard, Page, Settings, Supplier } from "./types";

const STALE_TIME_MS = 10_000;
const RETRY_DELAY_MS = 1000;
const MAX_RETRIES = 2;

const isClientError = (error: unknown) =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

export const createQueryClient = (retryDelayMs = RETRY_DELAY_MS) =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        refetchOnWindowFocus: true,
        retry: (count, error) => !isClientError(error) && count < MAX_RETRIES,
        retryDelay: (attempt) => retryDelayMs * 2 ** attempt,
      },
    },
  });

export const useBoard = () =>
  useQuery({ queryKey: ["board"], queryFn: () => api.get<Board>("/cars/board") });
export const useDashboard = () =>
  useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Dashboard>("/dashboard") });
export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/settings") });
export const useCar = (id: number) =>
  useQuery({ queryKey: ["car", id], queryFn: () => api.get<Car>(`/cars/${id}`) });

export const useSupplierOptions = () =>
  useQuery({
    queryKey: ["suppliers", "options"],
    queryFn: () => api.get<Page<Supplier>>("/suppliers", { page_size: 500, sort: "name" }),
    select: (d) => d.items,
  });

export const useCustomerOptions = () =>
  useQuery({
    queryKey: ["customers", "options"],
    queryFn: () => api.get<Page<Customer>>("/customers", { page_size: 500, sort: "name" }),
    select: (d) => d.items,
  });

/**
 * A write to the API. On success every query refreshes (the app is small, so this is simplest and always right).
 * Rule errors (409) and others show as a toast unless the caller handles them.
 */
export function useAction<TVars, TResult = unknown>(
  fn: (vars: TVars) => Promise<TResult>,
  opts: {
    success?: string | ((r: TResult) => string);
    onSuccess?: (r: TResult) => void;
    quiet422?: boolean;
  } = {},
) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await qc.invalidateQueries();
      if (opts.success) toast(typeof opts.success === "function" ? opts.success(r) : opts.success);
      opts.onSuccess?.(r);
    },
    onError: (e) => {
      if (opts.quiet422 && e instanceof ApiError && e.status === 422) return;
      toast(e instanceof Error ? e.message : translate("errors.genericRetry"), "error");
    },
  });
}
