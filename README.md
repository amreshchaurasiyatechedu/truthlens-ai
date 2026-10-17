# TruthLens AI

<div align="center">

### See Beyond the Claim. Discover the Truth.

**An evidence-first workspace for investigating online claims.**

TruthLens AI brings retrieved sources, context, and uncertainty into one place—so people can inspect the evidence instead of relying on a black-box answer.

</div>

> **Prototype notice:** TruthLens is a research aid, not an authority. Provider results and AI assessments can be incomplete or wrong. Reports distinguish retrieved material from AI interpretation, and the application does not invent sources when evidence is missing.

## Contents

- [Why TruthLens](#why-truthlens)
- [How it works](#how-it-works)
- [Features](#features)
- [Technology](#technology)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Images and face-region detection](#images-and-face-region-detection)
- [Commands and testing](#commands-and-testing)
- [Privacy and limitations](#privacy-and-limitations)
- [API and deployment](#api-and-deployment)
- [Troubleshooting](#troubleshooting)

## Why TruthLens

Online claims often arrive without enough context to judge them. TruthLens helps users investigate a claim by finding published fact-checks and, when configured, web-search results. It keeps original links visible and makes clear where evidence ends and AI-generated interpretation begins.

**No invented citations. No false certainty. No claim that an AI opinion is proof.**

## How it works

```mermaid
flowchart LR
    A[Claim or public article URL] --> B[Validate input]
    B --> C[Retrieve records from configured search providers]
    C --> D[Normalize and deduplicate returned sources]
    D --> E{LLM configured?}
    E -- Yes --> F[Compare claim with retrieved records]
    E -- No --> G[Show retrieved records without AI assessment]
    F --> H[Validate citations against retrieved sources]
    G --> I[Display sources, context, and limitations]
    H --> I
    I --> J[Optional private report history]
```

The result depends on the providers configured for the installation. TruthLens can start without provider credentials, but **live claim searches require at least one real search provider**. MongoDB must be reachable for the API to start. The landing-page sample report is illustrative, not a live analysis.

## Features

- Accepts claim text and public article URLs for evidence searches.
- Retrieves fact-checks from Google Fact Check Tools and, optionally, web results from a Tavily-compatible endpoint.
- Optionally extracts checkable claims and compares retrieved records with an OpenAI-compatible LLM. AI output is interpretation of provider-returned material, not independent proof.
- Validates citations against retrieved source records; inadequate evidence remains inconclusive.
- Supports account registration, private report history, saved reports, evidence-grounded report Q&A, and PDF exports.
- Inspects supported images locally for integrity and available metadata. Optional OCR and external image analysis are separate, consent-gated provider requests.
- Offers optional browser-local face-region detection. It does not use the camera, identify people, or upload the image for that check.

## Technology

| Area | Tools |
| --- | --- |
| Web client | React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Framer Motion, Lucide React, Recharts |
| API and storage | Node.js, Express, TypeScript, MongoDB, Mongoose, bcrypt, Mongo-backed cookie sessions |
| Security | Helmet, rate limiting, CORS allowlisting, request validation, ownership checks, bounded public-URL retrieval |
| Testing | Vitest, Supertest, Playwright |
| Optional vision | MediaPipe Tasks Vision, local BlazeFace model, browser WebAssembly |

## Project layout

```text
.
├── client/
│   ├── public/mediapipe/     Bundled model, WASM runtime, and license
│   └── src/
│       ├── assets/           Global styles
│       ├── components/       Shared UI, landing, account, and report components
│       ├── hooks/            React hooks
│       ├── layouts/          Page layouts
│       ├── pages/            Home, authentication, and dashboard
│       ├── services/         Typed API client
│       ├── types/            Frontend API types
│       └── utils/            Validation and browser helpers
├── server/src/
│   ├── ai/                   LLM assessment and report Q&A
│   ├── articles/             Safe public article retrieval
│   ├── claims/               Image inspection
│   ├── config/               Environment validation
│   ├── controllers/          HTTP handlers
│   ├── evaluation/           Labeled synthetic evaluation fixtures
│   ├── evidence/             Evidence types and normalization
│   ├── middleware/           Authentication, request guards, and errors
│   ├── models/               Mongoose models
│   ├── reports/              PDF generation
│   ├── routes/               API routes
│   ├── search/               Search-provider adapters
│   ├── services/             Analysis and provider HTTP services
│   ├── tests/                Unit, API, and optional Mongo integration tests
│   ├── validators/           Request schemas
│   └── verification/         Verdict and evidence-strength logic
├── tests/e2e/                Playwright browser tests
├── docs/                     Architecture notes
├── .env.example              Environment-variable template
├── package.json              Workspace scripts and dependencies
└── *config files             Root-level Vite, TypeScript, Vitest, Playwright, and deploy config
```

Root configuration files stay at the project root because npm scripts, Vite, TypeScript, Playwright, Vercel, and Render expect or are configured to use them there. Generated directories such as `node_modules/`, `dist/`, `dist-server/`, `test-results/`, and `playwright-report/` are build or test output; they are not source code. See [docs/architecture.md](./docs/architecture.md) for the detailed component map.

## Run locally

### Requirements

- Node.js 20 or newer
- npm
- A running local MongoDB instance, or a MongoDB connection string

### Install and configure

From the project root in PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
```

Open `.env` and set:

1. `MONGODB_URI` to your local MongoDB or Atlas connection string.
2. `SESSION_SECRET` to a private random value of at least 32 characters.
3. At least one real search provider key to enable live searches:
   - `GOOGLE_FACT_CHECK_API_KEY` for Google Fact Check Tools, with that API enabled in the associated Google Cloud project; or
   - `WEB_SEARCH_API_KEY` for the Tavily-compatible API. Set `WEB_SEARCH_API_URL` too if you are using a compatible endpoint other than the default.
4. Optionally, `LLM_API_KEY`, `LLM_API_URL`, and `LLM_MODEL` for claim extraction, evidence comparisons, report Q&A, and opt-in image text extraction.

Keep `.env` private. Do not put provider keys in frontend variables or commit them. The app can start without provider keys, but will clearly report that live search is unavailable rather than inventing results. LLM use is optional; without it, the app does not provide AI claim extraction or AI evidence comparison.

### Start the app

```powershell
npm run dev
```

Open <http://localhost:5173>. The Vite development server proxies `/api` requests to the Express API on port 3000. Leave the terminal running while you use the app; press **Ctrl+C** in that terminal to stop both processes.

Check API readiness at <http://localhost:3000/api/health> or through the frontend proxy at <http://localhost:5173/api/health>. The response reports whether MongoDB and each provider are configured; it does not reveal provider secrets.

## Try a verification

1. Enter a specific factual statement in **Text claim**, or switch to **Article URL** and submit a public HTTP or HTTPS article link.
2. Select **Verify Claim**. A configured search provider is required for live results.
3. Review returned source titles, publishers, dates, excerpts, direct links, and limitations. Open the original source before relying on a summary.
4. Treat any AI assessment as interpretation, not a definitive truth verdict. A missing or weak evidence base should remain insufficient.
5. Sign in to keep a report in your account history. Anonymous claim searches are not saved.

An article URL is fetched by the server only after URL, DNS, redirect, and public-IP checks. The fetch is bounded and read-only: it does not execute page scripts or bypass logins, paywalls, or access controls. If retrieval fails, paste the relevant text instead.

## Images and face-region detection

Image inspection requires a signed-in user. JPG, PNG, and WebP uploads are checked in memory for file integrity, dimensions, and available metadata. Uploaded image bytes are not stored by TruthLens.

- **Text extraction (OCR)** sends the image to the configured LLM only after the user opts in. Review OCR output before using it.
- **Reverse-image search and image forensics** are optional external integrations. They receive the image only after a separate consent choice and only if configured.
- **Face-region detection** runs locally after the user chooses the feature. It uses Chrome's experimental detector when available and otherwise loads the bundled MediaPipe model/runtime on first use. It does not request camera access or send the image to a server for face detection. It only highlights possible regions; it cannot identify a person or prove authenticity. The model and WASM assets are about 13.2 MB combined.

Image metadata can be edited and does not establish authenticity. No image detector reliably catches every manipulated or AI-generated image.

## Commands and testing

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite frontend and Express API together |
| `npm run dev:client` | Start only the frontend |
| `npm run dev:server` | Start only the API |
| `npm run build` | Type-check and build both frontend and API |
| `npm test` | Run Vitest unit and API tests |
| `npm run test:e2e` | Run Playwright browser tests |
| `npm run evaluate` | Run the deterministic synthetic-fixture evaluation |
| `npm start` | Start the built API; run `npm run build:server` first |

The tests cover provider adapters and failures, evidence normalization, verdict and citation validation, insufficient-evidence handling, URL safety, image checks, authentication and access control, dashboard calculations, and core browser workflows.

The MongoDB ownership integration suite is optional. Run it only against a **dedicated disposable test database** by setting `MONGODB_TEST_URI`; never point it at a production or personal database.

`npm run evaluate` uses four explicitly simulated `.test`-domain fixtures to check the evidence-validation layer. Its verdict-agreement, citation-reference, and abstention metrics describe only those fixtures. They are not live-provider results, factual accuracy, or a model benchmark.

## Privacy and limitations

- Passwords are bcrypt-hashed. Sessions are stored in MongoDB and use HttpOnly cookies with a seven-day expiry.
- Private reports, evidence, saved-report state, and exports are scoped to the signed-in owner. Deleting a report deletes its saved reference and associated evidence; deleting an account removes its reports and evidence.
- Signed-in text reports retain submitted text until deleted. Article reports keep the validated URL and available metadata, not a copy of the full fetched article. Image bytes are not retained by TruthLens.
- Claims are sent to configured search providers. If an LLM is enabled, claims and retrieved records are also sent to that provider when an AI feature is requested. Review each provider's privacy and retention terms.
- Evidence strength (Low, Moderate, or Strong) is qualitative and separate from the verdict. It is not a probability or accuracy score.
- Provider output may be incomplete or incorrect. A source's popularity, domain, or publisher name alone does not prove a claim.

## API and deployment

The API is served under `/api`. Main route groups include:

- **Health:** `GET /health`
- **Authentication and account:** `/auth/*`, `/account/*`
- **Verification and evidence:** `/analyze`, `/verifications/*`, `/history/*`
- **Dashboard and saved reports:** `/dashboard/*`, `/saved-reports/*`
- **Image inspection:** `POST /extract-image`

Private routes require a valid session and enforce resource ownership. `GET /health` reports service readiness without exposing secrets. See `server/src/routes/index.ts` and `server/src/controllers/api.controller.ts` for route definitions and request handling.

Deployment configuration is provided for Vercel (frontend) and Render (API):

1. Deploy the API and configure Atlas access, `MONGODB_URI`, a strong `SESSION_SECRET`, `COOKIE_SECURE=true`, and the exact production `CLIENT_ORIGIN`.
2. Add provider credentials in the API host's secret/environment settings, not in frontend source.
3. Deploy the frontend and set `VITE_API_URL` to the public API origin.
4. Test HTTPS cookies, CORS, MongoDB connectivity, and provider readiness against the deployed URLs.

The deployment templates are starting points, not evidence that the application has already been deployed. Production operations also need provider quotas, spending limits, monitoring, backups, and appropriate network egress restrictions.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| API fails to start | Confirm MongoDB is running and `MONGODB_URI` points to a reachable database. |
| “Provider key needed” | Add a real search key to backend `.env`, then restart `npm run dev`. |
| AI assessment is unavailable | Configure a compatible LLM endpoint and key. Search can work without the LLM. |
| Login/session does not persist | Check database connectivity and cookie settings. Use `COOKIE_SECURE=true` only with HTTPS. |
| Article URL is rejected | The URL must resolve to a public destination and return readable content; paste the article text if it cannot be retrieved safely. |
| Face detection is unavailable | Use a browser with WebAssembly support. The optional local model is loaded only after clicking the face-detection control. |

---

**TruthLens AI is a prototype for transparent evidence investigation—not a replacement for source review, expert judgment, or professional fact-checking.**
