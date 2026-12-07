import { CourseType, Role } from '@openlms/types';
import { ApiStatusBadge } from '@/components/ApiStatusBadge';

const sampleCategories = [
  'Management & Leadership',
  'Finance & Operations',
  'Design & Creative Arts',
  'Soft Skills & Communication',
  'Software & Engineering',
  'Healthcare & Compliance',
];

export default function HomePage() {
  const apiDocsUrl =
    (process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000') +
    '/api';

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-6 py-16">
      <div className="space-y-12">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
              OL
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                OpenLMS
              </h1>
              <p className="text-xs text-slate-500">
                Open-Source &amp; Customizable LMS
              </p>
            </div>
          </div>
          <ApiStatusBadge />
        </header>

        <section className="space-y-5">
          <span className="inline-block rounded-md bg-slate-900/5 px-3 py-1 text-xs font-medium text-slate-700">
            Monorepo Workspace Ready
          </span>
          <h2 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Build learning experiences for every discipline — not just tech.
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-slate-600">
            OpenLMS is designed to be modular, extensible, and easy to integrate.
            Launch structured courses across management, business, arts, compliance,
            or engineering using a shared TypeScript monorepo powered by Next.js,
            NestJS, and MongoDB.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={apiDocsUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Open API Swagger Docs
            </a>
            <span className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600">
              Web: <code className="font-mono text-slate-900">apps/web</code> · API:{' '}
              <code className="font-mono text-slate-900">apps/api</code>
            </span>
          </div>
        </section>

        <section className="grid gap-6 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              Any Course Domain
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Designed beyond technical tutorials so organizations and educators can
              teach any subject.
            </p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {sampleCategories.slice(0, 4).map((category) => (
                <li
                  key={category}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                >
                  {category}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              Shared Workspace Types
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Frontend and backend share contracts via{' '}
              <code className="font-mono text-xs">@openlms/types</code>.
            </p>
            <div className="mt-3 space-y-1 text-xs text-slate-600">
              <p>
                Access modes:{' '}
                <code className="font-mono text-slate-900">
                  {Object.values(CourseType).join(', ')}
                </code>
              </p>
              <p>
                RBAC roles:{' '}
                <code className="font-mono text-slate-900">
                  {Object.values(Role).join(', ')}
                </code>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              NestJS + MongoDB Core
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Existing authentication, RBAC, courses, chapters, quizzes, payments,
              and storage modules preserved in <code className="font-mono text-xs">apps/api</code>.
            </p>
          </div>
        </section>
      </div>

      <footer className="mt-16 border-t border-slate-200 pt-6 text-xs text-slate-500">
        OpenLMS Monorepo · Next.js App Router + NestJS + Mongoose
      </footer>
    </main>
  );
}
