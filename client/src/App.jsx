import { lazy, Suspense, useState, useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useParams,
} from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import Navbar from './components/layout/Navbar';
import Sidebar from './components/layout/Sidebar';
import ErrorBoundary from './components/common/ErrorBoundary';
import CommandPalette from './components/layout/CommandPalette';

const Home = lazy(() => import('./pages/Home'));
const SystemDesign = lazy(() => import('./pages/SystemDesign'));
const DevOps = lazy(() => import('./pages/DevOps'));
const Chat = lazy(() => import('./pages/Chat'));
const CodeAnalyzer = lazy(() => import('./pages/CodeAnalyzer'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const GitHubRepos = lazy(() => import('./pages/GitHubRepos'));
const GitHubRepoHub = lazy(() => import('./pages/GitHubRepoHub'));
const History = lazy(() => import('./pages/History'));
const ErrorDebugger = lazy(() => import('./pages/ErrorDebugger'));
const InterviewMode = lazy(() => import('./pages/InterviewMode'));
const DiagramEditor = lazy(() => import('./pages/DiagramEditor'));
const WhatIfSimulator = lazy(() => import('./pages/WhatIfSimulator'));
const ArchitectureComparison = lazy(() => import('./pages/ArchitectureComparison'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        minHeight: '12rem',
        gap: '0.75rem',
        color: 'var(--text-3)',
        fontSize: '0.875rem',
      }}
    >
      <span className="spinner" aria-hidden="true" />
      Loading…
    </div>
  );
}

function RepoHubRedirect({ tab }) {
  const { repoId } = useParams();
  const target = repoId
    ? `/github/${encodeURIComponent(repoId)}${tab ? `?tab=${tab}` : ''}`
    : '/github';
  return <Navigate to={target} replace />;
}

function AppLayout() {
  const [sidebarOpenPath, setSidebarOpenPath] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const location = useLocation();

  const sidebarOpen = sidebarOpenPath === location.pathname;
  const closeSidebar = () => setSidebarOpenPath(null);
  const toggleSidebar = () =>
    setSidebarOpenPath((prev) => (prev === location.pathname ? null : location.pathname));

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && (event.key || '').toLowerCase() === 'k') {
        event.preventDefault();
        setCmdOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay${sidebarOpen ? ' visible' : ''}`}
        aria-hidden="true"
        onClick={closeSidebar}
      />
      <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} />
      <div className="app-main">
        <Navbar
          onToggleSidebar={toggleSidebar}
          onOpenPalette={() => setCmdOpen(true)}
          sidebarOpen={sidebarOpen}
        />
        <main id="main-content" className="app-content">
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}

function ProtectedRoute() {
  const { user, token } = useAuth();
  const location = useLocation();
  return user && token ? (
    <AppLayout />
  ) : (
    <Navigate to="/login" state={{ from: location }} replace />
  );
}

function AppRoutes() {
  const { user, token } = useAuth();
  const isAuthenticated = Boolean(user && token);

  return (
    <Routes>
      <Route
        path="/login"
        element={
          isAuthenticated
            ? <Navigate to="/" replace />
            : <Suspense fallback={<PageLoader />}><Login /></Suspense>
        }
      />
      <Route
        path="/register"
        element={
          isAuthenticated
            ? <Navigate to="/" replace />
            : <Suspense fallback={<PageLoader />}><Register /></Suspense>
        }
      />
      <Route
        path="/reset-password"
        element={<Navigate to="/login" replace />}
      />
      <Route
        path="/reset-password/:token"
        element={
          isAuthenticated
            ? <Navigate to="/" replace />
            : <Suspense fallback={<PageLoader />}><ResetPassword /></Suspense>
        }
      />
      <Route
        path="/auth/callback"
        element={<Suspense fallback={<PageLoader />}><AuthCallback /></Suspense>}
      />

      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<Home />} />
        <Route path="/system-design" element={<SystemDesign />} />
        <Route path="/devops" element={<DevOps />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/code-analyzer" element={<CodeAnalyzer />} />
        <Route path="/github" element={<GitHubRepos />} />
        <Route path="/github/:repoId" element={<GitHubRepoHub />} />
        <Route path="/github/:repoId/system-design" element={<RepoHubRedirect tab="design" />} />
        <Route path="/github/:repoId/devops" element={<RepoHubRedirect tab="devops" />} />
        <Route path="/github/:repoId/deploy-chat" element={<RepoHubRedirect tab="chat" />} />
        <Route path="/history" element={<History />} />
        <Route path="/debug" element={<ErrorDebugger />} />
        <Route path="/interview" element={<InterviewMode />} />
        <Route path="/diagram-editor" element={<DiagramEditor />} />
        <Route path="/whatif" element={<WhatIfSimulator />} />
        <Route path="/compare" element={<ArchitectureComparison />} />
      </Route>

      <Route
        path="*"
        element={<Suspense fallback={<PageLoader />}><NotFound /></Suspense>}
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <ErrorBoundary>
              <AppRoutes />
            </ErrorBoundary>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
