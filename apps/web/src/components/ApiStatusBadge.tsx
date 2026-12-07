'use client';

import { useEffect, useState } from 'react';
import { checkApiHealth } from '@/lib/api';

export function ApiStatusBadge() {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    let active = true;
    checkApiHealth().then((result) => {
      if (active) {
        setStatus(result.ok ? 'online' : 'offline');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const styles = {
    checking: 'bg-slate-100 text-slate-700 border-slate-200',
    online: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    offline: 'bg-amber-50 text-amber-700 border-amber-200',
  }[status];

  const label = {
    checking: 'Checking API...',
    online: 'API Connected (:4000)',
    offline: 'API Offline (start @openlms/api)',
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${styles}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          status === 'online'
            ? 'bg-emerald-500'
            : status === 'offline'
              ? 'bg-amber-500'
              : 'bg-slate-400'
        }`}
      />
      {label}
    </span>
  );
}
