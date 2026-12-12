import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';

/** The role and status as shown to the user; the API values are identifiers, not display text. */
export const ROLE_LABELS: Record<MyProfileDto['role'], string> = {
  USER: 'Member',
  MODERATOR: 'Moderator',
  ADMIN: 'Admin',
};

export const ACCOUNT_STATUS_LABELS: Record<MyProfileDto['status'], string> = {
  ACTIVE: 'Active',
  BANNED: 'Banned',
  DEACTIVATED: 'Deactivated',
};
