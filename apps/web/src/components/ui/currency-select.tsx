'use client';

import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export const SUPPORTED_CURRENCIES: Array<{
  code: string;
  label: string;
}> = [
  { code: 'USD', label: 'USD — US Dollar ($)' },
  { code: 'EUR', label: 'EUR — Euro (€)' },
  { code: 'GBP', label: 'GBP — British Pound (£)' },
  { code: 'INR', label: 'INR — Indian Rupee (₹)' },
  { code: 'CAD', label: 'CAD — Canadian Dollar (C$)' },
  { code: 'AUD', label: 'AUD — Australian Dollar (A$)' },
  { code: 'SGD', label: 'SGD — Singapore Dollar (S$)' },
  { code: 'AED', label: 'AED — UAE Dirham' },
  { code: 'NPR', label: 'NPR — Nepalese Rupee (₨)' },
  { code: 'JPY', label: 'JPY — Japanese Yen (¥)' },
  { code: 'CHF', label: 'CHF — Swiss Franc' },
  { code: 'NZD', label: 'NZD — New Zealand Dollar (NZ$)' },
  { code: 'BRL', label: 'BRL — Brazilian Real (R$)' },
  { code: 'MXN', label: 'MXN — Mexican Peso' },
  { code: 'ZAR', label: 'ZAR — South African Rand' },
];

export function CurrencySelect({
  id,
  value,
  onValueChange,
}: {
  id?: string;
  value: string;
  onValueChange: (code: string) => void;
}) {
  const normalized = (value || 'USD').trim().toUpperCase();
  const options = SUPPORTED_CURRENCIES.some((c) => c.code === normalized)
    ? SUPPORTED_CURRENCIES
    : [
        { code: normalized, label: normalized },
        ...SUPPORTED_CURRENCIES,
      ];

  return (
    <Select value={normalized} onValueChange={onValueChange}>
      <SelectTrigger id={id}>
        <SelectValue placeholder="Select currency" />
      </SelectTrigger>
      <SelectContent>
        {options.map((currency) => (
          <SelectItem key={currency.code} value={currency.code}>
            {currency.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
