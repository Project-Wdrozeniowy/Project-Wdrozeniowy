import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';

/** The status as shown to the user; the API value is an identifier, not display text. */
export const ACCOUNT_STATUS_LABELS: Record<MyProfileDto['status'], string> = {
  ACTIVE: 'Active',
  BANNED: 'Banned',
  DEACTIVATED: 'Deactivated',
};
