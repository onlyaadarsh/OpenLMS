import { describe, expect, it } from 'vitest';
import {
  AiProviderId,
  CouponDiscountType,
  CourseAccessType,
  CreateCouponInputSchema,
  CreateCourseSchema,
  CreateLessonSchema,
  CreateTenantSchema,
  CompleteVideoUploadSchema,
  EmailTemplateType,
  EpaySignatureAlgorithm,
  GenerateCourseOutlineInputSchema,
  InitiateVideoUploadSchema,
  IssueCertificateInputSchema,
  LessonType,
  PaymentGatewayConfigSchema,
  PaymentProviderId,
  PaymentRoutingMode,
  Permission,
  PLANS,
  ADDITIONAL_STUDENT_PACK,
  formatStorageBytes,
  isTopPlanTier,
  PlatformPlansConfigSchema,
  PreviewEmailInputSchema,
  resolvePermissionsForRoles,
  TenantRole,
  ThemeConfigSchema,
  UpdateAiConfigInputSchema,
  UpdatePaymentGatewayConfigSchema,
  VideoProcessingStatus,
  normalizePlanKey,
} from '../index';

describe('@openlms/types contracts', () => {
  it('exposes the finalized shared plans and preserves legacy plan aliases', () => {
    expect(Object.values(PLANS).map((plan) => plan.plan)).toEqual([
      'free',
      'starter',
      'pro',
      'scale',
    ]);
    expect(PLANS.free).toMatchObject({
      maxVideoStorageBytes: 1024 ** 3,
      maxHostedVideosPerAcademy: null,
      maxVideoFileSizeBytes: null,
    });
    expect(PLANS.starter).toMatchObject({
      monthlyPriceInr: 999,
      annualPriceInr: 9999,
      maxAcademies: 1,
      maxCoursesPerAcademy: 10,
      maxActiveStudentsPerMonth: 250,
      maxVideoStorageBytes: 20 * 1024 ** 3,
      maxHostedVideosPerAcademy: null,
      maxVideoFileSizeBytes: null,
      commissionPercent: 0,
    });
    expect(PLANS.pro).toMatchObject({
      monthlyPriceInr: 2499,
      annualPriceInr: 24999,
      maxVideoStorageBytes: 50 * 1024 ** 3,
    });
    expect(PLANS.scale).toMatchObject({
      monthlyPriceInr: 5999,
      annualPriceInr: 59999,
      maxCoursesPerAcademy: null,
      maxVideoStorageBytes: 1024 ** 4,
    });
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(20 * 1024 ** 3)).toBe('20 GB');
    expect(formatStorageBytes(1024 ** 4)).toBe('1 TB');
    expect(formatStorageBytes(null)).toBe('Unlimited');
    expect(isTopPlanTier('scale', PLANS.scale)).toBe(true);
    expect(isTopPlanTier('pro', PLANS.pro)).toBe(false);
    expect(
      PlatformPlansConfigSchema.parse({
        version: 1,
        plans: [
          {
            plan: 'starter',
            label: 'Starter',
            tagline: 'Grow',
            maxAcademies: 1,
            maxCourses: 10,
            maxVideoStorageBytes: 20 * 1024 ** 3,
            monthlyPriceInr: 999,
            monthlyPriceUsd: 0,
            customDomains: true,
            edgeHosting: false,
            hostingTarget: 'vps',
            features: ['20 GB video storage'],
          },
        ],
      }).plans[0].maxVideoStorageBytes,
    ).toBe(20 * 1024 ** 3);
    expect(ADDITIONAL_STUDENT_PACK).toEqual({
      studentCount: 1000,
      monthlyPriceInr: 999,
    });
    expect(normalizePlanKey('demo')).toBe('free');
    expect(normalizePlanKey('platinum')).toBe('scale');
  });

  it('validates tenant creation slugs cleanly', () => {
    const valid = CreateTenantSchema.parse({
      name: 'Leadership Hub',
      slug: 'leadership-hub',
    });
    expect(valid.slug).toBe('leadership-hub');

    expect(() =>
      CreateTenantSchema.parse({
        name: 'Bad',
        slug: 'Invalid Slug!',
      }),
    ).toThrow();
  });

  it('resolves unique permissions across multiple tenant roles', () => {
    const perms = resolvePermissionsForRoles([
      TenantRole.LEARNER,
      TenantRole.INSTRUCTOR,
    ]);
    expect(perms).toContain(Permission.COURSE_CREATE);
    expect(perms).toContain(Permission.AI_USE);
    expect(perms).not.toContain(Permission.TENANT_MANAGE);
  });

  it('supports domain-agnostic courses and multiple lesson formats', () => {
    const course = CreateCourseSchema.parse({
      title: 'Executive Conflict Resolution',
      description: 'Practical negotiation workshop for people managers.',
      category: 'Management & Leadership',
      accessType: CourseAccessType.PAID,
      price: 199,
      currency: 'USD',
    });
    expect(course.category).toBe('Management & Leadership');

    const articleLesson = CreateLessonSchema.parse({
      title: 'Framework Overview',
      content: {
        type: LessonType.ARTICLE,
        markdown: '# Core Principles',
      },
    });
    expect(articleLesson.content.type).toBe(LessonType.ARTICLE);

    const richPricingLesson = CreateLessonSchema.parse({
      title: '4.2.11 Absorption Pricing: Pros and Cons',
      content: {
        type: LessonType.RICH,
        subtitle: '4.2 Setting the Price',
        summary: 'Compare absorption costing vs marginal pricing models.',
        blocks: [
          { id: 'b1', kind: 'callout', tone: 'info', body: 'Watch the video below.' },
          { id: 'b2', kind: 'text', markdown: 'Marginal costing focuses on variable costs.' },
          {
            id: 'b3',
            kind: 'coding',
            title: 'Contribution Margin Calculator',
            language: 'javascript',
            promptMarkdown: 'Calculate unit contribution margin.',
            functionName: 'solve',
            starterCode: 'function solve(price, variableCost) { return price - variableCost; }',
            testCases: [{ id: 'tc1', name: 'Sample', inputJson: '[100, 40]', expectedJson: '60', isHidden: false }],
          },
        ],
      },
    });
    expect(richPricingLesson.content.type).toBe(LessonType.RICH);
  });

  it('validates multi-gateway payment config including standard ePay protocol', () => {
    const config = PaymentGatewayConfigSchema.parse({
      routingMode: PaymentRoutingMode.CURRENCY_ROUTE,
      defaultCurrency: 'USD',
      checkoutSettings: {
        collectBillingAddress: true,
        collectTaxId: true,
        taxRatePercent: 18,
      },
      gateways: [
        {
          provider: PaymentProviderId.EPAY,
          displayLabel: 'Pay with ePay',
          enabled: true,
          supportedCurrencies: ['USD', 'EUR'],
          protocolConfig: {
            checkoutUrlLive: 'https://epay.example.com/checkout',
            signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA256,
          },
        },
        {
          provider: PaymentProviderId.RAZORPAY,
          displayLabel: 'UPI & Cards',
          enabled: true,
          supportedCurrencies: ['INR'],
        },
        {
          provider: PaymentProviderId.CASHFREE,
          displayLabel: 'Cashfree Payments',
          enabled: true,
          supportedCurrencies: ['INR', 'USD'],
        },
      ],
    });

    expect(config.gateways).toHaveLength(3);
    expect(PaymentProviderId.CASHFREE).toBe('cashfree');
    expect(config.gateways[0].protocolConfig?.signatureAlgorithm).toBe(
      EpaySignatureAlgorithm.HMAC_SHA256,
    );

    const updateInput = UpdatePaymentGatewayConfigSchema.parse({
      routingMode: PaymentRoutingMode.LEARNER_CHOICE,
      defaultCurrency: 'usd',
      checkoutSettings: {
        collectBillingAddress: false,
        collectTaxId: false,
        taxRatePercent: 5,
      },
      gateways: [
        {
          provider: PaymentProviderId.EPAY,
          displayLabel: 'Standard ePay',
          enabled: true,
          credentialsTest: { merchantId: 'MID-1', secretKey: 'secret-123' },
          protocolConfig: {
            checkoutUrlTest: 'https://sandbox.epay.example.com/pay',
            signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA512,
          },
        },
      ],
    });
    expect(updateInput.defaultCurrency).toBe('USD');

    const coupon = CreateCouponInputSchema.parse({
      code: 'launch50',
      discountType: CouponDiscountType.PERCENT,
      discountValue: 50,
    });
    expect(coupon.code).toBe('LAUNCH50');

    const certInput = IssueCertificateInputSchema.parse({
      courseId: 'course-123',
      recipientName: 'Ada Lovelace',
    });
    expect(certInput.courseId).toBe('course-123');

    const emailPreview = PreviewEmailInputSchema.parse({
      type: EmailTemplateType.CERTIFICATE_EARNED,
    });
    expect(emailPreview.type).toBe(EmailTemplateType.CERTIFICATE_EARNED);

    const aiConfig = UpdateAiConfigInputSchema.parse({
      enabled: true,
      activeProvider: AiProviderId.GEMINI,
      providers: [
        {
          provider: AiProviderId.GEMINI,
          displayLabel: 'Google Gemini',
          model: 'gemini-2.5-flash',
          enabled: true,
          apiKey: 'AIzaTestKey1234',
        },
      ],
    });
    expect(aiConfig.activeProvider).toBe(AiProviderId.GEMINI);

    const outlineInput = GenerateCourseOutlineInputSchema.parse({
      topic: 'Hospitality Leadership',
      moduleCount: 3,
      lessonsPerModule: 3,
    });
    expect(outlineInput.topic).toBe('Hospitality Leadership');
  });

  it('rejects unsafe color injection in ThemeConfigSchema', () => {
    expect(() =>
      ThemeConfigSchema.shape.colors.shape.light.shape.primary.parse(
        'red; background: url(evil)',
      ),
    ).toThrow();
  });

  it('validates video upload contracts and HLS lesson references', () => {
    const uploadInit = InitiateVideoUploadSchema.parse({
      title: 'Pricing Strategies Intro',
      fileName: 'pricing-intro.mp4',
      contentType: 'video/mp4',
      sizeBytes: 1024 * 1024 * 250,
    });
    expect(uploadInit.title).toBe('Pricing Strategies Intro');

    const uploadComplete = CompleteVideoUploadSchema.parse({
      parts: [
        { partNumber: 1, etag: '"etag-1"' },
        { partNumber: 2, etag: '"etag-2"' },
      ],
    });
    expect(uploadComplete.parts).toHaveLength(2);

    const hlsLesson = CreateLessonSchema.parse({
      title: 'Watch Pricing Lecture',
      content: {
        type: LessonType.VIDEO,
        videoAssetId: '65f1a2b3c4d5e6f7a8b9c0d1',
        playbackStatus: VideoProcessingStatus.READY,
      },
    });
    expect(hlsLesson.content.type).toBe(LessonType.VIDEO);
  });
});
