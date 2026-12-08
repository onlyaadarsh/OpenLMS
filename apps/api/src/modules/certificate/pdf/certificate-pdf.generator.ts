import { Injectable } from '@nestjs/common';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type RGB } from 'pdf-lib';
import * as QRCode from 'qrcode';
import { parseColorToRgb } from '@openlms/theme';
import type { CertificateTemplateConfig } from '@openlms/types';

export interface GenerateCertificatePdfInput {
  credentialId: string;
  recipientName: string;
  courseTitle: string;
  academyName: string;
  issuedAt: Date;
  verifyUrl: string;
  primaryColor?: string;
  template: CertificateTemplateConfig;
}

function toPdfRgb(color: string | undefined, fallback: RGB): RGB {
  if (!color) return fallback;
  try {
    const { r, g, b } = parseColorToRgb(color);
    return rgb(r / 255, g / 255, b / 255);
  } catch {
    return fallback;
  }
}

function sanitizeWinAnsiText(raw: string): string {
  return String(raw || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\xFF]/g, '');
}

@Injectable()
export class CertificatePdfGenerator {
  async generateQrSvg(verifyUrl: string): Promise<string> {
    return QRCode.toString(verifyUrl, {
      type: 'svg',
      margin: 1,
      width: 140,
    });
  }

  async generatePdfBuffer(input: GenerateCertificatePdfInput): Promise<Buffer> {
    const isLandscape = input.template.orientation !== 'portrait';
    const pageW = isLandscape ? 841.89 : 595.28;
    const pageH = isLandscape ? 595.28 : 841.89;

    const accent = toPdfRgb(
      input.template.accentColor || input.primaryColor,
      rgb(37 / 255, 99 / 255, 235 / 255),
    );
    const inkDark = rgb(15 / 255, 23 / 255, 42 / 255);
    const inkMuted = rgb(71 / 255, 85 / 255, 105 / 255);
    const borderSoft = rgb(203 / 255, 213 / 255, 225 / 255);
    const paperIvory = rgb(1, 253 / 255, 249 / 255);

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([pageW, pageH]);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // Ivory paper background & double frame border
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: paperIvory,
    });

    page.drawRectangle({
      x: 24,
      y: 24,
      width: pageW - 48,
      height: pageH - 48,
      borderColor: accent,
      borderWidth: 5,
    });

    page.drawRectangle({
      x: 34,
      y: 34,
      width: pageW - 68,
      height: pageH - 68,
      borderColor: borderSoft,
      borderWidth: 1,
    });

    const drawCentered = (
      text: string,
      y: number,
      size: number,
      font: PDFFont,
      color: RGB,
    ) => {
      const safe = sanitizeWinAnsiText(text);
      const width = font.widthOfTextAtSize(safe, size);
      page.drawText(safe, {
        x: Math.max(48, (pageW - width) / 2),
        y,
        size,
        font,
        color,
      });
    };

    const topCursor = pageH - 92;
    drawCentered(input.academyName.toUpperCase(), topCursor, 12, fontBold, accent);
    drawCentered(
      input.template.title || 'Certificate of Completion',
      topCursor - 42,
      28,
      fontBold,
      inkDark,
    );
    drawCentered(
      input.template.subtitle || 'This is to certify that',
      topCursor - 88,
      14,
      fontRegular,
      inkMuted,
    );
    drawCentered(input.recipientName, topCursor - 134, 32, fontBold, inkDark);

    // Divider line under recipient name
    page.drawLine({
      start: { x: pageW * 0.25, y: topCursor - 152 },
      end: { x: pageW * 0.75, y: topCursor - 152 },
      thickness: 1.5,
      color: accent,
    });

    drawCentered(
      'has successfully completed the program',
      topCursor - 182,
      14,
      fontRegular,
      inkMuted,
    );
    drawCentered(input.courseTitle, topCursor - 216, 20, fontBold, accent);

    // Footer metadata
    const footerY = 128;
    const issuedDateStr = input.issuedAt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    page.drawText('ISSUED ON', {
      x: 68,
      y: footerY,
      size: 10,
      font: fontBold,
      color: inkDark,
    });
    page.drawText(sanitizeWinAnsiText(issuedDateStr), {
      x: 68,
      y: footerY - 16,
      size: 12,
      font: fontRegular,
      color: inkDark,
    });
    page.drawText(sanitizeWinAnsiText(`Credential ID: ${input.credentialId}`), {
      x: 68,
      y: footerY - 38,
      size: 10,
      font: fontBold,
      color: inkMuted,
    });

    if (input.template.signatoryName || input.template.signatoryTitle) {
      const sigX = isLandscape ? pageW * 0.42 : pageW * 0.48;
      page.drawLine({
        start: { x: sigX, y: footerY - 6 },
        end: { x: sigX + 170, y: footerY - 6 },
        thickness: 1,
        color: borderSoft,
      });

      if (input.template.signatoryName) {
        const sigName = sanitizeWinAnsiText(input.template.signatoryName);
        const w = fontBold.widthOfTextAtSize(sigName, 11);
        page.drawText(sigName, {
          x: sigX + Math.max(0, (170 - w) / 2),
          y: footerY - 22,
          size: 11,
          font: fontBold,
          color: inkDark,
        });
      }

      if (input.template.signatoryTitle) {
        const sigTitle = sanitizeWinAnsiText(input.template.signatoryTitle);
        const w = fontRegular.widthOfTextAtSize(sigTitle, 9);
        page.drawText(sigTitle, {
          x: sigX + Math.max(0, (170 - w) / 2),
          y: footerY - 36,
          size: 9,
          font: fontRegular,
          color: inkMuted,
        });
      }
    }

    if (input.template.showQrVerification !== false) {
      const qrPng = await QRCode.toBuffer(input.verifyUrl, {
        type: 'png',
        margin: 1,
        width: 160,
      });
      const qrImage = await pdfDoc.embedPng(qrPng);
      const qrX = pageW - 148;
      const qrY = 74;
      page.drawImage(qrImage, {
        x: qrX,
        y: qrY,
        width: 76,
        height: 76,
      });
      page.drawText('Scan to verify', {
        x: qrX + 11,
        y: qrY - 12,
        size: 8,
        font: fontRegular,
        color: inkMuted,
      });
    }

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }
}
