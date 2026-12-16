# Lectra

**Lectra** (also written **Lectora** in the backend, containers, and database) is a self-hosted lecture
companion. It records lectures on a phone, transcribes them with a local Whisper service, turns the
transcript into study notes, and generates a two-speaker podcast-style review with Google Gemini.

The project is developed as a semester software project (`CPR_4B_DoD_Lectra`). It is a working
prototype: the backend processing pipeline is functional end to end, while several parts of the
mobile client are still being connected to the latest API.

---

## Table of contents

- [What it does](#what-it-does)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
- [Running the mobile app](#running-the-mobile-app)
- [Configuration](#configuration)
- [API overview](#api-overview)
- [Documentation](#documentation)
- [Project status](#project-status)
- [Development workflow](#development-workflow)
- [License](#license)

---

## What it does

| Area | Capability |
| --- | --- |
| **Capture** | Background audio recording with a live waveform, input level meter, and session clock. |
| **Organize** | Subjects (folders), lessons, and an "uncategorized" recents view. |
| **Offline-first client** | Recordings and metadata are stored locally in SQLite and on the device filesystem. |
| **Transcription** | Uploads audio to a self-hosted Whisper service, which processes it asynchronously and calls the API back with JSON. |
| **Study material** | Gemini generates structured lecture notes, a two-speaker podcast script, and synthesized audio (`podcast.wav`). |
| **Accounts** | Email/password accounts with JWT bearer authentication and per-user subjects. |
| **Self-hosting** | Docker Compose stack with PostgreSQL, the API, and the Whisper service. |

The normal flow is:

1. Record a lecture in the app.
2. Give the lesson a title and assign it to a subject.
3. Upload the audio. The API stores it and submits it to Whisper.
4. Whisper returns the transcript through an HTTP callback.
5. Gemini creates notes, then a podcast script, then TTS audio.
6. The mobile client can display the transcript and sync lesson metadata.

---

## Architecture

```mermaid
flowchart TB
    subgraph Device["Mobile device"]
        UI["Expo Router UI<br/>React Native"]
        LDB[("SQLite<br/>lectra.db")]
        LF[("Local files<br/>recordings / transcripts")]

        UI --> LDB
        UI --> LF
    end

    subgraph Host["Docker host"]
        API["ASP.NET Core API<br/>:8080 (host :5125)"]
        PG[("PostgreSQL 17")]
        VOL[("/var/recordings<br/>bind-mounted ./data")]
        WH["Whisper FastAPI service<br/>:8000"]

        API --> PG
        API --> VOL
        API -- "POST /transcribe" --> WH
        WH -- "multipart JSON callback" --> API
    end

    UI -- "HTTPS + JWT" --> API
    API -- "Google Gen AI SDK" --> GEM["Google Gemini<br/>notes · script · TTS"]
```

### Processing pipeline

```mermaid
sequenceDiagram
    participant App as Mobile app
    participant API as ASP.NET Core API
    participant Whisper as Whisper service
    participant Gemini as Google Gemini

    App->>API: POST /recordings/upload (audio + metadata)
    API->>API: Store audio under /var/recordings/{guid}/
    API->>Whisper: POST /transcribe (file, callback_url, job_id)
    Whisper-->>API: 202 Accepted (job accepted)
    API-->>App: RecordingDTO

    Whisper->>API: POST /processing/{id}/transcription-callback (JSON file)
    API->>API: Write transcript.json + transcript.txt
    API->>Gemini: Generate notes (gemini-3.5-flash-lite)
    Gemini-->>API: notes.txt
    API->>Gemini: Generate podcast script
    Gemini-->>API: script.txt
    API->>Gemini: Multi-speaker TTS
    Gemini-->>API: podcast.wav
```

The callback path currently performs the whole Gemini chain before responding. See
[Known limitations](docs/technical.md#13-known-limitations-and-technical-debt) for the operational
consequences.

---

## Technology stack

| Layer | Technology |
| --- | --- |
| Mobile client | Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6, Expo Router 58 |
| Client state/data | TanStack Query 5, Axios 1.22, `expo-sqlite` 58, `expo-audio` 58 |
| Client styling | NativeWind 4.2 (Tailwind CSS 3.4), dark theme |
| Backend | ASP.NET Core on .NET 10 (`net10.0`), controllers, minimal hosting model |
| Authentication | ASP.NET Core Identity (`IdentityUserContext<User, int>`), JWT bearer (HS256) |
| Data access | Entity Framework Core 10, Npgsql provider, snake_case naming convention |
| Database | PostgreSQL 17 |
| API documentation | Microsoft OpenAPI + Scalar (development only) |
| Speech-to-text | Self-hosted Whisper service (FastAPI, CTranslate2; `turbo` and `czechspeech` models) |
| AI generation | Google Gemini via `Google.GenAI` 2.3.0 (notes, script, TTS) |
| Containerization | Docker Compose v2, multi-stage API image, PostgreSQL, Whisper |

---

## Repository layout

```text
.
├── api/                        # ASP.NET Core Web API
│   ├── Controllers/            # Auth, subjects, recordings, processing, Gemini summaries
│   ├── Data/
│   │   ├── Entities/           # User, Subject, Recording, ProcessingResult, enums
│   │   ├── Configurations/     # EF Core entity configurations
│   │   └── Migrations/         # Generated EF Core migrations
│   ├── Models/                 # DTOs and entity-to-DTO mapping
│   ├── Services/               # Auth, recording, subject, processing, Whisper, Gemini
│   ├── Program.cs              # Application startup, auth, CORS, DI, migrations
│   ├── Dockerfile              # Production image (multi-stage, non-root)
│   └── Dockerfile.dev          # Development image (dotnet watch)
├── app/                        # Expo / React Native client
│   ├── src/app/                # Expo Router routes
│   ├── src/components/         # Reusable UI (record controls, folder cards, shared widgets)
│   ├── src/contexts/           # Auth context
│   ├── src/models/             # Local SQLite schema and domain types
│   ├── src/pages/              # Screen implementations
│   ├── src/services/           # API/database hooks and recorder service
│   └── app.json                # Expo configuration, permissions, plugins
├── docs/                       # Technical docs, API reference, development guide
├── scripts/                    # Developer convenience scripts
├── whisper/                    # Git submodule: the Whisper transcription service
├── docker-compose.yml          # Development stack
├── docker-compose.server.yml   # Server-oriented stack (external proxy network)
├── .prod                       # Production-oriented Compose reference
├── Makefile                    # Dev shortcuts
└── .env.example                # Backend environment template
```

`whisper/` is a **Git submodule**
([`Pandan51/whisper_audio-text`](https://github.com/Pandan51/whisper_audio-text)). It must be
initialized before building the stack.

---

## Quick start

### Prerequisites

- Git
- Docker Engine with Docker Compose v2
- (Optional) .NET SDK 10 for running or migrating the API outside Docker
- (Mobile) Node.js 20+ and npm; Expo Go or a development build

### 1. Clone and initialize the submodule

```bash
git clone https://github.com/matej-horacek/CPR_4B_DoD_Lectra.git
cd CPR_4B_DoD_Lectra
git switch dev
git submodule update --init --recursive
```

### 2. Create and edit the environment file

```bash
cp .env.example .env
```

Replace the example values before running anything. At minimum:

- `JWT_SECRET` — at least 32 bytes, unique to your environment
- `GEMINI_API_KEY` — required by `docker-compose.yml` and used by the AI pipeline
- `ANTHROPIC_API_KEY` — still required by Compose, but the current pipeline uses Gemini
- Database credentials if you do not want the local defaults

Do **not** reuse the values committed in `.env.example` outside local development.

### 3. Build and start the stack

```bash
make init
make dev
```

`make init` copies `.env` if needed, pulls PostgreSQL, and builds the API and Whisper images.
`make dev` starts the stack in the background.

| Service | URL / address |
| --- | --- |
| API | <http://localhost:5125> |
| API documentation (Scalar) | <http://localhost:5125/scalar> |
| Health check | <http://localhost:5125/health> |
| PostgreSQL | `localhost:5432` |
| Whisper service | <http://localhost:8000> |

Useful commands:

```bash
make            # show available targets
make log        # follow logs from all services
make log api    # follow API logs only
make restart    # restart all services
make down       # stop the dev stack
```

### 4. Verify the API

```bash
curl http://localhost:5125/health
curl -X POST http://localhost:5125/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@example.com","password":"change-me-123"}'
```

The registration response contains a JWT in `accessToken`. Use it as
`Authorization: Bearer <token>` for protected endpoints.

---

## Running the mobile app

The mobile client lives in `app/` and uses Expo Router.

```bash
cd app
npm install
cp .env.example .env
```

Edit `app/.env` and set `EXPO_PUBLIC_BASE_URL` to the API address reachable **from the device**.

- Emulator/simulator on the same machine: `http://localhost:5125`
- Physical device: `http://<your-computer-LAN-IP>:5125`
- Deployed server: `https://<your-domain>`

Then start Expo:

```bash
npm start          # interactive Expo dev server
npm run android    # local Android build
npm run ios        # local iOS build
npm run web        # web target
```

The repository's `app/.env.example` points at a deployed instance. Override it for local
development.

Quality checks:

```bash
npm run lint
npx tsc --noEmit
npx expo-doctor
```

The app requires microphone permission. Background recording is configured through the `expo-audio`
plugin in `app/app.json` (iOS `UIBackgroundModes: audio`; Android foreground-service permissions).

---

## Configuration

### Backend (`.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_PORT` | `5125` | Host port mapped to the API container's port 8080. |
| `POSTGRES_USER` | `postgres` | PostgreSQL user. |
| `POSTGRES_PASSWORD` | `postgres` | PostgreSQL password. |
| `POSTGRES_DB` | `lectora` | Database name. |
| `POSTGRES_PORT` | `5432` | Host port for PostgreSQL. |
| `JWT_ISSUER` | `lectora-api` | JWT `iss` claim. |
| `JWT_AUDIENCE` | `lectora-app` | JWT `aud` claim. |
| `JWT_SECRET` | dev placeholder | HS256 signing key; must be at least 32 bytes. |
| `JWT_EXPIRES_MINUTES` | `60` | Access-token lifetime. |
| `GEMINI_API_KEY` | — | Google Gemini API key. Required by Compose. |
| `ANTHROPIC_API_KEY` | example value | Required by Compose, but no current code path calls Anthropic. |
| `WHISPER_PORT` | `8000` | Host port for the Whisper service. |
| `WHISPER_URL` | `http://lectora-whisper:8000` | Internal Whisper base URL (set by Compose). |
| `API_CALLBACK_BASE_URL` | `http://lectora-api:8080` | Reserved for callback URLs; the current processing service hardcodes the host. |

### Mobile (`app/.env`)

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_BASE_URL` | API origin used by Axios. |
| `EXPO_PUBLIC_ENDPNT_HEALTH` | Health route (`/health`). |
| `EXPO_PUBLIC_ENDPNT_AUTH*` | Auth base, register, login, and "me" routes. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS*` | Recording base, upload, title, subject, transcribe, transcript routes. |
| `EXPO_PUBLIC_ENDPNT_SUBJECTS` | Subjects base route. |
| `EXPO_PUBLIC_ENDPNT_SUMMARY` | Summary route (currently points at `/summary`; the backend route is `/summary-gemini`). |

---

## API overview

| Group | Base route | Authentication |
| --- | --- | --- |
| Health | `GET /health` | Public |
| Auth | `/auth` | Public (`register`, `login`); `me` requires JWT |
| Subjects | `/subjects` | JWT |
| Recordings | `/recordings` | JWT |
| Processing | `/processing` | JWT, except the transcription callback |
| Gemini summaries | `/summary-gemini` | JWT |
| OpenAPI / Scalar | `/openapi/v1.json`, `/scalar` | Development only |

See [docs/api.md](docs/api.md) for request/response formats, examples, and error behavior.

---

## Documentation

- [Technical documentation](docs/technical.md) — architecture, backend internals, data model,
  processing pipeline, mobile client, deployment, security, and known limitations.
- [API reference](docs/api.md) — endpoint-by-endpoint reference with payloads and examples.
- [Development guide](docs/dev.md) — local setup, commands, EF Core migrations, branch conventions,
  and validation commands.

---

## Project status

Lectra is an actively developed student project, not a finished product.

**Implemented and exercised**

- JWT registration/login and per-user subjects.
- Background audio recording, local SQLite persistence, local file storage.
- Audio upload API with a 100 MB limit.
- Asynchronous Whisper transcription with callback handling.
- Gemini notes → script → multi-speaker TTS pipeline.
- Docker Compose development stack and a production-oriented API image.

**In progress / not fully wired**

- The mobile client still targets older transcription routes (`/recordings/{id}/transcribe`) while
  the backend exposes them under `/processing/{id}/...`.
- Notes/podcast generation is implemented on the API but not surfaced in the mobile UI.
- The subject detail screen is a placeholder; the pause button in the recorder is disabled.
- There is no automated test suite, and `.github/workflows/ci.yml` is currently empty.
- Several authorization and callback-security gaps remain. Review
  [Security](docs/technical.md#10-security) before exposing the stack publicly.

---

## Development workflow

- `main` and `dev` are long-lived branches; work happens on `feat/*`, `fix/*`, `docs/*`,
  `refactor/*`, or `chore/*` branches created from `dev`.
- Pull requests target `dev`.
- Commit messages follow a conventional style such as `feat: ...`, `fix: ...`, or `docs: ...`.

The full workflow, branch naming rules, and EF Core migration steps are in
[docs/dev.md](docs/dev.md).

```bash
git switch dev
git pull
git switch -c feat/my-feature
# ... work ...
git push -u origin feat/my-feature
```

---

## License

No project-wide license file is present at the repository root. The `app/LICENSE` file is the MIT
license that came with the Expo application template and applies to that template code. Third-party
dependencies and services keep their own licenses and terms.
