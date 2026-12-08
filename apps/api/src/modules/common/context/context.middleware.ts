import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { RequestContext } from './requestContext';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly contextService: RequestContext) {}

  use(req: Request, _res: Response, next: NextFunction) {
    const context = {
      requestId: (req.headers['x-request-id'] as string) || randomUUID(),
      ip: req.ip,
      path: req.path,
      method: req.method,
      host:
        (req.headers['x-tenant-host'] as string) ||
        (req.headers['x-forwarded-host'] as string) ||
        req.headers.host,
      user: (req as any).user ?? null,
      actor: null,
    };

    this.contextService.run(context, next);
  }
}
