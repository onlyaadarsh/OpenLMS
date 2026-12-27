import type { SVGProps } from 'react';

/**
 * ClassRoot open-book mark — rounded obsidian badge with emerald open-book stroke.
 * Colors automatically inherit from `theme.config.ts` via Tailwind tokens.
 */
export function BrandLogoMark({
  className = 'h-9 w-9',
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <rect width="40" height="40" rx="11" className="fill-ink-950" />
      <path
        d="M20 14.2C18.5 12.8 16.4 12.1 13.7 12.1C12.7 12.1 12 12.8 12 13.8V24.9C12 25.9 12.7 26.6 13.7 26.6C16.4 26.6 18.5 27.3 20 28.7M20 14.2C21.5 12.8 23.6 12.1 26.3 12.1C27.3 12.1 28 12.8 28 13.8V24.9C28 25.9 27.3 26.6 26.3 26.6C23.6 26.6 21.5 27.3 20 28.7M20 14.2V28.7"
        className="stroke-brand-400"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
