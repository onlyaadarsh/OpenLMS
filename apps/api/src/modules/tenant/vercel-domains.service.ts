import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface VercelExternalChallenge {
  type: string;
  host: string;
  value: string;
  reason?: string;
}

export interface VercelDomainSyncResult {
  verified: boolean;
  misconfigured: boolean;
  cnameTarget: string;
  externalChallenges: VercelExternalChallenge[];
}

interface VercelProjectDomainResponse {
  name?: string;
  verified?: boolean;
  verification?: Array<{
    type?: string;
    domain?: string;
    value?: string;
    reason?: string;
  }>;
  error?: {
    code?: string;
    message?: string;
  };
}

interface VercelDomainConfigResponse {
  misconfigured?: boolean;
  recommendedCNAME?: Array<{
    rank?: number;
    value?: string;
  }>;
  cnames?: string[];
}

const DEFAULT_VERCEL_CNAME = 'cname.vercel-dns.com';

@Injectable()
export class VercelDomainsService {
  private readonly logger = new Logger(VercelDomainsService.name);

  constructor(private readonly configService?: ConfigService) {}

  private getCredentials(): {
    authToken: string;
    projectId: string;
    teamId?: string;
  } {
    const authToken = (
      this.configService?.get<string>('VERCEL_AUTH_TOKEN') ||
      process.env.VERCEL_AUTH_TOKEN ||
      ''
    ).trim();
    const projectId = (
      this.configService?.get<string>('VERCEL_PROJECT_ID') ||
      process.env.VERCEL_PROJECT_ID ||
      ''
    ).trim();
    const teamId = (
      this.configService?.get<string>('VERCEL_TEAM_ID') ||
      process.env.VERCEL_TEAM_ID ||
      ''
    ).trim();

    return {
      authToken,
      projectId,
      ...(teamId ? { teamId } : {}),
    };
  }

  isEnabled(): boolean {
    const rawFlag =
      this.configService?.get<string>('VERCEL_EDGE_ROUTING_ENABLED') ??
      process.env.VERCEL_EDGE_ROUTING_ENABLED;
    if (
      rawFlag !== undefined &&
      rawFlag !== '' &&
      String(rawFlag).toLowerCase() !== 'true'
    ) {
      return false;
    }
    const { authToken, projectId } = this.getCredentials();
    return Boolean(authToken && projectId);
  }

  private buildApiUrl(path: string, teamId?: string): string {
    const url = new URL(`https://api.vercel.com${path}`);
    if (teamId) {
      url.searchParams.set(
        teamId.startsWith('team_') ? 'teamId' : 'slug',
        teamId,
      );
    }
    return url.toString();
  }

  private async requestVercel<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<{ status: number; data: T }> {
    const { authToken, teamId } = this.getCredentials();
    if (!authToken) {
      throw new BadRequestException('VERCEL_AUTH_TOKEN is not configured');
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${authToken}`,
    };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      response = await fetch(this.buildApiUrl(path, teamId), {
        method: init.method ?? 'GET',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new BadGatewayException(
        `Failed to reach Vercel Domains API: ${error instanceof Error ? error.message : 'network error'}`,
      );
    }

    const data = (await response.json().catch(() => ({}))) as T;
    return { status: response.status, data };
  }

  private mapChallenges(
    verification?: VercelProjectDomainResponse['verification'],
  ): VercelExternalChallenge[] {
    if (!Array.isArray(verification)) return [];
    return verification
      .filter((item) => item?.domain && item?.value)
      .map((item) => ({
        type: String(item.type || 'TXT').toUpperCase(),
        host: String(item.domain),
        value: String(item.value),
        ...(item.reason ? { reason: String(item.reason) } : {}),
      }));
  }

  private pickRecommendedCname(config?: VercelDomainConfigResponse): string {
    const ranked = Array.isArray(config?.recommendedCNAME)
      ? [...config.recommendedCNAME].sort(
          (a, b) => (a.rank ?? 99) - (b.rank ?? 99),
        )
      : [];
    const candidate = ranked[0]?.value || config?.cnames?.[0] || DEFAULT_VERCEL_CNAME;
    return String(candidate).replace(/\.+$/, '') || DEFAULT_VERCEL_CNAME;
  }

  async fetchDomainConfig(host: string): Promise<{
    cnameTarget: string;
    misconfigured: boolean;
  }> {
    const { status, data } = await this.requestVercel<VercelDomainConfigResponse>(
      `/v6/domains/${encodeURIComponent(host)}/config`,
    );

    if (status < 200 || status >= 300) {
      this.logger.warn(
        `Vercel domain config lookup returned HTTP ${status} for ${host}; falling back to ${DEFAULT_VERCEL_CNAME}`,
      );
      return {
        cnameTarget: DEFAULT_VERCEL_CNAME,
        misconfigured: true,
      };
    }

    return {
      cnameTarget: this.pickRecommendedCname(data),
      misconfigured: Boolean(data?.misconfigured),
    };
  }

  async addDomainToProject(host: string): Promise<VercelDomainSyncResult> {
    const { projectId } = this.getCredentials();
    const encodedProject = encodeURIComponent(projectId);
    const encodedHost = encodeURIComponent(host);

    let { status, data } = await this.requestVercel<VercelProjectDomainResponse>(
      `/v10/projects/${encodedProject}/domains`,
      {
        method: 'POST',
        body: { name: host },
      },
    );

    if (status === 409) {
      const existing = await this.requestVercel<VercelProjectDomainResponse>(
        `/v9/projects/${encodedProject}/domains/${encodedHost}`,
      );
      if (existing.status >= 200 && existing.status < 300) {
        status = existing.status;
        data = existing.data;
      } else {
        throw new ConflictException(
          data?.error?.message ||
            `Domain "${host}" is already registered on another Vercel project or account.`,
        );
      }
    }

    if (status < 200 || status >= 300) {
      const message =
        data?.error?.message || `Vercel rejected domain registration (${status})`;
      if (status >= 400 && status < 500) {
        throw new BadRequestException(message);
      }
      throw new BadGatewayException(message);
    }

    const config = await this.fetchDomainConfig(host);
    return {
      verified: Boolean(data?.verified),
      misconfigured: config.misconfigured,
      cnameTarget: config.cnameTarget,
      externalChallenges: this.mapChallenges(data?.verification),
    };
  }

  async verifyDomainOnProject(host: string): Promise<VercelDomainSyncResult> {
    const { projectId } = this.getCredentials();
    const encodedProject = encodeURIComponent(projectId);
    const encodedHost = encodeURIComponent(host);

    const { status, data } =
      await this.requestVercel<VercelProjectDomainResponse>(
        `/v10/projects/${encodedProject}/domains/${encodedHost}/verify`,
        { method: 'POST' },
      );

    if (status < 200 || status >= 300) {
      const message =
        data?.error?.message || `Vercel verification check failed (${status})`;
      if (status >= 400 && status < 500) {
        throw new BadRequestException(message);
      }
      throw new BadGatewayException(message);
    }

    const config = await this.fetchDomainConfig(host);
    return {
      verified: Boolean(data?.verified),
      misconfigured: config.misconfigured,
      cnameTarget: config.cnameTarget,
      externalChallenges: this.mapChallenges(data?.verification),
    };
  }

  async removeDomainFromProject(host: string): Promise<void> {
    const { projectId } = this.getCredentials();
    const { status, data } = await this.requestVercel<VercelProjectDomainResponse>(
      `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(host)}`,
      { method: 'DELETE' },
    );

    if (status === 404) {
      return;
    }

    if (status < 200 || status >= 300) {
      const message =
        data?.error?.message || `Failed to remove "${host}" from Vercel (${status})`;
      throw new BadGatewayException(message);
    }
  }
}

