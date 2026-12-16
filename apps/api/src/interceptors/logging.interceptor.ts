import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import type { Request, Response } from 'express';
import type { Logger } from 'winston';
import { sanitizeUrlForLog } from 'src/logger/logger.winston';

const QUIET_SUCCESS_PATHS = ['/api/v1/storage/local/file', '/api/v1/test', '/health'];

function isQuietSuccessPath(urlPath: string): boolean {
  return QUIET_SUCCESS_PATHS.some((prefix) => urlPath.startsWith(prefix));
}

@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  constructor(private readonly logger: Logger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const startedAt = Date.now();
    const http = context.switchToHttp();
    const request = http.getRequest<Request & Record<string, any>>();
    const response = http.getResponse<Response>();

    const method = request?.method || 'UNKNOWN';
    const safeUrl = sanitizeUrlForLog(
      request?.originalUrl || request?.url || '/',
    );
    const requestId = String(request?.requestId || 'no-req-id');

    const buildMeta = (statusCode: number, durationMs: number) => {
      const user = request?.user as
        | { userId?: string; tenantId?: string }
        | undefined;
      return {
        context: 'HTTP',
        requestId,
        method,
        path: safeUrl,
        statusCode,
        durationMs,
        ...(user?.tenantId ? { tenantId: user.tenantId } : {}),
        ...(user?.userId ? { userId: user.userId } : {}),
      };
    };

    return next.handle().pipe(
      tap(() => {
        const durationMs = Date.now() - startedAt;
        const statusCode = response?.statusCode || 200;
        const meta = buildMeta(statusCode, durationMs);
        const line = `${method} ${safeUrl} ${statusCode} ${durationMs}ms req=${requestId}`;

        if (isQuietSuccessPath(safeUrl) && statusCode < 400) {
          this.logger.debug(line, meta);
        } else {
          this.logger.info(line, meta);
        }
      }),
      catchError((error: unknown) => {
        const durationMs = Date.now() - startedAt;
        const statusCode =
          error instanceof HttpException ? error.getStatus() : 500;
        const message =
          error instanceof Error ? error.message : 'Unhandled exception';
        if (request) {
          request.__errorLogged = true;
        }

        const meta = {
          ...buildMeta(statusCode, durationMs),
          errorMessage: message,
          ...(statusCode >= 500 && error instanceof Error
            ? { stack: error.stack }
            : {}),
        };
        const line = `${method} ${safeUrl} ${statusCode} ${durationMs}ms req=${requestId} - ${message}`;

        if (statusCode >= 500) {
          this.logger.error(line, meta);
        } else {
          this.logger.warn(line, meta);
        }

        throw error;
      }),
    );
  }
}
