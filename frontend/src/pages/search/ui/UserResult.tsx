import { Link } from 'react-router';
import { authorHref } from '@/shared/lib/authorUrl';
import UserAvatar from '@/shared/ui/UserAvatar';
import type { UserSummaryDto as UserSummary } from '@/shared/api/generated/models/userSummaryDto.dto';

interface UserResultProps {
  user: UserSummary;
}

/** A user found by the search: the whole row leads to the public page of that author. */
export default function UserResult({ user }: UserResultProps) {
  return (
    <li>
      <Link
        to={authorHref(user.username)}
        className="flex items-center gap-3 px-4 py-3 hover:bg-raised focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <UserAvatar {...user} />
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg truncate">
            {user.displayName?.trim() || user.username}
          </p>
          <p className="text-xs text-fg-subtle truncate">@{user.username}</p>
        </div>
      </Link>
    </li>
  );
}
