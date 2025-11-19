import React, { ReactNode, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Home, FileText, Calendar, Activity, LogOut } from 'lucide-react';
import ThemeToggle from './ThemeToggle';

interface LayoutProps {
  children: ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { currentPage, setCurrentPage, signOut } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'records', label: 'Medical Records', icon: FileText },
    { id: 'care-plan', label: 'Care Plan', icon: Calendar },
    { id: 'insights', label: 'Insights', icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-app dark:transition-colors duration-300">
      <nav className="bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-700 shadow-sm transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center">
              <div className="flex-shrink-0 flex items-center">
                <div className="flex items-center space-x-2">
                  <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-green-400 rounded-full flex items-center justify-center">
                    <Activity className="w-6 h-6 text-white" />
                  </div>
                  <span className="text-xl font-semibold text-gray-800 dark:text-gray-100">Beat Cancer AI</span>
                </div>
              </div>
              <div className="hidden sm:ml-8 sm:flex sm:space-x-4">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCurrentPage(item.id)}
                      className={`inline-flex items-center px-4 py-2 text-sm font-medium transition-colors ${
                        currentPage === item.id
                          ? 'text-blue-600 border-b-2 border-blue-600'
                          : 'text-gray-600 hover:text-gray-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 mr-2" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center">
              <div className="mr-3 hidden sm:block">
                <ThemeToggle />
              </div>
              {/* Mobile menu toggle */}
              <MobileNavToggle navItems={navItems} setCurrentPage={setCurrentPage} currentPage={currentPage} />
              <div className="hidden sm:flex sm:items-center">
                <button
                  onClick={handleSignOut}
                  className="flex items-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 transition-colors"
                  title="Sign Out"
                >
                  <LogOut className="w-5 h-5 mr-2" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{children}</main>
    </div>
  );
};

export default Layout;

// Mobile nav toggle component
function MobileNavToggle({ navItems, setCurrentPage, currentPage }: any) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sm:hidden relative">
      <button
        onClick={() => setOpen((s) => !s)}
        className="inline-flex items-center justify-center p-2 rounded-md text-gray-600 hover:bg-gray-100 dark:hover:bg-slate-800"
        aria-label="Toggle menu"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={open ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 rounded-md shadow-lg border border-gray-100 dark:border-slate-700 z-50">
          <div className="py-2">
            {navItems.map((item: any) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => { setCurrentPage(item.id); setOpen(false); }}
                  className={`w-full text-left px-4 py-2 flex items-center space-x-2 text-sm ${currentPage === item.id ? 'bg-blue-50 dark:bg-blue-900 text-blue-600' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800'}`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <div className="border-t border-gray-100 dark:border-slate-800 mt-2 pt-2">
              <div className="px-4 py-2">
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
