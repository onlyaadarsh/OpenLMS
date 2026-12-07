const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}/api/v1${normalizedPath}`;
}

export async function checkApiHealth(): Promise<{ ok: boolean; status?: number }> {
  try {
    const res = await fetch(getApiUrl('/test'), {
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, status: res.status };
    }
    return { ok: true, status: res.status };
  } catch {
    return { ok: false };
  }
}
