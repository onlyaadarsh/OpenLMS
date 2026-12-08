import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedActor } from '@openlms/types';

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedActor | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
