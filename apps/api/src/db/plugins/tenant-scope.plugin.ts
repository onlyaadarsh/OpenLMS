import { Query, Schema, Types } from 'mongoose';
import { RequestContext } from '../../modules/common/context/requestContext';

export interface TenantScopePluginOptions {
  required?: boolean;
}

const SCOPED_QUERY_HOOKS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'countDocuments',
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany',
] as const;

export function applyTenantScopeToQuery(query: Query<any, any>): void {
  const queryOpts = query.getOptions() as Record<string, any>;
  if (queryOpts?.bypassTenantCheck) {
    return;
  }

  const filter = query.getFilter();
  if (filter?.tenant_id) {
    return;
  }

  const tenantId = RequestContext.currentTenantId();
  if (!tenantId) {
    throw new Error(
      `Tenant-scoped query "${(query as any).op || 'unknown'}" executed without active tenant_id in RequestContext`,
    );
  }

  query.where({ tenant_id: new Types.ObjectId(tenantId) });
}

export function applyTenantScopeToDocument(doc: {
  get: (path: string) => unknown;
  set: (path: string, val: unknown) => void;
}): void {
  if (!doc.get('tenant_id')) {
    const tenantId = RequestContext.currentTenantId();
    if (tenantId) {
      doc.set('tenant_id', new Types.ObjectId(tenantId));
    }
  }
}

/**
 * Mongoose plugin enforcing logical tenant isolation on tenant-owned collections.
 * Injects `{ tenant_id }` into filters automatically from RequestContext and throws
 * if a scoped operation executes without a tenant context unless `{ bypassTenantCheck: true }`
 * is explicitly provided in Mongoose query options.
 */
export function tenantScopePlugin(
  schema: Schema,
  options: TenantScopePluginOptions = { required: true },
) {
  if (!schema.path('tenant_id')) {
    schema.add({
      tenant_id: {
        type: Types.ObjectId,
        ref: 'Tenant',
        required: options.required ?? true,
        index: true,
      },
    });
  }

  for (const hook of SCOPED_QUERY_HOOKS) {
    schema.pre(hook, function (this: Query<any, any>) {
      applyTenantScopeToQuery(this);
    });
  }

  schema.pre('validate', function () {
    applyTenantScopeToDocument(this);
  });
}
