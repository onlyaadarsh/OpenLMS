import { ImageResponse } from 'next/og';
import { themeConfig } from '../../theme.config';

export const runtime = 'edge';
export const alt = `${themeConfig.brand.name} — Launch Your Online Coaching Academy with 0% Commission`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  const { primary, surface, ink } = themeConfig.colors;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: surface.dark,
          backgroundImage: `radial-gradient(circle at 80% 20%, ${primary[500]}33 0%, transparent 45%), radial-gradient(circle at 15% 85%, ${primary[500]}22 0%, transparent 40%)`,
          padding: '64px',
          color: '#FFFFFF',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
          <div
            style={{
              width: '60px',
              height: '60px',
              borderRadius: '16px',
              backgroundColor: '#141418',
              border: `1.5px solid ${primary[500]}44`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="36" height="36" viewBox="0 0 40 40" fill="none">
              <path
                d="M20 14.2C18.5 12.8 16.4 12.1 13.7 12.1C12.7 12.1 12 12.8 12 13.8V24.9C12 25.9 12.7 26.6 13.7 26.6C16.4 26.6 18.5 27.3 20 28.7M20 14.2C21.5 12.8 23.6 12.1 26.3 12.1C27.3 12.1 28 12.8 28 13.8V24.9C28 25.9 27.3 26.6 26.3 26.6C23.6 26.6 21.5 27.3 20 28.7M20 14.2V28.7"
                stroke={primary[400]}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div style={{ fontSize: '32px', fontWeight: 800, letterSpacing: '-0.02em' }}>
            {themeConfig.brand.name}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '920px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              fontSize: '20px',
              fontWeight: 600,
              color: primary[300],
            }}
          >
            Built for Teachers, Coaching Institutes &amp; Creators
          </div>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
            }}
          >
            Your academy. Your students.{' '}
            <span style={{ color: primary[400] }}>0% commission.</span>
          </div>
          <div style={{ fontSize: '24px', color: ink[400], lineHeight: 1.4 }}>
            Sell courses under your own brand, accept direct UPI &amp; card payments, and support students 24×7 with an AI doubt assistant.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(255,255,255,0.12)',
            paddingTop: '24px',
            fontSize: '18px',
            color: ink[400],
          }}
        >
          <span>classroot.in</span>
          <span>Start Free · No Credit Card Required</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
