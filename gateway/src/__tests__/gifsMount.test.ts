import request from 'supertest';
import type express from 'express';
import { app } from '../app';

jest.mock('../routes/proxy', () => ({
  proxyMiddleware: (
    _req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ): void => {
    next();
  },
}));

// PWDRZ-232: the GIF routes are answered by the gateway, before the proxy, and only the search
// spends the GIF quota: asking whether the picker is on (every editor does) is free of it.
test('the config answer is not counted against the search limit, the search is', async () => {
  for (let index = 0; index < 35; index++) {
    expect((await request(app).get('/api/gifs/config')).status).toBe(200);
  }
  // No key is configured in the tests: the search is a 404, and still counted.
  for (let index = 0; index < 30; index++) {
    expect((await request(app).get('/api/gifs/search?q=a')).status).toBe(404);
  }
  const limited = await request(app).get('/api/gifs/search?q=a');
  expect(limited.status).toBe(429);
  expect(limited.body).toEqual(expect.objectContaining({ detail: 'Too many GIF searches' }));
});
