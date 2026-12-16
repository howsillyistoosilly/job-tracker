import { useEffect, useState } from 'react';
import { ApplicationDetailPage } from './pages/ApplicationDetailPage';
import { ApplicationsListPage } from './pages/ApplicationsListPage';

type Route =
  | { name: 'list' }
  | { name: 'detail'; id: number };

function parsePath(pathname: string): Route {
  const detailMatch = /^\/applications\/(\d+)$/.exec(pathname);
  if (detailMatch) {
    return { name: 'detail', id: Number.parseInt(detailMatch[1], 10) };
  }
  return { name: 'list' };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.pathname));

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
              Job Tracker
            </button>
            <nav className="nav-links" aria-label="Primary">
              <button
                type="button"
                className={`nav-btn ${route.name === 'list' ? 'active' : ''}`}
                onClick={() => navigate('/')}
              >
                Applications
              </button>
            </nav>
          </div>
        </div>
      </header>

      <main className="main-content">
        {route.name === 'list' ? (
          <ApplicationsListPage
            onSelectApplication={(id) => navigate(`/applications/${id}`)}
          />
        ) : (
          <ApplicationDetailPage
            applicationId={route.id}
            onBack={() => navigate('/')}
          />
        )}
      </main>
    </div>
  );
}
