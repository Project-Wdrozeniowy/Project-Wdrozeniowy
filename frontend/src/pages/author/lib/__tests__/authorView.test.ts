import { AxiosError } from 'axios';
import { isUnavailableAuthor } from '@/pages/author/lib/authorView';
import type { UserProfileDto } from '@/shared/api/generated/models/userProfileDto.dto';

const profile = (status: UserProfileDto['status']) => ({ status }) as UserProfileDto;
const http = (status: number) =>
  new AxiosError('failed', 'ERR', undefined, undefined, { status, data: {} } as never);

describe('isUnavailableAuthor', () => {
  it('is false for an active account', () => {
    expect(isUnavailableAuthor(undefined, profile('ACTIVE'))).toBe(false);
  });

  it.each(['BANNED', 'DEACTIVATED'] as const)('is true for a %s account', (status) => {
    expect(isUnavailableAuthor(undefined, profile(status))).toBe(true);
  });

  it('is true for a missing user, and only for that error', () => {
    expect(isUnavailableAuthor(http(404))).toBe(true);
    for (const status of [400, 401, 403, 500, 503]) {
      expect(isUnavailableAuthor(http(status))).toBe(false);
    }
    expect(isUnavailableAuthor(new Error('network'))).toBe(false);
    expect(isUnavailableAuthor(null)).toBe(false);
  });
});
