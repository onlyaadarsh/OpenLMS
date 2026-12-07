import { Global, Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContextData {
  requestId: string;
  user?: any;
  ip?: string;
  path?: string;
  method?: string;
  [key: string]: any;
}

@Injectable()
export class RequestContext {
  private readonly storage = new AsyncLocalStorage<RequestContextData>();

  run(context: RequestContextData, callback: () => void) {
    this.storage.run(context, callback);
  }

  get<T extends keyof RequestContextData>(
    key: T,
  ): RequestContextData[T] | undefined {
    return this.storage.getStore()?.[key];
  }

  set<T extends keyof RequestContextData>(
    key: T,
    value: RequestContextData[T],
  ) {
    const store = this.storage.getStore();
    if (store) store[key] = value;
  }

  getAll(): RequestContextData | undefined {
    return this.storage.getStore();
  }
}
