import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';
import { config } from '../config';
import { sendError } from './errorHandler';

export const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req: Request, res: Response) => {
    sendError(res, req, 429, 'Too many requests, please try again later.');
  },
});

export const loginLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.loginMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    sendError(res, req, 429, 'Too many login attempts');
  },
});

/** The GIF search spends the provider's quota: a tighter limit than the rest of the API. */
export const gifLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.gifs.searchMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    sendError(res, req, 429, 'Too many GIF searches');
  },
});

export const csrfLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.csrfMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    sendError(res, req, 429, 'Too many session bootstrap requests');
  },
});
