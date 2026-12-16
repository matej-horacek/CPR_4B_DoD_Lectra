# Security Audit Report — CPR_4B_DoD_Lectra (Lectora)

| | |
|---|---|
| **Datum** | 2026-12-16 |
| **Base commit** | `dev` @ `7833d9a` (auditovaný stav na `feat/security-audit`) |
| **Rozsah** | `api/` (.NET 10), `app/` (Expo/React Native SDK 58), `docker-compose.yml`, `docker-compose.server.yml`, `.prod`, `.env.example`, `scripts/`, `.github/`, závislosti |
| **Metoda** | Statická analýza kódu, konfigurace a lockfile; `dotnet list package --vulnerable --include-transitive`; `dotnet build`; `npm audit --package-lock-only`; kontrola `.gitignore` a submodulu |
| **Typ** | Static security review, **ne** penetrační test |
| **Nebylo možné auditovat** | `whisper/` submodul není checkoutnutý; chybí běžící infrastruktura/reverse proxy; bez dynamického testování |

---

## 1. Executive summary

Aplikace ukládá **hlasové nahrávky a přepisy studentů** a provozuje je přes veřejné API. Autentizace je postavená na JWT a u většiny objektových endpointů existuje ownership check, ale model je **nekonzistentní**: část recording endpointů pracuje s libovolným ID a callback z Whisperu je zcela anonymní. K tomu je registrace otevřená komukoli na internetu.

Hlavní rizika:

1. **Neúplný ownership model** — `GET /recordings` vrací nahrávky všech uživatelů a `PATCH`/`DELETE /recordings/{id}` pracují s libovolným ID (C-01). Kdokoli s účtem vidí, přejmenuje a smaže cizí data.
2. **Neautentizovaný callback z Whisperu** (C-02), který umí přepsat přepis libovolné nahrávky a v `failed` větvi spustit nekonečný retry loop.
3. **Otevřená registrace bez verifikace** (C-03), díky které vznikne „platný“ účet během sekundy.

Navíc jsou v konfiguraci **committed dev secrety a defaultní DB heslo**, serverový compose běží v Development režimu na veřejné proxy síti (H-10), mazání nahrávek nefunguje (H-09) a mobilní klient ukládá JWT do plaintext SQLite (H-12).

### Přehled nálezů

| Severity | Počet |
|---|---:|
| 🔴 Critical | 3 |
| 🟠 High | 12 |
| 🟡 Medium | 16 |
| 🔵 Low | 20 |
| **Celkem** | **51** |

---

## 2. Architektura a attack surface

- **API**: ASP.NET Core (`net10.0`), JWT Bearer (`MapInboundClaims=false`), Identity (`IdentityUserContext<User, int>`), EF Core + PostgreSQL, Scalar/OpenAPI pouze v Development.
- **Veřejné endpointy**: `POST /auth/register`, `POST /auth/login`, `GET /health`, `POST /processing/{id}/transcription-callback`.
- **Endpointy pod `[Authorize]`**: `GET /auth/me`, `recordings/*`, `processing/{id}/transcribe`, `processing/{id}/transcript[/file]`, `subjects/*`, `summary-gemini/*`.
- **Processing flow**: upload → `/var/recordings/{guid}/audio{ext}` → `POST {WHISPER_URL}/transcribe` s callback URL → Whisper volá `processing/{id}/transcription-callback` → `transcript.json` + `transcript.txt` → Gemini notes → script → TTS (`podcast.wav`).
- **Klient**: Expo Router, `AuthContext` + axios interceptor, JWT v lokální SQLite (`sessions`), data v SQLite.
- **Porty**: dev compose publikuje API `5125`, Whisper `8000`, PostgreSQL `5432`; `docker-compose.server.yml` připojuje API do externí sítě `proxy-public`.

**Bezpečnostní kontroly, které jsou v kódu přítomné:**

- JWT validuje issuer, audience, lifetime i podpis; `JWT_SECRET` musí mít ≥ 32 B (`Program.cs:72–74`), `ClockSkew` 1 min.
- `SubjectService` filtruje všechny operace podle `UserId`; `ProcessingController` (transcribe, transcript, transcript/file) i `SummaryControllerGemini` ověřují vlastnictví nahrávky.
- Route parametry jsou `int` a cesty k souborům se skládají ze serverem generovaného `FileGUID` (`PathUtil`), takže do cesty nevstupuje uživatelský vstup.
- Upload zapisuje přes `FileMode.CreateNew` do nového GUID adresáře (bez přepisu existujícího souboru).
- Produkční `Dockerfile` běží jako `USER app`; mobil má `allowBackup=false` a SQLCipher na iOS.

---

## 3. Critical findings

### C-01 — Neúplná objektová autorizace (IDOR/BOLA) u nahrávek

**Severity:** 🔴 Critical · **CWE-639 / CWE-284**
**Lokace:** `api/Controllers/RecordingController.cs:92–94`, `:96–112`, `:114–132`, `:134–147`; `api/Services/RecordingService.cs:22–35`

`GET /recordings`, `PATCH /recordings/{id}/title`, `PATCH /recordings/{id}/subject` a `DELETE /recordings/{id}` načítají záznam **bez `UserId`**:

```csharp
// RecordingController.cs:92 — vrací nahrávky VŠECH uživatelů
public async Task<IEnumerable<RecordingDTO>> GetAll(CancellationToken ct) =>
    (await _recordingService.GetRecordingsAsync(ct)).Select(r => r.Dto());

// :104, :122, :138 — načtení bez UserId
var recording = await _recordingService.GetRecordingByIdAsync(id, ct);
```

`PatchSubject` navíc ověřuje vlastnictví **nového** předmětu, ne nahrávky. `RecordingService.GetRecordingsAsync` je `db.Recordings.ToListAsync()` bez filtru, bez `AsNoTracking` a bez paginace.

**Dopad:** Autentizovaný útočník (účet zdarma, C-03):

- vypíše **všechny nahrávky** (název, předmět, čas, `UserId`) — přehled o provozu školy,
- přejmenuje cizí nahrávku a přeřadí ji do svého předmětu,
- smaže cizí nahrávku (a tím spustí H-09).

**Doporučení:** ve všech třech endpointech používat `GetRecordingByIdAsync(id, User.GetUserId(), ct)` s `404`; `GetAll` filtrovat `Where(r => r.UserId == userId)` + `Skip/Take` + `AsNoTracking`. Ideálně EF **global query filter** přes `ICurrentUser`, aby se na filtr nedalo zapomenout.

---

### C-02 — Anonymní a neautentizovaný transcription callback

**Severity:** 🔴 Critical · **CWE-306 / CWE-345 / CWE-73**
**Lokace:** `api/Controllers/ProcessingController.cs:60–109`; `api/Services/ProcessingService.cs:49–57`

`[AllowAnonymous]` callback nemá žádné ověření volajícího — žádný HMAC/shared secret, žádnou validaci `job_id` proti dříve založenému jobu, žádnou kontrolu vlastnictví:

```csharp
[AllowAnonymous]
[HttpPost("{id}/transcription-callback")]
public async Task<IActionResult> TranscriptionCallback(int id, IFormFile file, [FromForm] string? status = null, ...)
{
    ...
    var effectiveStatus = status ?? payload.Status ?? "completed";
    var recording = (await _recordingService.GetRecordingByIdAsync(id, ct))!;   // :98
    if (effectiveStatus.Equals("failed", ...))
    {
        await _processingService.StartTranscription(recording);                 // :101
        return Ok();
    }
    await _processingService.AcceptTranscription(payload, recording, rawBytes); // :105
```

Konkrétní problémy:

- **Null-forgiving `!`** (`:98`) — pro neexistující `id` následuje `NullReferenceException` → 500 místo 404.
- **Retry amplification** (`:99–103`) — `failed` callback okamžitě **znovu zařadí** přepis do Whisperu; bez čítače pokusů a backoffu.
- **Přepis cizí nahrávky** — `id` není svázáno s `job_id`, takže lze overwritnout `transcript.json`/`transcript.txt` komukoli.
- **Log injection** — `_logger.LogInformation(status)` (`:95`) loguje uživatelský vstup.
- Limit je 50 MB na request, bez rate limitu a bez validace schématu/velikosti `payload.Text`.

**Dopad:** podvržení přepisu libovolné nahrávky (stored content injection do notes/script/TTS pipeline), manipulace stavu, zaplavení Whisper fronty a disku, rostoucí náklady.

**Doporučení:**

1. Podepsat callback: HMAC-SHA256 těla + `job_id` + timestamp (Whisper i API sdílí secret), nebo mTLS v privátní síti.
2. Ověřit `job_id` proti uloženému jobu a stavu `queued`; `failed` řešit s **max. počtem pokusů** a exponenciálním backoffem.
3. Na `recording == null` vracet `404`, nikdy `!`.
4. Zapsat soubory jen po úspěšné validaci; omezit velikost `Text`, přidat rate limit.
5. Zvážit polling místo callbacku — anonymní endpoint úplně zmizí.

---

### C-03 — Otevřená registrace bez verifikace + okamžité vydání tokenu

**Severity:** 🔴 Critical (v kombinaci s C-01) · **CWE-620 / CWE-287**
**Lokace:** `api/Controllers/AuthController.cs:11–14`; `api/Services/AuthService.cs:13–32`; `api/Program.cs:61–70`

`POST /auth/register` je `[AllowAnonymous]`, bez e-mailové verifikace, invite ani doménového omezení, a hned vrací platný JWT. `SignIn` options se nekonfigurují, `RequireConfirmedEmail` není nastaveno.

**Dopad:** Kdokoli na internetu získá „authenticated“ účet a s ním přístup ke všemu, co chrání jen `[Authorize]` (a kvůli C-01 i k cizím datům).

**Doporučení:** doménové omezení (`@skola.cz`) nebo invite kódy/školní SSO; `RequireConfirmedEmail = true`; nevydávat token před verifikací; zvážit ruční schválení účtu.

---

## 4. High findings

### H-01 — Žádný rate limit ani lockout u přihlášení/registrace

**CWE-307 / CWE-799** · `api/Services/AuthService.cs:34–41`; `api/Program.cs` (chybí `AddRateLimiter`)

`LoginAsync` používá `userManager.CheckPasswordAsync`, což **obchází lockout** (`AccessFailedAsync` se nikdy nezavolá, `IsLockedOutAsync` se nekontroluje). Bez rate limitu a CAPTCHA je možné neomezené hádání hesel a credential stuffing; registrace je také neomezená.

**Doporučení:** `AddRateLimiter` (per IP + per účet na `/auth/*`), `SignInManager` nebo ruční `AccessFailedAsync`/`IsLockedOutAsync`, CAPTCHA, alerting na 401 spike.

---

### H-02 — Velmi slabá password policy

**CWE-521** · `api/Program.cs:61–70`

Všechny složitostní požadavky jsou vypnuté (`RequireNonAlphanumeric/Uppercase/Lowercase/Digit = false`), platí jen defaultní minimální délka 6.

**Doporučení:** min. 12 znaků (`RequiredLength`), kontrola proti breached listům (`IPasswordValidator` + HIBP), zákaz e-mailu jako hesla.

---

### H-03 — Committed dev JWT secret + fallback v compose

**CWE-798 / CWE-547** · `api/appsettings.Development.json:10`; `docker-compose.yml:26`; `docker-compose.server.yml:24`; `.env.example:20`; `api/Program.cs:72–74`

Stejný `dev-only-insecure-...` secret je v repu na čtyřech místech. `Program.cs` kontroluje jen délku (≥ 32 B), ne entropii ani shodu s dev hodnotou. Kdokoli s tímto secretem si vyrobí token s `role=Admin` pro jakékoli prostředí, které ho použije.

**Doporučení:** odstranit secret z repa (user-secrets/vault), odmítnout start, pokud secret obsahuje `change-me`/`insecure`, zavést rotaci a `kid`.

---

### H-04 — Produkční DB má fallback na `postgres/postgres`

**CWE-1392 / CWE-1188** · `.prod:13–14`, `:52–53`; `docker-compose.server.yml:17–18`; `api/Program.cs:24–25`

```yaml
POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-postgres}
```

API navíc používá **superuser `postgres`**, ne least-privilege účet. DB heslo je v `.prod` volitelné, zatímco JWT secret povinný.

**Doporučení:** `POSTGRES_PASSWORD:?` i pro DB, silné heslo, dedikovaný uživatel s minimálními právy, žádné publikované porty.

---

### H-05 — Chybí vynucení HTTPS/HSTS

**CWE-319** · `api/Program.cs` (chybí `UseHttpsRedirection`/`UseHsts`); `.prod:7–8`

`.prod` mapuje `5125:8080` přímo bez TLS. Aplikace HTTPS nevynucuje ani nepřesměrovává, takže `http://IP:5125` funguje a JWT i nahrávky mohou téct v plaintextu.

**Doporučení:** TLS terminace v proxy + `UseForwardedHeaders` s důvěryhodnými proxy, `UseHttpsRedirection`, HSTS, neexponovat API port přímo.

---

### H-06 — Nevalidovaný upload souborů

**CWE-434 / CWE-20** · `api/Controllers/RecordingController.cs:56–90`; `api/Services/RecordingService.cs:45–64`

Upload:

- neověřuje MIME/content-type ani magic bytes,
- bere **libovolnou příponu** z `file.FileName` (`Path.GetExtension`), bez whitelistu,
- neověřuje délku/trvání audia,
- nemá per-user kvótu ani rate limit (jen 100 MB na request).

Soubor pak dekóduje Whisper (ffmpeg/native). Pozitivně: `FileMode.CreateNew` v novém GUID adresáři brání přepsání a traversal přes příponu není možný, protože `Path.GetExtension` vrací prázdno při separatoru.

**Doporučení:** whitelist přípon/MIME + magic bytes (mp3/m4a/wav/ogg/flac), serverem generované jméno (`audio.bin` + typ v DB), limity trvání, kvóty, sandbox Whisperu (non-root, read-only FS, seccomp), obsahová kontrola.

---

### H-07 — Forwarded headers důvěřují komukoli

**CWE-290 / CWE-348** · `api/Program.cs:28–34`

```csharp
options.KnownIPNetworks.Clear();
options.KnownProxies.Clear();
```

`X-Forwarded-For`/`X-Forwarded-Proto` se přijímají od libovolného klienta → spoofovatelná IP i scheme, což podkopává logování, případné IP rate limity i rozhodnutí o HTTPS.

**Doporučení:** konkrétní `KnownProxies`/`KnownIPNetworks` (Docker síť / proxy), `ForwardLimit`, forwarded hodnoty nepoužívat pro bezpečnostní rozhodnutí bez důvěryhodné proxy.

---

### H-08 — Chybí kvóty a rate limity → disk/CPU/cost DoS

**CWE-770** · `RecordingController.cs:56–58`; `ProcessingController.cs:60–63`; `Program.cs` (chybí rate limiter); `GeminiService.cs`

100 MB upload, 50 MB callback, žádný limit počtu nahrávek na uživatele, žádný rate limit. Placené Gemini endpointy (`notes`, `script`, `audio`) lze volat libovolně často — každý přepis generuje notes → script → TTS (dvě LLM volání + TTS) a `forceNew=true` to celé zopakuje.

**Doporučení:** per-user kvóta (počet nahrávek, GB, počet LLM úloh/den), `AddRateLimiter` (fixed/sliding window per user i per IP), celkový budget/alarm na Gemini, monitoring volného místa, asynchronní fronta s limity.

---

### H-09 — Mazání nahrávky nemaže soubory

**CWE-459 / CWE-212** · `api/Controllers/RecordingController.cs:136–146`

```csharp
await _recordingService.DeleteRecordingAsync(recording, ct);       // :142 — smaže DB řádek
System.IO.File.Delete(PathUtil.GetDirectory(recording.FileGUID));  // :144 — adresář!
```

`File.Delete` **neumí smazat adresář** — na Unixu vyhodí `UnauthorizedAccessException`. Protože se DB řádek maže předem, request skončí **500**, nahrávka zmizí z výpisu, ale **audio, transcript.txt/json, notes.txt, script.txt i podcast.wav zůstanou na disku** (a in-flight Gemini úlohy je mohou dál přepisovat).

**Dopad:** právo na výmaz (GDPR) není splněno a uživatel dostane chybu u operace, která částečně proběhla.

**Doporučení:** `Directory.Delete(dir, recursive: true)` s validací, že cesta leží pod `/var/recordings` (`Path.GetFullPath` + prefix check); mazat až po úspěšném smazání souborů nebo v transakci/outboxu; zrušit běžící processing joby; případně soft-delete + retenční job.

---

### H-10 — `docker-compose.server.yml` nasazuje Development konfiguraci na veřejnou síť

**CWE-489 / CWE-16 / CWE-1188** · `docker-compose.server.yml:5–7`, `:14`, `:18`, `:24`, `:37`, `:84–85`

Tento compose je určen pro server (připojuje API do externí `proxy-public` sítě, používá host volume `./data`), ale:

- buildí `Dockerfile.dev` a spouští `dotnet watch` (`ASPNETCORE_ENVIRONMENT: Development`),
- tím je **veřejně dostupné Scalar/OpenAPI** (`/scalar`) a v Development režimu i **developer exception page se stack trace**,
- používá **dev JWT fallback secret** (`:24`), takže při zapomenutém `.env` běží server s veřejně známým podpisovým klíčem → kdokoli si vyrobí token,
- používá **`postgres/postgres`** fallback (`:18`),
- běží jako root s bind-mountem zdrojáků a `dotnet watch` (auto-restart při změně souborů v mountu).

**Doporučení:** použít produkční `Dockerfile` + `ASPNETCORE_ENVIRONMENT=Production`, `JWT_SECRET:?`, `POSTGRES_PASSWORD:?`, žádný bind-mount zdrojáků, Scalar v produkci vypnout, ověřit, že doména `lectora.slavetraders.tech` neběží na této konfiguraci.

---

### H-11 — Gemini pipeline: neomezená rekurze a neawaitované úlohy

**CWE-674 / CWE-770 / CWE-391** · `api/Services/GeminiService.cs:40–45`, `:135–143`, `:247–256`; `api/Controllers/SummaryControllerGemini.cs:58`, `:86`, `:110`; `api/Services/ProcessingService.cs:56`

Tři problémy v jednom toku:

1. **Nekonečná rekurze** — když Gemini vrátí `null`/prázdný text, metoda volá sama sebe bez limitu:

```csharp
if (summary == null) { await TakeNotes(recording, transcriptPath, model); return; }   // :43
if (string.IsNullOrWhiteSpace(dialogueScript)) { CreateScript(recording); return; }    // :141
if (inlineData?.Data is null) { CreateAudio(recording); return; }                      // :254
```

Při trvale prázdné odpovědi (safety filter, vyčerpaná kvóta, přetížení) to skončí **StackOverflow → pád procesu**, a každá iterace je **placené volání API**.

2. **Fire-and-forget bez pozorování** — controller volá `_geminiService.TakeNotes(...)`, `CreateScript(...)`, `CreateAudio(...)` **bez `await`** (build hlásí `CS4014`), takže výjimky jsou nespotřebované, request scope se mezitím disposeuje a klient dostane `202`, i když úloha spadne. `AcceptTranscription` (`ProcessingService.cs:56`) dělá totéž.

3. **Žádná synchronizace** — dvě souběžné úlohy pro stejné `recordingId` (např. dvojklik na `notes?forceNew=true`) píšou stejné soubory a přepisují si stav (`UpdateState` last-write-wins).

**Doporučení:** rekurzi nahradit smyčkou s max. počtem pokusů a backoffem; dlouhé úlohy přesunout do fronty/`BackgroundService` s `CancellationToken` a per-recording zámkem (`SemaphoreSlim`/DB advisory lock); chyby logovat a ukládat do `ProcessingResults`; `await` nebo explicitní `Task.Run` s `IHostApplicationLifetime` a error handlerem; `UpdateState` nevolat z detached entity.

---

### H-12 — Mobilní JWT v plaintext SQLite + token v konzolových logech

**CWE-312 / CWE-532 / CWE-522** · `app/src/services/useAuthenticationService.tsx:123`, `:148`; `app/src/models/DB/Database.ts:647–652`; `app/app.json:71–83`; `app/src/services/useRecordingService.tsx:127`, `:130`

Token se ukládá přímo do SQLite:

```ts
await database.createSession(data.user.id, data.expiresAt, data.accessToken); // raw JWT do SQLite
```

`app.json` má SQLCipher **vypnutý pro Android** (`android.useSQLCipher: false`), takže `lectra.db` je čitelná v plaintextu (root, forenzní extrakce, obnovená záloha). Zároveň se do logů dostává:

```ts
console.log(api);                                             // axios instance
console.log(JSON.stringify((error as AxiosError).config));    // včetně Authorization headeru
console.log(process.env.EXPO_PUBLIC_BASE_URL);                // :71
```

**Dopad:** token s platností 60 minut uniká do device logů / crash reportů / `adb logcat`; na Androidu je navíc dostupný v plaintext DB. S tokenem útočník čte a maže data oběti (C-01).

**Doporučení:** ukládat JWT přes `expo-secure-store` (Keychain/Keystore) místo SQLite; zapnout SQLCipher i na Androidu s klíčem v SecureStore; odstranit `console.log` s objekty/configem (nebo jen `__DEV__`); zvážit kratší access token + refresh; cert pinning.

---

## 5. Medium findings

| ID | Nález | Lokace | Popis / dopad |
|---|---|---|---|
| M-01 | Enumerace uživatelů při registraci | `AuthService.cs:24–28` | Filtruje se jen `DuplicateUserName`; `DuplicateEmail` se vrací klientovi → potvrzení existence e-mailu. Filtrovat i `DuplicateEmail`, vracet generickou chybu. |
| M-02 | Únik filesystem paths | `ProcessingController.cs:123–128` | `RecordingDTO` cesty nevrací, ale `GET /processing/{id}/transcript` vrací absolutní `filePath` (`/var/recordings/...`). Nevracet. |
| M-03 | Žádná paginace/limity | `RecordingService.cs:22–25` | `GET /recordings` načte vše (a všech uživatelů). Přidat filtr, `Skip/Take`, `AsNoTracking`. |
| M-04 | Chybějící validace vstupů | `RecordingController.cs:96–132`; `SubjectController.cs:19–31`; `SummaryControllerGemini.cs:42–43`; DTO | `PatchTitle` přijme `null`/libovolnou délku (DB max 200 → 500); `Create(string name)` z query bez limitu; `RenameSubjectRequest` bez validace; `model` je libovolný string do Gemini. Přidat `[Required]`, `[MaxLength]`, `ModelState`, whitelist modelů. |
| M-05 | Nekonzistentní error handling | `ProcessingController.cs:98`; `SubjectService.cs:51–58`; `SummaryControllerGemini.cs:45,67,80,96,119` | `!` → NRE/500; smazání předmětu s nahrávkami → `DeleteBehavior.Restrict` → 500; ownership failure vrací `BadRequest` místo `404`; synchronní `FirstOrDefault` v async akcích. Zavést jednotné `NotFoundException` + `ProblemDetails`. |
| M-06 | CORS a chybějící security headers | `Program.cs:37–47` | CORS je nastaveno jako `AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()`. Bez cookies to není přímá zranitelnost, ale s cookie auth by šlo o okamžitou misconfiguration. Žádné `X-Content-Type-Options`, `Referrer-Policy`, `Cache-Control`, HSTS. Omezit origins, přidat headers. |
| M-07 | Kontejnery bez hardeningu | `Dockerfile.dev`; `docker-compose.yml:1–56` | Dev image běží root s bind-mountem a `dotnet watch`; whisper/postgres publikované na host; žádné `cap_drop`, `no-new-privileges`, `read_only`, resource limits. Produkční image `USER app` má. |
| M-08 | Whisper bez autentizace | `docker-compose.yml:41–56`; `.gitmodules` | Whisper nemá auth a je dostupný přes host port 8000; submodul je z externího GitHubu, pinnutý na `769329e`, ale neauditovaný. Izolovat síť, přidat shared secret, auditovat kód. |
| M-09 | Slabá ochrana dat v mobilu | `app/app.json:28–44`, `:55–60`, `:71–83` | `enableFileSharing: true` a široká storage oprávnění (`READ/WRITE_EXTERNAL_STORAGE`) i přes to, že aplikace ukládá do document dir. Nahrávky/přepisy jsou dostupné přes Files/iTunes; Android SQLCipher je vypnutý. |
| M-10 | Chybí SecureStore / cert pinning | `app/package.json`; `useAuthenticationService.tsx` | `expo-secure-store` není v závislostech; token jde do SQLite; bez pinningu. |
| M-11 | Prompt injection v LLM | `GeminiService.cs:22–38`, `:80–133` | `TakeNotes` posílá přepis jako **celý prompt bez system instruction**; `CreateScript` má system prompt, ale data nejsou oddělená značkami. Útočník (vlastní nahrávka nebo podvržený callback C-02) může ovlivnit výstup, obejít anonymizaci a vložit HTML do notes/scriptu. Oddělit instrukce a data, validovat výstup, nepovažovat redakci za bezpečnostní kontrolu. |
| M-12 | JWT bez revokace | `AuthService.cs:47–78` | 60 min token, žádný refresh/revoke; změna hesla/role nezruší existující tokeny (`SecurityStamp` se nevaliduje). Zavést krátké access tokeny + refresh rotaci, validovat security stamp. |
| M-13 | Zranitelné závislosti | `api/api.csproj`; `app/package-lock.json` | Viz sekce 7. |
| M-14 | Mrtvá konfigurace callbacku | `ProcessingService.cs:27`; `.env.example:5`; compose | `API_CALLBACK_BASE_URL` je nastaveno ve všech env souborech, ale kód ho **nečte** a hardcoduje `http://lectora-api:8080`. V `.prod` se služba jmenuje `api` → callback se nikdy nedoručí. Načítat z konfigurace, validovat absolutní URL. |
| M-15 | Osiřelé nahrávky vidí všichni | `Recording.cs:23`; `RecordingConfiguration.cs:17–20`; `RecordingService.cs:22–25` | `UserId` je nullable a `OnDelete(SetNull)`, takže po smazání uživatele zůstanou nahrávky bez vlastníka — a protože `GET /recordings` nefiltruje (C-01), vidí je všichni. Chybí index na `UserId`. Udělat non-nullable + Cascade, přidat index. |
| M-16 | Neomezené placené LLM endpointy | `SummaryControllerGemini.cs:35–40`, `:42–61`, `:76–90`, `:103–113` | Autentizovaný uživatel může libovolně volat `notes` (i `forceNew`), `script`, `audio` a `model-list`; každé volání spotřebovává kredity. Bez kvóty/rate limitu. Přidat per-user limity, cache výsledků, omezit `forceNew`. |

---

## 6. Low findings

| ID | Nález | Lokace | Poznámka |
|---|---|---|---|
| L-01 | Scalar/OpenAPI v Development | `Program.cs:145–149` | Vhodné pro lokální dev, ale H-10 ho vystavuje na serveru. V produkci vypnout i při omylem zapnutém Development. |
| L-02 | Zbytkový `weatherforecast` | `api/api.http:3` | Kosmetika, ukazuje nedokončený template. |
| L-03 | Mrtvý seed uživatele | `Program.cs:141–142` | `db.Users.Add(new(){Id=1})` bez `SaveChanges`; pokud by se uložil, vznikne uživatel bez hesla a s `Id=1`. |
| L-04 | Příliš benevolentní práva souborů | `RecordingService.cs:51–64` | Audio se ukládá s default umask (0644), adresář 0755 → čitelné pro ostatní lokální uživatele. `File.SetUnixFileMode` 0600/0700. |
| L-05 | Chybějící whitelist přípon | `RecordingService.cs:45–47` | `Path.GetExtension` bez whitelistu (`.exe`, `.html`, …). Traversal přes příponu není možný (separator ukončí extension), ale whitelist + magic bytes patří k H-06. |
| L-06 | Chybí anotace na DTO | `AuthDTOs.cs`, `SubjectDTOs.cs`, `RecordingDTOs.cs` | Žádné `[EmailAddress]`, `[MaxLength]`, `[Required]`; spoléhá se na Identity/DB → nekonzistentní 400/500. |
| L-07 | Nekontrolované `int.Parse` | `Program.cs:22`; `AuthService.cs:52` | `POSTGRES_PORT`/`JWT_EXPIRES_MINUTES` můžou být obrovské/záporné; validovat rozsah (např. 1–1440 min). |
| L-08 | `dotenv` + mrtvé client services | `app/package.json:10`; `useSummaryService.tsx`; `useGeneratedText.tsx` | `dotenv` zůstává v závislostech a oba hooky volají `/summary`, který na API neexistuje (endpoint je `/summary-gemini/notes`). Odstranit. |
| L-09 | Generický deep-link scheme | `app/app.json:8` | `scheme: "app"` → při budoucích citlivých deep linkech hrozí hijack. Použít unikátní scheme (`lectora`). |
| L-10 | Chybí volume v `.prod` + callback host | `.prod:21`, `:48–61` | Žádný volume pro `/var/recordings` → data se ztratí při redeployi; `GEMINI_API_KEY` v `.prod` chybí, i když je Gemini součást pipeline (a `ANTHROPIC_API_KEY` je povinný, ale nepoužívá se). |
| L-11 | Chybí healthcheck API/Whisper | `docker-compose.yml`, `.prod`, `docker-compose.server.yml` | `/health` existuje, ale compose ho nepoužívá; `depends_on` je jen `service_started` pro whisper. Přidat `healthcheck` + `condition: service_healthy`. |
| L-12 | Nepinované image digesty | `docker-compose*.yml`, `Dockerfile` | `postgres:17`, `dotnet/sdk:10.0`, `mcr...aspnet:10.0` bez digestu → supply chain. Pinovat digesty. |
| L-13 | `.gitignore` povoluje konkrétní mp3 | `.gitignore:9` | Výjimka `!data/01a211f9-....mp3` zůstává, i když soubor v gitu není; může vést k omylnému commitu reálné nahrávky. |
| L-14 | Prázdné CI | `.github/workflows/ci.yml` (0 B) | Žádný build/test/SAST/dependency/secret scan. Doplnit alespoň `dotnet build`, `npm audit`, `gitleaks`. |
| L-15 | Mrtvá Anthropic závislost + secret | `api.csproj:9`; `.env.example:24`; compose | Balíček `Anthropic` je odkazován, ale kód ho nepoužívá, a compose vyžaduje `ANTHROPIC_API_KEY`. Odstranit závislost i povinný secret. |
| L-16 | Název předmětu v query stringu | `SubjectController.cs:19–20` | `POST /subjects?name=...` — PII (jméno studenta/předmětu) jde do access a proxy logů; bez `[MaxLength]` (DB max 200 → 500 při delším). Přesunout do body + validace. |
| L-17 | Nevyužité `language`/`model` u transcribe | `ProcessingController.cs:42–43` | Parametry se přijmou, ale `StartTranscription` je ignoruje (posílá `language: null, model: null`). Odstranit nebo validovat whitelistem. |
| L-18 | `console.log` úniky v mobilu | `useRecordingService.tsx:102–130`; `useAuthenticationService.tsx:71–138`; `useSubjectService.tsx:72–78` | Loguje se base URL, axios instance a `AxiosError.config` (Authorization header). Odstranit nebo omezit na `__DEV__`. Souvisí s H-12. |
| L-19 | Drobné robustness chyby | `WhisperClient.cs:31`; `ProcessingService.cs:43`; `SummaryControllerGemini.cs:45,67,80,96,119`; `GeminiService.cs:46–67` | `jobId.ToString()` nad `string?` (CS8602, NRE při null); nevyužitá `ex`; synchronní EF dotazy v async akcích; `ILogger` resolvovaný jako `GetRequiredService<ILogger>()` (nevalidní registrace → výjimka v catch bloku). |
| L-20 | Expirované sessions zůstávají v DB | `Database.ts:657–694` | `deactivateAllUserSessions` jen posune `expires_at`; řádky s tokeny se nikdy nemažou. Při odhlášení token fyzicky smazat, případně `DELETE FROM sessions WHERE expires_at < now`. |

---

## 7. Zranitelné závislosti (stav k 2026-12-16)

### .NET — `dotnet list package --vulnerable --include-transitive`

| Balíček | Verze | Severity | Advisory | Poznámka |
|---|---|---|---|---|
| `Microsoft.Bcl.Cryptography` (transitive) | 10.0.2 | 🟠 High (7.5) | [GHSA-jhxf-6qff-p2jg](https://github.com/advisories/GHSA-jhxf-6qff-p2jg) | Crafted JSON/CBOR → excessive CPU (DoS). Fix: 10.0.16. |
| `Microsoft.AspNetCore.Identity.EntityFrameworkCore` | 10.0.12 | 🟡 Moderate (6.5) | [GHSA-47j5-f64q-w7xc](https://github.com/advisories/GHSA-47j5-f64q-w7xc) | Passkey attestation/assertion DoS. App passkeys nepoužívá, ale update na 10.0.16. |

`dotnet build` projde (0 errors, 13 warnings — mj. `CS4014` u Gemini pipeline = H-11, `CS8602` u WhisperClient = L-19).

**Doporučení:** sjednotit ASP.NET/Identity/EF balíčky na `10.0.16+`, přegenerovat lockfile, spustit `dotnet list package --vulnerable` v CI a build brát jako failing při `NU1902/NU1903`.

### npm — `npm audit --package-lock-only`

| Balíček | Severity | Poznámka |
|---|---|---|
| `minimatch` (přes `expo` → `@expo/fingerprint`) | Moderate | 3 advisory (DoS, escape, cache key); „fix“ nabízí downgrade na Expo 52 → nevhodné. Sledovat upstream. |
| `terser` | Moderate | Input sourcemap `sourcesContent` leak — build tooling. `npm audit fix` bez breaking change. |

Celkem: **4 moderate, 0 high, 0 critical**. Runtime dopad nízký, ale držet Expo SDK aktuální.

---

## 8. Soukromí, GDPR a compliance

- **Hlasové nahrávky a přepisy studentů** jsou osobní údaje; přepisy obsahují jména a kontext výuky.
- **C-01 + C-03** znamenají, že data jsou dostupná komukoli s e-mailem. **M-15** navíc vytváří trvale „bezvlastnické“ nahrávky viditelné všem.
- **Výmaz nefunguje** (H-09) — po „smazání“ zůstává audio, přepis, poznámky, skript i podcast na disku.
- **Data at rest nejsou šifrovaná** (server ani Android) — viz M-09/H-12.
- **Přepisy se posílají do Google Gemini** (`notes`, `script`, `audio`) — potřeba DPA, právní základ, informace o přeshraničním přenosu; prompt-based redakce jmen není spolehlivá.
- `enableFileSharing` na iOS vystavuje nahrávky Files/iTunes.
- `.gitignore` výjimka pro konkrétní mp3 (L-13).

**Doporučení:** DPIA, informační povinnost, retenční politika, šifrování at rest, DPA s Google, zákaz nahrávání do gitu, minimalizace přístupu.

---

## 9. Prioritizovaný plán oprav

### P0 — ihned

1. **Doplnit ownership** do `GET /recordings`, `PATCH /recordings/{id}/{title,subject}` a `DELETE /recordings/{id}` (C-01).
2. **Zabezpečit callback** (HMAC + `job_id` + stav + max. pokusy) nebo ho nahradit pollingem (C-02).
3. **`FallbackPolicy = RequireAuthenticatedUser`** + explicitní `[AllowAnonymous]` jen pro `/auth/*` a `/health`.
4. **Omezit registraci** (doména/invite/verifikace) (C-03).
5. **Opravit mazání** (`Directory.Delete` + validace cesty + mazání přepisů) (H-09).
6. **`docker-compose.server.yml` přepnout na Production** a povinné secrety (H-10).

### P1 — do několika dnů

7. Rate limiting + lockout + silná password policy (H-01, H-02).
8. HTTPS/HSTS, forwarded headers s důvěryhodnými proxy, secret management, povinné DB heslo (H-03, H-04, H-05, H-07).
9. Validace uploadů + sandbox Whisperu + kvóty + budget na Gemini (H-06, H-08, M-16).
10. Gemini pipeline: pryč s rekurzí, fronta, `await`, zámky (H-11).
11. Mobilní token: SecureStore, SQLCipher na Androidu, žádné logování tokenu (H-12, M-10).
12. Update zranitelných .NET balíčků (M-13).

### P2 — hardening

13. Security headers, CORS allowlist, audit logging, monitoring (M-06, M-12).
14. `UserId` non-nullable + Cascade + index; callback URL z konfigurace (M-14, M-15).
15. Container hardening, pinning image digestů, audit Whisper submodulu (M-07, M-08, L-12).
16. Sanitizace/oddělení LLM vstupů (M-11).
17. CI: build, testy, `dotnet list package --vulnerable`, `npm audit`, gitleaks, SAST (L-14).
18. GDPR/DPIA a retenční politika (sekce 8).
19. Zbytek Medium/Low: paginace (M-03), validace vstupů (M-04), error handling (M-05), path disclosure (M-02), enumerace (M-01), mrtvý kód a závislosti, healthchecks, DTO anotace.

---

## 10. Verifikační checklist

- [x] Build projde (`dotnet build`, 0 errors).
- [x] `GET /recordings/{id}/transcript` s `..%2f` nevrací soubor mimo root (`int id` + `FileGUID`).
- [x] Uživatel A nedokáže číst přepis/notes/script uživatele B přes `processing/*` a `summary-gemini/*`.
- [ ] Uživatel A nevidí v `GET /recordings` nahrávky B a nedokáže `PATCH`/`DELETE` nahrávky B (C-01).
- [ ] `POST /processing/{id}/transcription-callback` bez platného podpisu vrací 401/403 (C-02).
- [ ] `failed` callback se neopakuje donekonečna (C-02).
- [ ] `POST /auth/register` s existujícím e-mailem nevrací info o existenci (M-01).
- [ ] `POST /auth/login` po N neúspěších lockout/rate limit (H-01).
- [ ] Upload `.exe`/`.html`/fake MIME je odmítnut (H-06).
- [ ] `DELETE /recordings/{id}` skutečně odstraní audio, `.txt`, `.json`, `notes`, `script`, `podcast` a vrátí 204 (H-09).
- [ ] Server nevrací `filePath` v žádné odpovědi (M-02).
- [ ] `dotnet list package --vulnerable` je čistý (M-13).
- [ ] `npm audit` bez high/critical (M-13).
- [ ] HTTP request je přesměrován na HTTPS, HSTS hlavička přítomna (H-05).
- [ ] Server neběží s `ASPNETCORE_ENVIRONMENT=Development` a `/scalar` je nedostupné (H-10).
- [ ] `gitleaks` běží v CI (L-14).

---

## 11. Omezení auditu

- `whisper/` je prázdný submodul (pin `769329e`) → **whisper/ffmpeg nebyl auditován**; doporučuji samostatný review a kontrolu, že pin odpovídá auditovanému commitu.
- Nebyl proveden dynamický test ani penetrační test; nálezy jsou statické (např. reálná zneužitelnost C-02 závisí na síťové dostupnosti API).
- Nebyla auditována produkční infrastruktura (reverse proxy, TLS, firewall, zálohy); nelze potvrdit, který compose soubor reálně běží na `lectora.slavetraders.tech`.
- Nebyla provedena kontrola celé git historie na secrety (`gitleaks`/`trufflehog` doporučuji spustit).
