import { Switch, Route, Redirect, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { StickyCTA } from "@/components/layout/StickyCTA";
import { WhatsAppFloat } from "@/components/layout/WhatsAppFloat";
import ScrollManager from "@/components/layout/ScrollManager";
import HomePage from "@/pages/HomePage";
import ContactPage from "@/pages/ContactPage";
import FlightsPage from "@/pages/FlightsPage";
import UmrahPage from "@/pages/HajjUmrahPage";
import HajjPage from "@/pages/HajjPage";
import AdminPage from "@/pages/AdminPage";
import AdminDashboardPage from "@/pages/admin/AdminDashboardPage";
import AgentProfilePage from "@/pages/admin/AgentProfilePage";
import ResetPasswordPage from "@/pages/admin/ResetPasswordPage";
import EnquiriesPage from "@/pages/admin/EnquiriesPage";
import NewEnquiryPage from "@/pages/admin/NewEnquiryPage";
import EnquiryDetailPage from "@/pages/admin/EnquiryDetailPage";
import PnrConverterPage from "@/pages/admin/PnrConverterPage";
import AdminShell from "@/admin/AdminShell";
import { AdminProvider } from "@/admin/AdminProvider";
import PrivacyPolicyPage from "@/pages/PrivacyPolicyPage";
import TermsPage from "@/pages/TermsPage";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function SiteLayout() {
  return (
    <div className="flex flex-col min-h-screen">
      <Header />
      <main className="flex-grow">
        <Switch>
          <Route path="/" component={HomePage} />
          <Route path="/flights" component={FlightsPage} />
          <Route path="/umrah" component={UmrahPage} />
          <Route path="/hajj" component={HajjPage} />
          <Route path="/contact" component={ContactPage} />
          <Route path="/privacy" component={PrivacyPolicyPage} />
          <Route path="/terms" component={TermsPage} />
          <Route component={NotFound} />
        </Switch>
      </main>
      <Footer />
      <StickyCTA />
      <WhatsAppFloat />
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/admin">
        {() => <AdminShell><AdminDashboardPage /></AdminShell>}
      </Route>
      <Route path="/admin/packages">
        {() => <AdminShell><AdminPage /></AdminShell>}
      </Route>
      <Route path="/admin/enquiries">
        {() => <AdminShell><EnquiriesPage /></AdminShell>}
      </Route>
      <Route path="/admin/enquiries/new">
        {() => <AdminShell><NewEnquiryPage /></AdminShell>}
      </Route>
      <Route path="/admin/enquiries/:id">
        {params => <AdminShell><EnquiryDetailPage params={params} /></AdminShell>}
      </Route>
      <Route path="/admin/pnr">
        {() => <AdminShell><PnrConverterPage /></AdminShell>}
      </Route>
      <Route path="/admin/pnr-converter">
        {() => <Redirect to="/admin/pnr" replace />}
      </Route>
      <Route path="/admin/profile">
        {() => <AdminShell><AgentProfilePage /></AdminShell>}
      </Route>
      <Route path="/admin/reset-password">
        {() => <ResetPasswordPage />}
      </Route>
      <Route component={SiteLayout} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <ScrollManager />
        <AdminProvider>
          <Router />
        </AdminProvider>
        <Toaster />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
