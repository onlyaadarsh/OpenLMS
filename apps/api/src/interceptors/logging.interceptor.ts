import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { Inject } from '@nestjs/common';
import { Logger } from 'winston';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { Request, Response } from 'express';

@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: Logger,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const now = Date.now();
    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const { method, originalUrl, body, query } = request;
    const requestId = request['requestId'] || 'no-req-id';

    this.logger.info(`➡️ [${requestId}] ${method} ${originalUrl}`, {
      requestId,
      method,
      url: originalUrl,
      body: this.sanitize(body),
      query,
    });

    return next.handle().pipe(
      tap((data) => {
        const duration = Date.now() - now;
        const { statusCode } = response;

        this.logger.info(`⬅️ [${requestId}] ${method} ${originalUrl}`, {
          requestId,
          method,
          url: originalUrl,
          statusCode,
          duration,
        });
        return data;
      }),

      catchError((error) => {
        const duration = Date.now() - now;
        this.logger.error(`❌ [${requestId}] ${method} ${originalUrl}`, {
          requestId,
          method,
          url: originalUrl,
          duration,
          error: {
            message: error.message,
            stack: error.stack,
          },
        });
        throw error;
      }),
    );
  }

  private sanitize(obj: any) {
    if (!obj || typeof obj !== 'object') return obj;
    const copy = { ...obj };
    ['password', 'token', 'authorization'].forEach((key) => {
      if (copy[key]) copy[key] = '****';
    });
    return copy;
  }
}
