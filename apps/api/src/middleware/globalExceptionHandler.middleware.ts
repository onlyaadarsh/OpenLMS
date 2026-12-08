import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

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

    response.status(status).json({
      statusCode: status,
      message,
      ...(error ? { error } : {}),
    });
  }
}
