import pino, { type DestinationStream } from 'pino';

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const PINO_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  '*.authorization',
  '*.cookie',
  '*.apikey',
  '*.apiKey',
  '*.api_key',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.password',
  '*.secret',
  '*.geminiApiKey',
  '*.serviceRoleKey',
];

export function createLogger(destination?: DestinationStream) {
  const options: pino.LoggerOptions = {
    level: nodeEnv === 'test' ? (destination ? 'info' : 'silent') : nodeEnv === 'production' ? 'info' : 'debug',
    redact: {
      paths: PINO_REDACT_PATHS,
      censor: '[REDACTED]',
    },
    transport:
      !destination && nodeEnv === 'development'
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
            },
          }
        : undefined,
  };

  return destination ? pino(options, destination) : pino(options);
}

export const logger = createLogger();
