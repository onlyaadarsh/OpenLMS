import { ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { HttpLoggingInterceptor } from './logging.interceptor';

function createMockContext(params: {
  method: string;
  url: string;
  statusCode?: number;
  requestId?: string;
  user?: { userId: string; tenantId: string };
}) {
  const req: Record<string, any> = {
    method: params.method,
    originalUrl: params.url,
    requestId: params.requestId || 'req-1',
    user: params.user,
  };
  const res = { statusCode: params.statusCode ?? 200 };
  return {
    req,
    context: {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as any,
  };
}

describe('HttpLoggingInterceptor', () => {
  it('logs a single structured info entry on successful requests', async () => {
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    const interceptor = new HttpLoggingInterceptor(logger);
    const { context } = createMockContext({
      method: 'GET',
      url: '/api/v1/courses/mba',
      statusCode: 200,
      user: { userId: 'u1', tenantId: 't1' },
    });

    await lastValueFrom(
      interceptor.intercept(context, { handle: () => of({ ok: true }) }),
    );

    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0][0]).toContain('GET /api/v1/courses/mba 200');
    expect(logger.info.mock.calls[0][1]).toMatchObject({
      context: 'HTTP',
      requestId: 'req-1',
      statusCode: 200,
      tenantId: 't1',
      userId: 'u1',
    });
  });

  it('logs high-frequency media fetches at debug level and masks sig params', async () => {
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    const interceptor = new HttpLoggingInterceptor(logger);
    const { context } = createMockContext({
      method: 'GET',
      url: '/api/v1/storage/local/file?key=seg.m4s&sig=topsecret',
      statusCode: 200,
    });

    await lastValueFrom(
      interceptor.intercept(context, { handle: () => of('bytes') }),
    );

    expect(logger.info).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledTimes(1);
    expect(logger.debug.mock.calls[0][0]).toContain('sig=REDACTED');
    expect(logger.debug.mock.calls[0][0]).not.toContain('topsecret');
  });

  it('logs 4xx at warn without stack trace and 5xx at error with stack trace', async () => {
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    const interceptor = new HttpLoggingInterceptor(logger);
    const ctx403 = createMockContext({
      method: 'POST',
      url: '/api/v1/courses',
    });

    await expect(
      lastValueFrom(
        interceptor.intercept(ctx403.context, {
          handle: () =>
            throwError(() => new ForbiddenException('Missing permission')),
        }),
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][1].stack).toBeUndefined();
    expect(ctx403.req.__errorLogged).toBe(true);

    const ctx500 = createMockContext({
      method: 'POST',
      url: '/api/v1/payments/checkout',
    });

    await expect(
      lastValueFrom(
        interceptor.intercept(ctx500.context, {
          handle: () =>
            throwError(() => new InternalServerErrorException('DB crashed')),
        }),
      ),
    ).rejects.toThrow(InternalServerErrorException);

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0][1].stack).toBeDefined();
  });
});
