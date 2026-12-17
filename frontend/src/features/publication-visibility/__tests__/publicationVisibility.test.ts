import {
  TARGET_STATUS,
  visibilityAction,
  visibilityError,
} from '@/features/publication-visibility/publicationVisibility';

/**
 * What an author may do with the visibility of an own post is what the backend allows
 * (`PostService.update`): PUBLISHED -> DRAFT (withdraw) and DRAFT -> PUBLISHED (restore). LOCKED is
 * the moderators' and a locked post refuses its author everything; DELETED is gone (and deleting is
 * another operation, not offered here).
 */
describe('visibilityAction', () => {
  it('offers to withdraw a published post and to restore a withdrawn one', () => {
    expect(visibilityAction('PUBLISHED')).toBe('withdraw');
    expect(visibilityAction('DRAFT')).toBe('restore');
  });

  it('offers nothing on a locked or deleted post, or on a status it does not know', () => {
    for (const status of ['LOCKED', 'DELETED', 'ARCHIVED', '', undefined]) {
      expect(visibilityAction(status as string)).toBeNull();
    }
  });

  it('sends the status the backend takes for each action', () => {
    expect(TARGET_STATUS).toEqual({ withdraw: 'DRAFT', restore: 'PUBLISHED' });
  });
});

describe('visibilityError', () => {
  const failure = (status?: number, detail = 'PSQLException secret-host:5432') => ({
    isAxiosError: true,
    response: status ? { status, data: { detail } } : undefined,
  });

  it('says in fixed words what happened, never the server’s text', () => {
    for (const action of ['withdraw', 'restore'] as const) {
      for (const status of [400, 401, 403, 404, 409, 429, 500, 503, undefined]) {
        const text = visibilityError(failure(status), action);
        expect(text).toBeTruthy();
        expect(text).not.toMatch(/PSQL|secret/);
      }
    }
  });

  it('tells a refusal (403) from a post that is gone (404) from a failure to try again', () => {
    const refused = visibilityError(failure(403), 'withdraw');
    const gone = visibilityError(failure(404), 'withdraw');
    const other = visibilityError(failure(500), 'withdraw');
    expect(new Set([refused, gone, other]).size).toBe(3);
    expect(refused).toMatch(/locked|permission|cannot/i);
    expect(gone).toMatch(/no longer/i);
    expect(other).toMatch(/nothing was changed/i);
  });

  it('names the action in the generic failure', () => {
    expect(visibilityError(failure(500), 'withdraw')).toMatch(/withdraw/i);
    expect(visibilityError(failure(500), 'restore')).toMatch(/restore/i);
  });
});
