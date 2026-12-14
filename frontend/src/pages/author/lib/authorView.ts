import { apiErrorStatus } from '@/shared/api/client/apiError';
import type { UserProfileDto } from '@/shared/api/generated/models/userProfileDto.dto';

/**
 * Whether the page must say "not available": the API has no such user (404), or it answers a
 * profile of an account that is not active (banned, deactivated). Both look the same, so the page
 * does not tell which one it is.
 */
export function isUnavailableAuthor(error: unknown, profile?: UserProfileDto): boolean {
  if (profile) return profile.status !== 'ACTIVE';
  return apiErrorStatus(error) === 404;
}
