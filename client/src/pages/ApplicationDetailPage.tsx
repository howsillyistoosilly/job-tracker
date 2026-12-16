import { useEffect, useState, type FormEvent } from 'react';
import {
  ApiClientError,
  appendStatusEvent,
  deleteApplication,
  fetchApplicationDetail,
  updateApplication,
} from '../api';
import { StatusBadge } from '../components/StatusBadge';
import {
  APPLICATION_STATUSES,
  STATUS_LABELS,
  type ApplicationDetail,
  type ApplicationStatus,
} from '../types';
import {
  validateEditApplicationForm,
  validateStatusEventForm,
} from '../validation';

interface ApplicationDetailPageProps {
  applicationId: number;
  onBack: () => void;
}

type DetailTab = 'timeline' | 'jd' | 'skills';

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
  const [activeTab, setActiveTab] = useState<DetailTab>('timeline');

  const [eventStatus, setEventStatus] = useState<ApplicationStatus>('screening');
  const [eventFollowUp, setEventFollowUp] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [eventFieldErrors, setEventFieldErrors] = useState<Record<string, string>>({});
  const [eventError, setEventError] = useState<string | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editCompany, setEditCompany] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editSource, setEditSource] = useState('');
  const [editAppliedDate, setEditAppliedDate] = useState('');
  const [editAppliedAs, setEditAppliedAs] = useState('');
  const [editJobUrl, setEditJobUrl] = useState('');
  const [editJobDescription, setEditJobDescription] = useState('');
  const [editClaimedSkills, setEditClaimedSkills] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function syncEditFields(data: ApplicationDetail) {
    setEditCompany(data.company);
    setEditRole(data.role);
    setEditSource(data.source);
    setEditAppliedDate(data.appliedDate);
    setEditAppliedAs(data.appliedAs);
    setEditJobUrl(data.jobUrl);
    setEditJobDescription(data.jobDescription);
    setEditClaimedSkills(data.claimedSkills);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchApplicationDetail(applicationId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setEventStatus(res.currentStatus);
          setEventFollowUp(res.nextFollowUp ?? '');
          syncEditFields(res);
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

  async function handleAppendEvent(e: FormEvent) {
    e.preventDefault();
    setEventError(null);

    const errors = validateStatusEventForm({
      status: eventStatus,
      nextFollowUp: eventFollowUp,
      notes: eventNotes,
    });
    setEventFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSavingEvent(true);
    try {
      const updated = await appendStatusEvent(applicationId, {
        status: eventStatus,
        nextFollowUp: eventFollowUp.trim() ? eventFollowUp.trim() : null,
        notes: eventNotes.trim(),
      });
      setDetail(updated);
      setEventStatus(updated.currentStatus);
      setEventFollowUp(updated.nextFollowUp ?? '');
      setEventNotes('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setEventError(err.message);
        if (err.fields) {
          setEventFieldErrors(err.fields);
        }
      } else {
        setEventError('Failed to save status update');
      }
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    setEditError(null);

    const errors = validateEditApplicationForm({
      company: editCompany,
      role: editRole,
      source: editSource,
      appliedDate: editAppliedDate,
      appliedAs: editAppliedAs,
      jobUrl: editJobUrl,
      jobDescription: editJobDescription,
      claimedSkills: editClaimedSkills,
    });
    setEditFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await updateApplication(applicationId, {
        company: editCompany.trim(),
        role: editRole.trim(),
        source: editSource.trim(),
        appliedDate: editAppliedDate.trim(),
        appliedAs: editAppliedAs.trim(),
        jobUrl: editJobUrl.trim(),
        jobDescription: editJobDescription.trim(),
        claimedSkills: editClaimedSkills.trim(),
      });
      setDetail(updated);
      syncEditFields(updated);
      setEditing(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setEditError(err.message);
        if (err.fields) {
          setEditFieldErrors(err.fields);
        }
      } else {
        setEditError('Failed to update application');
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm('Delete this application and its full status history?')) {
      return;
    }
    setDeleting(true);
    try {
      await deleteApplication(applicationId);
      onBack();
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete application';
      setError(message);
      setDeleting(false);
    }
  }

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
                <div className="detail-badges-row">
                  {detail.appliedAs && (
                    <span className="applied-as-pill">
                      Applied as: {detail.appliedAs}
                    </span>
                  )}
                  {detail.jobUrl && (
                    <a
                      href={detail.jobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="job-link-pill"
                    >
                      Open Job Posting ↗
                    </a>
                  )}
                </div>
              </div>
              <div className="header-actions">
                <StatusBadge status={detail.currentStatus} />
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEditing((v) => !v)}
                >
                  {editing ? 'Cancel Edit' : 'Edit Details & JD'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deleting}
                  onClick={handleDelete}
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>

            {editing ? (
              <form onSubmit={handleSaveDetails} className="form-stack edit-form" noValidate>
                {editError && <div className="error-banner">{editError}</div>}
                <div className="form-row-2">
                  <label className="field">
                    <span className="field-label">Company *</span>
                    <input
                      type="text"
                      className="input"
                      value={editCompany}
                      onChange={(e) => setEditCompany(e.target.value)}
                    />
                    {editFieldErrors.company && (
                      <span className="field-error">{editFieldErrors.company}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Role *</span>
                    <input
                      type="text"
                      className="input"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                    />
                    {editFieldErrors.role && (
                      <span className="field-error">{editFieldErrors.role}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Source *</span>
                    <input
                      type="text"
                      className="input"
                      value={editSource}
                      onChange={(e) => setEditSource(e.target.value)}
                    />
                    {editFieldErrors.source && (
                      <span className="field-error">{editFieldErrors.source}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Applied Date *</span>
                    <input
                      type="date"
                      className="input"
                      value={editAppliedDate}
                      onChange={(e) => setEditAppliedDate(e.target.value)}
                    />
                    {editFieldErrors.appliedDate && (
                      <span className="field-error">{editFieldErrors.appliedDate}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Applied As / Positioning</span>
                    <input
                      type="text"
                      className="input"
                      value={editAppliedAs}
                      onChange={(e) => setEditAppliedAs(e.target.value)}
                      placeholder="e.g. Backend Node/Postgres, Resume v3"
                    />
                    {editFieldErrors.appliedAs && (
                      <span className="field-error">{editFieldErrors.appliedAs}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Job Posting URL</span>
                    <input
                      type="url"
                      className="input"
                      value={editJobUrl}
                      onChange={(e) => setEditJobUrl(e.target.value)}
                      placeholder="https://..."
                    />
                    {editFieldErrors.jobUrl && (
                      <span className="field-error">{editFieldErrors.jobUrl}</span>
                    )}
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">What I Said I Know / Talking Points</span>
                  <textarea
                    className="input textarea"
                    rows={4}
                    value={editClaimedSkills}
                    onChange={(e) => setEditClaimedSkills(e.target.value)}
                    placeholder="Skills, projects, or metrics you emphasized for this role..."
                  />
                  {editFieldErrors.claimedSkills && (
                    <span className="field-error">{editFieldErrors.claimedSkills}</span>
                  )}
                </label>

                <label className="field">
                  <span className="field-label">Job Description</span>
                  <textarea
                    className="input textarea"
                    rows={6}
                    value={editJobDescription}
                    onChange={(e) => setEditJobDescription(e.target.value)}
                    placeholder="Paste the full job description..."
                  />
                  {editFieldErrors.jobDescription && (
                    <span className="field-error">{editFieldErrors.jobDescription}</span>
                  )}
                </label>

                <div className="form-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingEdit}
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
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
            )}
          </div>

          <div className="detail-tabs" role="tablist" aria-label="Application sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'timeline'}
              className={`stage-tab ${activeTab === 'timeline' ? 'active' : ''}`}
              onClick={() => setActiveTab('timeline')}
            >
              <span>Timeline</span>
              <span className="stage-count">{detail.events.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'jd'}
              className={`stage-tab ${activeTab === 'jd' ? 'active' : ''}`}
              onClick={() => setActiveTab('jd')}
            >
              <span>Job Description</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'skills'}
              className={`stage-tab ${activeTab === 'skills' ? 'active' : ''}`}
              onClick={() => setActiveTab('skills')}
            >
              <span>What I Said I Know</span>
            </button>
          </div>

          {activeTab === 'timeline' && (
            <div className="detail-grid">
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

              <div className="card panel">
                <h2 className="panel-title">Append Status / Round</h2>
                <p className="panel-hint">
                  Every update appends a new event — previous round notes are preserved.
                </p>

                <form onSubmit={handleAppendEvent} className="form-stack" noValidate>
                  {eventError && <div className="error-banner">{eventError}</div>}

                  <label className="field">
                    <span className="field-label">Stage *</span>
                    <select
                      className="input"
                      value={eventStatus}
                      onChange={(e) => setEventStatus(e.target.value as ApplicationStatus)}
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                    {eventFieldErrors.status && (
                      <span className="field-error">{eventFieldErrors.status}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Next Follow-up</span>
                    <div className="input-row">
                      <input
                        type="date"
                        className="input"
                        value={eventFollowUp}
                        onChange={(e) => setEventFollowUp(e.target.value)}
                      />
                      {eventFollowUp && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => setEventFollowUp('')}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {eventFieldErrors.nextFollowUp && (
                      <span className="field-error">{eventFieldErrors.nextFollowUp}</span>
                    )}
                  </label>

                  <label className="field">
                    <span className="field-label">Round Notes</span>
                    <textarea
                      className="input textarea"
                      rows={4}
                      value={eventNotes}
                      onChange={(e) => setEventNotes(e.target.value)}
                      placeholder="Interviewer names, questions asked, next steps..."
                    />
                    {eventFieldErrors.notes && (
                      <span className="field-error">{eventFieldErrors.notes}</span>
                    )}
                  </label>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingEvent}
                  >
                    {savingEvent ? 'Appending...' : 'Append Update'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'jd' && (
            <div className="card panel">
              <div className="panel-header-row">
                <h2 className="panel-title" style={{ margin: 0 }}>
                  Job Description
                </h2>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
              </div>
              {detail.jobDescription ? (
                <div className="prep-body">{detail.jobDescription}</div>
              ) : (
                <div className="empty-state" style={{ padding: '1.5rem 0' }}>
                  No job description saved yet. Tap Edit to paste it so you can review it before calls.
                </div>
              )}
            </div>
          )}

          {activeTab === 'skills' && (
            <div className="card panel">
              <div className="panel-header-row">
                <h2 className="panel-title" style={{ margin: 0 }}>
                  What I Said I Know
                </h2>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
              </div>
              {detail.appliedAs && (
                <div className="prep-callout">
                  <span className="meta-label">Applied As</span>
                  <div className="meta-value">{detail.appliedAs}</div>
                </div>
              )}
              {detail.claimedSkills ? (
                <div className="prep-body">{detail.claimedSkills}</div>
              ) : (
                <div className="empty-state" style={{ padding: '1.5rem 0' }}>
                  Nothing recorded yet. Tap Edit to note the skills, projects, and resume claims you used here.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
