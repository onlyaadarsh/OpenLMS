import { Schema, model, Types } from 'mongoose';
import { RequestContext } from '../../modules/common/context/requestContext';
import {
  applyTenantScopeToDocument,
  applyTenantScopeToQuery,
  tenantScopePlugin,
} from './tenant-scope.plugin';

describe('tenantScopePlugin', () => {
  const testSchema = new Schema({ title: String });
  testSchema.plugin(tenantScopePlugin);
  const TestModel = model('TenantScopeTestModel', testSchema);
  const requestContext = new RequestContext();

  it('adds tenant_id path and injects RequestContext tenantId into queries', () => {
    expect(testSchema.path('tenant_id')).toBeDefined();

    const tenantId = new Types.ObjectId().toHexString();
    let capturedFilter: any;

    requestContext.run({ requestId: 'req-1', tenantId }, () => {
      const query = TestModel.find({ title: 'Course' });
      applyTenantScopeToQuery(query);
      capturedFilter = query.getFilter();
    });

    expect(String(capturedFilter.tenant_id)).toBe(tenantId);
  });

  it('hydrates tenant_id on documents from RequestContext during validation', () => {
    const tenantId = new Types.ObjectId().toHexString();

    requestContext.run({ requestId: 'req-2', tenantId }, () => {
      const doc = new TestModel({ title: 'Tenant Doc' });
      applyTenantScopeToDocument(doc);
      expect(String(doc.get('tenant_id'))).toBe(tenantId);
    });
  });

  it('throws when a scoped query runs without tenantId unless bypassTenantCheck is set', () => {
    const queryWithoutBypass = TestModel.find({ title: 'NoTenant' });
    expect(() => applyTenantScopeToQuery(queryWithoutBypass)).toThrow(
      /without active tenant_id/,
    );

    const queryWithBypass = TestModel.find({ title: 'Global' }).setOptions({
      bypassTenantCheck: true,
    });
    expect(() => applyTenantScopeToQuery(queryWithBypass)).not.toThrow();
  });
});
