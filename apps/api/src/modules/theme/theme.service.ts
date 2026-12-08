import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  ContrastValidationResult,
  ThemeConfig,
  ThemeConfigSchema as ThemeConfigZodSchema,
  ThemeStatus,
} from '@openlms/types';
import {
  autoFixThemeContrast,
  compileThemeToCss,
  compileThemeVariablesMap,
  createDefaultThemeConfig,
  getGoogleFontsStylesheetUrl,
  resolveTenantCopy,
  ThemePresetId,
  validateThemeContrast,
} from '@openlms/theme';
import { CacheService } from '../cache/cache.service';
import { ThemeRepository } from './repository/theme.repository';
import { ThemeConfigDocument } from './schemas/theme-config.schema';

export interface CompiledPublicTheme {
  theme: ThemeConfig;
  css: string;
  variables: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  googleFontsUrl: string | null;
  copy: Record<string, string>;
}

const PUBLISHED_THEME_TTL_SECONDS = 600;

@Injectable()
export class ThemeService {
  constructor(
    private readonly themeRepository: ThemeRepository,
    private readonly cacheService: CacheService,
  ) {}

  private cacheKey(tenantId: string): string {
    return `theme:published:${tenantId}`;
  }

  private toThemeDto(doc: ThemeConfigDocument | Record<string, any>): ThemeConfig {
    return {
      id: String(doc._id),
      tenantId: String(doc.tenant_id),
      presetId: doc.presetId,
      version: doc.version,
      status: doc.status,
      branding: doc.branding,
      modePolicy: doc.modePolicy,
      defaultMode: doc.defaultMode,
      colors: doc.colors,
      typography: doc.typography,
      shape: doc.shape,
      components: doc.components,
      navigation: doc.navigation,
      pages: doc.pages,
      copy: doc.copy ?? {},
      emailTheme: doc.emailTheme,
      certificateTemplate: doc.certificateTemplate,
    };
  }

  private compileBundle(theme: ThemeConfig): CompiledPublicTheme {
    return {
      theme,
      css: compileThemeToCss(theme),
      variables: compileThemeVariablesMap(theme),
      googleFontsUrl: getGoogleFontsStylesheetUrl(theme.typography),
      copy: resolveTenantCopy(theme.copy),
    };
  }

  async provisionDefaultTheme(
    tenantId: string,
    brandName: string,
    presetId: ThemePresetId = 'default',
  ): Promise<ThemeConfigDocument> {
    const existing = await this.themeRepository.findPublishedDoc(tenantId);
    if (existing) {
      return existing;
    }

    const base = createDefaultThemeConfig(brandName, presetId);
    const created = await this.themeRepository.createTheme({
      ...base,
      tenant_id: new Types.ObjectId(tenantId),
      version: 1,
      status: ThemeStatus.PUBLISHED,
      publishedAt: new Date(),
    });

    await this.cacheService.del(this.cacheKey(tenantId));
    return created;
  }

  async getPublishedTheme(
    tenantId: string,
    locale = 'en',
  ): Promise<CompiledPublicTheme> {
    const bundle = await this.cacheService.getOrSet<CompiledPublicTheme>(
      this.cacheKey(tenantId),
      PUBLISHED_THEME_TTL_SECONDS,
      async () => {
        const doc = await this.themeRepository.findPublishedLean(tenantId);
        if (!doc) {
          const fallback = createDefaultThemeConfig('OpenLMS');
          fallback.status = ThemeStatus.PUBLISHED;
          return this.compileBundle(fallback);
        }
        return this.compileBundle(this.toThemeDto(doc));
      },
    );

    if (!bundle) {
      return this.compileBundle(createDefaultThemeConfig('OpenLMS'));
    }

    if (locale !== 'en') {
      return {
        ...bundle,
        copy: resolveTenantCopy(bundle.theme.copy, locale),
      };
    }

    return bundle;
  }

  async getDraftTheme(tenantId: string): Promise<{
    theme: ThemeConfig;
    contrast: ContrastValidationResult;
  }> {
    const draft = await this.themeRepository.findDraftLean(tenantId);
    if (draft) {
      const dto = this.toThemeDto(draft);
      return { theme: dto, contrast: validateThemeContrast(dto) };
    }

    const published = await this.themeRepository.findPublishedLean(tenantId);
    const base = published
      ? this.toThemeDto(published)
      : createDefaultThemeConfig('OpenLMS');

    return {
      theme: { ...base, status: ThemeStatus.DRAFT },
      contrast: validateThemeContrast(base),
    };
  }

  async saveDraftTheme(
    tenantId: string,
    payload: ThemeConfig,
  ): Promise<{ theme: ThemeConfig; contrast: ContrastValidationResult }> {
    const parsed = ThemeConfigZodSchema.parse(payload);
    const tenantObjectId = new Types.ObjectId(tenantId);

    const existingDraft = await this.themeRepository.findDraftDoc(tenantId);
    if (existingDraft) {
      existingDraft.set({
        ...parsed,
        tenant_id: tenantObjectId,
        status: ThemeStatus.DRAFT,
        version: existingDraft.version,
      });
      const saved = await this.themeRepository.saveTheme(existingDraft);
      const dto = this.toThemeDto(saved);
      return { theme: dto, contrast: validateThemeContrast(dto) };
    }

    const latestVersion =
      await this.themeRepository.findLatestVersionNumber(tenantId);
    const created = await this.themeRepository.createTheme({
      ...parsed,
      tenant_id: tenantObjectId,
      version: latestVersion + 1,
      status: ThemeStatus.DRAFT,
    });
    const dto = this.toThemeDto(created);
    return { theme: dto, contrast: validateThemeContrast(dto) };
  }

  async publishTheme(
    tenantId: string,
    actorUserId: string,
    options?: { autoFixContrast?: boolean },
  ): Promise<CompiledPublicTheme & { contrast: ContrastValidationResult }> {
    const draftDoc = await this.themeRepository.findDraftDoc(tenantId);
    const sourceDoc =
      draftDoc ?? (await this.themeRepository.findPublishedDoc(tenantId));

    if (!sourceDoc) {
      throw new NotFoundException('No theme configuration found for tenant');
    }

    let config = this.toThemeDto(sourceDoc);
    let contrast = validateThemeContrast(config);

    if (!contrast.valid) {
      if (options?.autoFixContrast) {
        config = autoFixThemeContrast(config);
        contrast = validateThemeContrast(config);
      } else {
        const failingPairs = contrast.issues
          .filter((i) => !i.passed)
          .map(
            (i) =>
              `${i.mode}.${i.pair} (${i.ratio}:1 < ${i.requiredRatio}:1)`,
          );
        throw new BadRequestException({
          message:
            'Theme failed WCAG 2.1 AA contrast validation. Fix colors or pass autoFixContrast=true.',
          failingPairs,
          contrast,
        });
      }
    }

    await this.themeRepository.archivePublishedThemes(tenantId);

    sourceDoc.set({
      ...config,
      tenant_id: new Types.ObjectId(tenantId),
      status: ThemeStatus.PUBLISHED,
      publishedAt: new Date(),
      publishedBy: new Types.ObjectId(actorUserId),
    });
    const publishedDoc = await this.themeRepository.saveTheme(sourceDoc);

    await this.cacheService.del(this.cacheKey(tenantId));
    const dto = this.toThemeDto(publishedDoc);
    return {
      ...this.compileBundle(dto),
      contrast,
    };
  }

  async rollbackTheme(
    tenantId: string,
    targetVersion: number,
    actorUserId: string,
  ): Promise<CompiledPublicTheme> {
    const snapshot = await this.themeRepository.findByVersionLean(
      tenantId,
      targetVersion,
    );

    if (!snapshot) {
      throw new NotFoundException(`Theme version ${targetVersion} not found`);
    }

    const latestVersion =
      await this.themeRepository.findLatestVersionNumber(tenantId);
    await this.themeRepository.archivePublishedThemes(tenantId);

    const dto = this.toThemeDto(snapshot);
    const restored = await this.themeRepository.createTheme({
      ...dto,
      id: undefined,
      tenant_id: new Types.ObjectId(tenantId),
      version: latestVersion + 1,
      status: ThemeStatus.PUBLISHED,
      publishedAt: new Date(),
      publishedBy: new Types.ObjectId(actorUserId),
    });

    await this.cacheService.del(this.cacheKey(tenantId));
    return this.compileBundle(this.toThemeDto(restored));
  }

  async listHistory(tenantId: string) {
    return this.themeRepository.listHistory(tenantId);
  }

  checkContrast(theme: ThemeConfig): ContrastValidationResult {
    return validateThemeContrast(theme);
  }

  autoFixContrast(theme: ThemeConfig): {
    theme: ThemeConfig;
    contrast: ContrastValidationResult;
  } {
    const fixed = autoFixThemeContrast(theme);
    return {
      theme: fixed,
      contrast: validateThemeContrast(fixed),
    };
  }
}
