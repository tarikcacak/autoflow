import { QueryClientProvider, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { MoveController } from "./components/MoveController";
import { Loading } from "./components/States";
import { ToastProvider } from "./components/Toast";
import { useAuth } from "./lib/auth";
import { CopilotProvider } from "./lib/copilot";
import { createQueryClient } from "./lib/queries";
import { CarDetail } from "./pages/CarDetail";
import { CustomerDetail, Customers } from "./pages/Customers";
import { Dashboard } from "./pages/Dashboard";
import { Inventory } from "./pages/Inventory";
import { Leads } from "./pages/Leads";
import { NotFound } from "./pages/NotFound";
import { Pipeline } from "./pages/Pipeline";
import { SettingsPage } from "./pages/Settings";
import { ShipmentDetail, Shipments } from "./pages/Shipments";
import { SignIn } from "./pages/SignIn";
import { SupplierDetail, Suppliers } from "./pages/Suppliers";

const appQueryClient = createQueryClient();

function SignedInApp() {
  return (
    <ToastProvider>
      <CopilotProvider>
        <BrowserRouter>
          <MoveController>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="inventory" element={<Inventory />} />
                <Route path="pipeline" element={<Pipeline />} />
                <Route path="cars/:id" element={<CarDetail />} />
                <Route path="shipments" element={<Shipments />} />
                <Route path="shipments/:id" element={<ShipmentDetail />} />
                <Route path="customers" element={<Customers />} />
                <Route path="customers/:id" element={<CustomerDetail />} />
                <Route path="suppliers" element={<Suppliers />} />
                <Route path="suppliers/:id" element={<SupplierDetail />} />
                <Route path="leads" element={<Leads />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </MoveController>
        </BrowserRouter>
      </CopilotProvider>
    </ToastProvider>
  );
}

function CurrentScreen() {
  const { status, wasSignedOut } = useAuth();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (status === "signedOut") queryClient.clear();
  }, [status, queryClient]);
  if (status === "loading") return <StartingUp />;
  if (status === "signedOut") return <SignIn wasSignedOut={wasSignedOut} />;
  return <SignedInApp />;
}

function StartingUp() {
  return (
    <main className="grid min-h-screen place-items-center">
      <Loading />
    </main>
  );
}

export function App({ queryClient = appQueryClient }: { queryClient?: QueryClient }) {
  useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <CurrentScreen />
    </QueryClientProvider>
  );
}
