'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PaidCheckoutPanel } from '@/components/courses/PaidCheckoutPanel';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

export function EnrollButton({
  courseId,
  courseSlug,
  accessType,
  price,
  currency,
}: {
  courseId: string;
  courseSlug: string;
  accessType: string;
  price: number;
  currency: string;
}) {
  const router = useRouter();
  const { tenant, theme, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const [loading, setLoading] = useState(false);
  const [verifyingReturn, setVerifyingReturn] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrolled, setEnrolled] = useState(false);

  const isPaidCourse = accessType === 'paid' && price > 0;

  // Verify hosted checkout redirects (Stripe, PayPal, Standard ePay) server-side
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('orderId');
    if (!orderId) return;

    const provider = params.get('provider') || undefined;
    const payloadObj: Record<string, string> = {};
    params.forEach((value, key) => {
      if (key !== 'orderId' && key !== 'provider') {
        payloadObj[key] = value;
      }
    });

    setVerifyingReturn(true);
    setError(null);

    fetch('/api/v1/payments/verify', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...buildTenantClientHeaders(tenant.slug),
      },
      body: JSON.stringify({
        orderId,
        provider,
        payload: payloadObj,
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.verified) {
          setEnrolled(true);
          router.replace(withBasePath(basePath, `/learn/${courseSlug}`));
        } else {
          setError(
            data.failureReason ||
              data.message ||
              'Payment confirmation pending or invalid.',
          );
        }
      })
      .catch(() => {
        setError('Unable to verify payment status right now.');
      })
      .finally(() => {
        setVerifyingReturn(false);
      });
  }, [basePath, courseSlug, router, tenant.slug]);

  const handleFreeEnroll = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/enrollments/courses/${courseId}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
      });

      if (res.status === 401) {
        router.push(withBasePath(basePath, '/login'));
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message || 'Unable to enroll right now.');
        return;
      }

      setEnrolled(true);
      router.push(withBasePath(basePath, `/learn/${courseSlug}`));
    } catch {
      setError('Network error while enrolling.');
    } finally {
      setLoading(false);
    }
  };

  if (verifyingReturn) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Verifying your payment server-side...
      </div>
    );
  }

  if (enrolled) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-600">
          <CheckCircle2 className="h-4 w-4" />
          Payment confirmed &amp; enrolled
        </div>
        <Button asChild className="w-full" shape={theme.components.buttonVariant}>
          <Link href={withBasePath(basePath, `/learn/${courseSlug}`)}>
            {t('cta.continue', 'Continue Learning')}
          </Link>
        </Button>
      </div>
    );
  }

  const priceText = !isPaidCourse
    ? t('cta.enroll', 'Enroll Now')
    : `${t('cta.enroll', 'Enroll Now')} — ${new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency || 'USD',
      }).format(price)}`;

  return (
    <div className="space-y-3">
      {isPaidCourse && showCheckout ? (
        <PaidCheckoutPanel
          courseId={courseId}
          courseSlug={courseSlug}
          price={price}
          currency={currency}
          onSuccess={() => {
            setEnrolled(true);
            router.push(withBasePath(basePath, `/learn/${courseSlug}`));
          }}
          onAuthRequired={() => {
            router.push(withBasePath(basePath, '/login'));
          }}
        />
      ) : (
        <Button
          type="button"
          onClick={() =>
            isPaidCourse ? setShowCheckout(true) : handleFreeEnroll()
          }
          disabled={loading}
          className="w-full"
          size="lg"
          shape={theme.components.buttonVariant}
        >
          {loading ? 'Enrolling...' : priceText}
        </Button>
      )}

      <Button
        asChild
        variant="outline"
        className="w-full"
        shape={theme.components.buttonVariant}
      >
        <Link href={withBasePath(basePath, `/learn/${courseSlug}`)}>
          Open Course Player
        </Link>
      </Button>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
