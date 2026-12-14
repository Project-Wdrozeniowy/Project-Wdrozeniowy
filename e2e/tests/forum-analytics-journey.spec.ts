import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { request as apiRequest, type APIRequestContext, type Locator } from '@playwright/test';
import type { PostDto } from '../../frontend/src/shared/api/generated/models/postDto.dto.js';
import type { CommentDto } from '../../frontend/src/shared/api/generated/models/commentDto.dto.js';
import type { PublicActivityDto } from '../../frontend/src/shared/api/generated/models/publicActivityDto.dto.js';
import type { PublicPostEngagementDto } from '../../frontend/src/shared/api/generated/models/publicPostEngagementDto.dto.js';
import type { AuthorPostEngagementDto } from '../../frontend/src/shared/api/generated/models/authorPostEngagementDto.dto.js';
import type { PostOpeningTrendDto } from '../../frontend/src/shared/api/generated/models/postOpeningTrendDto.dto.js';
import type { PostSummaryDto } from '../../frontend/src/shared/api/generated/models/postSummaryDto.dto.js';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  signOutThroughMenu,
} from '../support/fixtures.js';

type Period = '7d' | '30d';
type DayCounts = Record<string, number>;

/** Read-only oracle; only a managed run's disposable PostgreSQL and an owned numeric post ID. */
function persisted(postId: number) {
  const project = process.env.E2E_PROJECT ?? '';
  if (
    process.env.E2E_MANAGED_RUN !== '1' ||
    !/^orbita-e2e-\d+-[a-f0-9]+$/.test(project) ||
    !Number.isSafeInteger(postId) ||
    postId <= 0
  )
    throw new Error('Not an owned managed-stack post');
  const result = spawnSync(
    'docker',
    [
      'compose',
      '-f',
      'compose.yml',
      '-p',
      project,
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'orbita_e2e',
      '-d',
      'orbita_e2e',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: `SELECT json_build_object(
        'title',p.title,'content',p.content,'viewCount',p.view_count,
        'voteScore',p.vote_score,'commentCount',p.comment_count,
        'votes',(SELECT count(*) FROM votes WHERE post_id=p.id),
        'visibleComments',(SELECT count(*) FROM comments WHERE post_id=p.id AND status='VISIBLE'),
        'postDay',to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD'),
        'openingDays',(SELECT coalesce(json_object_agg(utc_day,n),'{}'::json) FROM (
          SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS utc_day,count(*) n
          FROM activity_events WHERE event_type='POST_VIEWED' AND entity_type='POST'
          AND entity_id=p.id GROUP BY 1) d),
        'commentDays',(SELECT coalesce(json_object_agg(utc_day,n),'{}'::json) FROM (
          SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS utc_day,count(*) n
          FROM comments WHERE post_id=p.id AND status='VISIBLE' GROUP BY 1) d)
        ) FROM posts p WHERE p.id=${postId};\n`,
      encoding: 'utf8',
      timeout: 10_000,
      windowsHide: true,
    }
  );
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout.trim()) as {
    title: string;
    content: string;
    viewCount: number;
    voteScore: number;
    commentCount: number;
    votes: number;
    visibleComments: number;
    postDay: string;
    openingDays: DayCounts;
    commentDays: DayCounts;
  };
}

async function read<T>(context: APIRequestContext, path: string): Promise<T> {
  const response = await context.get(`${gatewayURL}/api${path}`);
  expect(response.status(), path).toBe(200);
  return response.json() as Promise<T>;
}

const metric = (card: Locator, label: string) =>
  card.getByText(label, { exact: true }).locator('..').locator('dd').first();
const activityPath = (period: Period) => `/analytics/public/activity?period=${period}`;

// PWDRZ-176, approved Sprint 8 scope. Feature-owner suites retain their detailed failure matrices.
// No API fixture records an opening or performs the publication/vote/comment under acceptance.
test('journey: browser publication becomes reader engagement, author insights and guest activity', async ({
  page,
  request,
  account,
}, testInfo) => {
  test.setTimeout(120_000);
  const guest = await apiRequest.newContext();
  const readerApi = await apiRequest.newContext();
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const reader = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const periods: Period[] = ['7d', '30d'];
  const baseline = new Map<Period, PublicActivityDto>();
  const openings: string[] = [];
  const ownerReads: string[] = [];
  let post: PostDto;
  try {
    for (const period of periods) baseline.set(period, await read(guest, activityPath(period)));
    expect(
      (
        await readerApi.post(`${gatewayURL}/api/auth/register`, {
          headers: await csrfHeaders(readerApi),
          data: reader,
        })
      ).status()
    ).toBe(201);
    await apiSignIn(readerApi, reader);

    await test.step('author publishes through the real form, without opening the detail', async () => {
      await signIn(page, account);
      await page.goto('/forum');
      await page.getByRole('button', { name: 'Create Post', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const title = `Journey ${account.username}`;
      const content = 'A browser publication whose response is inspected through real analytics.';
      await dialog.getByRole('textbox', { name: /^Title/ }).fill(title);
      await dialog
        .getByRole('combobox', { name: /^Category/ })
        .selectOption({ label: 'AI / Tech' });
      await dialog.getByRole('textbox', { name: /^Body/ }).fill(content);
      const published = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/forum/posts' && r.request().method() === 'POST'
      );
      await dialog.getByRole('button', { name: 'Publish post', exact: true }).press('Enter');
      const response = await published;
      expect(response.status()).toBe(201);
      post = (await response.json()) as PostDto;
      expect(post).toMatchObject({ title, content, viewCount: 0, voteScore: 0, commentCount: 0 });
      // The dialog closes by itself once the post is published.
      await expect(dialog).toHaveCount(0);
      expect(persisted(post.id)).toMatchObject({ title, content, viewCount: 0, openingDays: {} });
    });

    const detail = `/forum/posts/${post!.slug}`;
    const publicSummary = `/analytics/public/posts/${post!.id}`;
    const authorSummary = `/analytics/me/posts/${post!.id}`;
    const trendPath = `${authorSummary}/openings`;
    const openingPath = `/api${detail}/openings`;
    page.on('request', (call) => {
      const path = new URL(call.url()).pathname;
      if (path === openingPath && call.method() === 'POST')
        openings.push(JSON.parse(call.postData() ?? '{}').openingId);
      if (path === '/api/analytics/me' || path.startsWith('/api/analytics/me/'))
        ownerReads.push(call.url());
    });
    const opened = () =>
      page.waitForResponse(
        (r) => new URL(r.url()).pathname === openingPath && r.request().method() === 'POST'
      );

    await test.step('reader opens from the feed, votes and comments using the keyboard', async () => {
      await signOutThroughMenu(page);
      await signIn(page, reader);
      await page.goto('/forum');
      const entry = opened();
      const link = page
        .getByRole('article')
        .filter({ hasText: post!.title })
        .getByRole('link', { name: post!.title, exact: true });
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: post!.title })).toBeVisible();
      expect((await entry).status()).toBe(204);
      expect(openings).toHaveLength(1);
      expect(persisted(post!.id)).toMatchObject({ viewCount: 1 });
      const vote = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/forum/votes' && r.request().method() === 'POST'
      );
      await page
        .getByRole('article')
        .getByRole('button', { name: 'Upvote', exact: true })
        .press('Enter');
      expect((await vote).status()).toBe(201);
      const comment = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === `/api${detail}/comments` && r.request().method() === 'POST'
      );
      await page
        .getByLabel('Add a comment')
        .fill('A reader response created in the browser journey.');
      await page.getByRole('button', { name: 'Post comment', exact: true }).press('Enter');
      const commentResponse = await comment;
      expect(commentResponse.status()).toBe(201);
      const saved = (await commentResponse.json()) as CommentDto;
      expect(saved.content).toBe('A reader response created in the browser journey.');
      // The paragraph of the posted comment, not the text: the comment box can still hold it for
      // a moment after the answer, and a text locator then matches both.
      await expect(
        page.locator('p').getByText('A reader response created in the browser journey.', {
          exact: true,
        })
      ).toBeVisible();
      await page.getByRole('button', { name: 'Analytics', exact: true }).click();
      const card = page.getByRole('region', { name: 'Post insights' });
      await expect(metric(card, 'Score')).toHaveText('1');
      await expect(metric(card, 'Comments')).toHaveText('1');
      expect(ownerReads).toEqual([]);
      expect((await readerApi.get(`${gatewayURL}/api${authorSummary}`)).status()).toBe(404);
      expect((await readerApi.get(`${gatewayURL}/api${trendPath}`)).status()).toBe(404);
      expect((await guest.get(`${gatewayURL}/api${authorSummary}`)).status()).toBe(401);
      expect((await guest.get(`${gatewayURL}/api${trendPath}`)).status()).toBe(401);
      expect(persisted(post!.id)).toMatchObject({
        viewCount: 1,
        voteScore: 1,
        votes: 1,
        commentCount: 1,
        visibleComments: 1,
      });
    });

    await test.step('author reads exact daily openings and refreshes without recording another entry', async () => {
      await signOutThroughMenu(page);
      await signIn(page, account);
      const entry = opened();
      await page.goto(`/forum/${post!.slug}`);
      expect((await entry).status()).toBe(204);
      expect(openings).toHaveLength(2);
      expect(new Set(openings).size).toBe(2);
      const summaryRead = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api${authorSummary}`
      );
      await page.getByRole('button', { name: 'Analytics', exact: true }).click();
      expect((await summaryRead).status()).toBe(200);
      const card = page.getByRole('region', { name: 'Author insights' });
      await expect(metric(card, 'Openings')).toHaveText('2');
      await expect(metric(card, 'Score')).toHaveText('1');
      await expect(metric(card, 'Comments')).toHaveText('1');
      await expect(card.getByText('1 upvote · 0 downvotes')).toBeVisible();
      const authorHeaders = await apiSignIn(request, account);
      // A private control fixture is setup only: it must not change public totals or be readable by B.
      const draftResponse = await request.post(`${gatewayURL}/api/forum/posts`, {
        headers: authorHeaders,
        data: {
          title: `Private ${account.username}`,
          content: 'Private journey control.',
          categoryId: post!.category!.id,
          draft: true,
        },
      });
      expect(draftResponse.status()).toBe(201);
      const draft = (await draftResponse.json()) as PostDto;
      expect((await guest.get(`${gatewayURL}/api/forum/posts/${draft.slug}`)).status()).toBe(404);
      expect((await readerApi.get(`${gatewayURL}/api/forum/posts/${draft.slug}`)).status()).toBe(
        404
      );
      expect(
        (await guest.get(`${gatewayURL}/api/analytics/public/posts/${draft.id}`)).status()
      ).toBe(404);
      const summary = await read<AuthorPostEngagementDto>(request, authorSummary);
      expect(summary).toMatchObject({
        viewCount: 2,
        commentCount: 1,
        voteScore: 1,
        upvoteCount: 1,
        downvoteCount: 0,
      });
      await card.getByRole('button', { name: 'Expand', exact: true }).press('Enter');
      const series = card.getByRole('region', { name: 'Daily openings' });
      await series.getByRole('button', { name: 'Data table', exact: true }).press('Enter');
      const stored = persisted(post!.id);
      expect(Object.values(stored.openingDays).reduce((a, b) => a + b, 0)).toBe(2);
      for (const period of periods) {
        if (period === '30d') {
          const changed = page.waitForResponse(
            (r) => r.url() === `${gatewayURL}/api${trendPath}?period=30d`
          );
          await series.getByRole('radio', { name: '7 days', exact: true }).focus();
          await page.keyboard.press('ArrowRight');
          expect((await changed).status()).toBe(200);
          await expect(series.getByRole('radio', { name: '30 days', exact: true })).toBeFocused();
        }
        const trend = await read<PostOpeningTrendDto>(request, `${trendPath}?period=${period}`);
        expect(trend.totalOpenings).toBe(2);
        const rows = series.getByRole('table').locator('tbody tr');
        await expect(rows).toHaveCount(period === '7d' ? 7 : 30);
        for (const [index, day] of trend.days.entries()) {
          expect(day.openings).toBe(day.measured ? (stored.openingDays[day.date] ?? 0) : null);
          await expect(rows.nth(index).getByRole('rowheader')).toContainText(day.date);
          await expect(rows.nth(index).getByRole('cell')).toHaveText(
            day.measured ? String(day.openings) : 'Not measured'
          );
        }
        await testInfo.attach(`author-${period}.json`, {
          body: JSON.stringify(trend, null, 2),
          contentType: 'application/json',
        });
      }
      // Viewport captures keep fixed navigation in its real position. An oversized locator
      // screenshot can place the fixed header across a tall card and obscure valid values.
      await card.evaluate((element) => {
        element.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -88);
      });
      await testInfo.attach('author-desktop.png', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(series.getByRole('table')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        );
      }
      await card.evaluate((element) => {
        element.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -88);
      });
      await testInfo.attach('author-mobile.png', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      await testInfo.attach('author-accessibility.txt', {
        body: await card.ariaSnapshot(),
        contentType: 'text/plain',
      });
      await page.setViewportSize({ width: 1280, height: 720 });
      const refresh = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api${authorSummary}`
      );
      const analytics = page.getByRole('button', { name: 'Analytics', exact: true });
      await analytics.click();
      await analytics.click();
      expect((await refresh).status()).toBe(200);
      await expect(metric(card, 'Openings')).toHaveText('2');
      expect(persisted(post!.id)).toEqual(stored);
      expect(openings).toHaveLength(2);
      await testInfo.attach('persisted.json', {
        body: JSON.stringify(stored, null, 2),
        contentType: 'application/json',
      });
    });

    await test.step('same browser changes account and then becomes a guest without private author data', async () => {
      await signOutThroughMenu(page);
      await expect(page.getByRole('region', { name: 'Author insights' })).toHaveCount(0);
      await signIn(page, reader);
      const entry = opened();
      await page.goto(`/forum/${post!.slug}`);
      expect((await entry).status()).toBe(204);
      const before = ownerReads.length;
      await page.getByRole('button', { name: 'Analytics', exact: true }).click();
      const card = page.getByRole('region', { name: 'Post insights' });
      await expect(metric(card, 'Score')).toHaveText('1');
      await expect(card.getByText('1 upvote · 0 downvotes')).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Daily openings' })).toHaveCount(0);
      expect(ownerReads).toHaveLength(before);
      await signOutThroughMenu(page);
      const summary = await read<PublicPostEngagementDto>(guest, publicSummary);
      expect(Object.keys(summary).sort()).toEqual([
        'collectedFrom',
        'commentCount',
        'postId',
        'viewCount',
        'voteScore',
      ]);
      expect(summary).toMatchObject({ viewCount: 3, commentCount: 1, voteScore: 1 });
    });

    await test.step('guest dashboard reflects the known public daily changes and opens a ranked publication', async () => {
      const stored = persisted(post!.id);
      const privateReadsBefore = ownerReads.length;
      for (const period of periods) {
        const before = baseline.get(period)!;
        const answer = page.waitForResponse(
          (r) => r.url() === `${gatewayURL}/api${activityPath(period)}`
        );
        if (period === '7d') await page.goto('/dashboard');
        else await page.getByRole('radio', { name: 'Last 30 days', exact: true }).press('Space');
        const response = await answer;
        expect(response.status()).toBe(200);
        const activity = (await response.json()) as PublicActivityDto;
        const previous = new Map(before.days.map((day) => [day.date, day]));
        for (const day of activity.days) {
          expect(day.posts).toBe(
            (previous.get(day.date)?.posts ?? 0) + Number(day.date === stored.postDay)
          );
          expect(day.comments).toBe(
            (previous.get(day.date)?.comments ?? 0) + (stored.commentDays[day.date] ?? 0)
          );
        }
        expect(activity.totalPosts).toBe(activity.days.reduce((sum, day) => sum + day.posts, 0));
        expect(activity.totalComments).toBe(
          activity.days.reduce((sum, day) => sum + day.comments, 0)
        );
        const chart = page.getByRole('region', { name: 'Posts and comments by day' });
        const toggle = chart.getByRole('button', { name: 'Data table', exact: true });
        if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.press('Enter');
        for (const name of ['Posts', 'Comments']) {
          const radio = chart.getByRole('radio', { name, exact: true });
          await radio.focus();
          await page.keyboard.press('Space');
          await expect(radio).toBeChecked();
          await expect(chart.getByRole('columnheader', { name, exact: true })).toBeVisible();
          const values = activity.days.map((day) =>
            String(name === 'Posts' ? day.posts : day.comments)
          );
          await expect(chart.getByRole('table').locator('tbody td')).toHaveText(values);
        }
        const publicBody = JSON.stringify(activity);
        for (const value of [
          account.username,
          account.email,
          reader.username,
          reader.email,
          'Private journey control.',
        ])
          expect(publicBody).not.toContain(value);
        await testInfo.attach(`public-${period}.json`, {
          body: JSON.stringify({ before, after: activity }, null, 2),
          contentType: 'application/json',
        });
      }
      expect(ownerReads).toHaveLength(privateReadsBefore);
      await page.evaluate(() => window.scrollTo(0, 0));
      await testInfo.attach('guest-dashboard.png', {
        body: await page.screenshot({ fullPage: true }),
        contentType: 'image/png',
      });
      const ranked = await read<PostSummaryDto[]>(
        guest,
        '/analytics/trending-posts?period=30d&limit=5'
      );
      expect(ranked.length).toBeGreaterThan(0);
      const first = ranked[0];
      const card = page.getByRole('region', { name: 'Most active posts' });
      const link = card.getByRole('link', { name: first.title, exact: true });
      await expect(link).toHaveAttribute('href', `/forum/${encodeURIComponent(first.slug)}`);
      const entry = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === `/api/forum/posts/${first.slug}/openings` &&
          r.request().method() === 'POST'
      );
      await link.focus();
      await page.keyboard.press('Enter');
      expect((await entry).status()).toBe(204);
      await expect(page.getByRole('heading', { level: 1, name: first.title })).toBeVisible();
    });
    await testInfo.attach('opening-requests.json', {
      body: JSON.stringify(openings),
      contentType: 'application/json',
    });
  } finally {
    await readerApi.dispose();
    await guest.dispose();
  }
});
