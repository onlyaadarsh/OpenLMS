import {
  createAppLogger,
  redactSensitiveData,
  resolveLoggerOptions,
  sanitizeUrlForLog,
} from './logger.winston';

describe('Winston Logger Production Configuration', () => {
  it('resolves production vs development defaults cleanly', () => {
    const prod = resolveLoggerOptions({ nodeEnv: 'production', isTest: false });
    expect(prod.logLevel).toBe('info');
    expect(prod.logFormat).toBe('json');
    expect(prod.logToFile).toBe(false);
    expect(prod.serviceName).toBe('openlms-api');

    const dev = resolveLoggerOptions({ nodeEnv: 'development', isTest: false });
    expect(dev.logLevel).toBe('debug');
    expect(dev.logFormat).toBe('pretty');

    const custom = resolveLoggerOptions({
      nodeEnv: 'production',
      isTest: false,
      logLevel: 'warn',
      logToFile: true,
    });
    expect(custom.logLevel).toBe('warn');
    expect(custom.logToFile).toBe(true);
  });

  it('always attaches Console transport in production and omits file transports unless enabled', () => {
    const prodConsoleOnly = createAppLogger({
      nodeEnv: 'production',
      isTest: false,
      logToFile: false,
    });
    expect(prodConsoleOnly.transports).toHaveLength(1);
    expect(prodConsoleOnly.level).toBe('info');

    const prodWithFiles = createAppLogger({
      nodeEnv: 'production',
      isTest: false,
      logToFile: true,
    });
    expect(prodWithFiles.transports).toHaveLength(3);
  });

  it('recursively redacts nested secrets and signed query parameters', () => {
    const redacted = redactSensitiveData({
      email: 'user@example.com',
      password: 'plain-password',
      nested: {
        apiKey: 'sk-1234',
        webhookSecret: 'whsec_123',
        safeField: 'visible',
      },
    }) as Record<string, any>;

    expect(redacted.email).toBe('user@example.com');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.nested.apiKey).toBe('[REDACTED]');
    expect(redacted.nested.webhookSecret).toBe('[REDACTED]');
    expect(redacted.nested.safeField).toBe('visible');

    const safeUrl = sanitizeUrlForLog(
      '/api/v1/storage/local/file?key=video.m3u8&expires=1234&sig=supersecret',
    );
    expect(safeUrl).toContain('key=video.m3u8');
    expect(safeUrl).toContain('sig=REDACTED');
    expect(safeUrl).not.toContain('supersecret');
  });
});
