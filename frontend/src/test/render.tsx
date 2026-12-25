import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MoveController } from "../components/MoveController";
import { ToastProvider } from "../components/Toast";
import { CopilotProvider } from "../lib/copilot";

type RenderOptions = { route?: string; path?: string };

export function renderWithApp(ui: ReactElement, { route = "/", path = "*" }: RenderOptions = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <CopilotProvider>
          <MemoryRouter initialEntries={[route]}>
            <MoveController>
              <Routes>
                <Route path={path} element={ui} />
                <Route path="*" element={<div>Other page</div>} />
              </Routes>
            </MoveController>
          </MemoryRouter>
        </CopilotProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...view, user, client };
}
