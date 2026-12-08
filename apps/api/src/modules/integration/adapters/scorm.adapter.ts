import { BadRequestException, Injectable } from '@nestjs/common';
import * as zlib from 'zlib';
import {
  CompletionRule,
  CourseAccessType,
  ImportScormManifestInput,
  LessonType,
  ModuleStatus,
} from '@openlms/types';
import { CourseService } from 'src/modules/course/service/course.service';

interface ZipEntry {
  name: string;
  content: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const crc = crc32(entry.content);
    const compressed = zlib.deflateRawSync(entry.content);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const localRecord = Buffer.concat([localHeader, nameBuf, compressed]);
    localParts.push(localRecord);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(Buffer.concat([centralHeader, nameBuf]));
    offset += localRecord.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return String(value || '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

export interface ParsedScormCourse {
  title: string;
  modules: Array<{
    title: string;
    lessons: Array<{ title: string; identifier: string; href?: string }>;
  }>;
}

export function parseScormManifestXml(xml: string): ParsedScormCourse {
  const cleaned = String(xml || '').trim();
  if (!cleaned.includes('<manifest') || !cleaned.includes('<organization')) {
    throw new BadRequestException(
      'Invalid SCORM manifest XML: missing <manifest> or <organization>',
    );
  }

  const resources = new Map<string, string>();
  const resourceRegex = /<resource\b([^>]*)>/gi;
  let resMatch: RegExpExecArray | null;
  while ((resMatch = resourceRegex.exec(cleaned)) !== null) {
    const attrs = resMatch[1];
    const idMatch = attrs.match(/\bidentifier=["']([^"']+)["']/i);
    const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
    if (idMatch && hrefMatch) {
      resources.set(idMatch[1], unescapeXml(hrefMatch[1]));
    }
  }

  const orgTitleMatch = cleaned.match(
    /<organization\b[^>]*>[\s\S]*?<title>([\s\S]*?)<\/title>/i,
  );
  const courseTitle =
    unescapeXml(orgTitleMatch?.[1]?.trim() || '') || 'Imported SCORM Course';

  // Extract top-level module <item> blocks or flat SCO <item> nodes
  const orgBodyMatch = cleaned.match(
    /<organization\b[^>]*>([\s\S]*?)<\/organization>/i,
  );
  const orgBody = orgBodyMatch?.[1] || cleaned;

  const moduleBlocks: ParsedScormCourse['modules'] = [];
  const childItemRegex =
    /<item\b([^>]*)>\s*<title>([\s\S]*?)<\/title>([\s\S]*?)<\/item>/gi;

  // Check if <organization> has nested module containers (<item> without identifierref containing inner <item>s)
  const leafItems: Array<{ title: string; identifier: string; href?: string }> = [];
  const nestedItemRegex =
    /<item\b([^>]*\bidentifier=["']([^"']+)["'][^>]*)>\s*<title>([\s\S]*?)<\/title>/gi;

  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = nestedItemRegex.exec(orgBody)) !== null) {
    const attrs = itemMatch[1];
    const identifier = itemMatch[2];
    const title = unescapeXml(itemMatch[3].trim());
    const refMatch = attrs.match(/\bidentifierref=["']([^"']+)["']/i);
    if (refMatch) {
      leafItems.push({
        title: title || identifier,
        identifier,
        href: resources.get(refMatch[1]),
      });
    }
  }

  if (leafItems.length === 0) {
    let fallbackMatch: RegExpExecArray | null;
    while ((fallbackMatch = childItemRegex.exec(orgBody)) !== null) {
      const attrs = fallbackMatch[1];
      const title = unescapeXml(fallbackMatch[2].trim());
      const idMatch = attrs.match(/\bidentifier=["']([^"']+)["']/i);
      const refMatch = attrs.match(/\bidentifierref=["']([^"']+)["']/i);
      if (title) {
        leafItems.push({
          title,
          identifier: idMatch?.[1] || `sco_${leafItems.length + 1}`,
          href: refMatch ? resources.get(refMatch[1]) : undefined,
        });
      }
    }
  }

  if (leafItems.length === 0) {
    throw new BadRequestException(
      'No launchable SCORM <item> entries found inside <organization>',
    );
  }

  moduleBlocks.push({
    title: 'Imported SCORM Modules',
    lessons: leafItems,
  });

  return {
    title: courseTitle,
    modules: moduleBlocks,
  };
}

@Injectable()
export class ScormAdapter {
  constructor(private readonly courseService: CourseService) {}

  async exportCoursePackage(tenantId: string, courseId: string) {
    const detail = await this.courseService.getManagedCourseById(
      tenantId,
      courseId,
    );
    const course = detail.course;
    const safeSlug = String(course.slug || 'course').replace(/[^a-z0-9-_]/gi, '-');
    const orgId = `ORG-${safeSlug}`;

    const itemXmlParts: string[] = [];
    const resourceXmlParts: string[] = [];
    const entries: ZipEntry[] = [];

    let lessonCount = 0;

    for (const mod of detail.modules || []) {
      const modId = `MOD_${String(mod._id)}`;
      const lessonItems: string[] = [];

      for (const lesson of mod.lessons || []) {
        lessonCount += 1;
        const lessonId = String(lesson._id);
        const itemId = `ITEM_${lessonId}`;
        const resId = `RES_${lessonId}`;
        const href = `lessons/${lessonId}.html`;

        lessonItems.push(
          `        <item identifier="${escapeXml(itemId)}" identifierref="${escapeXml(resId)}">\n          <title>${escapeXml(String(lesson.title || 'Lesson'))}</title>\n        </item>`,
        );
        resourceXmlParts.push(
          `    <resource identifier="${escapeXml(resId)}" type="webcontent" adlcp:scormtype="sco" href="${href}">\n      <file href="${href}"/>\n      <file href="shared/scorm-api-bridge.js"/>\n    </resource>`,
        );

        const blockSummary = Array.isArray(lesson.content?.blocks)
          ? lesson.content.blocks
              .map((b: Record<string, any>) =>
                [b.title, b.subtitle, b.markdown, b.body, b.promptMarkdown, b.caption]
                  .filter(Boolean)
                  .join('\n'),
              )
              .filter(Boolean)
              .join('\n\n')
          : '';

        const bodyHtml = escapeXml(
          String(
            blockSummary ||
              lesson.content?.markdown ||
              lesson.content?.transcript ||
              lesson.content?.promptMarkdown ||
              `Lesson ${lessonCount}: ${lesson.title}`,
          ),
        );

        const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(String(lesson.title || 'Lesson'))}</title>
  <script src="../shared/scorm-api-bridge.js"></script>
</head>
<body onload="window.OpenLmsScormBridge?.complete()" style="font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;line-height:1.6;">
  <h1>${escapeXml(String(lesson.title || 'Lesson'))}</h1>
  <p style="color:#64748b;font-size:0.875rem;">Course: ${escapeXml(String(course.title || ''))} · Module: ${escapeXml(String(mod.title || ''))}</p>
  <pre style="white-space:pre-wrap;font-family:inherit;background:#f8fafc;padding:1rem;border-radius:8px;">${bodyHtml}</pre>
</body>
</html>`;
        entries.push({ name: href, content: Buffer.from(htmlDoc, 'utf8') });
      }

      if (lessonItems.length > 0) {
        itemXmlParts.push(
          `      <item identifier="${escapeXml(modId)}">\n        <title>${escapeXml(String(mod.title || 'Module'))}</title>\n${lessonItems.join('\n')}\n      </item>`,
        );
      }
    }

    const scormBridgeJs = `window.OpenLmsScormBridge = {
  findApi: function(win) {
    var attempts = 0;
    while (win && !win.API && win.parent && win.parent !== win && attempts < 10) {
      attempts += 1;
      win = win.parent;
    }
    return win && win.API ? win.API : null;
  },
  complete: function() {
    var api = this.findApi(window);
    if (!api) return;
    api.LMSInitialize('');
    api.LMSSetValue('cmi.core.lesson_status', 'completed');
    api.LMSCommit('');
    api.LMSFinish('');
  }
};`;

    const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="MANIFEST-${escapeXml(safeSlug)}" version="1.2"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="${escapeXml(orgId)}">
    <organization identifier="${escapeXml(orgId)}">
      <title>${escapeXml(String(course.title || 'OpenLMS Course'))}</title>
${itemXmlParts.join('\n')}
    </organization>
  </organizations>
  <resources>
${resourceXmlParts.join('\n')}
  </resources>
</manifest>`;

    entries.unshift(
      { name: 'imsmanifest.xml', content: Buffer.from(manifestXml, 'utf8') },
      {
        name: 'shared/scorm-api-bridge.js',
        content: Buffer.from(scormBridgeJs, 'utf8'),
      },
    );

    const buffer = buildZipBuffer(entries);
    return {
      filename: `${safeSlug}-scorm12.zip`,
      buffer,
      lessonCount,
      manifestXml,
    };
  }

  async importManifestAsCourse(
    tenantId: string,
    authorId: string,
    input: ImportScormManifestInput,
  ) {
    const parsed = parseScormManifestXml(input.manifestXml);
    const title = input.courseTitleOverride?.trim() || parsed.title;

    const course = await this.courseService.createCourse(tenantId, authorId, {
      title,
      subtitle: 'Imported via SCORM 1.2 / imsmanifest.xml adapter',
      description: `Course imported cleanly with ${parsed.modules.reduce((acc, m) => acc + m.lessons.length, 0)} SCO units.`,
      category: 'Enterprise / SCORM',
      tags: ['scorm', 'imported'],
      level: 'all-levels',
      language: 'en',
      accessType: CourseAccessType.FREE,
      price: 0,
      currency: 'USD',
      completionRule: CompletionRule.ALL_LESSONS,
      certificateEnabled: true,
    });

    const courseId = String(course._id);
    let modulesCreated = 0;
    let lessonsCreated = 0;

    for (const [mIdx, mod] of parsed.modules.entries()) {
      const createdMod = await this.courseService.addModule(tenantId, courseId, {
        title: mod.title,
        description: 'SCORM imported unit module',
        sequence: mIdx + 1,
        status: ModuleStatus.UNLOCKED,
        isFreePreview: false,
      });
      modulesCreated += 1;

      for (const [lIdx, lesson] of mod.lessons.entries()) {
        await this.courseService.addLesson(
          tenantId,
          courseId,
          String(createdMod._id),
          {
            title: lesson.title,
            sequence: lIdx + 1,
            durationSeconds: 300,
            isPreview: false,
            isMandatory: true,
            resources: [],
            content: {
              type: LessonType.ARTICLE,
              markdown: [
                `# ${lesson.title}`,
                '',
                `Imported from SCORM identifier \`${lesson.identifier}\`.`,
                lesson.href ? `Original launch resource: \`${lesson.href}\`` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          },
        );
        lessonsCreated += 1;
      }
    }

    return {
      courseId,
      courseSlug: course.slug,
      title: course.title,
      modulesCreated,
      lessonsCreated,
    };
  }
}
