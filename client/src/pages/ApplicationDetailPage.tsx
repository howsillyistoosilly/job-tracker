import { useEffect, useState } from 'react';
import { ApiClientError, fetchApplicationDetail } from '../api';
import { StatusBadge } from '../components/StatusBadge';
import type { ApplicationDetail } from '../types';

interface ApplicationDetailPageProps {
  applicationId: number;
  onBack: () => void;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function ApplicationDetailPage({
  applicationId,
  onBack,
}: ApplicationDetailPageProps) {
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchApplicationDetail(applicationId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const message =
            err instanceof ApiClientError
              ? err.message
              : 'Failed to load application';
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
  }, [applicationId]);

  return (
    <div>
      <button type="button" className="back-link" onClick={onBack}>
        ← Back to applications
      </button>

      {error && <div className="error-banner">{error}</div>}

      {loading && !detail ? (
        <div className="card empty-state">Loading application...</div>
      ) : !detail ? (
        <div className="card empty-state">Application not found.</div>
      ) : (
        <>
          <div className="card detail-header">
            <div className="detail-title-row">
              <div>
                <h1 className="page-title">{detail.company}</h1>
                <p className="page-subtitle">{detail.role}</p>
              </div>
              <StatusBadge status={detail.currentStatus} />
            </div>

            <div className="detail-meta">
              <div>
                <div className="meta-label">Source</div>
                <div className="meta-value">{detail.source}</div>
              </div>
              <div>
                <div className="meta-label">Applied Date</div>
                <div className="meta-value">{detail.appliedDate}</div>
              </div>
              <div>
                <div className="meta-label">Next Follow-up</div>
                <div className="meta-value">{detail.nextFollowUp ?? 'None scheduled'}</div>
              </div>
              <div>
                <div className="meta-label">Last Updated</div>
                <div className="meta-value">{formatDateTime(detail.statusUpdatedAt)}</div>
              </div>
            </div>
          </div>

          <div className="card panel">
            <h2 className="panel-title">
              Status History ({detail.events.length})
            </h2>
            <ul className="timeline">
              {detail.events.map((event) => (
                <li key={event.id} className="timeline-item">
                  <div className="timeline-top">
                    <StatusBadge status={event.status} />
                    <span className="mono-date">
                      {formatDateTime(event.occurredAt)}
                    </span>
                  </div>
                  <p className="timeline-notes">
                    {event.notes || 'No notes recorded for this stage.'}
                  </p>
                  {event.nextFollowUp && (
                    <div className="timeline-followup">
                      Next follow-up: <strong>{event.nextFollowUp}</strong>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
