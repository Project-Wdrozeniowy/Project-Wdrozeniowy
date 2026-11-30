import type { ApiRequestOptions } from '@/shared/api/client/orvalTransport';
import type { AxiosRequestConfig } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { vi } from 'vitest';
import { CreatePostForm } from '../CreatePostForm';

const fixtureOperations = vi.hoisted(() => ({
  categoryService: { list: vi.fn() },
  postService: { create: vi.fn() },
}));
const { categoryService, postService } = fixtureOperations;
vi.mock('@/shared/api/client/orvalTransport', async () => {
  const { mockApiOperations } = await import('@/test/mockApiOperations');
  return {
    orvalTransport: (config: AxiosRequestConfig, options: ApiRequestOptions) =>
      mockApiOperations(config, options, fixtureOperations),
  };
});

const categories = [
  { id: 1, name: 'AI / Tech', slug: 'ai', visible: true },
  { id: 3, name: 'Gaming', slug: 'gaming', visible: true },
];

function httpError(status: number, data?: unknown) {
  return new AxiosError('failed', 'ERR', undefined, undefined, { status, data } as never);
}

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onCancel = vi.fn();
  const onPublished = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <CreatePostForm onCancel={onCancel} onPublished={onPublished} />
    </QueryClientProvider>
  );
  return { user: userEvent.setup(), onCancel, onPublished, queryClient };
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Title/), '  My post ');
  await user.selectOptions(await screen.findByLabelText(/^Category/), '3');
  await user.type(screen.getByLabelText(/^Body/), 'Hello');
}

beforeEach(() => {
  vi.mocked(categoryService.list).mockResolvedValue(categories as never);
  vi.mocked(postService.create).mockReset();
});

describe('CreatePostForm', () => {
  it('starts empty with publish disabled and lists the categories supplied by the backend', async () => {
    setup();
    expect(screen.getByRole('button', { name: 'Publish post' })).toBeDisabled();
    await screen.findByRole('option', { name: 'Gaming' });
    expect(screen.queryByRole('option', { name: 'Hidden' })).not.toBeInTheDocument();
  });

  it('shows the required errors after leaving empty fields', async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText(/^Title/));
    await user.tab();
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('counts characters', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/^Title/), 'abc');
    expect(screen.getByText('3/120')).toBeInTheDocument();
  });

  it('publishes the trimmed values, resets the form and hands over the slug of the post', async () => {
    vi.mocked(postService.create).mockResolvedValue({ slug: 'my-post' } as never);
    const { user, queryClient, onPublished } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await fillValid(user);
    const tagInput = screen.getByLabelText('Tags');
    await user.type(tagInput, '#React,Next{Enter}');
    await user.click(screen.getByRole('button', { name: 'Publish post' }));

    await waitFor(() =>
      expect(postService.create).toHaveBeenCalledWith(
        { title: 'My post', content: 'Hello', categoryId: 3, tags: ['react', 'next'] },
        { skipErrorToast: true }
      )
    );
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith('my-post'));
    expect(onPublished).toHaveBeenCalledTimes(1);
    // The dialog says it, in a notice of its own: the form keeps no banner and no link.
    expect(screen.queryByText('Post published!')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View post/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue('');
    expect(screen.queryByText('#react')).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['/forum/posts'] });
  });

  it('shows Publishing… and blocks a second submit while the request is pending', async () => {
    let resolve: (value: unknown) => void = () => {};
    vi.mocked(postService.create).mockReturnValue(new Promise((r) => (resolve = r)) as never);
    const { user } = setup();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));

    const busy = await screen.findByRole('button', { name: 'Publishing…' });
    expect(busy).toBeDisabled();
    await user.type(screen.getByLabelText(/^Body/), 'x');
    expect(postService.create).toHaveBeenCalledTimes(1);
    resolve({ slug: 's' });
  });

  it('keeps the input and shows a form error when publishing fails', async () => {
    vi.mocked(postService.create).mockRejectedValue(httpError(500));
    const { user, onPublished } = setup();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not publish your post');
    expect(screen.getByLabelText(/^Title/)).toHaveValue('  My post ');
    expect(onPublished).not.toHaveBeenCalled();
  });

  it('puts an unknown category (400 Category not found) on the category field', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    expect(await screen.findByText(/no longer exists/)).toBeInTheDocument();
  });

  it('shows a message and a retry when categories cannot be loaded', async () => {
    vi.mocked(categoryService.list).mockRejectedValueOnce(httpError(501));
    const { user } = setup();
    expect(await screen.findByText(/could not load the categories/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Category/)).toBeDisabled();

    vi.mocked(categoryService.list).mockResolvedValue(categories as never);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('option', { name: 'Gaming' })).toBeInTheDocument();
  });

  it('shows a message when there are no categories', async () => {
    vi.mocked(categoryService.list).mockResolvedValue([] as never);
    setup();
    expect(await screen.findByText('No categories are available yet.')).toBeInTheDocument();
  });

  it('does not submit when Enter is pressed in the tag field', async () => {
    const { user } = setup();
    await fillValid(user);
    await user.type(screen.getByLabelText('Tags'), 'a{Enter}');
    expect(postService.create).not.toHaveBeenCalled();
  });

  it('calls onCancel', async () => {
    const { user, onCancel } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('clears the "category no longer exists" error when the user picks a category, and reloads the list', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await fillValid(user);
    const calls = vi.mocked(categoryService.list).mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    expect(await screen.findByText(/no longer exists/)).toBeInTheDocument();
    await waitFor(() =>
      expect(vi.mocked(categoryService.list).mock.calls.length).toBeGreaterThan(calls)
    );

    await user.selectOptions(screen.getByLabelText(/^Category/), '1');
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();
  });

  it('clears a server tag error when the tags change', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, errors: { 'tags[0]': 'must match' } })
    );
    const { user } = setup();
    await fillValid(user);
    await user.type(screen.getByLabelText('Tags'), 'ok{Enter}');
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    expect(await screen.findByText(/letters, numbers and single hyphens/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove tag ok' }));
    expect(screen.queryByText(/letters, numbers and single hyphens/)).not.toBeInTheDocument();
  });

  it('keeps using cached categories when a background refresh fails', async () => {
    const { user, queryClient } = setup();
    await screen.findByRole('option', { name: 'Gaming' });
    vi.mocked(categoryService.list).mockRejectedValue(httpError(500));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['/forum/categories'] });
      // Let the screen react to the failed refresh before looking at it.
      // (React Query tells its observers from a zero-delay timer; this one is queued after it.)
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // The refresh failed, but the screen must have had time to react to it.
    expect(queryClient.getQueryState(['/forum/categories'])?.status).toBe('error');

    expect(screen.queryByText(/could not load the categories/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Category/)).toBeEnabled();
    await user.selectOptions(screen.getByLabelText(/^Category/), '3');
  });

  it('gives every mounted form its own field ids', () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <CreatePostForm onCancel={vi.fn()} />
        <CreatePostForm onCancel={vi.fn()} />
      </QueryClientProvider>
    );
    const ids = screen.getAllByLabelText(/^Title/).map((el) => el.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('forgets a rejected category so the same id is not sent again', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    await screen.findByText(/no longer exists/);

    expect(screen.getByLabelText(/^Category/)).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Publish post' })).toBeDisabled();
    expect(postService.create).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the category select after the category is rejected', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    await screen.findByText(/no longer exists/);
    await waitFor(() => expect(screen.getByLabelText(/^Category/)).toHaveFocus());
  });

  it('stops offering a rejected category even when reloading the list fails', async () => {
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await fillValid(user);
    vi.mocked(categoryService.list).mockRejectedValue(httpError(500));
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    await screen.findByText(/no longer exists/);

    await waitFor(() =>
      expect(screen.queryByRole('option', { name: 'Gaming' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('option', { name: 'AI / Tech' })).toBeInTheDocument();
  });

  it('does not announce "no categories" while the list reloads after the only category was rejected', async () => {
    vi.mocked(categoryService.list).mockResolvedValue([categories[0]] as never);
    vi.mocked(postService.create).mockRejectedValue(
      httpError(400, { status: 400, detail: 'Category not found' })
    );
    const { user } = setup();
    await user.type(screen.getByLabelText(/^Title/), 'T');
    await user.selectOptions(await screen.findByLabelText(/^Category/), '1');
    await user.type(screen.getByLabelText(/^Body/), 'B');
    vi.mocked(categoryService.list).mockReturnValue(new Promise(() => {}) as never);
    await user.click(screen.getByRole('button', { name: 'Publish post' }));
    await screen.findByText(/no longer exists/);

    expect(screen.queryByText('No categories are available yet.')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Category/)).toHaveFocus());
  });

  describe('category list feedback', () => {
    it('keeps the unavailable message and its focused retry while the retry runs', async () => {
      vi.mocked(categoryService.list).mockRejectedValueOnce(httpError(500));
      const { user } = setup();
      const retry = await screen.findByRole('button', { name: 'Try again' });
      const select = screen.getByLabelText(/^Category/);
      const alert = screen.getByRole('alert');
      expect(select).toHaveAttribute('aria-describedby', alert.id);

      vi.mocked(categoryService.list).mockReturnValue(new Promise(() => {}) as never);
      const callsBeforeRetry = vi.mocked(categoryService.list).mock.calls.length;
      await user.click(retry);

      const running = await screen.findByRole('button', { name: 'Trying again…' });
      expect(running).toBe(retry);
      expect(running).toHaveFocus();
      expect(running).toHaveAttribute('aria-disabled', 'true');
      expect(select).toBeDisabled();
      // The retry is announced by a status outside the node that describes the select.
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('Trying again…');
      expect(screen.getByRole('alert')).not.toContainElement(status);
      // The same single node still describes the select.
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(select).toHaveAttribute('aria-describedby', screen.getByRole('alert').id);

      await user.click(running);
      // One request for the activation; the click while it runs asks for nothing more.
      expect(vi.mocked(categoryService.list)).toHaveBeenCalledTimes(callsBeforeRetry + 1);
    });

    it('offers no retry when the list is empty, and says so differently from a failure', async () => {
      vi.mocked(categoryService.list).mockResolvedValue([] as never);
      setup();
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No categories are available yet.'
      );
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });

    it('shows the loading option, not a failure, while the first load runs', async () => {
      vi.mocked(categoryService.list).mockReturnValue(new Promise(() => {}) as never);
      setup();
      expect(
        await screen.findByRole('option', { name: 'Loading categories…' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('field wiring', () => {
    it('focuses each control from its label', async () => {
      const { user } = setup();
      await screen.findByRole('option', { name: 'Gaming' });
      for (const name of [/^Title/, /^Category/, /^Body/]) {
        await user.click(screen.getByText(name));
        expect(screen.getByLabelText(name)).toHaveFocus();
      }
    });

    it('marks the required fields and keeps the counter out of the label name', async () => {
      setup();
      await screen.findByRole('option', { name: 'Gaming' });
      expect(screen.getAllByText('*')).toHaveLength(3);
      expect(screen.getByText('0/120')).toHaveAttribute('aria-hidden', 'true');
    });

    it('tells assistive technology which fields are required', async () => {
      setup();
      await screen.findByRole('option', { name: 'Gaming' });
      for (const name of [/^Title/, /^Category/, /^Body/]) {
        expect(screen.getByLabelText(name)).toHaveAttribute('aria-required', 'true');
      }
      expect(screen.getByLabelText('Tags')).not.toHaveAttribute('aria-required');
    });

    it('describes an invalid field by its one error and nothing else', async () => {
      const { user } = setup();
      const title = screen.getByLabelText(/^Title/);
      expect(title).not.toHaveAttribute('aria-describedby');

      await user.click(title);
      await user.tab();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Title is required');
      expect(title).toHaveAttribute('aria-describedby', alert.id);
      expect(document.getElementById(alert.id)).toBe(alert);
      expect(title).toHaveAccessibleDescription('Title is required');
    });

    it('describes the category select by its validation error', async () => {
      const { user } = setup();
      const select = await screen.findByLabelText(/^Category/);
      await user.click(select);
      await user.tab();
      const alert = await screen.findByRole('alert');
      expect(select).toHaveAttribute('aria-invalid', 'true');
      expect(select).toHaveAttribute('aria-describedby', alert.id);
    });

    it('describes the select by the single unavailable message, with a retry', async () => {
      vi.mocked(categoryService.list).mockRejectedValue(httpError(500));
      setup();
      const alert = await screen.findByRole('alert');
      const select = screen.getByLabelText(/^Category/);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(alert).toContainElement(screen.getByRole('button', { name: 'Try again' }));
      expect(select).toHaveAttribute('aria-describedby', alert.id);
      expect(select).toHaveAttribute('aria-invalid', 'false');
    });

    it('describes the body by its error and shows the counter', async () => {
      const { user } = setup();
      const body = screen.getByLabelText(/^Body/);
      await user.click(body);
      await user.tab();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Body is required');
      expect(body).toHaveAttribute('aria-describedby', alert.id);
      await user.type(body, 'abcd');
      expect(screen.getByText('4/5000')).toBeInTheDocument();
    });
  });
});
