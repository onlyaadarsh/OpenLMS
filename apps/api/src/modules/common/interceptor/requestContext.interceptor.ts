import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RequestContext } from '../context/requestContext';

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  constructor(private readonly contextService: RequestContext) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();

    // After auth guard runs, user may be attached here
    const store = this.contextService.getAll();
    if (store && request.user) {
      store.user = request.user;
    }

    return next.handle().pipe(
      tap(() => {
        // you can also enrich logs here
      }),
    );
  }
}
