export const APPLICATION_STATUSES = [
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  createdAt: string;
}

export interface StatusEvent {
  id: number;
  applicationId: number;
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
  occurredAt: string;
  createdAt: string;
}

export interface ApplicationSummary {
  id: number;
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  currentStatus: ApplicationStatus;
  nextFollowUp: string | null;
  latestNotes: string;
  statusUpdatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationDetail extends ApplicationSummary {
  jobDescription: string;
  claimedSkills: string;
  events: StatusEvent[];
}

export type StatusCounts = Record<ApplicationStatus, number> & {
  all: number;
};

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApplicationsListResponse {
  items: ApplicationSummary[];
  counts: StatusCounts;
  pagination: PaginationMeta;
}

export interface FollowUpItem extends ApplicationSummary {
  urgency: 'overdue' | 'due_today';
  daysOverdue: number;
}

export interface FollowUpsResponse {
  items: FollowUpItem[];
  overdueCount: number;
  dueTodayCount: number;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
