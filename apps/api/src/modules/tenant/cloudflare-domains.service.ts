import {
  BadGatewayException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface CloudflareApiResponse<T> {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
}

interface CloudflareDnsRecord {
  id: string;
  name: string;
  type: string;
  content: string;
  proxied?: boolean;
}

interface CloudflareCustomHostname {
  id: string;
  hostname: string;
  status?: string;
  ssl?: {
    status?: string;
  };
}

@Injectable()
export class CloudflareDomainsService {
  private readonly logger = new Logger(CloudflareDomainsService.name);

  constructor(private readonly configService?: ConfigService) {}

  private getCredentials(): {
    apiToken: string;
    zoneId: string;
    vercelCnameTarget: string;
  } {
    const apiToken = (
      this.configService?.get<string>('CLOUDFLARE_API_TOKEN') ||
      process.env.CLOUDFLARE_API_TOKEN ||
      ''
    ).trim();
    const zoneId = (
      this.configService?.get<string>('CLOUDFLARE_ZONE_ID') ||
      process.env.CLOUDFLARE_ZONE_ID ||
      ''
    ).trim();
    const vercelCnameTarget = (
      this.configService?.get<string>('CLOUDFLARE_VERCEL_CNAME_TARGET') ||
      process.env.CLOUDFLARE_VERCEL_CNAME_TARGET ||
      'cname.vercel-dns.com'
    )
      .trim()
      .replace(/\.$/, '');

    return { apiToken, zoneId, vercelCnameTarget };
  }

  isEnabled(): boolean {
    const { apiToken, zoneId } = this.getCredentials();
    return Boolean(apiToken && zoneId);
  }

  private async requestCloudflare<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const { apiToken } = this.getCredentials();
    if (!apiToken) {
      throw new Error('CLOUDFLARE_API_TOKEN is not configured');
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiToken}`,
    };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

    const data = (await response
      .json()
      .catch(() => ({}))) as CloudflareApiResponse<T>;

    if (!response.ok || data.success === false || !data.result) {
      const msg =
        data.errors?.[0]?.message ||
        `Cloudflare API returned HTTP ${response.status}`;
      this.logger.warn(`Cloudflare API failure on ${path}: ${msg}`);
      throw new BadGatewayException(`Cloudflare API error: ${msg}`);
    }

    return data.result;
  }

  /**
   * Routes a single Pro/Platinum tenant subdomain (<slug>.classroot.in) directly
   * to Vercel Edge via CNAME override without affecting wildcard *.classroot.in.
   */
  async ensureVercelEdgeSubdomain(
    host: string,
  ): Promise<{ recordId: string; target: string } | null> {
    if (!this.isEnabled()) return null;
    const { zoneId, vercelCnameTarget } = this.getCredentials();
    const normalized = host.trim().toLowerCase();

    const existingList = await this.requestCloudflare<CloudflareDnsRecord[]>(
      `/zones/${zoneId}/dns_records?type=CNAME&name=${encodeURIComponent(normalized)}`,
    ).catch(() => []);

    const existing = existingList[0];
    if (existing) {
      if (
        existing.content.toLowerCase() === vercelCnameTarget.toLowerCase() &&
        existing.proxied === false
      ) {
        return { recordId: existing.id, target: vercelCnameTarget };
      }
      const updated = await this.requestCloudflare<CloudflareDnsRecord>(
        `/zones/${zoneId}/dns_records/${existing.id}`,
        {
          method: 'PATCH',
          body: {
            type: 'CNAME',
            name: normalized,
            content: vercelCnameTarget,
            proxied: false,
            ttl: 120,
          },
        },
      );
      return { recordId: updated.id, target: vercelCnameTarget };
    }

    const created = await this.requestCloudflare<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records`,
      {
        method: 'POST',
        body: {
          type: 'CNAME',
          name: normalized,
          content: vercelCnameTarget,
          proxied: false,
          ttl: 120,
        },
      },
    );
    return { recordId: created.id, target: vercelCnameTarget };
  }

  async removeDnsRecord(recordId?: string | null): Promise<void> {
    if (!recordId || !this.isEnabled()) return;
    const { zoneId } = this.getCredentials();
    await this.requestCloudflare<{ id: string }>(
      `/zones/${zoneId}/dns_records/${recordId}`,
      { method: 'DELETE' },
    ).catch((err) => {
      this.logger.warn(
        `Failed to remove Cloudflare DNS record ${recordId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    });
  }

  /**
   * Registers a Starter custom domain in Cloudflare for SaaS (Custom Hostnames)
   * so TLS is provisioned automatically while proxying to VPS Fallback Origin.
   */
  async addCustomHostname(
    host: string,
  ): Promise<{ hostnameId: string; status?: string } | null> {
    if (!this.isEnabled()) return null;
    const { zoneId } = this.getCredentials();
    const normalized = host.trim().toLowerCase();

    const existingList = await this.requestCloudflare<
      CloudflareCustomHostname[]
    >(
      `/zones/${zoneId}/custom_hostnames?hostname=${encodeURIComponent(normalized)}`,
    ).catch(() => []);

    if (existingList[0]?.id) {
      return {
        hostnameId: existingList[0].id,
        status: existingList[0].ssl?.status || existingList[0].status,
      };
    }

    const created = await this.requestCloudflare<CloudflareCustomHostname>(
      `/zones/${zoneId}/custom_hostnames`,
      {
        method: 'POST',
        body: {
          hostname: normalized,
          ssl: {
            method: 'http',
            type: 'dv',
            settings: {
              min_tls_version: '1.2',
            },
          },
        },
      },
    );

    return {
      hostnameId: created.id,
      status: created.ssl?.status || created.status,
    };
  }

  async removeCustomHostname(hostnameId?: string | null): Promise<void> {
    if (!hostnameId || !this.isEnabled()) return;
    const { zoneId } = this.getCredentials();
    await this.requestCloudflare<{ id: string }>(
      `/zones/${zoneId}/custom_hostnames/${hostnameId}`,
      { method: 'DELETE' },
    ).catch((err) => {
      this.logger.warn(
        `Failed to remove Cloudflare custom hostname ${hostnameId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    });
  }
}
