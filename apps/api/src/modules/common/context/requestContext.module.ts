import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { RequestContext } from './requestContext';
import { RequestContextMiddleware } from './context.middleware';

@Global()
@Module({
  providers: [RequestContext],
  exports: [RequestContext],
})
export class RequestContextModule implements NestModule {
  constructor(private readonly contextService: RequestContext) {}

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
