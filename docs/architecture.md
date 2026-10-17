# Architecture

TruthLens AI is split into a React client and an Express API. The client owns presentation and form state; the server owns provider access, validation, account authorization, analysis, and persistence. Provider secrets are read only by the server.

## Request flow

```text
Browser
  └── Vite during development (/api proxy)
      └── Express API
          ├── Validate request and session
          ├── Retrieve public article text safely when requested
          ├── Retrieve evidence from configured search providers
          ├── Optionally use the configured LLM with retrieved records
          ├── Validate source references and assessment output
          └── Persist owner-scoped reports and evidence in MongoDB
```

The analysis service keeps search retrieval and model reasoning separate. Provider results are normalized and deduplicated before assessment. A model can cite only records supplied to it; source references are checked against those retrieved records before results are returned or stored. Inadequate evidence remains inconclusive. Without a search provider, the server returns an actionable configuration error—there is no simulated-success fallback.

## Client

`client/src` contains the React application:

- `pages/` — home, authentication, and dashboard screens.
- `components/` — shared UI primitives, account controls, landing-page sections, and report components.
- `hooks/` — shared stateful React hooks.
- `layouts/` — page-level layout.
- `services/` — typed API requests.
- `types/` — client response and domain types.
- `utils/` — form schemas, class-name helpers, and browser-local face detection.
- `assets/` — global CSS and theme styling.

`client/public/mediapipe/` contains the optional local face-detection model, its WebAssembly runtime, and the upstream license. These large static assets are loaded only when a user explicitly starts face detection; they are not part of ordinary API analysis.

## Server

`server/src` contains the API and domain logic:

- `app.ts`, `index.ts` — Express middleware setup and process startup.
- `routes/`, `controllers/` — endpoint registration and HTTP handlers.
- `config/`, `validators/`, `middleware/` — validated environment configuration, request schemas, authentication, origin checks, and error handling.
- `models/` — Mongoose schemas and indexes.
- `search/` — search-provider adapters.
- `ai/` — evidence-bound assessment and saved-report Q&A.
- `articles/` — bounded public-page retrieval and metadata extraction.
- `evidence/`, `claims/`, `verification/` — evidence types, image checks, and verdict/strength rules.
- `services/` — analysis orchestration, image provider integrations, and bounded provider HTTP.
- `reports/` — PDF generation.
- `utils/`, `types/` — shared server helpers and Express session types.
- `evaluation/` — explicitly synthetic fixtures and deterministic validation-layer metrics.
- `tests/` — unit/API tests and optional MongoDB-backed ownership tests.

The `Verification` model uses the existing MongoDB `analyses` collection for compatibility with stored history.

## Tests, tools, and deployment files

- `tests/e2e/` — Playwright user-flow tests.
- `docs/` — project and architecture documentation.
- Root `package.json` and `package-lock.json` — reproducible npm scripts and dependencies.
- Root `vite.config.ts`, `tsconfig*.json`, `vitest.config.ts`, and `playwright.config.ts` — tool configurations kept at the repository root so each tool can use the same project layout.
- `.env.example` — names and safe placeholders for backend configuration; copy to an untracked `.env` for local secrets.
- `vercel.json`, `render.yaml` — deployment templates for the client and API.

Generated output (`node_modules/`, `dist/`, `dist-server/`, Playwright reports, and test results) is not source and should not be hand-edited.
