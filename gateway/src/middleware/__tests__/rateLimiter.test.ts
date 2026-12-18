import express from 'express';
import request from 'supertest';
import { gifLimiter, rateLimiter } from '../rateLimiter';

jest.mock('../../config', () => ({
  config: {
    rateLimit: { windowMs: 60000, max: 2, loginMax: 2, csrfMax: 2 },
    gifs: { searchMax: 1 },
  },
}));

it('allows the configured requests then returns the unified 429 response and rate headers', async () => {
  const app = express();
  app.use(rateLimiter);
  app.get('/limited', (_req, res) => res.json({ ok: true }));

  expect((await request(app).get('/limited')).status).toBe(200);
  expect((await request(app).get('/limited')).status).toBe(200);
  const rejected = await request(app).get('/limited');

  expect(rejected.status).toBe(429);
  expect(rejected.body).toEqual(
    expect.objectContaining({
      status: 429,
      title: 'Too Many Requests',
      detail: 'Too many requests, please try again later.',
      instance: '/limited',
    })
  );
  expect(rejected.headers['retry-after']).toBeDefined();
  expect(rejected.headers['ratelimit-remaining']).toBe('0');
  expect(rejected.headers['x-ratelimit-limit']).toBeUndefined();
});

it('limits the GIF search more tightly, in its own words', async () => {
  const app = express();
  app.use(gifLimiter);
  app.get('/gifs', (_req, res) => res.json({ ok: true }));

  expect((await request(app).get('/gifs')).status).toBe(200);
  const rejected = await request(app).get('/gifs');

  expect(rejected.status).toBe(429);
  expect(rejected.body).toEqual(expect.objectContaining({ detail: 'Too many GIF searches' }));
});
