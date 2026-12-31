import pino from 'pino';
import { env, isProd, isTest } from './env';

export const redactPaths = [
  'req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]',
  'password', 'token', 'secret', '*.password', '*.token', '*.secret', '*.passwordHash', '*.newPassword', '*.currentPassword',
];
export const logger = pino({
  level: isTest ? 'silent' : isProd ? 'info' : 'debug',
  redact: { paths: redactPaths, censor: '[redacted]' },
  base: { env: env.NODE_ENV },
  ...(isProd || isTest ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname,env' } } }),
});
