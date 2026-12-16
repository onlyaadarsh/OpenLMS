import { OrderSchema } from '../schemas/order.schema';
import { PaymentRepository } from './payment.repository';

describe('PaymentRepository & OrderSchema indexes', () => {
  it('defines idempotency index using partialFilterExpression instead of compound sparse', () => {
    const indexes = OrderSchema.indexes();
    const idempotencyEntry = indexes.find(
      ([fields]) =>
        fields.tenant_id === 1 &&
        fields.provider === 1 &&
        fields.idempotency_key === 1,
    );

    expect(idempotencyEntry).toBeDefined();
    const options = idempotencyEntry![1] as Record<string, unknown>;
    expect(options.unique).toBe(true);
    expect(options.sparse).toBeUndefined();
    expect(options.partialFilterExpression).toEqual({
      idempotency_key: { $type: 'string' },
    });
  });

  it('drops legacy sparse idempotency index and syncs indexes on module init', async () => {
    const dropIndex = jest.fn(async () => undefined);
    const syncIndexes = jest.fn(async () => []);
    const indexes = jest.fn(async () => [
      {
        name: 'tenant_id_1_provider_1_idempotency_key_1',
        key: { tenant_id: 1, provider: 1, idempotency_key: 1 },
        unique: true,
        sparse: true,
      },
    ]);

    const repo = new PaymentRepository(
      {} as any,
      { collection: { indexes, dropIndex }, syncIndexes } as any,
      {} as any,
    );

    await repo.onModuleInit();

    expect(dropIndex).toHaveBeenCalledWith(
      'tenant_id_1_provider_1_idempotency_key_1',
    );
    expect(syncIndexes).toHaveBeenCalledTimes(1);
  });

  it('skips drop/sync when partial idempotency index is already present', async () => {
    const dropIndex = jest.fn(async () => undefined);
    const syncIndexes = jest.fn(async () => []);
    const indexes = jest.fn(async () => [
      {
        name: 'tenant_id_1_provider_1_idempotency_key_1',
        key: { tenant_id: 1, provider: 1, idempotency_key: 1 },
        unique: true,
        partialFilterExpression: { idempotency_key: { $type: 'string' } },
      },
    ]);

    const repo = new PaymentRepository(
      {} as any,
      { collection: { indexes, dropIndex }, syncIndexes } as any,
      {} as any,
    );

    await repo.onModuleInit();

    expect(dropIndex).not.toHaveBeenCalled();
    expect(syncIndexes).not.toHaveBeenCalled();
  });
});
