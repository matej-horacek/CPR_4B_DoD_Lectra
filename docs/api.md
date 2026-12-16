# Lectra — API Reference

Base URL in local development:

```text
http://localhost:5125
```

The API is an ASP.NET Core controller application. JSON property names are camelCase. Enum values are
serialized as numbers unless noted otherwise. Dates use ISO 8601 / `DateTimeOffset` formatting.

For architecture and pipeline context, see [Technical documentation](technical.md).

---

## Table of contents

- [Authentication](#authentication)
- [Conventions](#conventions)
- [Errors](#errors)
- [Health](#health)
- [Auth endpoints](#auth-endpoints)
- [Subject endpoints](#subject-endpoints)
- [Recording endpoints](#recording-endpoints)
- [Processing endpoints](#processing-endpoints)
- [Gemini summary endpoints](#gemini-summary-endpoints)
- [OpenAPI and Scalar](#openapi-and-scalar)
- [DTO reference](#dto-reference)
- [Enum reference](#enum-reference)
- [Client contract notes](#client-contract-notes)

---

## Authentication

Protected endpoints use a JWT bearer token:

```http
Authorization: Bearer <accessToken>
```

Obtain a token with `POST /auth/register` or `POST /auth/login`.

### Shell setup

```bash
export API=http://localhost:5125

TOKEN=$(curl -s -X POST "$API/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@example.com","password":"change-me-123"}' \
  | jq -r '.accessToken')

echo "$TOKEN"
```

Use it in subsequent calls:

```bash
curl -H "Authorization: Bearer $TOKEN" "$API/subjects"
```

---

## Conventions

| Topic | Convention |
| --- | --- |
| Request bodies | JSON unless explicitly marked as multipart or raw JSON scalar. |
| Protected routes | Require `Authorization: Bearer <JWT>`. |
| Date/time | ISO 8601 with offset, e.g. `2026-12-16T10:15:30+00:00`. |
| Enum serialization | Numeric by default. |
| Empty success responses | `202 Accepted` or `204 No Content`, depending on the endpoint. |
| Error format | ASP.NET Core `ProblemDetails` for handled service exceptions; plain strings on some controller paths. |
| File uploads | `multipart/form-data`. |

---

## Errors

### ProblemDetails

Custom service exceptions are mapped to:

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
  "title": "Not Found",
  "status": 404,
  "detail": "Subject with id 42 not found",
  "traceId": "00-..."
}
```

| Status | Meaning |
| --- | --- |
| `400 Bad Request` | Invalid request data or invalid credentials format. |
| `401 Unauthorized` | Missing, invalid, or expired JWT; invalid login. |
| `404 Not Found` | Requested object does not exist or is not visible to the caller (varies by endpoint). |
| `500 Internal Server Error` | Unhandled exception, Whisper failure, database error, or missing file. |

Some endpoints return a plain string body instead of `ProblemDetails`, for example:

```text
No recording with this id exists, or the user doesn't own it.
```

---

## Health

### `GET /health`

Public. Returns an empty `200 OK` response. Used by Docker health checks and the mobile
`EXPO_PUBLIC_ENDPNT_HEALTH` constant.

```bash
curl -i "$API/health"
```

---

## Auth endpoints

### `POST /auth/register`

Public. Creates an Identity user and immediately returns a JWT.

**Request body**

```json
{
  "email": "student@example.com",
  "password": "change-me-123"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `email` | string | Must be unique. No email verification is performed. |
| `password` | string | Identity password rules; complexity requirements are disabled. |

**Response `200 OK`**

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "expiresAt": "2026-12-16T11:15:30+00:00",
  "user": {
    "id": 2,
    "email": "student@example.com",
    "role": 1,
    "createdAt": "2026-12-16T10:15:30+00:00"
  }
}
```

**Errors**

- `400 Bad Request` — Identity validation failed (for example, duplicate email or password too short).
- `500 Internal Server Error` — unexpected Identity/database failure.

---

### `POST /auth/login`

Public. Verifies an email/password pair and returns a JWT.

**Request body**

```json
{
  "email": "student@example.com",
  "password": "change-me-123"
}
```

**Response `200 OK`** — same shape as registration.

**Errors**

- `401 Unauthorized` — invalid email or password.

---

### `GET /auth/me`

Requires JWT. Returns the current user.

**Response `200 OK`**

```json
{
  "id": 2,
  "email": "student@example.com",
  "role": 1,
  "createdAt": "2026-12-16T10:15:30+00:00"
}
```

**Errors**

- `401 Unauthorized` — missing/expired token, or the user no longer exists.

---

## Subject endpoints

Subjects are per-user. All endpoints require a JWT. The unique constraint is `(user_id, name)`.

### `GET /subjects`

Returns all subjects owned by the current user.

**Response `200 OK`**

```json
[
  { "id": 1, "name": "Mathematics" },
  { "id": 2, "name": "Operating Systems" }
]
```

---

### `GET /subjects/{id}`

Returns one subject owned by the current user.

**Response `200 OK`**

```json
{ "id": 1, "name": "Mathematics" }
```

**Errors**

- `404 Not Found` — subject does not exist or belongs to another user.

---

### `POST /subjects?name={name}`

Creates a subject. The name is a **query parameter**, not a JSON body.

```bash
curl -X POST "$API/subjects?name=Mathematics" \
  -H "Authorization: Bearer $TOKEN"
```

**Response `201 Created`**

```json
{ "id": 1, "name": "Mathematics" }
```

The `Location` header points to `GET /subjects/{id}`.

**Errors**

- `500 Internal Server Error` — duplicate name or database failure. The controller does not translate
  uniqueness violations into a 409.

---

### `PATCH /subjects/{id}`

Renames a subject.

**Request body**

```json
{ "newName": "Applied Mathematics" }
```

**Response `200 OK`**

```json
{ "id": 1, "name": "Applied Mathematics" }
```

**Errors**

- `404 Not Found` — subject does not exist or belongs to another user.
- `500 Internal Server Error` — duplicate name or database failure.

---

### `DELETE /subjects/{id}`

Deletes a subject owned by the current user.

**Response `204 No Content`**

**Errors**

- `404 Not Found` — subject does not exist or belongs to another user.
- `500 Internal Server Error` — the subject is referenced by recordings and the `RESTRICT` foreign
  key blocks deletion.

---

## Recording endpoints

All recording endpoints require a JWT unless noted. Audio files are stored under
`/var/recordings/{fileGuid}/`.

### `POST /recordings/upload`

Uploads audio and starts transcription.

**Content type:** `multipart/form-data`

| Field | Type | Notes |
| --- | --- | --- |
| `file` | file | Required. Non-empty audio file. |
| `SubjectId` | int | Required. Must be owned by the current user. |
| `Title` | string | Required. |

Limits:

- Request size: 100 MB.
- Multipart body: 100 MB.

```bash
curl -X POST "$API/recordings/upload" \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@lecture.m4a" \
  -F "SubjectId=1" \
  -F 'Title=Linear algebra — lecture 3'
```

**Response `200 OK`**

```json
{
  "id": 12,
  "userId": 2,
  "subjectId": 1,
  "title": "Linear algebra — lecture 3",
  "createdAt": "2026-12-16T10:20:00+00:00"
}
```

Side effects:

1. The file is saved as `/var/recordings/{guid}/audio{ext}`.
2. A `recordings` row is inserted.
3. A transcription job is submitted to Whisper.
4. The response is returned even if the Whisper submission fails; the failure is only logged.

**Errors**

- `400 Bad Request` — missing/empty file.
- `404 Not Found` — subject does not exist or is not owned by the current user.
- `500 Internal Server Error` — file storage or database failure.

---

### `GET /recordings`

Returns recordings.

> **Current behavior:** this endpoint returns **all recordings in the database**, not only the current
> user's. See [Security](technical.md#10-security).

**Response `200 OK`**

```json
[
  {
    "id": 12,
    "userId": 2,
    "subjectId": 1,
    "title": "Linear algebra — lecture 3",
    "createdAt": "2026-12-16T10:20:00+00:00"
  }
]
```

`userId` can be `null` if the owning user was deleted.

---

### `GET /recordings/get-state?recordingId={id}`

Returns the latest processing state for a recording owned by the current user.

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "$API/recordings/get-state?recordingId=12"
```

**Response `200 OK`**

```json
{
  "state": 2048,
  "date": "2026-12-16T10:22:14+00:00"
}
```

`state` is the numeric `RecordingState` value. See [Enum reference](#enum-reference).

**Errors**

- `404 Not Found` — recording does not exist or belongs to another user.

---

### `PATCH /recordings/{id}/title`

Updates the recording title. The request body is a **raw JSON string**, not an object.

```bash
curl -X PATCH "$API/recordings/12/title" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '"Linear algebra — lecture 3 (revised)"'
```

**Response `200 OK`**

```json
{
  "id": 12,
  "userId": 2,
  "subjectId": 1,
  "title": "Linear algebra — lecture 3 (revised)",
  "createdAt": "2026-12-16T10:20:00+00:00"
}
```

**Errors**

- `404 Not Found` — recording does not exist. Ownership is **not** checked.

---

### `PATCH /recordings/{id}/subject`

Reassigns a recording to another subject. The request body is a **raw JSON integer**.

```bash
curl -X PATCH "$API/recordings/12/subject" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '2'
```

**Response `200 OK`** — updated `RecordingDTO`.

**Errors**

- `404 Not Found` — recording or target subject does not exist / is not owned by the current user.
- Recording ownership is **not** checked; target subject ownership is.

---

### `DELETE /recordings/{id}`

Deletes a recording and its metadata.

**Response `204 No Content`**

**Errors**

- `404 Not Found` — recording does not exist. Ownership is **not** checked.
- `500 Internal Server Error` — the database delete succeeds, but the subsequent filesystem cleanup
  calls `File.Delete` on a directory path, which does not remove non-empty directories.

---

## Processing endpoints

The `[Authorize]` attribute is applied at the controller level, but the callback is explicitly
`[AllowAnonymous]`. See [Security](technical.md#102-callback-security).

### `POST /processing/{id}/transcribe`

Starts (or restarts) transcription for a recording owned by the current user.

**Query parameters**

| Parameter | Type | Notes |
| --- | --- | --- |
| `language` | string? | Accepted but currently not forwarded to Whisper. |
| `model` | string? | Accepted but currently not forwarded to Whisper. |

```bash
curl -X POST "$API/processing/12/transcribe?language=cs&model=turbo" \
  -H "Authorization: Bearer $TOKEN"
```

**Response `202 Accepted`**

Empty body. The job has been submitted to Whisper.

**Errors**

- `404 Not Found` — recording does not exist or belongs to another user.
- `500 Internal Server Error` — Whisper submission failed (the service maps `-1` to a generic
  `Problem` response).

---

### `POST /processing/{id}/transcription-callback`

Public callback used by the Whisper service. It receives a JSON result file.

**Content type:** `multipart/form-data`

| Field | Type | Notes |
| --- | --- | --- |
| `file` | file | Required. JSON result. Maximum request size: 50 MB. |
| `status` | string? | `completed` or `failed`. Defaults to the payload's `status`, then `completed`. |
| `job_id` | string? | Whisper job identifier. |

**Callback JSON**

```json
{
  "job_id": "12",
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

A failure payload contains `job_id`, `status: "failed"`, and `error`.

```bash
curl -X POST "$API/processing/12/transcription-callback" \
  -F "file=@12.json;type=application/json" \
  -F "status=completed" \
  -F "job_id=12"
```

**Behavior**

- `completed`:
  - writes `transcript.json` and `transcript.txt`,
  - updates state to `OK | Transcribe`,
  - starts Gemini notes generation (and then script and TTS).
- `failed`:
  - starts transcription again.

**Responses**

- `200 OK` — accepted.
- `400 Bad Request` — missing/empty file or invalid JSON.
- `500 Internal Server Error` — unknown recording ID or downstream failure.

> This endpoint does not authenticate the caller and does not validate `job_id` or recording
> ownership.

---

### `GET /processing/{id}/transcript`

Returns the transcript text for a recording owned by the current user.

**Response `200 OK`**

```json
{
  "id": 12,
  "text": "Full transcript text...",
  "filePath": "/var/recordings/019.../transcript.txt"
}
```

**Errors**

- `404 Not Found` — recording does not exist, belongs to another user, or the transcript file is
  missing.

---

### `GET /processing/{id}/transcript/file`

Downloads the transcript as a text file.

**Response `200 OK`**

- `Content-Type: text/plain; charset=utf-8`
- `Content-Disposition: attachment; filename="{id}.txt"`

**Errors**

- `404 Not Found` — recording does not exist, belongs to another user, or the file is missing.

---

## Gemini summary endpoints

All summary endpoints require a JWT. They verify that the recording belongs to the current user by
querying `Recordings` with `Id == recordingId && UserId == currentUserId`.

The Gemini SDK reads `GEMINI_API_KEY` from the environment.

### `GET /summary-gemini/model-list`

Returns the model list from the Google Gen AI SDK.

```bash
curl -H "Authorization: Bearer $TOKEN" "$API/summary-gemini/model-list"
```

**Response `200 OK`** — provider-specific model list JSON.

**Errors**

- `500 Internal Server Error` — missing/invalid API key or upstream error.

---

### `POST /summary-gemini/notes?recordingId={id}&model={model}&forceNew={bool}`

Starts notes generation, or returns existing notes.

**Query parameters**

| Parameter | Type | Notes |
| --- | --- | --- |
| `recordingId` | int | Required. |
| `model` | string | Required. Example: `gemini-3.5-flash-lite`. |
| `forceNew` | bool? | If `true`, regenerate even if `notes.txt` exists. |

```bash
curl -X POST "$API/summary-gemini/notes?recordingId=12&model=gemini-3.5-flash-lite&forceNew=true" \
  -H "Authorization: Bearer $TOKEN"
```

**Responses**

- `200 OK` — existing notes returned as `text/plain` when `forceNew` is not `true` and `notes.txt`
  exists.
- `202 Accepted` — generation started. Empty body.
- `400 Bad Request` — recording does not exist/does not belong to the user, or required parameters
  are missing.
- `500 Internal Server Error` — upstream Gemini failure at request time.

Notes generation is started without awaiting completion. It also chains into script and audio
generation.

---

### `GET /summary-gemini/notes?recordingId={id}`

Returns `notes.txt`.

**Response `200 OK`**

- `Content-Type: text/plain`

**Errors**

- `400 Bad Request` — recording not found/not owned.
- `500 Internal Server Error` — notes file does not exist yet.

---

### `POST /summary-gemini/script?recordingId={id}`

Starts podcast script generation from `notes.txt`.

**Response `202 Accepted`** — empty body.

**Errors**

- `400 Bad Request` — recording not found/not owned.
- `500 Internal Server Error` — immediate failure.

Generation runs asynchronously and chains into audio generation.

---

### `GET /summary-gemini/script?recordingId={id}`

Returns `script.txt`.

**Response `200 OK`**

- `Content-Type: text/plain`

**Errors**

- `400 Bad Request` — recording not found/not owned.
- `500 Internal Server Error` — script file does not exist yet.

---

### `POST /summary-gemini/audio?recordingId={id}`

Starts TTS generation from `script.txt`.

**Response `202 Accepted`** — empty body.

**Errors**

- `400 Bad Request` — recording not found/not owned.
- `500 Internal Server Error` — immediate failure.

Generation runs asynchronously.

---

### `GET /summary-gemini/audio?recordingId={id}`

Returns the generated podcast audio.

**Response `200 OK`**

- `Content-Type: audio/wav`
- Body: WAV file bytes.

**Errors**

- `400 Bad Request` — recording not found/not owned.
- `500 Internal Server Error` — audio file does not exist yet.

---

## OpenAPI and Scalar

Available only when `ASPNETCORE_ENVIRONMENT=Development`.

### `GET /openapi/v1.json`

Returns the generated OpenAPI document. Includes a bearer security scheme.

### `GET /scalar`

Interactive Scalar API reference UI.

```text
http://localhost:5125/scalar
```

---

## DTO reference

### `RegisterRequest`

```json
{ "email": "string", "password": "string" }
```

### `LoginRequest`

```json
{ "email": "string", "password": "string" }
```

### `AuthResponse`

```json
{
  "accessToken": "string",
  "expiresAt": "2026-12-16T11:15:30+00:00",
  "user": { "id": 2, "email": "string", "role": 1, "createdAt": "..." }
}
```

### `UserDTO`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | int | |
| `email` | string | |
| `role` | number | `0` = Admin, `1` = User. |
| `createdAt` | datetime | |

### `SubjectDTO`

| Field | Type |
| --- | --- |
| `id` | int |
| `name` | string |

### `RenameSubjectRequest`

```json
{ "newName": "string" }
```

### `RecordingDTO`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | int | |
| `userId` | int? | `null` if the owner was deleted. |
| `subjectId` | int | |
| `title` | string | Max 200 characters. |
| `createdAt` | datetime | |

### `RecordingUploadRequest`

Multipart form model:

| Field | Type |
| --- | --- |
| `SubjectId` | int |
| `Title` | string |

### `RecordingStateResponse`

Returned by `GET /recordings/get-state`:

```json
{ "state": 1024, "date": "2026-12-16T10:20:00+00:00" }
```

### `TranscriptResponse`

Returned by `GET /processing/{id}/transcript`:

```json
{ "id": 12, "text": "string", "filePath": "/var/recordings/.../transcript.txt" }
```

---

## Enum reference

### `UserRole`

| Value | Name |
| ---: | --- |
| 0 | Admin |
| 1 | User |

### `RecordingState`

`[Flags]`; current pipeline writes `OK | <stage>`.

| Value | Name | Meaning |
| ---: | --- | --- |
| 0 | OK | Base value. |
| 1 | Running | Reserved, unused. |
| 2 | Fail | Reserved, unused. |
| 1024 | Upload | Audio uploaded. |
| 2048 | Transcribe | Transcript received. |
| 4096 | Note | Notes generated. |
| 8192 | Script | Podcast script generated. |
| 16384 | Voice | Podcast audio generated. |

### `ProcessingStep`

Stored as a string in `processing_results`; currently unused by the pipeline.

| Name |
| --- |
| `Transcription` |
| `Extraction` |
| `WritingScript` |
| `CreatingAudio` |
| `Done` |

---

## Client contract notes

The mobile client in `app/` does not yet match every endpoint above. In particular:

- It builds transcription URLs as `/recordings/{id}/transcribe` and
  `/recordings/{id}/transcript`, while the API exposes `/processing/{id}/transcribe` and
  `/processing/{id}/transcript`.
- Its recording-list parser expects `filePath` and `notePath`, which `RecordingDTO` does not include.
- Its summary service targets `/summary` and an older `<notes>`/`<summary>` response format, while the
  API exposes `/summary-gemini` and writes plain text files.

These are documented in
[Known limitations and technical debt](technical.md#13-known-limitations-and-technical-debt).
