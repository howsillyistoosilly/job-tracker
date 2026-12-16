import { useEffect, useState } from 'react';
import { ApiClientError, fetchApplications } from '../api';
import { NewApplicationModal } from '../components/NewApplicationModal';
import { StatusBadge } from '../components/StatusBadge';
import {
  APPLICATION_STATUSES,
  STATUS_LABELS,
  type ApplicationsListResponse,
  type ApplicationStatus,
} from '../types';

interface ApplicationsListPageProps {
  onSelectApplication: (id: number) => void;
}

export function ApplicationsListPage({
  onSelectApplication,
}: ApplicationsListPageProps) {
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showNewModal, setShowNewModal] = useState(false);
  const [data, setData] = useState<ApplicationsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(searchInput);
      setPage(1);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchApplications({
      status: statusFilter,
      search: appliedSearch,
      page,
      limit: 10,
    })
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const message =
            err instanceof ApiClientError
              ? err.message
              : 'Failed to load applications';
          setError(message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [statusFilter, appliedSearch, page, refreshKey]);

  const counts = data?.counts;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Applications</h1>
          <p className="page-subtitle">
            Every role you have applied to, filtered by its current stage.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowNewModal(true)}
        >
          + New Application
        </button>
      </div>

      <div className="stage-tabs" role="tablist" aria-label="Filter by stage">
        <button
          type="button"
          className={`stage-tab ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setPage(1);
          }}
        >
          <span>All</span>
          <span className="stage-count">{counts?.all ?? 0}</span>
        </button>

        {APPLICATION_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className={`stage-tab ${statusFilter === status ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter(status);
              setPage(1);
            }}
          >
            <span>{STATUS_LABELS[status]}</span>
            <span className="stage-count">{counts?.[status] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <input
          type="search"
          className="search-input"
          placeholder="Search company, role, or source..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search applications"
        />
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        {loading && !data ? (
          <div className="empty-state">Loading applications...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="empty-state">
            No applications match the current filters yet.
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="apps-table">
                <thead>
                  <tr>
                    <th>Company &amp; Role</th>
                    <th>Source</th>
                    <th>Applied</th>
                    <th>Status</th>
                    <th>Next Follow-up</th>
                    <th>Latest Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onSelectApplication(item.id)}
                    >
                      <td>
                        <div className="company-cell">{item.company}</div>
                        <div className="role-cell">{item.role}</div>
                      </td>
                      <td>{item.source}</td>
                      <td className="mono-date">{item.appliedDate}</td>
                      <td>
                        <StatusBadge status={item.currentStatus} />
                      </td>
                      <td className="mono-date">
                        {item.nextFollowUp ?? '—'}
                      </td>
                      <td>
                        <div className="notes-snippet">
                          {item.latestNotes || '—'}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} (
                {data.pagination.total} total)
              </span>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn"
                  disabled={data.pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={data.pagination.page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {showNewModal && (
        <NewApplicationModal
          onClose={() => setShowNewModal(false)}
          onCreated={() => {
            setShowNewModal(false);
            setPage(1);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
