import { useEffect, useState } from 'react';
import { fetchCurrentUser, logoutUser } from './api';
import { ApplicationDetailPage } from './pages/ApplicationDetailPage';
import { ApplicationsListPage } from './pages/ApplicationsListPage';
import { AuthPage } from './pages/AuthPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import type { PublicUser } from './types';

type Route =
  | { name: 'list' }
  | { name: 'follow-ups' }
  | { name: 'detail'; id: number };

function parsePath(pathname: string): Route {
  if (pathname === '/follow-ups') {
    return { name: 'follow-ups' };
  }
  const detailMatch = /^\/applications\/(\d+)$/.exec(pathname);
  if (detailMatch) {
    return { name: 'detail', id: Number.parseInt(detailMatch[1], 10) };
  }
  return { name: 'list' };
}

type ThemeMode = 'disco' | 'light';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('jt_theme');
    if (saved === 'light' || saved === 'disco') {
      return saved;
    }
  } catch {
    // Ignore storage access issues in restricted contexts
  }
  return 'disco';
}

export function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.pathname));
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'disco' ? '#0c1015' : '#f6f7f9');
    }
    try {
      window.localStorage.setItem('jt_theme', theme);
    } catch {
      // Ignore storage access issues
    }
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAuthLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
      setRoute(parsePath(path));
    }
  };

  async function handleLogout() {
    await logoutUser();
    setUser(null);
    navigate('/');
  }

  if (authLoading) {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="card empty-state">Checking session...</div>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="app-shell">
        <div className="auth-theme-toggle">
          <button
            type="button"
            className="btn theme-toggle-btn"
            onClick={() => setTheme((t) => (t === 'disco' ? 'light' : 'disco'))}
            aria-label="Toggle color theme"
          >
            {theme === 'disco' ? 'Daylight' : 'Revachol'}
          </button>
        </div>
        <main className="main-content">
          <AuthPage
            onAuthenticated={(authenticatedUser) => {
              setUser(authenticatedUser);
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <button
              type="button"
              className="brand"
              onClick={() => navigate('/')}
            >
              <img src="/rcm-cat.png" alt="" className="brand-avatar" />
              <span>RCM Dossier</span>
            </button>
            <nav className="nav-links" aria-label="Primary">
              <button
                type="button"
                className={`nav-btn ${route.name === 'list' ? 'active' : ''}`}
                onClick={() => navigate('/')}
              >
                Rituals
              </button>
              <button
                type="button"
                className={`nav-btn ${route.name === 'follow-ups' ? 'active' : ''}`}
                onClick={() => navigate('/follow-ups')}
              >
                Follow-ups
              </button>
            </nav>
          </div>

          <div className="user-bar">
            <button
              type="button"
              className="btn theme-toggle-btn"
              onClick={() => setTheme((t) => (t === 'disco' ? 'light' : 'disco'))}
              aria-label="Toggle color theme"
              title={theme === 'disco' ? 'Switch to Daylight mode' : 'Switch to Revachol dark mode'}
            >
              {theme === 'disco' ? 'Daylight' : 'Revachol'}
            </button>
            <button type="button" className="btn" onClick={handleLogout}>
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {route.name === 'list' && (
          <ApplicationsListPage
            onSelectApplication={(id) => navigate(`/applications/${id}`)}
          />
        )}
        {route.name === 'follow-ups' && (
          <FollowUpsPage
            onSelectApplication={(id) => navigate(`/applications/${id}`)}
          />
        )}
        {route.name === 'detail' && (
          <ApplicationDetailPage
            applicationId={route.id}
            onBack={() => navigate('/')}
          />
        )}
      </main>
    </div>
  );
}
