import http from 'http';
import type { AddressInfo } from 'net';
import express from 'express';
import request from 'supertest';

// Transport boundary only. Managed PWDRZ-104 scenarios separately certify
// real STOMP authentication/delivery; this outage regression alone does not.
it('terminates an HTTP/SockJS request with 502 when the upstream is unavailable', async () => {
  const server = http.createServer();
  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

  const previousBackend = process.env.BACKEND_URL;
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    process.env.BACKEND_URL = `http://127.0.0.1:${String(port)}`;
    jest.resetModules();
    const { wsProxyMiddleware } = await import('../wsProxy');
    const app = express();
    app.use(wsProxyMiddleware);

    const response = await request(app).get('/ws/info').timeout(3000);

    expect(response.status).toBe(502);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body).toMatchObject({ status: 502, detail: 'Backend unavailable' });
    expect(consoleError).toHaveBeenCalled();

    expect((await request(app).get('/ws')).status).toBe(502);
    expect((await request(app).get('/ws-other')).status).toBe(404);
  } finally {
    if (previousBackend === undefined) {
      delete process.env.BACKEND_URL;
    } else {
      process.env.BACKEND_URL = previousBackend;
    }
    consoleError.mockRestore();
  }
});
