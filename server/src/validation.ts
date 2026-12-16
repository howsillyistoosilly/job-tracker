import { AppError } from './errors.js';
import { APPLICATION_STATUSES, type ApplicationStatus } from './types.js';

export interface ListApplicationsFilters {
  status?: ApplicationStatus;
  search?: string;
  page: number;
  limit: number;
}

const STATUS_SET = new Set<string>(APPLICATION_STATUSES);

export function isValidStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && STATUS_SET.has(value);
}

export function parsePositiveInt(value: unknown, fieldName: string): number {
  const raw = typeof value === 'string' ? value.trim() : String(value ?? '');
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${fieldName}`, {
      [fieldName]: `${fieldName} must be a positive integer`,
    });
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${fieldName}`, {
      [fieldName]: `${fieldName} must be a positive integer`,
    });
  }
  return parsed;
}

export function parseListApplicationsQuery(
  query: Record<string, unknown>,
): ListApplicationsFilters {
  const fields: Record<string, string> = {};

  let status: ApplicationStatus | undefined;
  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (!isValidStatus(query.status)) {
      fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
    } else {
      status = query.status;
    }
  }

  let page = 1;
  if (query.page !== undefined && query.page !== '') {
    const rawPage = String(query.page).trim();
    const parsedPage = Number.parseInt(rawPage, 10);
    if (!/^\d+$/.test(rawPage) || parsedPage < 1) {
      fields.page = 'Page must be a positive integer';
    } else {
      page = parsedPage;
    }
  }

  let limit = 10;
  if (query.limit !== undefined && query.limit !== '') {
    const rawLimit = String(query.limit).trim();
    const parsedLimit = Number.parseInt(rawLimit, 10);
    if (!/^\d+$/.test(rawLimit) || parsedLimit < 1 || parsedLimit > 50) {
      fields.limit = 'Limit must be an integer between 1 and 50';
    } else {
      limit = parsedLimit;
    }
  }

  let search: string | undefined;
  if (query.search !== undefined && query.search !== '') {
    if (typeof query.search !== 'string') {
      fields.search = 'Search must be a string';
    } else {
      const trimmed = query.search.trim();
      if (trimmed.length > 100) {
        fields.search = 'Search must be 100 characters or fewer';
      } else if (trimmed.length > 0) {
        search = trimmed;
      }
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', fields);
  }

  return { status, search, page, limit };
}
