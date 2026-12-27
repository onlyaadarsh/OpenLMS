import { NextRequest, NextResponse } from 'next/server';
import { PublicContactInquirySchema } from '@openlms/types';
import { themeConfig } from '../../../../theme.config';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(req: NextRequest) {
  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';

  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        error:
          'Too many requests. Please wait a few minutes or message us on WhatsApp.',
      },
      { status: 429 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  // Silent honeypot check for spam bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true });
  }

  const parsed = PublicContactInquirySchema.safeParse({
    name: body.name,
    email: body.email,
    phone:
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : undefined,
    topic:
      typeof body.topic === 'string' && body.topic.trim()
        ? body.topic.trim()
        : undefined,
    message: body.message,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return NextResponse.json(
      { error: firstIssue || 'Please check the form fields and try again.' },
      { status: 400 },
    );
  }

  const { name, email, phone, topic, message } = parsed.data;
  const resolvedTopic = topic || 'General Enquiry';

  // Path 1: Send directly via Resend when both RESEND_API_KEY and CONTACT_INBOX_EMAIL are configured
  const resendKey = process.env.RESEND_API_KEY;
  const recipients = (process.env.CONTACT_INBOX_EMAIL || '')
    .split(',')
    .map((addr) => addr.trim())
    .filter(Boolean);

  if (resendKey && recipients.length > 0) {
    const fromEmail =
      process.env.CONTACT_FROM_EMAIL || 'ClassRoot <onboarding@resend.dev>';

    try {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: recipients,
          reply_to: email,
          subject: `[ClassRoot Contact] ${resolvedTopic} — ${name}`,
          text: [
            `Name: ${name}`,
            `Email: ${email}`,
            phone ? `Phone / WhatsApp: ${phone}` : null,
            `Topic: ${resolvedTopic}`,
            '',
            message,
          ]
            .filter((line) => line !== null)
            .join('\n'),
          html: `
            <div style="font-family:Inter,system-ui,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fafafa;">
              <div style="background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:24px;">
                <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;color:#059669;">ClassRoot Contact Inquiry</p>
                <h2 style="margin:0 0 16px;font-size:20px;color:#09090b;">${escapeHtml(resolvedTopic)}</h2>
                <p style="margin:4px 0;font-size:14px;"><strong>Name:</strong> ${escapeHtml(name)}</p>
                <p style="margin:4px 0;font-size:14px;"><strong>Email:</strong> ${escapeHtml(email)}</p>
                ${phone ? `<p style="margin:4px 0;font-size:14px;"><strong>Phone / WhatsApp:</strong> ${escapeHtml(phone)}</p>` : ''}
                <div style="margin-top:16px;padding:16px;background:#f4f4f5;border-radius:12px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(message)}</div>
              </div>
            </div>
          `,
        }),
      });

      if (resendRes.ok) {
        return NextResponse.json({ ok: true });
      }
    } catch {
      // Fall through to backend API SMTP delivery
    }
  }

  // Path 2: Forward to ClassRoot API (uses typed `contact.inboxEmails` config + SMTP)
  const apiUrl = (
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV !== 'production'
      ? 'http://localhost:4000'
      : 'https://api.classroot.in')
  ).replace(/\/$/, '');

  try {
    const apiRes = await fetch(`${apiUrl}/api/v1/notifications/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed.data),
    });

    if (apiRes.ok) {
      const result = (await apiRes.json().catch(() => null)) as {
        status?: string;
      } | null;
      if (result?.status !== 'failed') {
        return NextResponse.json({ ok: true });
      }
    }
  } catch {
    // Fall through to friendly error response
  }

  return NextResponse.json(
    {
      error: `We couldn't send your message right now. Please chat with us on WhatsApp or email ${themeConfig.brand.helpEmail} directly.`,
    },
    { status: 502 },
  );
}
