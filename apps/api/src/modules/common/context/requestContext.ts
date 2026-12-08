import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { AuthenticatedActor } from '@openlms/types';

export interface RequestContextData {
  requestId: string;
  tenantId?: string;
  tenantSlug?: string;
  host?: string;
  actor?: AuthenticatedActor | null;
  user?: any;
  ip?: string;
  path?: string;
  method?: string;
  [key: string]: any;
}

@Injectable()
export class RequestContext {
  private static readonly sharedStorage =
    new AsyncLocalStorage<RequestContextData>();

  static current(): RequestContextData | undefined {
    return RequestContext.sharedStorage.getStore();
  }

  static currentTenantId(): string | undefined {
    return RequestContext.sharedStorage.getStore()?.tenantId;
  }

  run(context: RequestContextData, callback: () => void) {
    RequestContext.sharedStorage.run(context, callback);
  }

  get<T extends keyof RequestContextData>(
    key: T,
  ): RequestContextData[T] | undefined {
    return RequestContext.sharedStorage.getStore()?.[key];
  }

  set<T extends keyof RequestContextData>(
    key: T,
    value: RequestContextData[T],
  ) {
    const store = RequestContext.sharedStorage.getStore();
    if (store) store[key] = value;
  }

  getAll(): RequestContextData | undefined {
    return RequestContext.sharedStorage.getStore();
  }
}
