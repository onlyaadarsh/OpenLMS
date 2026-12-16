import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { logger, sanitizeUrlForLog } from 'src/logger/logger.winston';

function resolveHttpErrorPayload(response: string | object): {
  message: string;
  error?: string;
} {
  if (typeof response === 'string') {
    return { message: response };
  }

  const record = response as Record<string, unknown>;
  const rawMessage = record.message;

  let message = 'Request failed';
  if (typeof rawMessage === 'string' && rawMessage.trim()) {
    message = rawMessage;
  } else if (Array.isArray(rawMessage) && rawMessage.length > 0) {
    message = rawMessage.map((item) => String(item)).join(', ');
  } else if (typeof record.error === 'string' && record.error.trim()) {
    message = record.error;
  }

  return {
    message,
    error: typeof record.error === 'string' ? record.error : undefined,
  };
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request =
      typeof ctx.getRequest === 'function'
        ? ctx.getRequest<Request & Record<string, any>>()
        : undefined;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resolved = resolveHttpErrorPayload(exception.getResponse());
      message = resolved.message;
      error = resolved.error;
    } else if (exception instanceof Error && process.env.NODE_ENV !== 'production') {
      message = exception.message || 'Internal server error';
    }

    if (request && !request.__errorLogged) {
      const safeUrl = sanitizeUrlForLog(
        request.originalUrl || request.url || '/',
      );
      const requestId = String(request.requestId || 'no-req-id');
      const meta = {
        context: 'HTTP',
        requestId,
        method: request.method || 'UNKNOWN',
        path: safeUrl,
        statusCode: status,
        ...(status >= 500 && exception instanceof Error
          ? { stack: exception.stack }
          : {}),
      };
      const logLine = `${meta.method} ${safeUrl} ${status} req=${requestId} - ${message}`;
      if (status >= 500) {
        logger.error(logLine, meta);
      } else {
        logger.warn(logLine, meta);
      }
    }

    response.status(status).json({
      statusCode: status,
      message,
      ...(error ? { error } : {}),
    });
  }
}
