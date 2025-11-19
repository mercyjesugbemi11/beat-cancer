import { AppProvider, useApp } from './context/AppContext';
import Layout from './components/Layout';
import Auth from './pages/Auth';
import Onboarding from './pages/Onboarding';
import Dashboard from './pages/Dashboard';
import MedicalRecords from './pages/MedicalRecords';
import CarePlan from './pages/CarePlan';
import Insights from './pages/Insights';
// EnvironmentChecker removed: do not render environment banners in production UI

function AppContent() {
  const { currentPage, user, isLoading } = useApp();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'onboarding':
        return <Onboarding />;
      case 'dashboard':
        return <Dashboard />;
      case 'records':
        return <MedicalRecords />;
      case 'care-plan':
        return <CarePlan />;
      case 'insights':
        return <Insights />;
      default:
        return <Dashboard />;
    }
  };

  if (currentPage === 'onboarding') {
    return renderPage();
  }

  return <Layout>{renderPage()}</Layout>;
}

function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

export default App;
