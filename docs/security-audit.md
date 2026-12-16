# Security Audit Report — CPR_4B_DoD_Lectra (Lectora)

| | |
|---|---|
| **Datum** | 2026-12-16 |
| **Rozsah** | `api/` (.NET 10), `app/` (Expo/React Native), `docker-compose.yml`, `.prod`, `scripts/`, konfigurace, závislosti |
| **Base commit** | `dev` @ `1d5bfd0` |
| **Branch** | `feat/security-audit` |
| **Metoda** | Statická analýza kódu, konfigurace a lockfile; `dotnet list package --vulnerable`; `npm audit`; kontrola git historie/ignore |
| **Typ** | Static security review, **ne** penetrační test |
| **Nebylo možné auditovat** | `whisper/` submodul není checkoutnutý (prázdný); chybí běžící infrastruktura/reverse proxy; mobilní auth není implementován; bez dynamického testování |

---

## 1. Executive summary

Aplikace je v rané fázi a **API je vystavené bez dostatečného autorizačního modelu**. Nejzávažnější je kombinace:

1. **otevřená registrace** (`POST /auth/register` bez verifikace e-mailu, bez invite/doménového omezení),
2. **chybějící ownership checks** u nahrávek, přepisů a předmětů (IDOR/BOLA),
3. **anonymní transcription callback**, který umí zapsat soubor a přepsat přepis komukoli,
4. **anonymní LLM endpoint** `/summary`.

Dohromady to znamená, že **kdokoli na internetu si může zdarma vytvořit účet a číst, měnit i mazat nahrávky a přepisy všech ostatních uživatelů**, případně podvrhnout obsah přepisu. U aplikace, která zpracovává **hlasové nahrávky a přepisy studentů**, jde o kritické riziko z pohledu soukromí i GDPR.

### Přehled nálezů

| Severity | Počet |
|---|---:|
| 🔴 Critical | 4 |
| 🟠 High | 10 |
| 🟡 Medium | 16 |
| 🔵 Low | 15 |

---

## 2. Architektura a attack surface

- **API**: ASP.NET Core (`net10.0`), JWT Bearer, EF Core + PostgreSQL, Identity (`IdentityUserContext`), Scalar/OpenAPI pouze v Development.
- **Úložiště**: `/var/recordings` (audio, `.txt`, `.json`), PostgreSQL.
- **Whisper**: samostatná služba, API jí posílá audio a čeká na HTTP callback.
- **LLM**: Anthropic API přes `/summary`.
- **Klient**: Expo app, zatím **bez auth layeru** (žádný token, žádné volání API kromě mrtvého `TranscriptionService`).
- **Veřejné endpointy bez auth**: `/health`, `/auth/register`, `/auth/login`, `/summary`, `/recordings/{id}/transcription-callback`.
- **Veřejně dostupné porty v dev compose**: API `5125`, Whisper `8000`, PostgreSQL `5432`.

---

## 3. Critical findings

### C-01 — Chybějící objektová autorizace (IDOR/BOLA) u nahrávek, přepisů a předmětů

**Severity:** 🔴 Critical · **CWE-639 / CWE-284**
**Lokace:** `api/Controllers/RecordingController.cs:111–167`, `:172–255`, `:350–375`; `api/Services/RecordingService.cs:9–18`; `api/Controllers/SubjectController.cs:10–46`; `api/Services/SubjectService.cs:12–22`

**Popis:**
Endpointy jsou sice pod `[Authorize]`, ale **nikde se neověřuje, že objekt patří aktuálnímu uživateli**. `Recording.UserId` existuje, ale v dotazech se nepoužívá. `User.GetUserId()` se volá pouze v `Upload` a `/auth/me`.

Konkrétně:

- `GET /recordings` vrací **všechny nahrávky všech uživatelů** (`GetRecordingsAsync` = `db.Recordings.ToListAsync()`).
- `PATCH /recordings/{id}/title`, `PATCH /recordings/{id}/subject`, `DELETE /recordings/{id}` pracují s **libovolným `id`**.
- `POST /recordings/{id}/transcribe` spustí přepis **cizí** nahrávky.
- `GET /recordings/{id}/transcript` a `.../file` vrátí **cizí přepis**.
- `GET/PATCH/DELETE /subjects` jsou **globální** pro všechny uživatele; jeden uživatel může přejmenovat nebo smazat předmět, který používají ostatní (a `DeleteBehavior.Restrict` pak shodí request na 500).

**Dopad:**
Úplné narušení důvěrnosti, integrity a dostupnosti dat. Útočník s účtem (a účet si vytvoří kdokoli, viz C-03) může:

- stáhnout všechny přepisy (obsahují jména studentů a obsah výuky),
- přepsat název/předmět cizí nahrávky,
- smazat cizí nahrávky,
- spustit přepis cizích nahrávek (náklady na Whisper).

**Důkaz (konceptuální):**

```bash
TOKEN=$(curl -s -X POST https://HOST/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"attacker@example.com","password":"123456"}' | jq -r .accessToken)

curl -s https://HOST/recordings -H "Authorization: Bearer $TOKEN" | jq
curl -s https://HOST/recordings/1/transcript -H "Authorization: Bearer $TOKEN" | jq
curl -s -X DELETE https://HOST/recordings/1 -H "Authorization: Bearer $TOKEN" -i
```

**Doporučení:**

1. Zavést **ownership check** u každého objektového endpointu: načíst záznam s `r.Id == id && r.UserId == User.GetUserId()`, jinak `404` (ne `403`, aby nešlo enumerovat).
2. Zvážit **EF global query filter** (`HasQueryFilter(r => r.UserId == currentUserId)`) nebo repository metodu, která vždy filtruje podle uživatele.
3. `Recording.UserId` udělat **non-nullable** (nebo mít systémového vlastníka) a přidat index.
4. Předměty buď per-user (`Subject.UserId`), nebo explicitně dokumentovat, že jsou globální, a omezit `PATCH/DELETE` na admina.
5. Vracet `404` místo `500` u neexistujících/nevlastněných objektů.

---

### C-02 — Anonymní a neautentizovaný transcription callback (forgery, arbitrary file write, DoS)

**Severity:** 🔴 Critical · **CWE-306 / CWE-345 / CWE-73**
**Lokace:** `api/Controllers/RecordingController.cs:257–343` (zejména `:293`, `:316–320`)

**Popis:**
`TranscriptionCallback` má `[AllowAnonymous]` a **žádné ověření volajícího**:

- žádný shared secret / HMAC podpis,
- žádná validace `job_id` proti dříve založenému jobu,
- žádná kontrola, že `recording` existuje nebo patří někomu,
- `status` lze podstrčit z formu a vynutit „completed“/„failed“,
- soubory se zapisují **i když `recording == null`** (`:316–320`),
- limit 50 MB na request, žádný rate limit.

**Dopad:**

- **Podvržení přepisu** komukoli: útočník nahraje vlastní JSON a přepíše `{id}.txt`/`{id}.json` pro libovolné `id`.
- **Stored content injection**: podvržený text se pak zobrazí legitimnímu uživateli (a může obsahovat HTML/JS — viz M-13).
- **Disk exhaustion**: opakované callbacky pro libovolná `id` vytvářejí/přepisují soubory; bez rate limitu lze zaplnit disk.
- **Manipulace stavu** přepisu (označit cizí přepis jako failed/completed).

**Důkaz (konceptuální):**

```bash
cat > fake.json <<'EOF'
{"status":"completed","language":"cs","audio_seconds":1,"text":"PODVRŽENÝ PŘEPIS"}
EOF

curl -s -X POST https://HOST/recordings/1/transcription-callback \
  -F 'file=@fake.json;type=application/json' \
  -F 'status=completed' -F 'job_id=whatever'
```

**Doporučení:**

1. Callback **autentizovat**: HMAC podpis těla + `job_id` + timestamp, nebo sdílený secret v hlavičce; ideálně mTLS v rámci privátní sítě.
2. Ověřit, že `job_id` odpovídá dříve uloženému jobu a že `recording` existuje.
3. Zapsat soubory **jen** pokud `recording != null` a job je ve stavu „queued“.
4. Přidat rate limit, max velikost a validaci schématu/velikosti `payload.Text`.
5. Zvážit **polling** místo callbacku (Whisper result si API vyzvedne), čímž anonymous endpoint úplně zmizí.

---

### C-03 — Otevřená registrace bez verifikace + okamžité vydání tokenu

**Severity:** 🔴 Critical (v kombinaci s C-01) · **CWE-620 / CWE-287**
**Lokace:** `api/Controllers/AuthController.cs:11–15`; `api/Services/AuthService.cs:11–32`; `api/Program.cs:40–47`

**Popis:**
`POST /auth/register` je `[AllowAnonymous]`, nevyžaduje e-mailovou verifikaci, invite ani doménové omezení. Po registraci hned vrací **platný JWT**. `RequireConfirmedEmail` není nastaveno.

**Dopad:**
Kdokoli na internetu získá „authenticated“ účet, a tím obejde veškerou ochranu, která stojí jen na `[Authorize]`. Spolu s C-01 to dělá z celého API veřejný zdroj studentských dat.

**Doporučení:**

1. Registraci omezit na **školní doménu** (`@skola.cz`) nebo invite kódy, případně napojit školní SSO.
2. Zapnout `SignIn.RequireConfirmedEmail = true` a dodat e-mailovou verifikaci.
3. Nově registrovaným **nevydávat token** před verifikací.
4. Zvážit ruční schvalování účtů (admin) pro citlivou aplikaci.

---

### C-04 — Neautentizovaný LLM endpoint `/summary`

**Severity:** 🔴 Critical (cost/DoS) · **CWE-306 / CWE-770**
**Lokace:** `api/Controllers/SummaryController.cs:8–12`, `:19`, `:22`, `:51`

**Popis:**
`SummaryController` nemá `[Authorize]` a v aplikaci **není žádná globální fallback policy**, takže `POST /summary` je veřejný. Zároveň:

- nemá explicitní `RequestSizeLimit` (platí default Kestrel ~30 MB),
- načítá celý soubor do paměti (`ReadToEndAsync`),
- volá placené Anthropic API s `MaxTokens = 4096`,
- vstup je libovolný text → **prompt injection**.

**Dopad:**

- Kdokoli může přes API spalovat Anthropic kredity (finanční DoS).
- Velké soubory → memory/CPU DoS.
- Prompt injection může změnit výstup, obejít redakci jmen a vložit HTML/JS do odpovědi.

**Doporučení:**

1. Přidat `[Authorize]` a ověřit, že uživatel má právo na daný přepis.
2. Nastavit `RequestSizeLimit`, limit délek a `MaxTokens`.
3. Přidat rate limit per user a celkový budget.
4. Ošetřit prompt injection: jasně oddělit instrukce a data, omezit výstupní formát, sanitizovat HTML.

---

## 4. High findings

### H-01 — Žádný rate limit ani lockout u přihlášení/registrace

**Severity:** 🟠 High · **CWE-307 / CWE-799**
**Lokace:** `api/Services/AuthService.cs:36–37`; `api/Program.cs` (chybí `AddRateLimiter`)

`LoginAsync` používá `userManager.CheckPasswordAsync`, což **obchází lockout** (`AccessFailedAsync` se nikdy nezavolá). Bez rate limitu, CAPTCHA a lockoutu je možné neomezené hádání hesel / credential stuffing. Registrace je také neomezená.

**Doporučení:** `AddRateLimiter` (per IP + per účet), `SignInManager` nebo ruční `AccessFailedAsync`/`IsLockedOutAsync`, CAPTCHA, alerting na 401 spike.

---

### H-02 — Velmi slabá password policy

**Severity:** 🟠 High · **CWE-521**
**Lokace:** `api/Program.cs:42–46`

Všechny složitostní požadavky jsou vypnuté (`RequireNonAlphanumeric/Uppercase/Lowercase/Digit = false`). Zůstává jen defaultní minimální délka 6. To je pro účet s přístupem ke studentským datům nedostatečné.

**Doporučení:** min. 12 znaků, kontrola proti breached-password listům (např. `IPasswordValidator` + HaveIBeenPwned), zákaz e-mailu jako hesla.

---

### H-03 — Committed dev JWT secret + fallback v compose

**Severity:** 🟠 High · **CWE-798 / CWE-547**
**Lokace:** `api/appsettings.Development.json`; `docker-compose.yml:26`; `.env.example`

`JWT_SECRET` je committed v `appsettings.Development.json` a stejná hodnota je fallback v dev compose. Pokud je dev prostředí dostupné z internetu, nebo pokud se secret omylem použije v produkci, útočník si **vyrobí libovolný token** (včetně `role=Admin`). `.prod` secret vyžaduje (`:?`), což je dobře, ale rotace a správa secretů chybí.

**Doporučení:** odstranit secret z repa, používat user-secrets / vault, vynutit unikátní produkční secret, zavést rotaci a `kid`, nikdy nepoužívat dev secret v produkci.

---

### H-04 — Produkční DB má fallback na `postgres/postgres`

**Severity:** 🟠 High · **CWE-1392 / CWE-1188**
**Lokace:** `.prod:14`, `.prod:53`; `api/Program.cs:23`

```yaml
POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-postgres}
```

Pokud se v produkci zapomene nastavit `POSTGRES_PASSWORD`, běží DB s defaultním heslem. Navíc API používá **superuser `postgres`**, ne least-privilege účet.

**Doporučení:** `POSTGRES_PASSWORD:?` (povinné) i pro DB, silné heslo, dedikovaný DB uživatel s minimálními právy, žádné `ports` pro DB v produkci.

---

### H-05 — Chybí vynucení HTTPS/HSTS, produkce publikuje API po HTTP

**Severity:** 🟠 High · **CWE-319**
**Lokace:** `api/Program.cs` (chybí `UseHttpsRedirection`/`UseHsts`); `.prod:7–8`

Produkční compose mapuje `5125:8080` přímo, bez TLS. Pokud není před API reverse proxy s TLS, tečou **JWT a nahrávky v plaintextu**. Aplikace sama HTTPS nevynucuje ani nepřesměrovává.

**Doporučení:** TLS terminace v proxy + `UseForwardedHeaders` s důvěryhodnými proxy, `UseHttpsRedirection`, HSTS, neexponovat API port přímo do internetu.

---

### H-06 — Path traversal / čtení libovolného `.txt` v transcript endpointech

**Severity:** 🟠 High · **CWE-22**
**Lokace:** `api/Controllers/RecordingController.cs:350–375`

Na rozdíl od ostatních endpointů berou `GetTranscript` a `DownloadTranscriptFile` **`string id`** a dělají:

```csharp
var textFilePath = Path.Combine(_recordingsDirectory, $"{id}.txt");
```

`Path.Combine` s absolutní druhou částí vrací ji (`Path.Combine("/var/recordings", "/etc/passwd.txt")` → `/etc/passwd.txt`), a `..` segmenty nejsou validované. Podle URL dekódování/normalizace to může umožnit čtení souborů mimo `/var/recordings` (omezeno suffixem `.txt`). I bez traversal je to IDOR (C-01).

**Doporučení:** změnit na `int id`, ověřit vlastnictví, použít `Path.GetFullPath` a kontrolu, že výsledek začíná `_recordingsDirectory + Path.DirectorySeparatorChar`.

---

### H-07 — Nevalidovaný upload souborů (typ, obsah, rozsah)

**Severity:** 🟠 High · **CWE-434 / CWE-20**
**Lokace:** `api/Controllers/RecordingController.cs:57–110` (zejména `:70–74`)

Upload:

- neověřuje MIME/content-type ani magic bytes,
- bere **libovolnou příponu** z `file.FileName` přes `Path.GetExtension`,
- neověřuje délku/trvání audia,
- nemá per-user kvótu ani rate limit (jen 100 MB na request).

Soubor pak zpracovává Whisper (ffmpeg/native decodery). To je klasický vektor pro **parser RCE** nebo resource exhaustion, zvlášť když whisper běží jako root a má mountované modely.

**Doporučení:** whitelist přípon/MIME + magic bytes, přejmenovat na serverem generované jméno bez uživatelské přípony, limity trvání/velikosti, kvóty, sandbox whisperu (non-root, read-only FS, seccomp), antivirová/obsahová kontrola.

---

### H-08 — Forwarded headers důvěřují komukoli

**Severity:** 🟠 High · **CWE-290 / CWE-348**
**Lokace:** `api/Program.cs:26–32`

```csharp
options.KnownNetworks.Clear();
options.KnownProxies.Clear();
```

Tím se `X-Forwarded-For`/`X-Forwarded-Proto` přijímají od **libovolného klienta**. Kdokoli může spoofovat IP i scheme. To podkopává logování, případné IP rate limity a bezpečnostní rozhodnutí (`Request.IsHttps`).

**Doporučení:** nastavit konkrétní `KnownProxies`/`KnownNetworks` (IP Docker sítě / proxy), `ForwardLimit`, a nepoužívat forwarded hodnoty pro bezpečnostní rozhodnutí bez důvěryhodného proxy.

---

### H-09 — Chybí kvóty a rate limity → disk/CPU DoS

**Severity:** 🟠 High · **CWE-770**
**Lokace:** `RecordingController.cs:57–59`, `:259–261`; `Program.cs` (chybí rate limiter)

100 MB upload, 50 MB callback, žádný limit počtu nahrávek na uživatele, žádný rate limit. S otevřenou registrací (C-03) lze zaplnit disk nebo zahltit Whisper/Anthropic.

**Doporučení:** per-user kvóta, rate limiting, sledování volného místa, asynchronní fronta s limity, alerting.

---

### H-10 — Mazání nahrávky nemaže soubory (GDPR erasure failure)

**Severity:** 🟠 High · **CWE-459 / CWE-212**
**Lokace:** `api/Controllers/RecordingController.cs:151–167` (zejména `:161`)

`System.IO.File.Delete(recording.FilePath)` používá **relativní** `FilePath` (např. `abc.mp3`) vůči CWD (`/app`), ne vůči `_recordingsDirectory`. Audio se tedy pravděpodobně **nesmaže**. Navíc se nemaže `{id}.txt` ani `{id}.json`.

**Dopad:** „smazaná“ nahrávka a přepis zůstávají na disku → nesplnění práva na výmaz, únik dat při incidentu.

**Doporučení:** mazat přes `Path.Combine(_recordingsDirectory, ...)` s validací, mazat i přepisy/JSON, případně soft-delete + retenční job.

---

## 5. Medium findings

| ID | Nález | Lokace | Popis / dopad |
|---|---|---|---|
| M-01 | Enumerace uživatelů při registraci | `AuthService.cs:25` | Filtruje se jen `DuplicateUserName`, ale `DuplicateEmail` se vrací klientovi → potvrzení existence e-mailu. Filtrovat i `DuplicateEmail` a vracet generickou chybu. |
| M-02 | Únik filesystem paths | `RecordingController.cs:326–329`, `:360`; `RecordingDTO` | Odpovědi vrací `filePath`, `transcriptPath`, `resultPath`, `FilePath`, `NotePath`. Nevracet interní cesty. |
| M-03 | Únik interních chyb Whisperu | `RecordingController.cs:242–249`; `WhisperClient.cs` | `ex.Message` obsahuje raw odpověď/URL interní služby a vrací se klientovi. Logovat interně, klientovi generická chyba. |
| M-04 | Žádná paginace/limity | `RecordingService.cs:9–12` | `GET /recordings` načte vše; při růstu dat memory/DB DoS a snadná hromadná exfiltrace. Přidat `Skip/Take`, `AsNoTracking`, filtr podle uživatele. |
| M-05 | Chybějící validace vstupů | `RecordingController.cs:115–149`; `SubjectController.cs:21–27`; `RecordingDTOs.cs` | `PatchTitle` přijme `null`/libovolnou délku; `PatchSubject` neověří existenci; `Create(string name)` bere název z query; `model`/`language` jdou libovolně do Whisperu. Přidat `[Required]`, `[MaxLength]`, existenci FK, whitelist modelů. |
| M-06 | Globální předměty bez omezení | `SubjectController.cs:10–46`; `SubjectService.cs` | Kdokoli může přejmenovat/smazat předmět ostatních; `Delete` s vazbou `Restrict` skončí 500. Per-user nebo admin-only. |
| M-07 | Nekonzistentní error handling | `SubjectService.cs:22`; `RecordingController.cs` | `throw new Exception(...)` → 500 místo 404; unhandled exceptions odhalují chování. Zavést `NotFoundException` a jednotný `ProblemDetails`. |
| M-08 | Chybí security headers / CORS politika | `Program.cs` | Žádné `X-Content-Type-Options`, `Referrer-Policy`, `Cache-Control`, HSTS. CORS není nastaveno (pro mobil OK), ale při web buildu neotesat divoké `*`. |
| M-09 | Kontejnery bez hardeningu | `Dockerfile.dev`, `docker-compose.yml` | Dev API běží jako root s bind-mountem `./api:/src` + `dotnet watch`; postgres/whisper exportované na host. Přidat `USER`, `cap_drop`, `no-new-privileges`, `read_only`, resource limits; v dev neexponovat DB/Whisper. |
| M-10 | Whisper bez autentizace + neauditovaný submodul | `docker-compose.yml:40–52`; `.gitmodules` | Whisper nemá auth, je dosažitelný v síti (dev i host port 8000) a pochází z externího GitHub repa bez pinned commitu. Podepsat/pinovat a izolovat síť. |
| M-11 | Slabá ochrana dat v mobilu | `app/app.json:38–39`, `:58`, `:74–77` | `useSQLCipher: false` na Androidu, `enableFileSharing: true`, široká storage oprávnění. Lokální přepisy/poznámky jsou čitelné. Zapnout SQLCipher i na Androidu s klíčem v SecureStore, vypnout file sharing, `allowBackup=false`, minimální oprávnění. |
| M-12 | Chybí secure storage / cert pinning (budoucí auth) | `app/package.json` | Není `expo-secure-store`; až se přidá auth, hrozí uložení JWT do AsyncStorage. Použít SecureStore/Keychain a zvážit cert pinning. |
| M-13 | Stored XSS při renderu LLM/transcript HTML | `SummaryController.cs` (prompt „Add HTML background coloring“); `RecordingController` callback | LLM i callback vracejí HTML/text od útočníka. Pokud je klient vykreslí přes WebView/`dangerouslySetInnerHTML`, dojde k XSS. Sanitizovat serverově (allowlist tagů) nebo renderovat jako plain text. |
| M-14 | Prompt injection v `/summary` | `SummaryController.cs:31–50` | Přepis je vložen jako user content; útočník může přepsat instrukce, obejít redakci jmen, vložit HTML. Oddělit data/instrukce, validovat výstup, nepovažovat redakci za bezpečnostní kontrolu. |
| M-15 | JWT bez revokace a s dlouhou platností | `AuthService.cs:52–77` | 60 min token, žádný refresh/revoke; změna hesla nezruší existující tokeny (`SecurityStamp` se nevaliduje). Přidat krátké access tokeny + refresh rotation, validovat security stamp. |
| M-16 | Zranitelné závislosti | `api/api.csproj`; `app/package-lock.json` | Viz sekce 7. `Microsoft.Bcl.Cryptography 10.0.2` (High, CVE-2026-128145), `Microsoft.AspNetCore.Identity.EntityFrameworkCore 10.0.12` (Moderate, CVE-2026-136581); npm 5 nálezů (build tooling). |

---

## 6. Low findings

| ID | Nález | Lokace | Poznámka |
|---|---|---|---|
| L-01 | Scalar/OpenAPI v Development | `Program.cs:123–127` | OK pro dev, ale dev compose je snadno omylem vystavený; dokumentace odhaluje celé API. |
| L-02 | Zbytkový `weatherforecast` v `api.http` | `api/api.http` | Kosmetika, ukazuje nedokončený template. |
| L-03 | Mrtvý seed uživatele | `Program.cs:118–120` | `db.Users.Add(new(){Id=1})` se nikdy neuloží (`SaveChanges` chybí); pokud by se uložil, vznikne uživatel bez hesla. Odstranit. |
| L-04 | Příliš benevolentní práva souborů | `RecordingController.cs:74` | Audio se ukládá s default umask (často 0644), adresář 0755 → čitelné pro ostatní lokální uživatele. `File.SetUnixFileMode` 0600/0700. |
| L-05 | `Path.GetExtension` bez sanitizace | `RecordingController.cs:69–71` | Přípona může obsahovat separátory; GUID prefix většinu traversal blokuje, ale whitelist je správné řešení. |
| L-06 | Chybí `[EmailAddress]` a max lengths na DTO | `Models/AuthDTOs.cs`, `RecordingDTOs.cs`, `SubjectDTOs.cs` | Spoléhá se na Identity/DB; přidat anotace a `ModelState`. |
| L-07 | Nekontrolované `int.Parse` konfigurace | `Program.cs:20`; `AuthService.cs:54` | `JWT_EXPIRES_MINUTES` může být obrovské/záporné; validovat rozsah. |
| L-08 | Zbytečný `Guid` a vytváření adresářů v ctoru | `RecordingController.cs:30`, `:49–54` | Code smell, ztěžuje testování. |
| L-09 | `dotenv` v klientovi + mrtvý `TranscriptionService` | `app/src/services/TranscriptionService.ts` | `dotenv.parse('.env')` v RN nefunguje a zbytečně tahá dotenv do bundlu; odstranit. |
| L-10 | Generický deep-link scheme `app` | `app/app.json:8` | Při budoucích citlivých deep linkech hrozí hijack; použít unikátní scheme. |
| L-11 | Chybějící volume pro recordings v `.prod` | `.prod` | Data se ztratí při redeployi; navíc hardcoded callback `lectora-api:8080` neodpovídá service DNS `api` v `.prod` → přepis nebude fungovat. |
| L-12 | Chybí healthcheck API/Whisper | `docker-compose.yml`, `.prod` | `/health` existuje, ale compose ho nepoužívá. Přidat `healthcheck` a `depends_on: condition: service_healthy`. |
| L-13 | Nepinované image digesty | `docker-compose.yml`, `Dockerfile` | `postgres:17`, `dotnet/sdk:10.0` bez digestu → supply chain. Pinovat digesty. |
| L-14 | `.gitignore` explicitně povoluje konkrétní mp3 | `.gitignore` | `!data/01a211f9-...mp3` – pokud soubor existuje, může jít o reálnou nahrávku v gitu. Odstranit výjimku. |
| L-15 | Prázdné CI | `.github/workflows/ci.yml` (0 B) | Žádný build/test/SAST/dependency/secret scan. Doplnit pipeline. |

---

## 7. Zranitelné závislosti

### .NET (`dotnet list package --vulnerable --include-transitive`)

| Balíček | Verze | Severity | Advisory | Poznámka |
|---|---|---|---|---|
| `Microsoft.Bcl.Cryptography` (transitive) | 10.0.2 | 🟠 High (7.5) | [CVE-2026-128145 / GHSA-jhxf-6qff-p2jg](https://github.com/advisories/GHSA-jhxf-6qff-p2jg) | Crafted JSON/CBOR → excessive CPU (DoS). Fix: 10.0.16. |
| `Microsoft.AspNetCore.Identity.EntityFrameworkCore` | 10.0.12 | 🟡 Moderate (6.5) | [CVE-2026-136581 / GHSA-47j5-f64q-w7xc](https://github.com/advisories/GHSA-47j5-f64q-w7xc) | Passkey attestation/assertion DoS. App passkeys nepoužívá, ale update na 10.0.16. |

**Doporučení:** sjednotit ASP.NET/Identity balíčky na `10.0.16+`, přegenerovat lockfile a spustit `dotnet list package --vulnerable` v CI.

### npm (`npm audit`, bez `node_modules`, z lockfile)

| Balíček | Severity | Poznámka |
|---|---|---|
| `expo` / `@expo/fingerprint` / `minimatch` | Moderate | Tranzitivní; „fix“ nabízí downgrade na Expo 52, což je pro SDK 58 nevhodné. Sledovat upstream. |
| `terser` | Moderate | Build tooling. |
| `node-forge` | Low | Tranzitivní. |

Celkem: **0 critical, 0 high, 4 moderate, 1 low**. Většina je build-time, dopad na runtime nízký, ale je dobré držet Expo SDK aktuální.

---

## 8. Soukromí, GDPR a compliance

Toto je samostatná kategorie rizika, i když není „klasický“ security bug:

- **Hlasové nahrávky a přepisy studentů** jsou osobní údaje; přepisy často obsahují jména a kontext výuky.
- **Otevřená registrace + IDOR** znamená, že data jsou dostupná komukoli na internetu.
- **Žádná retence ani spolehlivý výmaz** (H-10) → riziko porušení práva na výmaz.
- **Data at rest nejsou šifrovaná** (server ani mobil) a nejsou popsány zálohy.
- **Přepisy se posílají do Anthropic API** (`/summary`) — je potřeba DPA, právní základ a vyřešit přeshraniční přenos; prompt-based redakce jmen není spolehlivá.
- **`enableFileSharing`** na iOS vystavuje nahrávky Files/iTunes.
- **`.gitignore` výjimka pro konkrétní mp3** může vést k omylnému commitu reálné nahrávky.

**Doporučení:** DPIA, informační povinnost, souhlas/oprávněný zájem, retenční politika, šifrování at rest, DPA s Anthropic, zákaz nahrávání do gitu, minimalizace přístupu.

---

## 9. Prioritizovaný plán oprav

### P0 — ihned, před jakýmikoli reálnými daty

1. **Ownership checks** na všech recording/transcript/subject endpointech (C-01).
2. **Zabezpečit nebo odstranit** transcription callback (C-02).
3. **`FallbackPolicy = RequireAuthenticatedUser`** + explicitní `[AllowAnonymous]` jen pro `/auth/*` a `/health`; `/summary` pod auth (C-04).
4. **Omezit registraci** (doména/invite/verifikace) (C-03).
5. **Opravit mazání** souborů a přepisů (H-10).

### P1 — do několika dnů

6. Rate limiting + lockout + silná password policy (H-01, H-02).
7. HTTPS/HSTS, forwarded headers s důvěryhodnými proxy, secret management a rotace, povinné DB heslo (H-03, H-04, H-05, H-08).
8. Validace uploadů + sandbox Whisperu + kvóty (H-07, H-09).
9. Path traversal fix (H-06).
10. Update zranitelných .NET balíčků (M-16).

### P2 — hardening

11. Security headers, CORS politika, audit logging, monitoring (M-08, M-15).
12. Mobilní hardening: SecureStore, SQLCipher, file sharing/backup off, minimální oprávnění, cert pinning (M-11, M-12).
13. Container hardening, pinning image digestů, neauditovaný submodul (M-09, M-10, L-13).
14. Sanitizace LLM/transcript HTML (M-13, M-14).
15. CI: build, testy, `dotnet list package --vulnerable`, `npm audit`, secret scanning, SAST (L-15).
16. GDPR/DPIA a retenční politika (sekce 8).

---

## 10. Rychlý verifikační checklist po opravách

- [ ] Uživatel A nedokáže `GET/PATCH/DELETE` nic z uživatele B (testovat 404).
- [ ] `POST /recordings/{id}/transcription-callback` bez platného podpisu vrací 401/403.
- [ ] `POST /summary` bez tokenu vrací 401.
- [ ] `POST /auth/register` s existujícím e-mailem nevrací info o existenci.
- [ ] `POST /auth/login` po N neúspěších lockout/rate limit.
- [ ] Upload `.exe`/`.html`/fake MIME je odmítnut.
- [ ] `GET /recordings/..%2f..%2fetc%2fpasswd/transcript` nevrací soubor mimo root.
- [ ] `DELETE /recordings/{id}` skutečně odstraní audio, `.txt`, `.json`.
- [ ] `dotnet list package --vulnerable` je čistý.
- [ ] `npm audit` bez high/critical.
- [ ] HTTP request je přesměrován na HTTPS, HSTS hlavička přítomna.

---

## 11. Omezení auditu

- `whisper/` je prázdný submodul → **whisper/ffmpeg nebyl auditován**; doporučuji samostatný review a pinovaný commit.
- Nebyl proveden dynamický test ani penetrační test; některé nálezy (path traversal, XSS) jsou podmíněné konfigurací URL dekódování a budoucím renderem.
- Nebyla auditována produkční infrastruktura (reverse proxy, TLS, firewall, zálohy).
- Nebyla provedena kontrola git historie na uniklé secrety (`gitleaks`/`trufflehog` doporučuji spustit).
- Mobilní auth zatím neexistuje, takže nelze ověřit ukládání tokenu.
