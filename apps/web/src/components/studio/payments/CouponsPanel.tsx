'use client';

import React, { useState } from 'react';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { CouponDiscountType } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export interface StudioCouponItem {
  _id: string;
  code: string;
  discount_type: CouponDiscountType;
  discount_value: number;
  currency?: string;
  max_uses?: number;
  used_count: number;
  expires_at?: string;
  active: boolean;
}

export function CouponsPanel({
  tenantSlug,
  coupons,
  defaultCurrency,
  onReload,
}: {
  tenantSlug: string;
  coupons: StudioCouponItem[];
  defaultCurrency: string;
  onReload: () => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<CouponDiscountType>(
    CouponDiscountType.PERCENT,
  );
  const [discountValue, setDiscountValue] = useState('25');
  const [maxUses, setMaxUses] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        code: code.trim().toUpperCase(),
        discountType,
        discountValue: Number(discountValue),
        active: true,
      };
      if (discountType === CouponDiscountType.FIXED) {
        payload.currency = defaultCurrency;
      }
      if (maxUses.trim()) {
        payload.maxUses = Number(maxUses);
      }

      const res = await fetch('/api/v1/payments/coupons', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to create coupon.');
        return;
      }
      setCode('');
      setMaxUses('');
      await onReload();
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (couponId: string) => {
    await fetch(`/api/v1/payments/coupons/${couponId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: buildTenantClientHeaders(tenantSlug),
    });
    await onReload();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Tag className="h-4 w-4 text-primary" />
            Create Promotional Coupon
          </CardTitle>
          <CardDescription>
            Learners can apply coupon codes during checkout across enabled
            gateways.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Coupon Code</Label>
              <Input
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="LAUNCH25"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Discount Type</Label>
              <Select
                value={discountType}
                onValueChange={(value) =>
                  setDiscountType(value as CouponDiscountType)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Discount Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={CouponDiscountType.PERCENT}>
                    Percentage (%)
                  </SelectItem>
                  <SelectItem value={CouponDiscountType.FIXED}>
                    Fixed ({defaultCurrency})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Value</Label>
              <Input
                type="number"
                required
                min={1}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Uses (Optional)</Label>
              <Input
                type="number"
                min={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            {error ? (
              <p className="text-xs text-destructive sm:col-span-4">{error}</p>
            ) : null}
            <div className="sm:col-span-4">
              <Button type="submit" disabled={creating}>
                <Plus className="mr-1.5 h-4 w-4" />
                {creating ? 'Creating...' : 'Create Coupon'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Coupons</CardTitle>
        </CardHeader>
        <CardContent>
          {coupons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No coupons created yet.
            </p>
          ) : (
            <div className="space-y-2">
              {coupons.map((coupon) => (
                <div
                  key={coupon._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-foreground">
                      {coupon.code}
                    </span>
                    <Badge variant="secondary">
                      {coupon.discount_type === CouponDiscountType.PERCENT
                        ? `${coupon.discount_value}% OFF`
                        : `${coupon.currency || defaultCurrency} ${coupon.discount_value} OFF`}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Uses: {coupon.used_count}
                      {coupon.max_uses ? ` / ${coupon.max_uses}` : ''}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => handleDelete(coupon._id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
