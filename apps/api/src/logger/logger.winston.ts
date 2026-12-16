import * as path from 'path';
import * as Winston from 'winston';

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|credential|webhook[-_]?secret|client[-_]?secret|private[-_]?key|access[-_]?key/i;

const LEVEL_COLORS: Record<string, string> = {
  error: '\x1b[31m',
  warn: '\x1b[33m',
  info: '\x1b[32m',
  debug: '\x1b[36m',
  verbose: '\x1b[35m',
};
const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[36m';

export function redactSensitiveData(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }
  if (depth >= 4) {
    return '[Truncated]';
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveData(val, depth + 1, seen);
    }
  }
  return out;
}

export function sanitizeUrlForLog(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return rawUrl;

  const pathname = rawUrl.slice(0, qIndex);
  const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
  let mutated = false;

  for (const key of Array.from(new Set(params.keys()))) {
    if (/^(sig|signature|token|password|api_?key|secret|code)$/i.test(key)) {
      params.set(key, 'REDACTED');
      mutated = true;
    }
  }

  return mutated ? `${pathname}?${params.toString()}` : rawUrl;
}

export interface LoggerConfigOptions {
  nodeEnv?: string;
  isTest?: boolean;
  logLevel?: string;
  logFormat?: string;
  logToFile?: boolean;
  logDir?: string;
  serviceName?: string;
}

export function resolveLoggerOptions(
  overrides: LoggerConfigOptions = {},
): Required<LoggerConfigOptions> {
  const nodeEnv = overrides.nodeEnv || process.env.NODE_ENV || 'development';
  const isTest =
    overrides.isTest ??
    (nodeEnv === 'test' || Boolean(process.env.JEST_WORKER_ID));
  const isProd = nodeEnv === 'production';

  const logLevel =
    overrides.logLevel ||
    process.env.LOG_LEVEL ||
    (isTest ? 'warn' : isProd ? 'info' : 'debug');

  const logFormat =
    overrides.logFormat ||
    process.env.LOG_FORMAT ||
    (isProd ? 'json' : 'pretty');

  const logToFile =
    overrides.logToFile ?? process.env.LOG_TO_FILE === 'true';

  const logDir = overrides.logDir || process.env.LOG_DIR || 'log';
  const serviceName =
    overrides.serviceName || process.env.LOG_APP_NAME || 'openlms-api';

  return {
    nodeEnv,
    isTest,
    logLevel,
    logFormat,
    logToFile,
    logDir,
    serviceName,
  };
}

const redactFormat = Winston.format((info) => {
  for (const key of Object.keys(info)) {
    if (
      key === 'level' ||
      key === 'message' ||
      key === 'timestamp' ||
      key === 'context' ||
      key === 'service' ||
      key === 'env'
    ) {
      continue;
    }
    info[key] = redactSensitiveData(info[key]);
  }
  return info;
});

function buildPrettyConsoleFormat() {
  return Winston.format.combine(
    Winston.format.timestamp({ format: 'HH:mm:ss.SSS' }),
    Winston.format.errors({ stack: true }),
    Winston.format.splat(),
    redactFormat(),
    Winston.format.printf((info) => {
      const level = String(info.level || 'info').toLowerCase();
      const color = LEVEL_COLORS[level] || '';
      const levelTag = `${color}${level.toUpperCase().padEnd(5)}${RESET}`;
      const ts = `${DIM}${info.timestamp}${RESET}`;
      const ctx = info.context ? ` ${CYAN}[${info.context}]${RESET}` : '';
      const msg =
        typeof info.message === 'string'
          ? info.message
          : JSON.stringify(info.message);
      const stackLine =
        level === 'error' && typeof info.stack === 'string'
          ? `\n${DIM}${info.stack}${RESET}`
          : '';
      return `${ts} ${levelTag}${ctx} ${msg}${stackLine}`;
    }),
  );
}

function buildJsonFormat() {
  return Winston.format.combine(
    Winston.format.timestamp(),
    Winston.format.errors({ stack: true }),
    Winston.format.splat(),
    redactFormat(),
    Winston.format.json(),
  );
}

export function createAppLogger(overrides: LoggerConfigOptions = {}) {
  const opts = resolveLoggerOptions(overrides);
  const jsonFormat = buildJsonFormat();

  const transports: Winston.transport[] = [
    new Winston.transports.Console({
      stderrLevels: ['error'],
      format: opts.logFormat === 'json' ? jsonFormat : buildPrettyConsoleFormat(),
    }),
  ];

  if (opts.logToFile && !opts.isTest) {
    transports.push(
      new Winston.transports.File({
        filename: path.join(opts.logDir, 'error.log'),
        level: 'error',
        format: jsonFormat,
        maxsize: 10 * 1024 * 1024,
        maxFiles: 5,
        tailable: true,
      }),
      new Winston.transports.File({
        filename: path.join(opts.logDir, 'combined.log'),
        level: opts.logLevel,
        format: jsonFormat,
        maxsize: 10 * 1024 * 1024,
        maxFiles: 5,
        tailable: true,
      }),
    );
  }

  return Winston.createLogger({
    level: opts.logLevel,
    defaultMeta: {
      service: opts.serviceName,
      env: opts.nodeEnv,
    },
    transports,
  });
}

export const logger = createAppLogger();
