import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import AnalyticsVisibilityForm from '@/features/analytics-visibility/AnalyticsVisibilityForm';
import { apiClient } from '@/shared/api/client/api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { analyticsVisibilityQueryKey } from '@/shared/api/profile/useAnalyticsVisibility';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import { useStore } from '@/store';

/**
 * The form -> hooks -> the real ApiClient (axios, CSRF, interceptors). Only the network is faked.
 */

const ALICE: MyProfileDto = {
  id: 1,
  username: 'alice',
  email: 'alice@example.com',
  displayName: 'Alice',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 4,
  commentCount: 9,
  createdAt: '2026-10-01T10:00:00.000Z',
};
const SUMMARY = {
  period: '7d',
  windowStart: '2026-12-05T00:00:00Z',
  windowEnd: '2026-12-11T10:00:00Z',
  generatedAt: '2026-12-11T10:00:00Z',
  postCount: 2,
  commentCount: 3,
};

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

function renderForm(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  client.setQueryData(currentUserQueryKey, ALICE);
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <AnalyticsVisibilityForm username="alice" />
      </QueryClientProvider>
    ),
  };
}

const toggle = () => screen.getByRole('switch', { name: /make my analytics summary public/i });
const save = () => screen.getByRole('button', { name: /^(Save changes|Saving…)$/ });

async function loaded() {
  await screen.findByRole('switch', { name: /make my analytics summary public/i });
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ isAuthenticated: true, isInitialized: true, sessionStatus: 'authenticated' });
});

afterEach(() => {
  mock.restore();
});

describe('what the owner is told before enabling', () => {
  beforeEach(() => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
  });

  it('names the audience, the exact fields, what stays private and how to turn it off', async () => {
    renderForm();
    await loaded();
    const region = screen.getByRole('form', { name: 'Public analytics summary' });
    const text = region.textContent ?? '';
    expect(text).toMatch(
      /anyone who opens it can see it, including visitors who are not signed in/i
    );
    expect(text).toMatch(/number of your public posts/i);
    expect(text).toMatch(/number of your visible comments/i);
    expect(text).toMatch(/last 7 or 30 days/i);
    expect(text).toMatch(/drafts/i);
    expect(text).toMatch(/turn (it|this) off here at any time/i);
    expect(text).toMatch(/cannot be recalled/i);
    expect(text).toMatch(/your own analytics stay available to you/i);
  });

  it('is private by default: the box is unchecked, nothing is previewed as public', async () => {
    renderForm();
    await loaded();
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText(/currently private/i)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    // No public summary is requested while it is private.
    expect(mock.history.get.some((r) => r.url?.includes('/analytics/public/'))).toBe(false);
  });

  it('describes the preview without inventing numbers while private', async () => {
    renderForm();
    await loaded();
    expect(screen.getByText(/nothing is public/i)).toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
  });
});

describe('saving', () => {
  it('enables, sends true with the CSRF token and shows the real public summary', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    renderForm();
    await loaded();

    await user.click(toggle());
    expect(save()).toBeEnabled();
    expect(screen.getByText(/unsaved change/i)).toBeInTheDocument();
    await user.click(save());

    await waitFor(() => expect(screen.getByText(/currently public/i)).toBeInTheDocument());
    expect(JSON.parse(mock.history.put[0].data)).toEqual({ enabled: true });
    expect(mock.history.put[0].headers?.['X-CSRF-TOKEN']).toBe('csrf');
    const preview = await screen.findByRole('group', { name: /what visitors see now/i });
    expect(within(preview).getByText('2')).toBeInTheDocument();
    expect(within(preview).getByText('3')).toBeInTheDocument();
    expect(toggle()).toBeChecked();
    expect(save()).toBeDisabled();
    expect(screen.queryByText(/unsaved change/i)).not.toBeInTheDocument();
  });

  it('announces the saved result to assistive technology', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    renderForm();
    await loaded();
    await user.click(toggle());
    await user.click(save());
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/your analytics summary is now public/i)
    );
  });

  it('disables: sends false, removes the cached summary and the visitors preview', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: false });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    const { client } = renderForm();
    await screen.findByRole('group', { name: /what visitors see now/i });

    await user.click(toggle());
    await user.click(save());

    await waitFor(() => expect(screen.getByText(/currently private/i)).toBeInTheDocument());
    expect(JSON.parse(mock.history.put[0].data)).toEqual({ enabled: false });
    expect(screen.queryByRole('group', { name: /what visitors see now/i })).not.toBeInTheDocument();
    // Whatever entry the observer re-created holds no data: nothing of the summary is kept.
    const kept = client
      .getQueryCache()
      .findAll({ queryKey: ['/analytics/public/profiles/alice/summary'] });
    expect(kept.every((query) => query.state.data === undefined)).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent(/now private/i);
  });

  it('does not report success when the save fails; it keeps the draft and can retry', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    mock
      .onPut('/users/me/analytics-visibility')
      .replyOnce(500)
      .onPut('/users/me/analytics-visibility')
      .reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    renderForm();
    await loaded();
    await user.click(toggle());
    await user.click(save());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/could not save/i);
    expect(alert).toHaveTextContent(/nothing was changed/i);
    expect(alert).not.toHaveTextContent(/500|internal/i);
    expect(screen.getByText(/currently private/i)).toBeInTheDocument();
    expect(screen.queryByText(/is now public/i)).not.toBeInTheDocument();
    expect(toggle()).toBeChecked(); // the unsaved choice is still there
    expect(alert).toHaveFocus();

    await user.click(within(alert).getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(screen.getByText(/currently public/i)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('removes the failure message when the choice is changed back', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    mock.onPut('/users/me/analytics-visibility').reply(500);
    const user = userEvent.setup();
    renderForm();
    await loaded();
    await user.click(toggle());
    await user.click(save());
    await screen.findByRole('alert');
    await user.click(toggle());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('discards an unsaved choice and returns to the server state', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    const user = userEvent.setup();
    renderForm();
    await loaded();
    await user.click(toggle());
    await user.click(screen.getByRole('button', { name: /discard/i }));
    expect(toggle()).not.toBeChecked();
    expect(screen.queryByText(/unsaved change/i)).not.toBeInTheDocument();
  });
});

describe('the preview', () => {
  it('offers a retry when the public summary cannot be read, and shows it after', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock
      .onGet('/analytics/public/profiles/alice/summary')
      .replyOnce(500)
      .onGet('/analytics/public/profiles/alice/summary')
      .reply(200, SUMMARY);
    const user = userEvent.setup();
    renderForm();
    await loaded();
    const group = await screen.findByRole('group', { name: /what visitors see now/i });
    await within(group).findByText(/could not be read right now/i);
    await user.click(within(group).getByRole('button', { name: /try again/i }));
    expect(await within(group).findByText('Public posts')).toBeInTheDocument();
    expect(within(group).getByText('2')).toBeInTheDocument();
  });

  it('keeps each label before its number, with nothing but labels and numbers in the list', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    renderForm();
    const group = await screen.findByRole('group', { name: /what visitors see now/i });
    await within(group).findByText('Public posts');
    const list = group.querySelector('dl') as HTMLElement;
    expect(list.querySelector(':scope > p')).toBeNull();
    for (const item of Array.from(list.children)) {
      expect(item.firstElementChild?.tagName).toBe('DT');
      expect(item.lastElementChild?.tagName).toBe('DD');
    }
  });
});

describe('the server changing under an unsaved choice', () => {
  it('shows the server state again when the saved value changes to the draft', async () => {
    let server = false;
    mock.onGet('/users/me/analytics-visibility').reply(() => [200, { enabled: server }]);
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    const { client } = renderForm();
    await loaded();
    await user.click(toggle());
    expect(screen.getByText(/unsaved change/i)).toBeInTheDocument();
    // Another tab saved the same choice: there is nothing left to save, and nothing stale.
    server = true;
    await act(async () => {
      await client.invalidateQueries({ queryKey: analyticsVisibilityQueryKey });
    });
    await waitFor(() => expect(screen.queryByText(/unsaved change/i)).not.toBeInTheDocument());
    expect(toggle()).toBeChecked();
    await user.click(toggle());
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText(/unsaved change/i)).toBeInTheDocument();
  });
});

describe('loading and failing to load', () => {
  it('shows a recoverable error instead of an assumed state, and retries', async () => {
    mock
      .onGet('/users/me/analytics-visibility')
      .replyOnce(500)
      .onGet('/users/me/analytics-visibility')
      .reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    const user = userEvent.setup();
    renderForm();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/could not load/i);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: /try again/i }));
    await loaded();
    expect(toggle()).toBeChecked();
  });

  it('shows what the server has after a reload, not what was typed before', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, SUMMARY);
    renderForm();
    await loaded();
    expect(toggle()).toBeChecked();
    expect(screen.getByText(/currently public/i)).toBeInTheDocument();
  });

  it('says so when the public summary cannot be read right now', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(404);
    renderForm();
    await loaded();
    expect(await screen.findByText(/could not be read right now/i)).toBeInTheDocument();
  });
});

describe('accessibility', () => {
  it('has a label for the switch that is tied to the explanation, and a native checkbox', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    renderForm();
    await loaded();
    expect(toggle().tagName).toBe('INPUT');
    expect(toggle()).toHaveAttribute('aria-describedby');
    const id = toggle().getAttribute('aria-describedby') as string;
    for (const part of id.split(' ')) expect(document.getElementById(part)).not.toBeNull();
  });
});
