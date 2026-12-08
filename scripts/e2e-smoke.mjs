import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';

const API_URL = process.env.SMOKE_API_URL || 'http://localhost:4010';
const WEB_URL = process.env.SMOKE_WEB_URL || 'http://localhost:3010';

const receivedWebhooks = [];

function startWebhookReceiver() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        receivedWebhooks.push({
          event: req.headers['x-openlms-event'],
          deliveryId: req.headers['x-openlms-delivery-id'],
          signature: req.headers['x-openlms-signature'],
          body,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function apiJson(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json, res };
}

function verifySignature(secret, header, rawBody) {
  const match = String(header || '').match(/^t=(\d+),v1=([a-f0-9]+)$/);
  assert.ok(match, `Invalid signature header: ${header}`);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${match[1]}.${rawBody}`)
    .digest('hex');
  assert.equal(match[2], expected, 'Webhook HMAC signature mismatch');
}

async function main() {
  const { server: hookServer, port: hookPort } = await startWebhookReceiver();
  const suffix = Date.now().toString(36);
  const tenantSlug = `smoke-${suffix}`;
  const adminEmail = `founder-${suffix}@example.com`;
  const learnerEmail = `learner-${suffix}@example.com`;
  const password = 'Password123!';

  try {
    console.log(`1. Registering founder & onboarding tenant "${tenantSlug}"...`);
    const regFounder = await apiJson('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: adminEmail,
        password,
      }),
    });
    assert.equal(regFounder.status, 201, `Register founder failed: ${JSON.stringify(regFounder.data)}`);
    let adminToken = regFounder.data.access_token;

    const createTenant = await apiJson('/api/v1/tenants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Smoke Academy ${suffix}`,
        slug: tenantSlug,
        accountType: 'organization',
      }),
    });
    assert.equal(createTenant.status, 201, `Create tenant failed: ${JSON.stringify(createTenant.data)}`);

    // Login within tenant context so JWT carries TENANT_OWNER roles & permissions
    const loginAdmin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'x-tenant-slug': tenantSlug },
      body: JSON.stringify({ email: adminEmail, password }),
    });
    assert.equal(loginAdmin.status, 201, `Tenant admin login failed: ${JSON.stringify(loginAdmin.data)}`);
    adminToken = loginAdmin.data.access_token;
    const tenantHeaders = {
      'x-tenant-slug': tenantSlug,
      Authorization: `Bearer ${adminToken}`,
    };

    console.log('2. Checking Theme public + draft + publish...');
    const pubTheme = await apiJson('/api/v1/themes/public', {
      headers: { 'x-tenant-slug': tenantSlug },
    });
    assert.equal(pubTheme.status, 200);
    assert.ok(pubTheme.data.variables && pubTheme.data.css);

    const draftTheme = await apiJson('/api/v1/themes/draft', {
      headers: tenantHeaders,
    });
    assert.equal(draftTheme.status, 200);

    const updatedTheme = {
      ...draftTheme.data.theme,
      branding: {
        ...draftTheme.data.theme.branding,
        tagline: 'Verified End-to-End Learning Academy',
      },
    };
    const saveTheme = await apiJson('/api/v1/themes/draft', {
      method: 'PUT',
      headers: tenantHeaders,
      body: JSON.stringify(updatedTheme),
    });
    assert.equal(saveTheme.status, 200);

    const publishTheme = await apiJson('/api/v1/themes/publish', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({ autoFixContrast: true }),
    });
    assert.equal(publishTheme.status, 201);

    console.log('3. Registering signed Outbound Webhook & sending test ping...');
    const whRes = await apiJson('/api/v1/integrations/webhooks', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        name: 'Local Smoke Hook',
        url: `http://localhost:${hookPort}/hook`,
        events: [
          'enrollment.created',
          'course.completed',
          'certificate.issued',
        ],
        enabled: true,
      }),
    });
    assert.equal(whRes.status, 201, `Webhook create failed: ${JSON.stringify(whRes.data)}`);
    const webhookId = whRes.data.endpoint.id;
    const webhookSecret = whRes.data.signingSecret;

    const pingRes = await apiJson(`/api/v1/integrations/webhooks/${webhookId}/ping`, {
      method: 'POST',
      headers: tenantHeaders,
    });
    assert.equal(pingRes.status, 201);
    assert.equal(pingRes.data.status, 'success');
    const pingHook = receivedWebhooks.find((w) => w.event === 'webhook.test');
    assert.ok(pingHook, 'Webhook test ping not received by HTTP receiver');
    verifySignature(webhookSecret, pingHook.signature, pingHook.body);

    console.log('4. Creating & publishing course + verifying RAG auto-indexing...');
    const createCourse = await apiJson('/api/v1/courses', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        title: `Distributed Systems ${suffix}`,
        subtitle: 'Hands-on architectural foundations',
        description: 'Learn tenant isolation, event-driven webhooks, and RAG indexing.',
        category: 'Engineering',
        tags: ['architecture', 'rag'],
        level: 'intermediate',
        language: 'en',
        accessType: 'free',
        price: 0,
        currency: 'USD',
        completionRule: 'all_lessons',
        certificateEnabled: true,
      }),
    });
    assert.equal(createCourse.status, 201);
    const courseId = createCourse.data._id;
    const courseSlug = createCourse.data.slug;

    const createMod = await apiJson(`/api/v1/courses/${courseId}/modules`, {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        title: 'Module 1: Core Architecture',
        description: 'Architectural building blocks',
        isFreePreview: false,
      }),
    });
    assert.equal(createMod.status, 201);
    const moduleId = createMod.data._id;

    const createLesson = await apiJson(
      `/api/v1/courses/${courseId}/modules/${moduleId}/lessons`,
      {
        method: 'POST',
        headers: tenantHeaders,
        body: JSON.stringify({
          title: 'Multi-Tenant Query Scoping',
          durationSeconds: 300,
          isPreview: false,
          isMandatory: true,
          resources: [],
          content: {
            type: 'article',
            markdown:
              'All MongoDB models use tenantScopePlugin so queries always enforce tenant_id isolation.',
          },
        }),
      },
    );
    assert.equal(createLesson.status, 201);
    const lessonId = createLesson.data._id;

    const pubCourse = await apiJson(`/api/v1/courses/${courseId}/publish`, {
      method: 'POST',
      headers: tenantHeaders,
    });
    assert.equal(pubCourse.status, 201);

    const ragStatus = await apiJson(`/api/v1/ai/rag/status/${courseId}`, {
      headers: tenantHeaders,
    });
    assert.equal(ragStatus.status, 200);
    assert.ok(ragStatus.data.chunkCount >= 2, `Expected >=2 RAG chunks, got ${ragStatus.data.chunkCount}`);

    console.log('5. Verifying Payments config & Coupon creation...');
    const payCfg = await apiJson('/api/v1/payments/config', {
      method: 'PUT',
      headers: tenantHeaders,
      body: JSON.stringify({
        defaultCurrency: 'USD',
        checkoutSettings: {
          collectBillingAddress: false,
          collectTaxId: false,
          invoicePrefix: 'INV',
          taxRatePercent: 0,
        },
        gateways: [
          {
            provider: 'manual',
            displayLabel: 'Bank Transfer / Manual',
            enabled: true,
            mode: 'test',
            priority: 1,
            supportedCurrencies: ['USD'],
            credentialsTest: {
              instructions: 'Pay via bank transfer reference OPENLMS-TEST',
            },
          },
        ],
      }),
    });
    assert.equal(payCfg.status, 200, `Payment config failed: ${JSON.stringify(payCfg.data)}`);

    const couponRes = await apiJson('/api/v1/payments/coupons', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        code: `SMOKE20`,
        discountType: 'percent',
        discountValue: 20,
        active: true,
      }),
    });
    assert.equal(couponRes.status, 201, `Coupon create failed: ${JSON.stringify(couponRes.data)}`);

    console.log('6. Registering learner, checking 403 guards, enrolling & earning certificate...');
    const regLearner = await apiJson('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'x-tenant-slug': tenantSlug },
      body: JSON.stringify({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: learnerEmail,
        password,
      }),
    });
    assert.equal(regLearner.status, 201);
    const learnerToken = regLearner.data.access_token;
    const learnerHeaders = {
      'x-tenant-slug': tenantSlug,
      Authorization: `Bearer ${learnerToken}`,
    };

    const blockedLesson = await apiJson(
      `/api/v1/enrollments/courses/${courseId}/lessons/${lessonId}/access`,
      { headers: learnerHeaders },
    );
    assert.equal(blockedLesson.status, 403, 'Expected 403 for unenrolled lesson access');

    const blockedTutor = await apiJson('/api/v1/ai/tutor/ask', {
      method: 'POST',
      headers: learnerHeaders,
      body: JSON.stringify({
        courseId,
        lessonId,
        question: 'How does tenant isolation work?',
      }),
    });
    assert.equal(blockedTutor.status, 403, 'Expected 403 for unenrolled AI tutor ask');

    const enrollRes = await apiJson(`/api/v1/enrollments/courses/${courseId}`, {
      method: 'POST',
      headers: learnerHeaders,
    });
    assert.equal(enrollRes.status, 201);

    const progressRes = await apiJson(
      `/api/v1/enrollments/courses/${courseId}/lessons/${lessonId}/progress`,
      {
        method: 'PUT',
        headers: learnerHeaders,
        body: JSON.stringify({ status: 'completed' }),
      },
    );
    assert.equal(progressRes.status, 200);
    assert.equal(progressRes.data.enrollment.status, 'completed');

    // Allow async webhook delivery microtasks to settle
    await new Promise((r) => setTimeout(r, 400));

    for (const ev of ['enrollment.created', 'course.completed', 'certificate.issued']) {
      const found = receivedWebhooks.find((w) => w.event === ev);
      assert.ok(found, `Expected outbound webhook "${ev}" to be delivered`);
      verifySignature(webhookSecret, found.signature, found.body);
    }

    const myCerts = await apiJson('/api/v1/certificates/my', {
      headers: learnerHeaders,
    });
    assert.equal(myCerts.status, 200);
    assert.ok(myCerts.data.length >= 1, 'Expected auto-issued certificate');
    const credentialId = myCerts.data[0].credentialId;

    const pdfRes = await fetch(
      `${API_URL}/api/v1/certificates/${credentialId}/pdf`,
      { headers: learnerHeaders },
    );
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const verifyCert = await apiJson(
      `/api/v1/certificates/verify/${credentialId}`,
    );
    assert.equal(verifyCert.status, 200);
    assert.equal(verifyCert.data.credentialId, credentialId);
    assert.equal(verifyCert.data.revoked, false);

    console.log('7. Testing Headless API Key, SCORM 1.2 ZIP export/import & xAPI...');
    const keyRes = await apiJson('/api/v1/integrations/api-keys', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        name: 'Smoke Headless Key',
        scopes: ['courses:read'],
      }),
    });
    assert.equal(keyRes.status, 201);
    const headlessKey = keyRes.data.plainTextKey;
    assert.ok(headlessKey.startsWith('olms_live_'));

    const headlessCourses = await apiJson('/api/v1/public/headless/courses', {
      headers: { 'X-API-Key': headlessKey },
    });
    assert.equal(headlessCourses.status, 200);
    assert.ok(
      headlessCourses.data.items.some((c) => c.slug === courseSlug),
      'Published course missing from headless catalog',
    );

    const scormZipRes = await fetch(
      `${API_URL}/api/v1/integrations/scorm/export/${courseId}`,
      { headers: tenantHeaders },
    );
    assert.equal(scormZipRes.status, 200);
    const zipBytes = Buffer.from(await scormZipRes.arrayBuffer());
    assert.deepEqual(zipBytes.subarray(0, 4), Buffer.from([0x50, 0x4b, 0x03, 0x04]));

    const scormImportRes = await apiJson('/api/v1/integrations/scorm/import', {
      method: 'POST',
      headers: tenantHeaders,
      body: JSON.stringify({
        manifestXml: `<manifest identifier="SMK"><organizations default="O"><organization identifier="O"><title>SCORM Smoke Course ${suffix}</title><item identifier="I1" identifierref="R1"><title>Unit 1</title></item></organization></organizations><resources><resource identifier="R1" href="u1.html"/></resources></manifest>`,
      }),
    });
    assert.equal(scormImportRes.status, 201);
    assert.equal(scormImportRes.data.lessonsCreated, 1);

    const xapiRes = await apiJson('/api/v1/integrations/xapi/statements', {
      method: 'POST',
      headers: learnerHeaders,
      body: JSON.stringify({
        actor: { name: 'Grace Hopper', mbox: `mailto:${learnerEmail}` },
        verb: {
          id: 'http://adlnet.gov/expapi/verbs/completed',
          display: { 'en-US': 'completed' },
        },
        object: { id: `https://openlms.local/lessons/${lessonId}` },
        result: { completion: true },
        context: { courseId, lessonId },
      }),
    });
    assert.equal(xapiRes.status, 201);
    assert.equal(xapiRes.data.progressSynced, true);

    console.log('8. Verifying live Next.js SSR pages...');
    const webRoutes = [
      ['/onboarding', 'Launch Your White-Label Academy'],
      [`/sites/${tenantSlug}`, 'Verified End-to-End Learning Academy'],
      [`/sites/${tenantSlug}/courses`, `Distributed Systems ${suffix}`],
      [`/sites/${tenantSlug}/courses/${courseSlug}`, `Distributed Systems ${suffix}`],
      [`/sites/${tenantSlug}/embed/course/${courseSlug}`, 'Powered by OpenLMS'],
      [`/verify/${credentialId}`, credentialId],
      [`/sites/${tenantSlug}/robots.txt`, 'Sitemap:'],
      [`/sites/${tenantSlug}/sitemap.xml`, courseSlug],
    ];

    for (const [route, expectedSnippet] of webRoutes) {
      const res = await fetch(`${WEB_URL}${route}`);
      const html = await res.text();
      assert.equal(res.status, 200, `Next.js route ${route} returned ${res.status}`);
      assert.ok(
        html.includes(expectedSnippet),
        `Next.js route ${route} missing snippet "${expectedSnippet}"`,
      );
    }

    console.log('\nALL END-TO-END SMOKE CHECKS PASSED CLEANLY!');
    console.log(
      JSON.stringify(
        {
          tenantSlug,
          courseSlug,
          credentialId,
          webhooksVerified: receivedWebhooks.map((w) => w.event),
          webRoutesChecked: webRoutes.length,
        },
        null,
        2,
      ),
    );
  } finally {
    hookServer.close();
  }
}

main().catch((err) => {
  console.error('\nSMOKE CHECK FAILED:', err);
  process.exit(1);
});
