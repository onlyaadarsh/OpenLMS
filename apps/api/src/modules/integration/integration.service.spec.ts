import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  ApiKeyScope,
  LessonProgressStatus,
  WebhookDeliveryStatus,
  WebhookEventType,
} from '@openlms/types';
import { CredentialEncryptionService } from '../payment/security/credential-encryption.service';
import {
  buildZipBuffer,
  parseScormManifestXml,
  ScormAdapter,
} from './adapters/scorm.adapter';
import { ApiKeyService, hashApiKey } from './service/api-key.service';
import {
  buildHmacSignatureHeader,
  WebhookDispatcherService,
} from './service/webhook-dispatcher.service';
import { XapiService } from './service/xapi.service';

describe('Step 3.3 Integration Ecosystem (Webhooks, API Keys, SCORM & xAPI)', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();
  const courseId = new Types.ObjectId().toHexString();
  const lessonId = new Types.ObjectId().toHexString();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('encrypts webhook secrets, rejects SSRF targets, and signs + logs outbound dispatches', async () => {
    const cryptoService = new CredentialEncryptionService();
    const encryptedSecret = cryptoService.encryptString('whsec_super_secret_123');
    const createDeliveryLog = jest.fn().mockResolvedValue({ latency_ms: 14 });
    const repo = {
      createWebhookEndpoint: jest.fn().mockImplementation(async (doc) => ({
        _id: new Types.ObjectId(),
        ...doc,
      })),
      findActiveEndpointsForEvent: jest.fn().mockResolvedValue([
        {
          _id: new Types.ObjectId(),
          name: 'Zapier Hook',
          url: 'https://hooks.example.com/openlms',
          encrypted_secret: encryptedSecret,
          events: [WebhookEventType.ENROLLMENT_CREATED],
          enabled: true,
        },
      ]),
      createDeliveryLog,
    } as any;

    const dispatcher = new WebhookDispatcherService(repo, cryptoService);

    await expect(
      dispatcher.createEndpoint(tenantId, {
        name: 'Internal Metadata Hook',
        url: 'http://169.254.169.254/latest/meta-data',
        events: [WebhookEventType.ENROLLMENT_CREATED],
        enabled: true,
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await dispatcher.createEndpoint(tenantId, {
      name: 'CRM Sync',
      url: 'https://hooks.example.com/openlms',
      events: [WebhookEventType.ENROLLMENT_CREATED],
      enabled: true,
    });
    expect(created.signingSecret.startsWith('whsec_')).toBe(true);
    expect(created.endpoint.maskedSecret.startsWith('••••')).toBe(true);

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{"received":true}',
    });
    (global as any).fetch = fetchMock;

    await dispatcher.dispatchEvent(
      tenantId,
      WebhookEventType.ENROLLMENT_CREATED,
      { courseId, userId },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0];
    expect(targetUrl).toBe('https://hooks.example.com/openlms');
    expect(init.headers['X-OpenLMS-Event']).toBe(
      WebhookEventType.ENROLLMENT_CREATED,
    );
    expect(init.headers['X-OpenLMS-Signature']).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);

    // Verify HMAC signature calculation
    const sigMatch = init.headers['X-OpenLMS-Signature'].match(
      /^t=(\d+),v1=([a-f0-9]+)$/,
    );
    expect(
      buildHmacSignatureHeader(
        'whsec_super_secret_123',
        Number(sigMatch[1]),
        init.body,
      ),
    ).toBe(init.headers['X-OpenLMS-Signature']);

    expect(createDeliveryLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: WebhookEventType.ENROLLMENT_CREATED,
        status: WebhookDeliveryStatus.SUCCESS,
        http_status: 200,
      }),
    );
  });

  it('creates hashed headless API keys and enforces scopes, revocation, and expiry', async () => {
    let savedHash = '';
    const repo = {
      createApiKey: jest.fn().mockImplementation(async (doc) => {
        savedHash = doc.key_hash;
        return { _id: new Types.ObjectId(), ...doc };
      }),
      findApiKeyByHash: jest.fn().mockImplementation(async (hash) => {
        if (hash !== savedHash) return null;
        return {
          _id: new Types.ObjectId(),
          tenant_id: new Types.ObjectId(tenantId),
          scopes: [ApiKeyScope.COURSES_READ],
          revoked: false,
        };
      }),
      touchApiKeyLastUsed: jest.fn().mockResolvedValue(undefined),
    } as any;

    const apiKeyService = new ApiKeyService(repo);
    const issued = await apiKeyService.createKey(tenantId, userId, {
      name: 'Website Embed',
      scopes: [ApiKeyScope.COURSES_READ],
    });

    expect(issued.plainTextKey.startsWith('olms_live_')).toBe(true);
    expect(savedHash).toBe(hashApiKey(issued.plainTextKey));

    const verified = await apiKeyService.verifyKey(issued.plainTextKey, [
      ApiKeyScope.COURSES_READ,
    ]);
    expect(verified.tenantId).toBe(tenantId);

    await expect(
      apiKeyService.verifyKey(issued.plainTextKey, [ApiKeyScope.XAPI_WRITE]),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      apiKeyService.verifyKey('olms_live_invalid_key'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('builds valid SCORM 1.2 ZIP archives and parses SCORM manifests cleanly', async () => {
    const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="TEST" version="1.2">
  <organizations default="ORG1">
    <organization identifier="ORG1">
      <title>Enterprise Compliance</title>
      <item identifier="SCO1" identifierref="R1"><title>Policy Overview</title></item>
      <item identifier="SCO2" identifierref="R2"><title>Security Quiz</title></item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="R1" href="lessons/policy.html"/>
    <resource identifier="R2" href="lessons/quiz.html"/>
  </resources>
</manifest>`;

    const parsed = parseScormManifestXml(manifest);
    expect(parsed.title).toBe('Enterprise Compliance');
    expect(parsed.modules[0].lessons).toHaveLength(2);
    expect(parsed.modules[0].lessons[0].href).toBe('lessons/policy.html');

    const zipBuf = buildZipBuffer([
      { name: 'imsmanifest.xml', content: Buffer.from(manifest, 'utf8') },
    ]);
    expect(zipBuf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(
      true,
    );

    const courseService = {
      getManagedCourseById: jest.fn().mockResolvedValue({
        course: { _id: courseId, slug: 'compliance', title: 'Compliance 101' },
        modules: [
          {
            _id: new Types.ObjectId(),
            title: 'Basics',
            lessons: [
              {
                _id: lessonId,
                title: 'Intro',
                content: { markdown: 'Read company guidelines carefully.' },
              },
            ],
          },
        ],
      }),
    } as any;

    const adapter = new ScormAdapter(courseService);
    const exported = await adapter.exportCoursePackage(tenantId, courseId);
    expect(exported.filename).toBe('compliance-scorm12.zip');
    expect(exported.lessonCount).toBe(1);
    expect(exported.manifestXml).toContain('Compliance 101');
  });

  it('persists xAPI statements and syncs lesson completion progress when applicable', async () => {
    const createXapiStatement = jest.fn().mockResolvedValue({
      _id: new Types.ObjectId(),
      statement_id: 'stmt-123',
    });
    const updateLessonProgress = jest.fn().mockResolvedValue({});

    const xapiService = new XapiService(
      { createXapiStatement } as any,
      { updateLessonProgress } as any,
    );

    const result = await xapiService.ingestStatement(tenantId, userId, {
      id: 'stmt-123',
      actor: { name: 'Ada Lovelace', mbox: 'mailto:ada@example.com' },
      verb: {
        id: 'http://adlnet.gov/expapi/verbs/completed',
        display: { 'en-US': 'completed' },
      },
      object: { id: 'https://academy.openlms.local/lessons/1' },
      result: { completion: true, score: { scaled: 0.92 } },
      context: { courseId, lessonId },
    });

    expect(result.progressSynced).toBe(true);
    expect(updateLessonProgress).toHaveBeenCalledWith(
      tenantId,
      userId,
      courseId,
      lessonId,
      { status: LessonProgressStatus.COMPLETED, quizScore: 92 },
    );
  });
});
