import { BadRequestException } from '@nestjs/common';
import * as net from 'net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
]);

function isLocalhostHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1';
}

function isPrivateIpv4(ip: string): boolean {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((o) => Number.isNaN(o))) return true;
  const [a, b] = octets;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  );
}

/**
 * Validates outbound ePay checkout / inquiry URLs against HTTPS-only and SSRF
 * guardrails. Localhost HTTP URLs are allowed only outside production.
 */
export function assertSafeGatewayUrl(
  rawUrl: string,
  allowLocalhostHttp = process.env.NODE_ENV !== 'production',
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Invalid gateway URL');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException('Gateway URL must not embed credentials');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocal = isLocalhostHost(host);

  if (parsed.protocol !== 'https:') {
    if (!(allowLocalhostHttp && isLocal && parsed.protocol === 'http:')) {
      throw new BadRequestException(
        'Gateway URLs must use HTTPS (localhost HTTP allowed only in non-production)',
      );
    }
  }

  if (!isLocal) {
    if (
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      throw new BadRequestException('Gateway URL points to a blocked internal host');
    }

    const ipType = net.isIP(host);
    if (ipType === 4 && isPrivateIpv4(host)) {
      throw new BadRequestException('Gateway URL points to a private IPv4 address');
    }
    if (ipType === 6 && isPrivateIpv6(host)) {
      throw new BadRequestException('Gateway URL points to a private IPv6 address');
    }
  } else if (!allowLocalhostHttp) {
    throw new BadRequestException(
      'Localhost gateway URLs are forbidden in production',
    );
  }

  return parsed;
}

/**
 * Validates outbound custom SMTP hostnames against localhost, internal domains,
 * and private/link-local IP ranges to prevent SSRF probing from tenant SMTP forms.
 */
export function assertSafeSmtpHost(
  rawHost: string,
  allowLocalhost = process.env.NODE_ENV !== 'production',
): string {
  const host = String(rawHost || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!host || /[:/@?\s]/.test(host)) {
    throw new BadRequestException('Invalid SMTP hostname');
  }

  const isLocal = isLocalhostHost(host);
  if (isLocal) {
    if (!allowLocalhost) {
      throw new BadRequestException(
        'Localhost SMTP hosts are forbidden in production',
      );
    }
    return host;
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new BadRequestException(
      'SMTP host points to a blocked internal host',
    );
  }

  const ipType = net.isIP(host);
  if (ipType === 4 && isPrivateIpv4(host)) {
    throw new BadRequestException('SMTP host points to a private IPv4 address');
  }
  if (ipType === 6 && isPrivateIpv6(host)) {
    throw new BadRequestException('SMTP host points to a private IPv6 address');
  }

  return host;
}
