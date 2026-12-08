'use client';

import React, { useState } from 'react';
import { Check, Receipt, X } from 'lucide-react';
import { OrderState } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export interface StudioOrderItem {
  _id: string;
  invoice_number?: string;
  provider: string;
  amount: number;
  currency: string;
  status: OrderState;
  createdAt: string;
  course_id?: { title?: string; slug?: string } | null;
  user_id?: { firstName?: string; lastName?: string; email?: string } | null;
}

export function OrdersPanel({
  tenantSlug,
  orders,
  onReload,
}: {
  tenantSlug: string;
  orders: StudioOrderItem[];
  onReload: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleResolve = async (orderId: string, status: 'paid' | 'failed') => {
    setBusyId(orderId);
    try {
      await fetch(`/api/v1/payments/orders/${orderId}/resolve`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({ status }),
      });
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Receipt className="h-4 w-4 text-primary" />
          Orders &amp; Manual Invoice Approvals
        </CardTitle>
        <CardDescription>
          Track payments across all gateways and approve offline / bank invoice
          orders to enroll learners automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No checkout orders recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order._id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4 text-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {order.invoice_number || order._id.slice(-8)}
                    </span>
                    <Badge variant="outline" className="uppercase">
                      {order.provider}
                    </Badge>
                    <Badge
                      variant={
                        order.status === OrderState.PAID
                          ? 'default'
                          : order.status === OrderState.PENDING_APPROVAL
                            ? 'secondary'
                            : 'outline'
                      }
                      className={
                        order.status === OrderState.FAILED
                          ? 'border-destructive/50 text-destructive'
                          : undefined
                      }
                    >
                      {order.status}
                    </Badge>
                  </div>
                  <p className="font-medium text-foreground">
                    {order.course_id?.title || 'Course Purchase'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Learner:{' '}
                    {order.user_id?.email ||
                      order.user_id?.firstName ||
                      'Learner'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-foreground">
                    {order.currency} {order.amount.toFixed(2)}
                  </span>

                  {order.status === OrderState.PENDING_APPROVAL ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === order._id}
                        onClick={() => handleResolve(order._id, 'paid')}
                      >
                        <Check className="mr-1 h-3.5 w-3.5" />
                        Approve &amp; Enroll
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === order._id}
                        onClick={() => handleResolve(order._id, 'failed')}
                      >
                        <X className="mr-1 h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
