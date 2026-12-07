# OpenLMS

An open-source, customizable Learning Management System (LMS) designed for any learning domain — from management, operations, design, and humanities to engineering and compliance.

## Monorepo Structure

```text
OpenLMS/
├── apps/
│   ├── api/            # NestJS + MongoDB (Mongoose) backend API
│   └── web/            # Next.js (App Router) + Tailwind CSS frontend
├── packages/
│   ├── types/          # @openlms/types — shared enums, RBAC roles, and domain types
│   └── tsconfig/       # @openlms/tsconfig — shared TypeScript configurations
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

## Getting Started

### Prerequisites

- Node.js >= 20
- `pnpm` (`10.x`)
- MongoDB (local or Atlas URI configured in `apps/api/.env.development`)

### Install Dependencies

```bash
pnpm install
```

### Run Development Servers

Run both Next.js (`http://localhost:3000`) and NestJS (`http://localhost:4000`) together:

```bash
pnpm dev
```

Or run individually:

```bash
pnpm dev:api   # NestJS API on :4000 (Swagger at /api)
pnpm dev:web   # Next.js app on :3000
```

### Build, Typecheck & Test

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```
