import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { RequestContext } from './requestContext';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly contextService: RequestContext) {}

  use(req: Request, res: Response, next: NextFunction) {
    const context = {
      requestId: randomUUID(),
      ip: req.ip,
      path: req.path,
      method: req.method,
      user: (req as any).user ?? null, // attached later by auth guards/interceptors
    };

    this.contextService.run(context, next);
  }
}
