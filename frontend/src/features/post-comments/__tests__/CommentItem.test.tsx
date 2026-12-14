// Component/model fixtures do not replace real backend acceptance owned by PWDRZ-67.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { CommentItem } from '../CommentItem';
import type { Comment } from '@/shared/api/forum/comment.dto';
import type { UserProfileDto as UserProfile } from '@/shared/api/generated/models/userProfileDto.dto';

const alice: UserProfile = {
  id: 1,
  username: 'alice',
  displayName: 'Alice',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 0,
  commentCount: 0,
  createdAt: '2024-01-01T00:00:00.000Z',
};

function makeComment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 10,
    postId: 1,
    parentId: null,
    content: 'hello there',
    status: 'VISIBLE',
    voteScore: 0,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
    replies: [],
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function renderItem(comment: Comment, user: UserProfile | null = alice, handlers = {}) {
  const props = {
    onReply: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue(undefined),
    onEdit: vi.fn().mockResolvedValue(undefined),
    getErrorMessage: () => 'Delete failed',
    ...handlers,
  };
  render(
    <ul>
      <CommentItem comment={comment} user={user} {...props} />
    </ul>
  );
  return { ...props, user: userEvent.setup() };
}

describe('CommentItem', () => {
  it('renders author and content', () => {
    renderItem(makeComment());
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('hello there')).toBeInTheDocument();
  });

  it('renders a placeholder for deleted comments, with no actions', () => {
    renderItem(makeComment({ status: 'DELETED', content: null, author: null }));
    expect(screen.getByText('[comment deleted]')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows Delete to the author', () => {
    renderItem(makeComment());
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('hides Delete and Reply from guests', () => {
    renderItem(makeComment(), null);
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('hides Delete from other regular users', () => {
    renderItem(makeComment(), { ...alice, id: 2 });
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('hides Reply at the maximum depth', () => {
    renderItem(makeComment({ depth: 5 }));
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('calls onDelete with the comment id', async () => {
    const { user, onDelete } = renderItem(makeComment());
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(10));
  });

  it('shows the error when deleting fails', async () => {
    const { user } = renderItem(makeComment(), alice, {
      onDelete: vi.fn().mockRejectedValue(new Error('500')),
    });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete failed');
  });

  it('opens a reply form and submits it with the parent id', async () => {
    const { user, onReply } = renderItem(makeComment());
    await user.click(screen.getByRole('button', { name: 'Reply' }));
    await user.type(screen.getByLabelText('Reply to Alice'), 'a reply');
    await user.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(onReply).toHaveBeenCalledWith(10, 'a reply'));
    await waitFor(() => expect(screen.queryByLabelText('Reply to Alice')).not.toBeInTheDocument());
  });

  it('renders nested replies recursively', () => {
    const grandchild = makeComment({ id: 12, depth: 2, content: 'deep reply' });
    const reply = makeComment({ id: 11, depth: 1, content: 'a reply', replies: [grandchild] });
    renderItem(makeComment({ replies: [reply] }));
    expect(screen.getByText('a reply')).toBeInTheDocument();
    expect(screen.getByText('deep reply')).toBeInTheDocument();
  });
});

describe('CommentItem editing (PWDRZ-193)', () => {
  const edit = () => screen.getByRole('button', { name: /^Edit/ });

  it('offers Edit to the author of a visible comment, named by whose comment it is', () => {
    renderItem(makeComment());

    expect(edit()).toHaveAccessibleName('Edit comment by Alice');
    expect(edit()).toHaveTextContent(/^Edit$/);
  });

  it.each([
    ['a guest', null],
    ['another member', { ...alice, id: 2 }],
    ['a moderator who is not the author', { ...alice, id: 2, role: 'MODERATOR' as const }],
    ['an admin who is not the author', { ...alice, id: 2, role: 'ADMIN' as const }],
  ])('does not offer Edit to %s', (_name, user) => {
    renderItem(makeComment(), user);

    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });

  it('does not offer Edit on a deleted comment', () => {
    renderItem(makeComment({ status: 'DELETED', content: null, author: null }));

    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });

  it('does not offer Edit on a locked post, but keeps the other actions as they are', () => {
    renderItem(makeComment(), alice, { locked: true });

    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('offers no Edit on the replies of a locked post either: the rule reaches every depth', () => {
    const grandchild = makeComment({ id: 12, depth: 2, parentId: 11, content: 'deep own reply' });
    const reply = makeComment({
      id: 11,
      depth: 1,
      parentId: 10,
      content: 'own reply',
      replies: [grandchild],
    });
    renderItem(makeComment({ replies: [reply] }), alice, { locked: true });

    expect(screen.getByText('deep own reply')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });

  it('offers Edit on an own reply at any depth when the post is open', () => {
    const grandchild = makeComment({ id: 12, depth: 2, parentId: 11, content: 'deep own reply' });
    const reply = makeComment({
      id: 11,
      depth: 1,
      parentId: 10,
      content: 'own reply',
      replies: [grandchild],
    });
    renderItem(makeComment({ replies: [reply] }));

    expect(screen.getAllByRole('button', { name: /^Edit/ })).toHaveLength(3);
  });

  it('opens the editor in place of the text, on the original, and hides the other actions meanwhile', async () => {
    const { user } = renderItem(makeComment());

    await user.click(edit());

    expect(screen.getByRole('textbox', { name: /^Edit your comment/ })).toHaveValue('hello there');
    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(screen.queryByText('hello there', { selector: 'p' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });

  it('saves with the id and the new text, closes the editor, shows the saved text and gives the focus back to Edit', async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined);
    const { user } = renderItem(makeComment(), alice, { onEdit });
    await user.click(edit());
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'a better text');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(10, 'a better text'));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(edit()).toHaveFocus();
  });

  it('keeps the editor, the typed text and the focus, and says why, when saving fails; the original is untouched', async () => {
    const onEdit = vi.fn().mockRejectedValue(new Error('500'));
    const { user } = renderItem(makeComment(), alice, { onEdit });
    await user.click(edit());
    await user.type(screen.getByRole('textbox'), ' + more');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('hello there + more');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });

  it('cancels back to the original text, saves nothing, and gives the focus back to Edit', async () => {
    const { user, onEdit } = renderItem(makeComment());
    await user.click(edit());
    await user.type(screen.getByRole('textbox'), ' changed');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByText('hello there')).toBeInTheDocument();
    expect(edit()).toHaveFocus();
    // Opening it again starts from the original, not from the abandoned text.
    await user.click(edit());
    expect(screen.getByRole('textbox')).toHaveValue('hello there');
  });

  it('edits a reply deep in the thread, by its own id, leaving the parent as it is', async () => {
    const reply = makeComment({ id: 11, depth: 1, parentId: 10, content: 'my reply' });
    const { user, onEdit } = renderItem(
      makeComment({ author: { ...makeComment().author!, id: 2 }, replies: [reply] })
    );

    await user.click(edit());
    await user.type(screen.getByRole('textbox'), '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(11, 'my reply!'));
    expect(screen.getByText('hello there')).toBeInTheDocument();
  });

  it('names every open editor by the comment it holds, so two editors are told apart', async () => {
    const reply = makeComment({ id: 11, depth: 1, parentId: 10, content: 'my own reply text' });
    const { user } = renderItem(makeComment({ replies: [reply] }));
    const buttons = screen.getAllByRole('button', { name: /^Edit comment by/ });

    await user.click(buttons[0]);
    await user.click(screen.getByRole('button', { name: /^Edit comment by/ }));

    const names = screen.getAllByRole('textbox').map((box) => box.getAttribute('aria-label') ?? '');
    const labelled = screen.getAllByRole('textbox').map((box) => box.id);
    expect(labelled).toHaveLength(2);
    expect(
      screen.getByRole('textbox', { name: 'Edit your comment: “hello there”' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Edit your comment: “my own reply text”' })
    ).toBeInTheDocument();
    expect(names).toBeDefined();
  });

  it('names the editor of a multi-line comment on one line, with single spaces', async () => {
    const { user } = renderItem(makeComment({ content: 'line one\n\n  line   two' }));

    await user.click(edit());

    // The raw label text: the accessible name would collapse the spaces by itself.
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).labels![0].textContent).toBe(
      'Edit your comment: “line one line two”'
    );
  });

  it('shortens a long comment in the name of its editor', async () => {
    const long = 'x'.repeat(200);
    const { user } = renderItem(makeComment({ content: long }));

    await user.click(edit());

    const name = (screen.getByRole('textbox') as HTMLTextAreaElement).labels![0].textContent!;
    expect(name.startsWith('Edit your comment: “')).toBe(true);
    expect(name.length).toBeLessThan(80);
    expect(name.endsWith('…”')).toBe(true);
  });

  it('keeps an open reply form independent of the editor', async () => {
    const { user } = renderItem(makeComment());
    await user.click(screen.getByRole('button', { name: 'Reply' }));
    await user.type(screen.getByLabelText('Reply to Alice'), 'draft reply');

    await user.click(edit());
    const editor = within(
      screen.getByRole('textbox', { name: /^Edit your comment/ }).closest('form')!
    );
    await user.click(editor.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByLabelText('Reply to Alice')).toHaveValue('draft reply');
  });
});
