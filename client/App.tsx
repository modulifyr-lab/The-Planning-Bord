import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { RecoveryScreen } from './components/RecoveryScreen';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage, SetupPage } from './pages/AuthPages';
import { InventoryPage } from './pages/InventoryPage';
import { ClientsPage, CrmPipelinePage } from './pages/ClientsAndCrmPages';
import { PurchaseOrdersPage, SalesOrdersPage, SuppliersPage } from './pages/SupplyChainPages';
import { ContractsPage, QuotesPage, ResourcePlanningPage, ServicesPage, TimeTrackingPage } from './pages/ServicesPages';
import { AttendancePage, EmployeesPage, ToolsPage } from './pages/HrPages';
import { ProjectProfitabilityPage, ProjectsPage, TasksPage } from './pages/ProjectsAndTasksPages';
import { FinancePage, GeneralLedgerPage } from './pages/FinancePages';
import { AssetsPage, CalendarPage, OperationsPage, ReportsPage, SlaTrackingPage } from './pages/EnterpriseOpsPages';
import { SettingsPage } from './pages/SettingsPage';

const AppRoutes: React.FC = () => {
  const { loading, setupComplete, recoveryStatus, user, refreshBootstrap } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090B0F] flex items-center justify-center px-4">
        <div className="glass-tier-1 rounded-[10px] px-8 py-6 text-center">
          <h2 className="text-base font-semibold text-[#F3F4F6] tracking-tight">The Planning Bord</h2>
          <p className="text-xs text-[#9CA3AF] mt-1">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (recoveryStatus?.recoveryRequired) {
    return <RecoveryScreen recovery={recoveryStatus} onRecovered={refreshBootstrap} />;
  }

  return (
    <Routes>
      <Route path="/login" element={!setupComplete ? <Navigate to="/setup" replace /> : <LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route
        path="/"
        element={
          !setupComplete ? (
            <Navigate to="/setup" replace />
          ) : user ? (
            <Layout />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="suppliers" element={<SuppliersPage />} />
        <Route path="purchase-orders" element={<PurchaseOrdersPage />} />
        <Route path="sales-orders" element={<SalesOrdersPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="contracts" element={<ContractsPage />} />
        <Route path="quotes" element={<QuotesPage />} />
        <Route path="time-tracking" element={<TimeTrackingPage />} />
        <Route path="resource-planning" element={<ResourcePlanningPage />} />
        <Route path="tools" element={<ToolsPage />} />
        <Route path="employees" element={<EmployeesPage />} />
        <Route path="finance" element={<FinancePage />} />
        <Route path="finance/general-ledger" element={<GeneralLedgerPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="project-profitability" element={<ProjectProfitabilityPage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="integrations" element={<OperationsPage section="integrations" />} />
        <Route path="workflows" element={<OperationsPage section="workflows" />} />
        <Route path="approvals" element={<OperationsPage section="approvals" />} />
        <Route path="scheduled-tasks" element={<OperationsPage section="scheduled-tasks" />} />
        <Route path="complaints" element={<OperationsPage section="complaints" />} />
        <Route path="activity-feed" element={<OperationsPage section="activity-feed" />} />
        <Route path="messages" element={<OperationsPage section="messages" />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="crm-pipeline" element={<CrmPipelinePage />} />
        <Route path="assets" element={<AssetsPage />} />
        <Route path="sla-tracking" element={<SlaTrackingPage />} />
        <Route path="notifications" element={<OperationsPage section="notifications" />} />
        <Route path="help" element={<OperationsPage section="help" />} />
        <Route path="feedback" element={<OperationsPage section="feedback" />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to={!setupComplete ? '/setup' : '/'} replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
