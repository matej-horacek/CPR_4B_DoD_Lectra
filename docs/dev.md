# Development Guide

This guide covers local setup, day-to-day commands, the mobile client, EF Core migrations, and the
project's Git workflow.

For the system overview and internals, see [Technical documentation](technical.md). For endpoint
details, see [API reference](api.md).

---

## Table of contents

- [Prerequisites](#prerequisites)
- [First run](#first-run)
- [Common commands](#common-commands)
- [Backend development](#backend-development)
- [Mobile development](#mobile-development)
- [Project structure](#project-structure)
- [Database and EF Core](#database-and-ef-core)
- [Branch naming](#branch-naming)
- [Feature workflow](#feature-workflow)
- [Code quality checks](#code-quality-checks)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

| Tool | Needed for |
| --- | --- |
| Git | Source control and the `whisper` submodule. |
| Docker Engine + Docker Compose v2 | API, PostgreSQL, and Whisper. |
| .NET SDK 10 | Running the API or EF Core commands outside Docker. |
| Node.js 20+ and npm | Expo mobile client. |
| Android Studio / Xcode / Expo Go / EAS | Running the app on a device or emulator. |

---

## First run

1. Clone the repository and switch to `dev`:

   ```bash
   git clone https://github.com/matej-horacek/CPR_4B_DoD_Lectra.git
   cd CPR_4B_DoD_Lectra
   git switch dev
   ```

2. Initialize the Whisper submodule:

   ```bash
   git submodule update --init --recursive
   ```

   `docker compose build` needs the `whisper/` directory to contain the service source.

3. Create the environment file:

   ```bash
   cp .env.example .env
   ```

4. Edit `.env` and replace the example secrets:

   - `JWT_SECRET` — at least 32 bytes.
   - `GEMINI_API_KEY` — required by Compose and used by the AI pipeline.
   - `ANTHROPIC_API_KEY` — still required by Compose, but no current code path calls Anthropic.
   - Database credentials, if you do not want the local defaults.

   Do not reuse the committed example values outside local development.

5. Build the images:

   ```bash
   make init
   ```

   This copies `.env` if it does not exist, pulls the PostgreSQL image, and builds the API and
   Whisper images.

6. Start the stack:

   ```bash
   make dev
   ```

7. Open the API documentation:

   - Scalar: <http://localhost:5125/scalar>
   - Health: <http://localhost:5125/health>
   - PostgreSQL: `localhost:5432`

---

## Common commands

| Command | Description |
| --- | --- |
| `make` | Show available Make targets. |
| `make init` | Create `.env` if missing, pull PostgreSQL, build images. |
| `make dev` | Start the development stack in the background. |
| `make down` | Stop the development stack. |
| `make log` | Follow logs from all services. |
| `make log api` | Follow API logs only. |
| `make restart` | Restart all services. |
| `make restart api` | Restart the API service. |
| `make convert-czech` | Convert the CzechSpeech model (see the caveat below). |

Direct Docker Compose equivalents:

```bash
docker compose up --build -d
docker compose logs -f api
docker compose restart api
docker compose down
```

### CzechSpeech model conversion

The Make target runs the `convert` service in the default Compose file, but that service is
currently commented out in `docker-compose.yml`. The service is defined in
`docker-compose.server.yml` and `.prod`. Use one of those explicitly:

```bash
docker compose -f docker-compose.server.yml --profile setup run --rm convert
```

The converted model is written under `whisper/models/czechspeech-ct2/`.

---

## Backend development

### Inside Docker (recommended)

The development container uses `dotnet watch`, so API source changes trigger a rebuild inside the
container:

```bash
make dev
make log api
```

The API container mounts `./api` at `/src` and exposes port 8080 internally. The host port is
`API_PORT` (default `5125`).

### Outside Docker

You can run the API directly if PostgreSQL and Whisper are reachable and `/var/recordings` is
writable:

```bash
cd api
dotnet restore
dotnet run
```

Environment variables must be provided (for example through `dotnet user-secrets` or your shell).
The default development launch profile uses port 5125 and opens `/scalar`.

### API documentation

- Scalar: `/scalar`
- OpenAPI JSON: `/openapi/v1.json`
- Both are enabled only in the Development environment.

---

## Mobile development

The client is an Expo app with Expo Router and NativeWind.

```bash
cd app
npm install
cp .env.example .env
```

Set `EXPO_PUBLIC_BASE_URL` to an address the device can reach:

| Environment | Value |
| --- | --- |
| Android emulator / iOS simulator on the same machine | `http://localhost:5125` |
| Physical device on the same network | `http://<computer-LAN-IP>:5125` |
| Deployed server | `https://<your-domain>` |

Start the app:

```bash
npm start
```

Other targets:

```bash
npm run android
npm run ios
npm run web
```

The app needs microphone permission. Background recording is configured in `app/app.json` through
the `expo-audio` plugin. If you add a library with native code, use a development build rather than
Expo Go.

### Adding packages

Use Expo's installer so versions stay compatible with the SDK:

```bash
npx expo install <package>
```

Do not use plain `npm install` for Expo-managed native packages unless you intentionally want the
latest version.

### Mobile quality checks

```bash
cd app
npm run lint
npx tsc --noEmit
npx expo-doctor
npx expo install --fix   # fix SDK-incompatible package versions
```

---

## Project structure

```text
api/                  ASP.NET Core API
  Controllers/        HTTP endpoints
  Data/               DbContext, entities, configurations, migrations
  Models/             DTOs and mapping
  Services/           Business logic and external clients
  Program.cs          Startup and middleware

app/                  Expo mobile client
  src/app/            Expo Router routes
  src/components/     UI components
  src/contexts/       Auth context
  src/enums/          Status enums
  src/models/         Local DB and domain models
  src/pages/          Screen implementations
  src/services/       Data/API hooks and recorder service
  src/utils/          File storage helpers

docs/                 Technical docs, API reference, this guide
scripts/              Dev convenience scripts
whisper/              Git submodule with the Whisper service
```

---

## Database and EF Core

### Structure

| Location | Purpose |
| --- | --- |
| `api/Data/Entities/` | Entity classes (tables). |
| `api/Data/Configurations/` | `IEntityTypeConfiguration<T>` implementations, applied automatically. |
| `api/Data/Migrations/` | Generated migrations; do not edit by hand. |
| `api/Data/AppDbContext.cs` | `DbSet` declarations and model configuration. |

Naming uses EF Core's snake_case convention, so C# `CreatedAt` maps to `created_at`.

### Add a new entity

1. Create the entity in `api/Data/Entities/Lecture.cs`:

   ```csharp
   namespace api.Data.Entities;

   public class Lecture
   {
       public int Id { get; set; }
       public required string Title { get; set; }
   }
   ```

2. Add a configuration in `api/Data/Configurations/LectureConfiguration.cs`:

   ```csharp
   using api.Data.Entities;
   using Microsoft.EntityFrameworkCore;
   using Microsoft.EntityFrameworkCore.Metadata.Builders;

   namespace api.Data.Configurations;

   public class LectureConfiguration : IEntityTypeConfiguration<Lecture>
   {
       public void Configure(EntityTypeBuilder<Lecture> builder)
       {
           builder.HasKey(e => e.Id);
           builder.Property(e => e.Title).IsRequired().HasMaxLength(200);
       }
   }
   ```

3. Add a `DbSet` in `AppDbContext`:

   ```csharp
   public DbSet<Lecture> Lectures => Set<Lecture>();
   ```

4. Create the migration from the repository root:

   ```bash
   dotnet tool restore
   dotnet ef migrations add AddLecture --project api --output-dir Data/Migrations
   ```

5. Restart the API. `Program.cs` calls `Database.Migrate()` on startup, so the migration is applied
   automatically.

### Migration rules

- Never edit files in `api/Data/Migrations/` by hand.
- Revert or remove a migration with `dotnet ef migrations remove` while it is still local.
- If a migration has already been applied in a shared environment, create a new corrective
  migration instead of rewriting history.
- In local development, recreating the PostgreSQL volume is acceptable when you do not need data:
  `docker compose down -v`. Do not use `-v` against shared or production data.

---

## Branch naming

Branches use `type/short-description`: lowercase, no diacritics, words separated by hyphens.

| Prefix | When to use it | Example |
| --- | --- | --- |
| `feat/` | New feature | `feat/auth` |
| `fix/` | Bug fix | `fix/email-validation` |
| `docs/` | Documentation only | `docs/setup-guide` |
| `refactor/` | Code change without behavior change | `refactor/user-service` |
| `chore/` | Project setup, CI, dependencies | `chore/ci-workflow` |

`main` and `dev` are long-lived branches. Do not push directly to them.

---

## Feature workflow

1. Update `dev` and create a branch:

   ```bash
   git switch dev
   git pull
   git switch -c feat/what-you-are-doing
   ```

2. Implement the change.

3. Commit with a descriptive message:

   ```bash
   git add .
   git commit -m "feat: describe the change"
   ```

4. Push the branch:

   ```bash
   git push -u origin feat/what-you-are-doing
   ```

5. Open a pull request against `dev`.

6. Wait for CI and review.

7. After merging, update local `dev` and delete the branch:

   ```bash
   git switch dev
   git pull
   git branch -d feat/what-you-are-doing
   ```

Commit message prefixes follow the same convention: `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`.

---

## Code quality checks

Run these before opening a pull request:

```bash
# Backend build
dotnet build api/api.csproj

# Mobile lint and typecheck
cd app
npm run lint
npx tsc --noEmit
npx expo-doctor
```

The repository currently has no automated test suite and the CI workflow file is empty. If you add
tests, wire them into CI at the same time.

Useful API smoke tests:

```bash
curl http://localhost:5125/health

curl -X POST http://localhost:5125/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"dev@example.com","password":"change-me-123"}'
```

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Missing .env. Run 'make init'.` | Run `make init` or copy `.env.example` to `.env`. |
| Compose complains about missing API keys | Set `GEMINI_API_KEY` and `ANTHROPIC_API_KEY` in `.env`. |
| `whisper/` is empty or the image build fails | `git submodule update --init --recursive`. |
| API cannot connect to PostgreSQL | Check `docker compose ps`, database logs, and `POSTGRES_*`. |
| `JWT_SECRET must be at least 32 bytes long` | Use a longer random value. |
| `401 Unauthorized` | Log in again; access tokens expire after `JWT_EXPIRES_MINUTES`. |
| Mobile app cannot reach the API | Use the LAN IP or a public HTTPS URL, not `localhost`, on a physical device. |
| Expo reports incompatible packages | `npx expo install --fix` then `npx expo-doctor`. |
| Port already in use | Change `API_PORT`, `POSTGRES_PORT`, or `WHISPER_PORT`. |
| Permission errors in `./data` or `./whisper/models` | Fix host ownership or permissions for the container user. |
| Whisper is slow on first use | The model is downloading/caching in `whisper/models`. |
| Transcription never finishes | Verify the API and Whisper share a Docker network; check Whisper callback logs. |

More operational detail is in
[Technical documentation → Troubleshooting](technical.md#12-troubleshooting).
