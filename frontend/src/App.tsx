import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ApiError } from "./lib/api";
import { Layout } from "./components/Layout";
import { MoveController } from "./components/MoveController";
import { ToastProvider } from "./components/Toast";
import { CarDetail } from "./pages/CarDetail";
import { CustomerDetail, Customers } from "./pages/Customers";
import { Dashboard } from "./pages/Dashboard";
import { Inventory } from "./pages/Inventory";
import { Leads } from "./pages/Leads";
import { NotFound } from "./pages/NotFound";
import { Pipeline } from "./pages/Pipeline";
import { SettingsPage } from "./pages/Settings";
import { ShipmentDetail, Shipments } from "./pages/Shipments";
import { SupplierDetail, Suppliers } from "./pages/Suppliers";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      retry: (count, e) =>
        !(e instanceof ApiError && e.status >= 400 && e.status < 500) && count < 2,
    },
  },
});

export function App() {
  useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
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
      </ToastProvider>
    </QueryClientProvider>
  );
}
