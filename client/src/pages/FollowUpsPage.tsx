import { useEffect, useState } from 'react';
import { ApiClientError, appendStatusEvent, fetchFollowUps } from '../api';
import { StatusBadge } from '../components/StatusBadge';
import type { FollowUpItem, FollowUpsResponse } from '../types';
import { todayIsoDate } from '../validation';

interface FollowUpsPageProps {
  onSelectApplication: (id: number) => void;
}

export function FollowUpsPage({ onSelectApplication }: FollowUpsPageProps) {
  const [data, setData] = useState<FollowUpsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearingId, setClearingId] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchFollowUps(todayIsoDate())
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
              : 'Failed to load follow-ups';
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
  }, [refreshKey]);

  async function handleClearFollowUp(item: FollowUpItem) {
    setClearingId(item.id);
    setError(null);
    try {
      await appendStatusEvent(item.id, {
        status: item.currentStatus,
        nextFollowUp: null,
        notes: 'Follow-up completed',
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Failed to clear follow-up';
      setError(message);
    } finally {
      setClearingId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Follow-ups</h1>
          <p className="page-subtitle">
            Applications with a next follow-up scheduled for today or overdue.
          </p>
        </div>
      </div>

      {data && (
        <div className="followup-summary-grid">
          <div className="card summary-stat">
            <div className="meta-label">Overdue</div>
            <div className="stat-number stat-danger">{data.overdueCount}</div>
          </div>
          <div className="card summary-stat">
            <div className="meta-label">Due Today</div>
            <div className="stat-number stat-warning">{data.dueTodayCount}</div>
          </div>
          <div className="card summary-stat">
            <div className="meta-label">Total Actionable</div>
            <div className="stat-number">{data.items.length}</div>
          </div>
        </div>
      )}

      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        {loading && !data ? (
          <div className="empty-state">Loading follow-ups...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="empty-state">
            All caught up — no follow-ups due today or overdue.
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table className="apps-table">
                <thead>
                  <tr>
                    <th>Urgency</th>
                    <th>Company &amp; Role</th>
                    <th>Stage</th>
                    <th>Follow-up Date</th>
                    <th>Latest Notes</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onSelectApplication(item.id)}
                    >
                      <td>
                        {item.urgency === 'overdue' ? (
                          <span className="urgency-badge urgency-overdue">
                            Overdue {item.daysOverdue}d
                          </span>
                        ) : (
                          <span className="urgency-badge urgency-today">
                            Due today
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="company-cell">{item.company}</div>
                        <div className="role-cell">{item.role}</div>
                      </td>
                      <td>
                        <StatusBadge status={item.currentStatus} />
                      </td>
                      <td className="mono-date">{item.nextFollowUp}</td>
                      <td>
                        <div className="notes-snippet">
                          {item.latestNotes || '—'}
                        </div>
                      </td>
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <button
                          type="button"
                          className="btn"
                          disabled={clearingId === item.id}
                          onClick={() => handleClearFollowUp(item)}
                        >
                          {clearingId === item.id ? 'Saving...' : 'Mark Done'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-cards">
              {data.items.map((item) => (
                <div
                  key={item.id}
                  className="mobile-app-card"
                  onClick={() => onSelectApplication(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectApplication(item.id);
                    }
                  }}
                >
                  <div className="mobile-card-top">
                    <div>
                      <div className="company-cell">{item.company}</div>
                      <div className="role-cell">{item.role}</div>
                    </div>
                    {item.urgency === 'overdue' ? (
                      <span className="urgency-badge urgency-overdue">
                        Overdue {item.daysOverdue}d
                      </span>
                    ) : (
                      <span className="urgency-badge urgency-today">
                        Due today
                      </span>
                    )}
                  </div>

                  <div className="mobile-card-meta">
                    <StatusBadge status={item.currentStatus} />
                    <span className="mono-date">Due: {item.nextFollowUp}</span>
                  </div>

                  {item.latestNotes && (
                    <div className="mobile-card-notes">{item.latestNotes}</div>
                  )}

                  <div
                    className="mobile-card-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn"
                      disabled={clearingId === item.id}
                      onClick={() => handleClearFollowUp(item)}
                    >
                      {clearingId === item.id ? 'Saving...' : 'Mark Done'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
