import type {
  ApiErrorPayload,
  ApplicationDetail,
  ApplicationsListResponse,
  ApplicationStatus,
  FollowUpsResponse,
  PublicUser,
} from './types';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    body = await response.json();
  }

  if (!response.ok) {
    const errPayload = body as Partial<ApiErrorPayload> | null;
    const code = errPayload?.error?.code ?? 'REQUEST_FAILED';
    const message =
      errPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const fields = errPayload?.error?.fields;
    throw new ApiClientError(response.status, code, message, fields);
  }

  return body as T;
}

export interface ListApplicationsParams {
  status?: ApplicationStatus | 'all';
  search?: string;
  page?: number;
  limit?: number;
}

export function fetchApplications(
  params: ListApplicationsParams = {},
): Promise<ApplicationsListResponse> {
  const searchParams = new URLSearchParams();
  if (params.status && params.status !== 'all') {
    searchParams.set('status', params.status);
  }
  if (params.search?.trim()) {
    searchParams.set('search', params.search.trim());
  }
  if (params.page && params.page > 1) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit) {
    searchParams.set('limit', String(params.limit));
  }

  const query = searchParams.toString();
  return request<ApplicationsListResponse>(
    query ? `/api/applications?${query}` : '/api/applications',
  );
}

export function fetchApplicationDetail(id: number): Promise<ApplicationDetail> {
  return request<ApplicationDetail>(`/api/applications/${id}`);
}

export interface CreateApplicationPayload {
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  jobDescription: string;
  claimedSkills: string;
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
}

export function createApplication(
  payload: CreateApplicationPayload,
): Promise<ApplicationDetail> {
  return request<ApplicationDetail>('/api/applications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface UpdateApplicationPayload {
  company?: string;
  role?: string;
  source?: string;
  appliedDate?: string;
  appliedAs?: string;
  jobUrl?: string;
  jobDescription?: string;
  claimedSkills?: string;
}

export function updateApplication(
  id: number,
  payload: UpdateApplicationPayload,
): Promise<ApplicationDetail> {
  return request<ApplicationDetail>(`/api/applications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export interface AppendStatusEventPayload {
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
}

export function appendStatusEvent(
  id: number,
  payload: AppendStatusEventPayload,
): Promise<ApplicationDetail> {
  return request<ApplicationDetail>(`/api/applications/${id}/events`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteApplication(id: number): Promise<void> {
  return request<void>(`/api/applications/${id}`, {
    method: 'DELETE',
  });
}

export interface AuthResponse {
  user: PublicUser;
}

export function fetchCurrentUser(): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/me');
}

export function registerUser(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutUser(): Promise<void> {
  return request<void>('/api/auth/logout', {
    method: 'POST',
  });
}

export function fetchFollowUps(asOf?: string): Promise<FollowUpsResponse> {
  const query = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
  return request<FollowUpsResponse>(`/api/follow-ups${query}`);
}
