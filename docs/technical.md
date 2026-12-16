# Lectra — Technical Documentation

This document describes how the Lectra system is put together: the runtime architecture, the ASP.NET
Core API, the PostgreSQL data model, the asynchronous transcription and AI pipeline, the Expo mobile
client, configuration, deployment, security, and the current technical debt.

For endpoint-level details and examples, see [API reference](api.md). For local setup, see the
[development guide](dev.md).

**Documented revision:** `dev` as of 2026-12-16.

---

## Table of contents

- [1. Purpose and scope](#1-purpose-and-scope)
- [2. System overview](#2-system-overview)
- [3. Processing lifecycle](#3-processing-lifecycle)
- [4. Backend](#4-backend)
- [5. Data model](#5-data-model)
- [6. Transcription and AI pipeline](#6-transcription-and-ai-pipeline)
- [7. Mobile client](#7-mobile-client)
- [8. Configuration reference](#8-configuration-reference)
- [9. Deployment](#9-deployment)
- [10. Security](#10-security)
- [11. Testing and quality](#11-testing-and-quality)
- [12. Troubleshooting](#12-troubleshooting)
- [13. Known limitations and technical debt](#13-known-limitations-and-technical-debt)
- [14. Glossary](#14-glossary)

---

## 1. Purpose and scope

Lectra is a lecture-recording and study-material system. It combines:

- a mobile-first recorder,
- a self-hosted speech-to-text service,
- a PostgreSQL-backed API,
- and a Google Gemini pipeline that generates notes, a podcast script, and synthesized audio.

The system is intentionally self-hosted: audio files and transcripts stay on infrastructure
controlled by the operator, while only the text needed for generation is sent to the Gemini API.

The repository contains three deployable parts:

| Part | Location | Runtime |
| --- | --- | --- |
| API | `api/` | ASP.NET Core, .NET 10, port 8080 |
| Mobile client | `app/` | Expo / React Native (Android, iOS, web) |
| Whisper service | `whisper/` (submodule) | FastAPI + CTranslate2, port 8000 |

PostgreSQL 17 is a fourth infrastructure component.

---

## 2. System overview

```mermaid
flowchart LR
    subgraph Client["Mobile client"]
        Router["Expo Router"]
        Screens["Screens / components"]
        Hooks["Service hooks"]
        SQLite[("SQLite lectra.db")]
        Files[("Device storage")]

        Router --> Screens
        Screens --> Hooks
        Hooks --> SQLite
        Hooks --> Files
    end

    Hooks -- "Axios + JWT" --> API

    subgraph Server["Docker host"]
        API["ASP.NET Core API"]
        DB[("PostgreSQL 17")]
        Store[("Recording volume")]
        Whisper["Whisper FastAPI"]

        API --> DB
        API --> Store
        API -- "multipart /transcribe" --> Whisper
        Whisper -- "multipart callback" --> API
    end

    API -- "Google Gen AI SDK" --> Gemini["Google Gemini API"]
```

### Runtime responsibilities

| Component | Responsibilities |
| --- | --- |
| Mobile client | Capture audio, store local metadata/files, authenticate, upload recordings, poll transcripts, present lessons and folders. |
| API | Authenticate users, enforce (or attempt to enforce) ownership, persist metadata, store files, orchestrate Whisper and Gemini, expose OpenAPI/Scalar in development. |
| Whisper service | Accept audio uploads, run speech-to-text in worker threads, return results through an HTTP callback. |
| PostgreSQL | Persist users, subjects, recordings, and processing results. |
| Recording volume | Persist audio, transcript JSON/text, notes, scripts, and podcast audio. |
| Gemini | Generate notes, a two-speaker script, and TTS audio. |

### Network boundaries

- The mobile client talks to the API over HTTP(S).
- The API talks to PostgreSQL and Whisper over the internal Docker network.
- Whisper calls the API back over the internal Docker network.
- The API calls the public Gemini API.
- The API trusts forwarded headers (`X-Forwarded-For`, `X-Forwarded-Proto`) from any proxy. A
  reverse proxy should therefore be the only ingress in production.

---

## 3. Processing lifecycle

The main flow starts with an authenticated upload.

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile app
    participant API as API
    participant DB as PostgreSQL
    participant FS as /var/recordings
    participant W as Whisper
    participant G as Gemini

    App->>API: POST /recordings/upload<br/>file, SubjectId, Title
    API->>DB: Verify subject ownership
    API->>FS: Write {guid}/audio{ext}
    API->>DB: Insert recording (state Upload)
    API->>W: POST /transcribe<br/>file + callback_url + job_id
    W-->>API: 202 {job_id, status:"accepted"}
    API-->>App: RecordingDTO

    W->>W: Decode audio, transcribe
    W->>API: POST /processing/{id}/transcription-callback<br/>JSON result file
    API->>FS: Write transcript.json + transcript.txt
    API->>DB: state = OK | Transcribe
    API->>G: Generate notes
    G-->>API: Notes text
    API->>DB: state = OK | Note
    API->>FS: Write notes.txt
    API->>G: Generate podcast script
    G-->>API: Script text
    API->>DB: state = OK | Script
    API->>FS: Write script.txt
    API->>G: Multi-speaker TTS
    G-->>API: Audio bytes
    API->>DB: state = OK | Voice
    API->>FS: Write podcast.wav
    API-->>W: 200 OK (callback response)
```

### Stage summary

| Stage | Trigger | Output | Recording state |
| --- | --- | --- | --- |
| Upload | `POST /recordings/upload` | `audio{ext}` | `OK \| Upload` (1024) |
| Transcription | Whisper callback | `transcript.json`, `transcript.txt` | `OK \| Transcribe` (2048) |
| Notes | Automatic after transcription | `notes.txt` | `OK \| Note` (4096) |
| Script | Automatic after notes | `script.txt` | `OK \| Script` (8192) |
| Audio | Automatic after script | `podcast.wav` | `OK \| Voice` (16384) |

The state value is **not accumulated**. Each stage overwrites it with `OK | <stage>`, so it
represents the latest completed stage rather than a history. The `Running` and `Fail` bits are
defined but never set by the current pipeline.

---

## 4. Backend

### 4.1 Project layout

```text
api/
├── Controllers/
│   ├── AuthController.cs
│   ├── SubjectController.cs
│   ├── RecordingController.cs
│   ├── ProcessingController.cs
│   └── SummaryControllerGemini.cs
├── Data/
│   ├── AppDbContext.cs
│   ├── ClaimsPrincipalExtensions.cs
│   ├── Entities/
│   ├── Configurations/
│   └── Migrations/
├── Models/
├── Services/
│   ├── AuthService.cs
│   ├── SubjectService.cs
│   ├── RecordingService.cs
│   ├── ProcessingService.cs
│   ├── GeminiService.cs
│   ├── WhisperClient.cs
│   ├── IWhisperClient.cs
│   ├── PathUtil.cs
│   └── ServiceExceptions.cs
├── Program.cs
├── api.csproj
├── Dockerfile
└── Dockerfile.dev
```

The project targets `net10.0`, enables nullable reference types and implicit usings, and uses
controllers (not minimal API endpoints) for business routes. Only `/health` is mapped directly in
`Program.cs`.

### 4.2 Startup pipeline

`Program.cs` performs the following steps, in order:

1. Builds the PostgreSQL connection string from `POSTGRES_*` environment variables.
2. Configures forwarded headers and clears known networks/proxies, trusting any proxy.
3. Registers a permissive CORS policy (`AllowAnyOrigin`, `AllowAnyHeader`, `AllowAnyMethod`).
4. Calls `PathUtil.Init()`, which creates `/var/recordings`.
5. Registers scoped services: `RecordingService`, `ProcessingService`, `GeminiService`,
   `SubjectService`, `AuthService`.
6. Registers `AppDbContext` with Npgsql and snake_case naming.
7. Configures ASP.NET Core Identity for `User` with unique email, but disables password complexity
   rules.
8. Validates `JWT_SECRET` (at least 32 bytes) and configures JWT bearer validation.
9. Adds authorization, problem details, and a custom exception handler.
10. Registers the named `IWhisperClient` HTTP client with the Whisper base URL and a 5-minute timeout.
11. Adds controllers and an OpenAPI document transformer that adds a bearer security scheme.
12. Builds the app, applies EF Core migrations (`db.Database.Migrate()`), and adds a placeholder user
    if the users table is empty. The placeholder block does not call `SaveChanges`, so it currently
    has no persistent effect.
13. In development, maps `/openapi/v1.json` and Scalar at `/scalar`.
14. Enables the exception handler, authentication, authorization, and maps `/health` plus controllers.

Middleware order is effectively: forwarded headers → CORS → exception handler → authentication →
authorization → endpoints.

### 4.3 Authentication

Authentication uses ASP.NET Core Identity for user storage and JWT bearer tokens for API access.

- Users are stored in `AspNetUsers` (plus Identity claims/logins/tokens tables).
- `User` extends `IdentityUser<int>` with `CreatedAt` and a custom `Role` enum.
- Identity is configured with `RequireUniqueEmail = true`.
- Password complexity is disabled: no digit, lowercase, uppercase, or non-alphanumeric requirement.
  The default minimum length (6) remains.
- Login uses `UserManager.CheckPasswordAsync`; it does not use `SignInManager`, so Identity lockout
  is not triggered by failed logins.
- Tokens are HS256 JWTs signed with `JWT_SECRET`.
- Claims: `sub` (user ID), `email`, `jti`, and `role`.
- `JWT_EXPIRES_MINUTES` controls lifetime (default 60).
- Token validation checks issuer, audience, lifetime, and signing key, with a one-minute clock skew.
- `JwtRegisteredClaimNames.Sub` is the name claim; `role` is the role claim type.
- `ClaimsPrincipalExtensions.GetUserId()` parses `sub` (or `NameIdentifier`) and throws
  `UnauthorizedException` if it is not a valid integer.

The role enum is serialized but no endpoint currently uses role-based authorization. There is no
refresh token, email verification, password reset, or account management flow.

### 4.4 Error handling

`ServiceExceptionHandler` implements `IExceptionHandler` and maps custom exceptions to status codes:

| Exception | Status |
| --- | --- |
| `NotFoundException` | 404 |
| `InvalidRequestException` | 400 |
| `UnauthorizedException` | 401 |
| Anything else | Not handled (falls through to the default 500 behavior) |

Errors are returned as `ProblemDetails` with `status` and `detail`. Some controller paths return
plain strings (for example `NotFound("...")`) instead of problem details, so error shapes are not
fully uniform.

### 4.5 Controllers and services

| Controller | Service(s) | Responsibility |
| --- | --- | --- |
| `AuthController` | `AuthService` | Register, login, current user. |
| `SubjectController` | `SubjectService` | Per-user subject CRUD. |
| `RecordingController` | `RecordingService`, `ProcessingService`, `SubjectService` | Upload, list, rename, reassign, delete, state lookup. |
| `ProcessingController` | `RecordingService`, `ProcessingService` | Start transcription, receive callback, read/download transcript. |
| `SummaryControllerGemini` | `GeminiService`, `ProcessingService` | Model list, notes, script, audio generation and retrieval. |

Most business behavior lives in services; controllers are thin except for `ProcessingController`
and `SummaryControllerGemini`, which contain orchestration and file checks.

### 4.6 API documentation

- OpenAPI JSON: `/openapi/v1.json`
- Scalar UI: `/scalar`
- Both are mapped only when `ASPNETCORE_ENVIRONMENT=Development`.
- The document includes a `Bearer` HTTP security scheme.
- The hand-written `api/api.http` file is a leftover Visual Studio template (`/weatherforecast`) and
  is not a useful API collection.

---

## 5. Data model

### 5.1 Entity relationships

```mermaid
erDiagram
    AspNetUsers ||--o{ Subjects : owns
    AspNetUsers ||--o{ Recordings : owns
    Subjects ||--o{ Recordings : groups
    Recordings ||--o{ ProcessingResults : logs

    AspNetUsers {
        int Id PK
        string Email
        string UserName
        string PasswordHash
        string Role
        datetime CreatedAt
    }

    Subjects {
        int Id PK
        int UserId FK
        string Name
    }

    Recordings {
        int Id PK
        string FileGUID
        int UserId FK "nullable"
        int SubjectId FK
        string Title
        string Extension
        int RecordingState
        datetime CreatedAt
        datetime LastChange
    }

    ProcessingResults {
        int Id PK
        int RecordingId FK
        string Step
        string Message
        datetime CreatedAt
    }
```

### 5.2 Tables

#### `AspNetUsers`

ASP.NET Core Identity user table (`IdentityUserContext<User, int>`):

- `id` (int, PK)
- `user_name`, `normalized_user_name`
- `email`, `normalized_email`, `email_confirmed`
- `password_hash`, `security_stamp`, `concurrency_stamp`
- `phone_number`, `phone_number_confirmed`
- `two_factor_enabled`, `lockout_end`, `lockout_enabled`, `access_failed_count`
- `created_at` (timestamptz, default `now()`)
- `role` (string, `Admin` or `User`)

Identity also creates `AspNetUserClaims`, `AspNetUserLogins`, and `AspNetUserTokens`. There are no
role tables because the project uses `IdentityUserContext`, not `IdentityDbContext`.

#### `subjects`

- `id` (int, PK)
- `user_id` (int, FK → `AspNetUsers.id`, cascade delete)
- `name` (varchar(200), required)
- Unique index on `(user_id, name)`

#### `recordings`

- `id` (int, PK)
- `file_guid` (text, required) — directory name under `/var/recordings`
- `user_id` (int, nullable FK → `AspNetUsers.id`, `SET NULL` on delete)
- `subject_id` (int, FK → `subjects.id`, `RESTRICT` on delete)
- `title` (varchar(200), required)
- `extension` (text, required) — includes the leading dot, e.g. `.m4a`
- `recording_state` (int) — `RecordingState` flags
- `created_at` (timestamptz, default `now()`)
- `last_change` (timestamptz) — updated by `Recording.UpdateState`

#### `processing_results`

- `id` (int, PK)
- `recording_id` (int, FK → `recordings.id`, cascade delete)
- `step` (varchar(50), stored as a string)
- `message` (text)
- `created_at` (timestamptz, default `now()`)

The entity and table exist, but the current pipeline does not write processing results. It is
currently an unused extension point.

### 5.3 Recording state flags

`RecordingState` is a `[Flags]` enum:

| Name | Value | Current use |
| --- | ---: | --- |
| `OK` | 0 | Base value OR-ed with the current stage. |
| `Running` | 1 | Defined, never set. |
| `Fail` | 2 | Defined, never set. |
| `Upload` | 1024 | Audio uploaded. |
| `Transcribe` | 2048 | Transcript received. |
| `Note` | 4096 | Notes generated. |
| `Script` | 8192 | Podcast script generated. |
| `Voice` | 16384 | Podcast audio generated. |

`GET /recordings/get-state` returns the numeric state plus `lastChange`.

### 5.4 EF Core and migrations

- `AppDbContext` derives from `IdentityUserContext<User, int>`.
- `DbSet`s: `Subjects`, `Recordings`, `ProcessingResults`.
- Configurations live in `Data/Configurations` and are applied automatically.
- Snake_case naming is provided by `EFCore.NamingConventions`.
- Migrations are in `Data/Migrations` and are applied automatically at API startup.

Current migration chain:

1. `InitialCreate`
2. `BasicStructure`
3. `FixEntitiesAndIdentity`
4. `Renames`
5. `SubjectUserId`
6. `scriptPath`
7. `GUIDSwitch` — replaces recording/transcript/notes/script paths with `file_guid`,
   `extension`, `recording_state`, and `last_change`.

The local `dotnet-ef` tool version is pinned in `dotnet-tools.json`.

### 5.5 File storage

`PathUtil` hardcodes the storage root to `/var/recordings` and creates it at startup. Files are
grouped by `FileGUID`:

```text
/var/recordings/
└── <file-guid>/
    ├── audio<extension>     # uploaded audio, e.g. audio.m4a
    ├── transcript.json      # raw Whisper callback payload
    ├── transcript.txt       # plain transcript text
    ├── notes.txt            # Gemini notes
    ├── script.txt           # two-speaker podcast script
    └── podcast.wav          # Gemini TTS output
```

In development, `./data` is bind-mounted to `/var/recordings`. In the server-oriented Compose file,
the same bind mount is used. The recording directory is created before the file is copied; the GUID
is generated server-side with `Guid.CreateVersion7()`.

---

## 6. Transcription and AI pipeline

### 6.1 Whisper service integration

The `whisper/` directory is a Git submodule pointing at
[`Pandan51/whisper_audio-text`](https://github.com/Pandan51/whisper_audio-text). It contains:

- `server.py` — FastAPI HTTP wrapper.
- `transcriber.py` — Whisper/CTranslate2 transcription logic.
- `Dockerfile` — runtime image.
- `convert/Dockerfile` — one-off CzechSpeech conversion image.
- `models/` — model cache (mounted into the container).

The service runs on port 8000 and exposes:

- `GET /health` → `{"status": "healthy"}`
- `POST /transcribe` → `202 Accepted` with `{"job_id", "status": "accepted", "filename"}`

`POST /transcribe` accepts multipart fields:

| Field | Meaning |
| --- | --- |
| `file` | Audio file. |
| `model` | `auto`, `turbo`, or `czechspeech`. |
| `language` | Optional language code, e.g. `cs`, `en`. |
| `format` | Retained for compatibility; callbacks are JSON. |
| `callback_url` | URL where the result should be posted. |
| `job_id` | Optional caller-supplied job identifier. |

The service transcribes asynchronously in a thread pool, constrained by `WHISPER_MAX_WORKERS`
(default 2), and then posts a multipart callback:

- `file` — JSON result file named `<job_id>.json`
- `job_id`
- `status`

Callback behavior:

- Up to 3 attempts by default (`CALLBACK_MAX_ATTEMPTS`).
- 30-second timeout by default (`CALLBACK_TIMEOUT_SECONDS`).
- Exponential backoff between attempts (`CALLBACK_RETRY_DELAY`).

### 6.2 API → Whisper request

`WhisperClient.EnqueueTranscriptionAsync` builds a multipart form with:

- `file` (stream, `application/octet-stream`)
- `format=json`
- `callback_url`
- `job_id`
- optional `model`
- optional `language`

`ProcessingService.StartTranscription` opens the stored audio file and submits it. The callback URL
is hardcoded as:

```text
http://lectora-api:8080/processing/{recordingId}/transcription-callback
```

The `API_CALLBACK_BASE_URL` environment variable exists but is not used by the current code. The
`language` and `model` query parameters accepted by `POST /processing/{id}/transcribe` are also not
forwarded to Whisper.

On success, the method returns `0`; a `WhisperException` returns `-1`, which the controller maps to a
generic 500 `Problem` response.

### 6.3 Whisper → API callback

`POST /processing/{id}/transcription-callback` is `[AllowAnonymous]` and accepts a multipart form
with a JSON file. The callback JSON shape produced by the Whisper service is:

```json
{
  "job_id": "123",
  "status": "completed",
  "text": "Full transcript text",
  "language": "cs",
  "model": "turbo",
  "audio_seconds": 312.4,
  "elapsed_seconds": 18.2,
  "segments": [
    { "start": 0.0, "end": 4.2, "text": "First segment" }
  ]
}
```

Failure payloads contain `job_id`, `status: "failed"`, and `error`.

The controller:

1. Rejects missing/empty files and invalid JSON.
2. Reads `status` from the form or the payload (default `completed`).
3. Loads the recording **without a user ownership check**.
4. If the status is `failed`, starts transcription again.
5. Otherwise writes `transcript.json` and `transcript.txt`, updates state to `OK | Transcribe`, and
   invokes Gemini notes generation.

Because the callback is anonymous and no job ID, HMAC, shared secret, or recording ownership is
validated, it is an unauthenticated write path. It also loads the recording with the null-forgiving
operator, so an unknown ID causes a server error rather than a clean 404.

### 6.4 Gemini notes

`GeminiService.TakeNotes`:

- Reads `transcript.txt`.
- Creates a `Google.GenAI.Client` (the SDK reads `GEMINI_API_KEY` from the environment).
- Calls `gemini-3.5-flash-lite` with temperature `0.1`.
- Uses the transcript text directly as content; there is no system instruction.
- Updates state to `OK | Note`, then writes the response to `notes.txt`.
- Calls `CreateScript` automatically.

Because the state is written before the file, a failed or interrupted write leaves the recording
marked as having notes even though `notes.txt` is missing or incomplete.

If the model returns no text, the method calls itself recursively. There is no retry limit or delay.

### 6.5 Podcast script

`GeminiService.CreateScript`:

- Reads `notes.txt`.
- Calls `gemini-3.5-flash-lite` with temperature `0.7`.
- Provides a long system instruction that defines:
  - the role: two students reviewing lecture material,
  - grounding rules: no outside knowledge, preserve study logistics,
  - anonymity rules: never read redacted student placeholders aloud,
  - language rules: output in the same language as the notes,
  - TTS-friendly formatting: no Markdown/HTML, spell out numbers and abbreviations, use pauses,
  - host personas: **Alex** (curious, drives the review) and **Sam** (detail-oriented, explains),
  - output format: strict `Alex:` / `Sam:` speaker labels.
- Writes the response to `script.txt` after updating the state to `OK | Script`.
- Calls `CreateAudio` automatically.

The prompt expects notes that may contain `<summary>`, `<notes>`, highlighted HTML spans, and
`<processing-remarks>`. The current notes step does not produce that structured format, so the
script prompt is effectively defensive rather than guaranteed to receive that structure.

### 6.6 Text-to-speech

`GeminiService.CreateAudio`:

- Reads `script.txt`.
- Calls `gemini-2.5-flash-preview-tts` with `response_modalities: ["AUDIO"]`.
- Uses Gemini's multi-speaker TTS configuration:
  - `Alex` → voice `Puck`
  - `Sam` → voice `Kore`
- Sends: `Read the following conversational study podcast naturally in Czech:\n\n{script}`.
- Expects inline audio data. If the MIME type is not WAV, wraps raw PCM as a WAV container with
  24 kHz, mono, 16-bit settings.
- Updates state to `OK | Voice`, then writes the audio to `podcast.wav`.
- Contains an unused `destPath` variable that points at `notes.txt`.

The TTS prompt hardcodes Czech even though the script prompt is language-agnostic. A non-Czech
lecture can therefore produce a Czech-accented/read presentation.

### 6.7 Failure and concurrency behavior

- The Gemini methods are not queued. `SummaryControllerGemini` starts notes/script/audio without
  awaiting them, so the HTTP response returns before generation completes.
- The transcription callback path **does** await the full Gemini chain. A slow notes/script/TTS run
  can exceed Whisper's 30-second callback timeout, causing Whisper to retry and the API to process
  the callback multiple times.
- Recursive retries on empty model output have no bound.
- There is no cancellation propagation from HTTP requests into Gemini calls.
- Failures inside `GeminiService` are caught and logged, but the surrounding pipeline may continue
  and attempt to read a file that was never written.
- The recording state is only a latest-stage marker; there is no durable job queue, retry table, or
  failure state.

---

## 7. Mobile client

### 7.1 Stack

- Expo SDK 58 / React Native 0.88 / React 19.3
- TypeScript 6 with `strict: true`
- Expo Router 58 (file-based routing under `src/app`)
- TanStack Query 5 for mutations
- Axios 1.22 for HTTP
- `expo-sqlite` 58 for the local database
- `expo-audio` 58 for recording and playback
- NativeWind 4.2 / Tailwind CSS 3.4 for styling
- React Compiler and typed routes enabled in `app.json`

### 7.2 Routing tree

```text
src/app/
├── _layout.tsx                 # SQLiteProvider + QueryClientProvider + AuthProvider
├── login.tsx                   # LoginPage
├── register.tsx                # RegisterPage
└── (app)/
    ├── _layout.tsx             # Authenticated stack
    ├── (main)/
    │   ├── _layout.tsx         # Bottom tabs: Record / Recorded files
    │   ├── index.tsx           # RecordingPage
    │   └── files.tsx           # ViewSubjectsPage
    ├── recents.tsx             # RecentRecordingsPage
    ├── edit-lesson.tsx         # EditLessonPage
    ├── select-folder.tsx       # SelectFolderPage
    └── [subject].tsx           # Subject detail (placeholder)
```

The root layout uses `Stack.Protected`:

- Unauthenticated guard: `login`, `register`, and a `subject` screen entry.
- Authenticated guard: the `(app)` group.

The authenticated group contains a nested stack and a tab navigator. The main tabs are **Record**
and **Recorded files**.

### 7.3 Authentication and session lifecycle

`AuthProvider` wraps the app and calls `tryActiveLogin()` on mount.

1. `tryActiveLogin` reads the first unexpired row from the local `sessions` table.
2. If found, the access token is placed in the Axios interceptor.
3. Login/register call the public API, store a session, and set the token.
4. Logout marks all local sessions as expired and clears the token.

Important details:

- Tokens and sessions are stored in SQLite in plaintext.
- There is no refresh token; when the JWT expires, API calls fail until the user logs in again.
- There is no global Axios 401 handler. Individual screens surface errors.
- `GET /auth/me` is implemented by the API but not called during session restore.
- `register()` does not insert the returned user into the local `users` table before creating a
  `sessions` row. Because the local schema has a foreign key from `sessions.user_id` to `users.id`,
  registration can fail locally with a foreign-key error even when the remote registration
  succeeded. Login inserts the user first and does not have this problem.
- `logout()` deactivates all sessions, not just the current one.

### 7.4 Local database

The local database is `lectra.db`, created in `src/models/DB/Database.ts` via
`CREATE TABLE IF NOT EXISTS` statements. There is no local migration/versioning layer.

| Table | Purpose |
| --- | --- |
| `users` | Cached remote users (`id`, `email`, `role`, `created_at`). |
| `sessions` | Access tokens and expiry (`user_id`, `expires_at`, `access_token`). |
| `subjects` | Local folder metadata (`name`, `color`, timestamps). |
| `recordings` | Local audio metadata (`file_path`, `remote_path`, duration, upload status). |
| `lessons` | User-facing lesson metadata (`title`, `status`, subject, recording). |
| `transcriptions` | Transcript text/file path and status. |
| `lesson_notes` | Notes content and status. |
| `lesson_summaries` | Summary content and status. |
| `stashed_recordings` | Temporary store used while syncing remote recordings. |
| `stashed_lessons` | Temporary store used while syncing remote recordings. |

Schema notes:

- Foreign keys are enabled with `PRAGMA foreign_keys = ON`.
- `subjects`, `recordings`, and `lessons` are **not scoped by user**. The device database assumes a
  single active account; switching accounts deactivates sessions but leaves data in place.
- Dates are stored as ISO strings or SQLite `CURRENT_TIMESTAMP`, and parsed through a helper that
  normalizes SQLite timestamps.
- Upload status is constrained to `Pending`, `Uploaded`, `Failed`, `Not uploaded`.
- Generated-text status is constrained to `Ready`, `Processing`, `Not processed`, `Error`, `Unknown`.
- Lesson status is constrained to `recorded`, `processing`, `done`, `error`.

The `Database` class provides CRUD for subjects, lessons, recordings, transcriptions, notes,
summaries, sessions, users, and bulk sync helpers. It also implements:

- `stashUnuploadedRecordings` / `restoreStashedRecordings`: protect local-only recordings while
  replacing the local recording list with the remote list.
- `updateUploadedRecording`: re-key a local recording to the remote ID inside a transaction.
- `getLessonDetails`: joins lessons, recordings, transcriptions, notes, and summaries into a
  `LessonDetail` view.
- `getSubjectOverviews`: calculates file counts and total duration per subject.
- `deleteLesson`: removes the lesson and its recording if no other lesson references it.
- Guard methods that prevent deleting recordings/lessons with dependent records.

### 7.5 Device file storage

`src/utils/StoreFile.ts` handles local files:

- Native:
  - recordings: `Documents/recordings/recording-<timestamp>.m4a`
  - transcripts: `Documents/transcriptions/transcription-<recordingId>-<timestamp>.txt`
  - `expo-file-system` `Directory`/`File` APIs are used.
- Web:
  - recordings return the recorder URI unchanged,
  - transcripts return an object URL created from a `Blob`.

Recording metadata is stored in SQLite; the audio itself stays in the app documents directory until
uploaded.

### 7.6 Recording flow

`useRecorderService` (in `src/services/RecorderService.ts`) wraps `expo-audio`:

1. Request microphone permission.
2. Set audio mode: play in silent mode, allow recording, allow background recording.
3. Prepare and start the recorder with `RecordingPresets.HIGH_QUALITY` plus metering.
4. On stop:
   - compute duration from `Date.now() - startTime`,
   - save the temporary recorder URI into the recordings folder,
   - insert a `recordings` row with `Not uploaded`,
   - insert an uncategorized `lessons` row.
5. Pause/continue methods adjust `startTime` to compensate for paused time.

`RecordingPage` polls `audioRecorder.getStatus()` every 80 ms while recording, converts decibels to a
0–1 level, and drives the waveform, level meter, and session clock. The pause control is visually
present but disabled.

### 7.7 Upload and sync

`useRecordingService`:

1. Reads local upload details.
2. Refuses upload if the recording is already uploaded or pending.
3. Opens the local file.
4. Builds multipart form data with `file`, `Title`, and `SubjectId`.
   - If the lesson has no subject, the client sends `SubjectId = 1`. This assumes a subject with ID 1
     exists and belongs to the current user.
5. Marks the recording `Pending`.
6. `POST /recordings/upload`.
7. Marks it `Failed` on error.
8. Fetches the remote recording list and diffs IDs to find the newly created remote recording.
9. Re-keys the local recording to the remote ID and records the remote path.

`getRecordings` performs a stash/upsert/restore cycle so local-only recordings are not destroyed by a
remote list refresh.

### 7.8 Transcription flow in the client

`useTranscriptionService` is intended to:

1. Verify the recording is uploaded.
2. Insert a local transcription row with `Processing`.
3. `POST {recordings}/{id}/transcribe`.
4. Poll `GET {recordings}/{id}/transcript` every 3 seconds.
5. Save the returned text to a local file and to SQLite.
6. Mark the transcription `Ready` or `Error`.

The backend currently exposes transcription under `/processing/{id}/...`, while the client builds
`/recordings/{id}/transcribe` and `/recordings/{id}/transcript` from
`EXPO_PUBLIC_ENDPNT_RCRDNGS`. This contract drift means the client transcription flow does not match
the current API.

The polling loop has no maximum attempt count or timeout. `requestInProgress` only guards against
concurrent calls within one hook instance.

### 7.9 Subject and lesson services

- `useSubjectService` loads remote subjects, upserts them locally, and supports create/update/delete.
  - Create sends the name as a query parameter (`POST /subjects?name=...`) and then re-fetches the
    remote list to discover the new ID.
  - The create call is not awaited before the re-fetch, which can race.
  - Local colors are preserved on sync; new subjects get a default color.
- `useLessonService` creates lessons, optionally uploading the recording first, updates titles via
  `PATCH /recordings/{id}/title`, assigns subjects via `PATCH /recordings/{id}/subject`, and deletes
  lessons/recordings.
  - Remote lessons do not exist as a separate concept; the remote recording is the source of truth
    for title and subject.

### 7.10 UI components

| Component | Role |
| --- | --- |
| `AuthForm` | Shared login/register form with validation and error display. |
| `FolderCard`, `Folders` | Subject/folder grid and folder creation control. |
| `Header` | Static “VoiceFlow” header mock-up; currently unused. |
| `RecordControls` | Start/stop recording controls; pause is disabled. |
| `Waveform`, `LevelMeter`, `SessionClock` | Recording visualization. |
| `CreateFolderOverlay` | Modal for creating a subject/folder. |
| `AudioPlayer` | Simple playback component using `expo-audio`; currently unused. |
| `RecentLessonsBundle`, `RecentLesson` | Recents list grouped by date. |
| `StyledButton`, `TranscriptionStatusTag` | Shared UI primitives. |

Screens live in `src/pages` and are wrapped by route files in `src/app`. `ViewSubject` is a
placeholder view, and `EditRecording` is a stub.

### 7.11 Styling and platform configuration

- NativeWind is configured through `babel.config.js`, `metro.config.js`, and `tailwind.config.ts`.
- The app uses a dark visual theme (`#111215` background, violet accents).
- `app.json` configures:
  - iOS microphone usage and `UIBackgroundModes: ["audio"]`,
  - Android recording, foreground-service, notification, and storage permissions,
  - `expo-audio` background recording/playback,
  - `expo-sqlite` with FTS and SQLCipher on iOS (disabled on Android),
  - `expo-file-system` document sharing,
  - typed routes and React Compiler.
- Bundle/package identifier: `com.lectra.org`.
- Web output is configured as `server` with Metro.

---

## 8. Configuration reference

### 8.1 Backend environment

| Variable | Used by | Default / required | Notes |
| --- | --- | --- | --- |
| `API_PORT` | Compose | `5125` | Host port for API. |
| `POSTGRES_HOST` | API | `localhost` (code), `lectora-postgres` (Compose) | Database host. |
| `POSTGRES_PORT` | API | `5432` | Database port. |
| `POSTGRES_DB` | API | `lectora` | Database name. |
| `POSTGRES_USER` | API | `postgres` | Database user. |
| `POSTGRES_PASSWORD` | API | `postgres` | Database password. |
| `JWT_ISSUER` | API | `lectora-api` | JWT issuer. |
| `JWT_AUDIENCE` | API | `lectora-app` | JWT audience. |
| `JWT_SECRET` | API | Required, ≥ 32 bytes | HS256 signing secret. |
| `JWT_EXPIRES_MINUTES` | API | `60` | Token lifetime. |
| `WHISPER_URL` | API | `http://lectora-whisper:8000` | Internal Whisper base URL. |
| `API_CALLBACK_BASE_URL` | API | `http://lectora-api:8080` | Present in config; not used by current code. |
| `GEMINI_API_KEY` | Google SDK | Required by Compose | Read automatically by `new Client()`. |
| `ANTHROPIC_API_KEY` | Compose | Required by Compose | No current Anthropic code path. |
| `WHISPER_PORT` | Compose | `8000` | Host port for Whisper. |
| `PIPER_PORT` | Compose | `8001` | Reserved; Piper service is commented out. |
| `WHISPER_MODEL` | Whisper | `auto` | `auto`, `turbo`, or `czechspeech`. |
| `OMP_NUM_THREADS` | Whisper | `4` | CPU threading. |
| `WHISPER_MAX_WORKERS` | Whisper | `2` | Concurrent transcription workers. |
| `CALLBACK_TIMEOUT_SECONDS` | Whisper | `30.0` | Callback request timeout. |
| `CALLBACK_MAX_ATTEMPTS` | Whisper | `3` | Callback retry count. |
| `CALLBACK_RETRY_DELAY` | Whisper | `1.0` | Base retry delay. |

### 8.2 Mobile environment

| Variable | Default in example | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_BASE_URL` | Deployed URL | API origin. |
| `EXPO_PUBLIC_ENDPNT_HEALTH` | `/health` | Health route. |
| `EXPO_PUBLIC_ENDPNT_AUTH` | `/auth` | Auth base route. |
| `EXPO_PUBLIC_ENDPNT_AUTH_REGISTER` | `/register` | Registration route. |
| `EXPO_PUBLIC_ENDPNT_AUTH_LOGIN` | `/login` | Login route. |
| `EXPO_PUBLIC_ENDPNT_AUTH_ME` | `/me` | Current-user route. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS` | `/recordings` | Recording base route. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_UPLOAD` | `/upload` | Upload route. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_TITLE` | `/title` | Title update route. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_SUBJECT` | `/subject` | Subject reassignment route. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIBE` | `/transcribe` | Transcription start route (currently assembled under `/recordings`). |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIPTION_CALLBACK` | `/transcription-callback` | Reserved client constant. |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIPT` | `/transcript` | Transcript fetch route (currently assembled under `/recordings`). |
| `EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIPT_FILE` | `/file` | Transcript file route. |
| `EXPO_PUBLIC_ENDPNT_SUBJECTS` | `/subjects` | Subjects route. |
| `EXPO_PUBLIC_ENDPNT_SUMMARY` | `/summary` | Summary route; backend uses `/summary-gemini`. |

`EXPO_PUBLIC_*` variables are embedded into the client bundle and must not contain secrets.

### 8.3 Compose files

| File | Purpose | Characteristics |
| --- | --- | --- |
| `docker-compose.yml` | Development stack | Hot-reload API (`dotnet watch`), source bind mount, exposed API/Whisper/Postgres ports, named Postgres volume. |
| `docker-compose.server.yml` | Server-oriented stack | Uses the development API image and source bind mount, joins external `proxy-public` network, binds Postgres data to `./.postgres_data`, runs Postgres as UID 8903. |
| `.prod` | Production-oriented reference | Uses the production API multi-stage image, no source mount, no published Whisper/Postgres ports, named Postgres volume. It does not mount the recording volume and does not define `GEMINI_API_KEY` — review before use. |

---

## 9. Deployment

### 9.1 Development

```bash
git submodule update --init --recursive
cp .env.example .env
# edit secrets
make init
make dev
```

The API container uses `Dockerfile.dev`:

- .NET 10 SDK image
- `dotnet watch run --no-launch-profile --non-interactive`
- source mounted at `/src`
- `bin` and `obj` volumes
- port 8080 inside, `${API_PORT}` outside

Whisper models are mounted from `./whisper/models`. The first transcription can download the model,
which requires network access and disk space.

### 9.2 Production image

`api/Dockerfile` is a standard multi-stage build:

1. `mcr.microsoft.com/dotnet/sdk:10.0` restores and publishes in Release mode.
2. `mcr.microsoft.com/dotnet/aspnet:10.0` runs the published output as the non-root `app` user.
3. Listens on port 8080 (`ASPNETCORE_HTTP_PORTS=8080`).

### 9.3 Reverse proxy and networking

- `docker-compose.server.yml` attaches the API to an external Docker network named `proxy-public`.
  A reverse proxy (not included in this repository) is expected to terminate TLS and route traffic
  to the API.
- `Program.cs` clears known proxies and networks for forwarded headers, so any proxy is trusted.
  This is convenient behind a single trusted proxy but unsafe if the API is directly reachable.
- The development Compose file publishes PostgreSQL and Whisper ports; the server-oriented file
  does not. Do not expose PostgreSQL or Whisper publicly.

### 9.4 Model management

- `turbo` is downloaded/cached by the Whisper image under `/models/hf`.
- `czechspeech` is a converted CTranslate2 model under `/models/czechspeech-ct2`.
- `make convert-czech` is intended to run the `convert` profile. The `convert` service is present in
  `.prod` and `docker-compose.server.yml`, but commented out in the default `docker-compose.yml`, so
  the Make target does not work against the default dev stack as written. Use the server-oriented
  Compose file explicitly when converting models.

---

## 10. Security

This section describes the current posture. It is not a penetration-test report.

### 10.1 Authentication and authorization

- Registration is open and anonymous. Anyone who can reach the API can create an account and
  receive a valid JWT immediately.
- Email addresses are not verified.
- Password policy is weak: complexity rules are disabled and the minimum length is the Identity
  default.
- There is no rate limiting, CAPTCHA, account lockout, or breached-password check.
- JWT secret validation enforces 32 bytes, but the development secret is committed in
  `appsettings.Development.json`, `.env.example`, and Compose fallbacks.
- Roles (`Admin`, `User`) exist but are not enforced anywhere.

Object-level authorization is inconsistent:

- `GET /recordings` returns all recordings, not only the current user's.
- `PATCH /recordings/{id}/title`, `PATCH /recordings/{id}/subject`, and
  `DELETE /recordings/{id}` load recordings without a user filter.
- `POST /processing/{id}/transcribe`, transcript reads, and state lookup do check ownership.
- Subject endpoints are scoped by `UserId`.
- Summary endpoints check that the recording belongs to the caller.

### 10.2 Callback security

`POST /processing/{id}/transcription-callback` is anonymous. It does not validate:

- a shared secret or HMAC,
- that `job_id` matches a job the API previously created,
- that the recording exists or belongs to anyone,
- the payload schema beyond JSON deserialization.

An attacker who can reach the API can overwrite transcript files for known recording IDs, trigger
Gemini generation, or force repeated transcription jobs. In a production deployment, restrict this
route to the internal network and/or add a shared secret/HMAC and job validation.

### 10.3 Transport and CORS

- CORS is fully permissive: any origin, header, and method (credentials are not allowed).
- Forwarded headers trust all proxies.
- TLS is expected to be terminated by an external reverse proxy; the API itself serves HTTP.
- Development Compose publishes PostgreSQL and Whisper ports on the host.

### 10.4 Data protection

- Access tokens are stored in plaintext in the mobile SQLite database.
- Audio, transcripts, notes, scripts, and podcast files are stored unencrypted on the server
  filesystem.
- Whisper models and the recording volume are bind-mounted from the host.
- Transcript text is sent to Google Gemini for notes and script generation; podcast scripts are sent
  back for TTS. This is a data-processing boundary that must be covered by privacy/consent terms.
- Recordings and transcripts can contain personal data (student names, voices, lecture content).
  Apply retention, access control, and GDPR/consent requirements appropriate to your institution.

### 10.5 Secrets

- `.env` is git-ignored, but `.env.example` is committed and currently contains a non-placeholder
  Gemini API key. Treat that key as compromised and rotate it; replace it with a placeholder.
- The development JWT secret and database password are committed as defaults. Never reuse them in
  production.
- Compose interpolates secrets into container environment variables; anyone with Docker access can
  read them.
- Prefer a secret manager or Docker secrets for production, and rotate keys regularly.

### 10.6 Hardening checklist

- [ ] Require verified email or restrict registration to an institutional domain/invite list.
- [ ] Enforce a strong password policy and add rate limiting/lockout.
- [ ] Add ownership filters to every recording query and mutation; return 404 for foreign IDs.
- [ ] Authenticate the Whisper callback (HMAC/shared secret + job validation) or make it internal-only.
- [ ] Replace permissive CORS with an allow-list.
- [ ] Require HTTPS and HSTS at the proxy.
- [ ] Remove default secrets and rotate the committed Gemini key.
- [ ] Add a background job queue so callbacks return quickly and retries are idempotent.
- [ ] Encrypt or tightly permission the recording volume.
- [ ] Define retention and deletion policies for audio and transcripts.

---

## 11. Testing and quality

The repository currently has **no automated tests** and **no active CI**:

- No test projects or test files are present.
- `.github/workflows/ci.yml` exists but is empty.
- `scripts/prod.sh` is empty.
- There is no lint/format configuration for the C# code beyond compiler defaults.

Useful checks:

```bash
# Backend
dotnet build api/api.csproj
dotnet tool restore

# Mobile
cd app
npm run lint
npx tsc --noEmit
npx expo-doctor
```

Because the mobile client and API are versioned together but evolve separately, contract tests for
the endpoints used by `app/src/services` would provide the most value first.

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `Missing .env. Run 'make init'.` | No `.env`. | `make init` or copy `.env.example` to `.env`. |
| Compose fails with `ANTHROPIC_API_KEY must be set` / `GEMINI_API_KEY must be set` | Required variables missing or empty. | Set them in `.env`. |
| Whisper image build fails or `whisper/` is empty | Submodule not initialized. | `git submodule update --init --recursive`. |
| API exits during startup with a JWT error | `JWT_SECRET` missing or shorter than 32 bytes. | Generate a long random secret. |
| API cannot reach PostgreSQL | Database not healthy or wrong host/port. | Check `docker compose ps`, logs, and `POSTGRES_*`. |
| `401 Unauthorized` | Missing/expired token. | Log in again; tokens expire after `JWT_EXPIRES_MINUTES`. |
| Gemini calls fail with 401/403/quota errors | Missing, invalid, or rate-limited `GEMINI_API_KEY`. | Check API logs and Google AI Studio quota. |
| Transcript exists but no notes/script/audio | Gemini failure, missing key, or a file-write error. | Inspect API logs and `/var/recordings/{guid}/`. |
| Transcription never completes | Whisper cannot call the API back, or the callback URL is unreachable. | Verify the API and Whisper share a Docker network; check Whisper logs. |
| Upload fails with subject not found | No local subject, client falls back to `SubjectId=1`, or the subject belongs to another user. | Create a subject and assign the lesson before uploading. |
| Deleting a recording returns 500 | `File.Delete` is called on a directory path. | Fix the deletion code to delete the directory recursively (see limitations). |
| Mobile app cannot reach the API | `EXPO_PUBLIC_BASE_URL` uses `localhost` on a physical device, or HTTP is blocked. | Use the machine's LAN IP or an HTTPS tunnel/server. |
| Mobile transcription calls 404 | Client uses `/recordings/{id}/transcribe`; backend uses `/processing/{id}/transcribe`. | Align the client constants or add compatibility routes. |
| Expo app fails to start after dependency changes | SDK/package mismatch. | `npx expo install --fix`, then `npx expo-doctor`. |
| Postgres port already in use | Another local PostgreSQL instance. | Change `POSTGRES_PORT`. |
| Permission errors on `./data` or `./whisper/models` | Container user cannot write the bind mount. | Adjust host ownership/permissions. |
| Whisper first run is very slow | Model download/initialization. | Wait for the model to cache in `whisper/models`; check network. |
| Database schema looks stale after model changes | Migrations not applied or dev volume from an older schema. | Restart the API; in dev, recreate the volume if appropriate. |

---

## 13. Known limitations and technical debt

### Backend and API

- Missing per-user filters on recording list, rename, reassign, and delete operations.
- Anonymous transcription callback with no job/ownership validation.
- Hardcoded callback host (`http://lectora-api:8080`) instead of `API_CALLBACK_BASE_URL`.
- Transcription query parameters (`language`, `model`) are accepted but not forwarded.
- Callback handling awaits the full Gemini chain, which can exceed Whisper's callback timeout and
  cause duplicate processing.
- Gemini retries recurse without a limit, delay, or backoff.
- Gemini work is fire-and-forget in the summary controller and awaited in the callback path; there
  is no durable job queue, cancellation, or persisted job status.
- `ProcessingResult` and the `Running`/`Fail` states are unused.
- Recording state is a latest-stage marker, not an accumulated history.
- Recording deletion uses `File.Delete` on a directory.
- Summary GET endpoints read files directly and return 500 if the file is missing.
- The Anthropic package and `ANTHROPIC_API_KEY` remain but are unused.
- CORS is fully permissive; no rate limiting; no email verification; weak password policy.
- Error response shapes are mixed (ProblemDetails vs plain strings).
- The startup placeholder user is added without `SaveChanges`.
- `api/api.http` is an unmodified template.
- Stray generated-looking file `api/01a2366c-a017-7a0c-bf2b-2016442c6287-audio-script.txt` is
  committed.

### Mobile client

- The transcription client targets `/recordings/{id}/...`; the API exposes `/processing/{id}/...`.
- The recording list parser expects `filePath` and `notePath`, which the current `RecordingDTO` does
  not return.
- `register()` does not cache the user locally before inserting a session, which can violate the
  local foreign key.
- Upload falls back to `SubjectId = 1` when a lesson has no subject.
- Notes/script/audio generation is not surfaced in the UI.
- `useGeneratedText` is stale (expects `<notes>`/`<summary>` XML from an older API) and unused.
- `useSummaryService` is empty.
- `ViewSubject` and `EditRecording` are placeholders/stubs.
- Recorder pause is disabled.
- Local data is not scoped per user; switching accounts leaves previous data visible.
- Local SQLite schema has no migration/versioning mechanism.
- Access tokens are stored in plaintext.
- No global 401 handling or token refresh.
- `[subject].tsx` queries the database during render rather than in an effect.
- `ViewSubjectsPage` recomputes recents statistics in an effect without a dependency array.
- `useSubjectService` starts the remote subject creation request without awaiting it before
  re-fetching.
- `app/README.md` is still the default Expo template README.
- `app/index.tsx` appears to be a stray root entry file.
- No EAS build configuration (`eas.json`) is present.

### Operations

- No automated tests.
- CI workflow is empty.
- `scripts/prod.sh` is empty.
- `docs/dev.md` previously referenced a non-existent `docker-compose.prod.yml`; the actual
  production-oriented files are `.prod` and `docker-compose.server.yml`.
- The two production-oriented Compose files have drifted:
  - `.prod` uses the production image but omits the recording volume and `GEMINI_API_KEY`.
  - `docker-compose.server.yml` uses the development image/source mount and is more of a server dev
    stack.
- The `convert` service is commented out in the default dev Compose file, so `make convert-czech`
  does not currently work there.
- No structured logging, metrics, or tracing.
- No backup/restore procedure for PostgreSQL or the recording volume.
- `whisper/` must be initialized manually; the Makefile does not do it.

---

## 14. Glossary

| Term | Meaning |
| --- | --- |
| **Subject** | A folder-like grouping of lessons (for example, a course). |
| **Lesson** | User-facing metadata for one recording: title, subject, status. Local to the client. |
| **Recording** | Uploaded audio plus its server metadata and `FileGUID` directory. |
| **Transcript** | Speech-to-text output (`transcript.txt`, `transcript.json`). |
| **Notes** | Gemini-generated study notes (`notes.txt`). |
| **Script** | Two-speaker podcast dialogue (`script.txt`). |
| **Podcast** | Synthesized WAV audio (`podcast.wav`). |
| **Job** | A Whisper transcription request, identified by `job_id` (the recording ID). |
| **Callback** | Whisper's HTTP POST back to the API with the transcription result. |
| **FileGUID** | Server-generated GUID naming a recording's storage directory. |
| **Lectora** | The backend/infrastructure name used in container names, database name, and JWT issuer. |
