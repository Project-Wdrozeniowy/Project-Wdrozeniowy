import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import {
  PREVIEW_ERROR,
  PREVIEW_FIELDS,
  PREVIEW_LOADING,
  PREVIEW_PERIOD_LABEL,
  PREVIEW_PRIVATE_TITLE,
  PREVIEW_PRIVATE_TEXT,
  PREVIEW_TITLE,
  VISIBILITY_EXPLANATION,
  VISIBILITY_EXPLANATION_TITLE,
  VISIBILITY_INTRO,
  VISIBILITY_OFF_NOTE,
  VISIBILITY_EXPLANATION_ID,
  VISIBILITY_FORM_TITLE,
  VISIBILITY_LOADING_LABEL,
  VISIBILITY_LOAD_ERROR_MESSAGE,
  VISIBILITY_SAVED_PRIVATE,
  VISIBILITY_SAVED_PUBLIC,
  VISIBILITY_SAVE_ERROR_MESSAGE,
  VISIBILITY_STATE_PRIVATE,
  VISIBILITY_STATE_PUBLIC,
  VISIBILITY_TOGGLE_ID,
  VISIBILITY_TOGGLE_LABEL,
  VISIBILITY_UNSAVED_MESSAGE,
} from '@/features/analytics-visibility/analyticsVisibility.const';
import { usePublicProfileSummary } from '@/shared/api/analytics/usePublicProfileSummary';
import {
  useAnalyticsVisibility,
  useSetAnalyticsVisibility,
} from '@/shared/api/profile/useAnalyticsVisibility';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import ErrorCard from '@/shared/ui/ErrorCard';
import RetryButton from '@/shared/ui/RetryButton';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import UnsavedChangesConfirm from '@/shared/ui/UnsavedChangesConfirm';

const SUBMIT_CLASS =
  'bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-5 py-2 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const DISCARD_CLASS =
  'text-fg-muted hover:text-fg font-semibold text-sm px-3 py-2 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

interface AnalyticsVisibilityFormProps {
  /** The signed-in user's username: the public summary is addressed by it. */
  username: string;
}

/**
 * Lets the owner turn the public analytics summary on or off. The server is the only source of
 * truth: the box shows the saved value until the user changes it, the change is applied only by
 * Save, and the state line says what the server has. The caller keys it by account, so a draft
 * never moves to another account.
 */
export default function AnalyticsVisibilityForm({ username }: AnalyticsVisibilityFormProps) {
  const query = useAnalyticsVisibility();
  const { mutateAsync, isPending } = useSetAnalyticsVisibility();
  // The user's unsaved choice, with the server value it was made against. `undefined`: the box has
  // not been touched, so it follows the server.
  const [draft, setDraft] = useState<{ value: boolean; base: boolean } | undefined>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const savedEnabled = query.data?.enabled;
  // If the server value changed meanwhile (another tab or device), the old draft no longer means
  // what the user chose: the form shows the server again instead of a stale choice.
  const activeDraft = draft && draft.base === savedEnabled ? draft : undefined;
  const checked = activeDraft?.value ?? savedEnabled ?? false;
  const dirty = activeDraft !== undefined && activeDraft.value !== savedEnabled;

  const summary = usePublicProfileSummary(username, '7d', savedEnabled === true);

  // Leaving with an unsaved choice asks first. While saving, the choice is on its way: no prompt.
  const blocker = useBlocker(dirty && !isPending);
  // A reload or a closed tab cannot be asked by the app; the browser shows its own warning.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Keyboard and screen reader users must land on the problem.
  useEffect(() => {
    if (saveFailed) alertRef.current?.focus();
  }, [saveFailed]);

  const phase = getLoadPhase(query);
  if (phase === 'failed' || phase === 'retrying') {
    return (
      <ErrorCard
        message={VISIBILITY_LOAD_ERROR_MESSAGE}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
        className="p-6"
      />
    );
  }
  if (phase === 'loading' || savedEnabled === undefined) {
    return (
      <SkeletonStatus label={VISIBILITY_LOADING_LABEL} className="flex flex-col gap-4">
        <div className="bg-surface rounded-xl p-6 flex flex-col gap-4 border border-line">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-10 bg-raised rounded animate-pulse" />
          ))}
        </div>
      </SkeletonStatus>
    );
  }

  async function save() {
    if (isPending || !dirty) return;
    try {
      const result = await mutateAsync({ data: { enabled: checked } });
      setDraft(undefined);
      setSaveFailed(false);
      setSaved(result.enabled ? VISIBILITY_SAVED_PUBLIC : VISIBILITY_SAVED_PRIVATE);
    } catch {
      // Nothing is reported as saved; the draft stays so that trying again is saving again.
      setSaved(null);
      setSaveFailed(true);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
      aria-label={VISIBILITY_FORM_TITLE}
      className="bg-surface rounded-xl p-6 flex flex-col gap-5 border border-line"
    >
      {blocker.state === 'blocked' && (
        <UnsavedChangesConfirm onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} />
      )}

      <div className="flex flex-col gap-1">
        <h2 className="text-fg font-semibold text-lg">{VISIBILITY_FORM_TITLE}</h2>
        <p className="text-fg-muted text-sm">{VISIBILITY_INTRO}</p>
      </div>

      <div className="flex items-center justify-between gap-4 bg-raised rounded-lg px-4 py-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <label htmlFor={VISIBILITY_TOGGLE_ID} className="text-fg text-sm font-semibold">
            {VISIBILITY_TOGGLE_LABEL}
          </label>
          <p className="text-fg-subtle text-xs">
            {savedEnabled ? VISIBILITY_STATE_PUBLIC : VISIBILITY_STATE_PRIVATE}
          </p>
        </div>
        {/* The same switch as the storage preferences: a native checkbox, so the keyboard and
            screen readers work as for any form control; the track is only its look. */}
        <span className="relative shrink-0 h-6 w-10">
          <input
            id={VISIBILITY_TOGGLE_ID}
            type="checkbox"
            role="switch"
            checked={checked}
            aria-disabled={isPending}
            aria-describedby={VISIBILITY_EXPLANATION_ID}
            onChange={(event) => {
              if (isPending) return;
              setDraft({ value: event.target.checked, base: savedEnabled });
              // A new choice ends the old failure: its Retry would save something else.
              setSaveFailed(false);
              setSaved(null);
            }}
            // z-10: above the track and its knob, so a click anywhere on the switch reaches the input.
            className="peer absolute inset-0 z-10 size-full m-0 opacity-0 cursor-pointer"
          />
          <span
            aria-hidden="true"
            className="block h-6 w-10 rounded-full border border-fg-subtle bg-surface transition-colors peer-checked:bg-blue-600 peer-checked:border-blue-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-500 after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-fg-subtle after:transition-transform peer-checked:after:translate-x-4 peer-checked:after:bg-white"
          />
        </span>
      </div>

      <div id={VISIBILITY_EXPLANATION_ID} className="flex flex-col gap-2">
        <h3 className="text-fg text-sm font-semibold">{VISIBILITY_EXPLANATION_TITLE}</h3>
        <ul className="text-fg-muted text-sm list-disc pl-5 flex flex-col gap-1">
          {VISIBILITY_EXPLANATION.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-fg-muted text-sm">{VISIBILITY_OFF_NOTE}</p>
      </div>

      {saveFailed && (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-sm px-4 py-3 rounded flex items-center justify-between gap-3 flex-wrap"
        >
          <p>{VISIBILITY_SAVE_ERROR_MESSAGE}</p>
          <RetryButton onRetry={() => save()} retrying={isPending} variant="outline" />
        </div>
      )}

      {dirty && <p className="text-fg-muted text-sm">{VISIBILITY_UNSAVED_MESSAGE}</p>}

      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={!dirty} aria-disabled={isPending} className={SUBMIT_CLASS}>
          {isPending ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (isPending) return;
            setDraft(undefined);
            setSaveFailed(false);
          }}
          disabled={!dirty}
          aria-disabled={isPending}
          className={DISCARD_CLASS}
        >
          Discard changes
        </button>
      </div>

      {/* A polite live region that exists before the result, so the result is announced. */}
      <p role="status" className="text-fg text-sm">
        {saved}
      </p>

      <div
        role="group"
        aria-label={savedEnabled ? PREVIEW_TITLE : PREVIEW_PRIVATE_TITLE}
        className="border border-line rounded-lg p-4 flex flex-col gap-2"
      >
        <h3 className="text-fg text-sm font-semibold">
          {savedEnabled ? PREVIEW_TITLE : PREVIEW_PRIVATE_TITLE}
        </h3>
        {!savedEnabled ? (
          <>
            <p className="text-fg-muted text-sm">{PREVIEW_PRIVATE_TEXT}</p>
            <ul className="text-fg-muted text-sm list-disc pl-5">
              {PREVIEW_FIELDS.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          </>
        ) : summary.isPending ? (
          <p className="text-fg-muted text-sm">{PREVIEW_LOADING}</p>
        ) : summary.data ? (
          <>
            <dl className="grid grid-cols-2 gap-3">
              {[
                [PREVIEW_FIELDS[0], summary.data.postCount],
                [PREVIEW_FIELDS[1], summary.data.commentCount],
              ].map(([label, value]) => (
                // The label comes first in the markup (so it is read first); the number is shown
                // above it.
                <div key={label} className="bg-raised rounded-lg px-4 py-3 flex flex-col-reverse">
                  <dt className="text-fg-subtle text-xs">{label}</dt>
                  <dd className="text-fg text-2xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-fg-subtle text-xs">{PREVIEW_PERIOD_LABEL}</p>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-fg-muted text-sm">{PREVIEW_ERROR}</p>
            <RetryButton
              onRetry={() => summary.refetch()}
              retrying={summary.isFetching}
              variant="outline"
            />
          </div>
        )}
      </div>
    </form>
  );
}
