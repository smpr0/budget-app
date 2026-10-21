# Budget App

A personal finance and budgeting app for web and (soon) mobile. It's a Turborepo monorepo:

- `apps/web`: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui
- `packages/core`: shared business logic (money, budgets), used by every app
- `tooling/typescript`: shared TypeScript config

## Getting started

Requirements: Node.js 22+ and pnpm.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open http://localhost:3000.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the dev servers |
| `pnpm build` | Production build of every app |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run the TypeScript compiler |
| `pnpm test` | Run unit tests (Vitest) |

All commands run through Turborepo across every workspace. Target one with `pnpm --filter <name> <script>`.

See [CLAUDE.md](CLAUDE.md) for conventions and the roadmap.
