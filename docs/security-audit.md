# Security Audit Report — CPR_4B_DoD_Lectra (Lectora)

| | |
|---|---|
| **Datum** | 2026-12-16 (aktualizace č. 1) |
| **Předchozí verze** | 2026-12-16, `dev` @ `1d5bfd0` |
| **Base commit** | `dev` @ `7833d9a` (merge do `feat/security-audit` = `7b83115`) |
| **Rozsah** | `api/` (.NET 10), `app/` (Expo/React Native SDK 58), `docker-compose.yml`, `docker-compose.server.yml`, `.prod`, `.env.example`, `scripts/`, `.github/`, závislosti |
| **Metoda** | Statická analýza kódu, konfigurace a lockfile; `dotnet list package --vulnerable --include-transitive`; `dotnet build`; `npm audit --package-lock-only`; kontrola git historie a `.gitignore` |
| **Typ** | Static security review, **ne** penetrační test |
| **Nebylo možné auditovat** | `whisper/` submodul není checkoutnutý; chybí běžící infrastruktura/reverse proxy; bez dynamického testování |

---

## 0. Co se změnilo od minulého auditu

Od předchozí verze se `dev` posunul o několik commitů — přibyl **ProcessingController** (transcription callback), **Gemini pipeline** (notes → script → TTS), **kompletní auth layer v mobilu** a **přepracovaný ownership model**. To mění priority: část kritických nálezů je vyřešená, ale objevily se nové, včetně **committed live API klíče**.

### Stav předchozích nálezů

| ID | Nález | Stav |
|---|---|---|
| C-01 | IDOR u nahrávek / přepisů / předmětů | 🟡 **Částečně** — předměty, `processing/*` a `summary-gemini/*` mají ownership; `GET /recordings`, `PATCH /recordings/{id}/{title,subject}`, `DELETE /recordings/{id}` **stále ne** |
| C-02 | Anonymní transcription callback | 🟠 **Otevřeno** (beze změny, navíc nové chyby) |
| C-03 | Otevřená registrace | 🟠 **Otevřeno** |
| C-04 | Anonymní LLM endpoint `/summary` | ✅ **Vyřešeno** — starý `SummaryController` smazán, `SummaryControllerGemini` má `[Authorize]` + ownership |
| H-01 | Rate limit / lockout při loginu | 🟠 **Otevřeno** |
| H-02 | Slabá password policy | 🟠 **Otevřeno** |
| H-03 | Committed dev JWT secret | 🟠 **Otevřeno** |
| H-04 | Produkční DB fallback `postgres/postgres` | 🟠 **Otevřeno** |
| H-05 | Chybí HTTPS/HSTS | 🟠 **Otevřeno** |
| H-06 | Path traversal v transcript endpointech | ✅ **Vyřešeno** — `int id` + serverem generované cesty (`PathUtil`) |
| H-07 | Nevalidovaný upload | 🟠 **Otevřeno** |
| H-08 | Forwarded headers důvěřují komukoli | 🟠 **Otevřeno** |
| H-09 | Chybí kvóty a rate limity | 🟠 **Otevřeno** |
| H-10 | Mazání nemaže soubory | 🟠 **Otevřeno, zhoršeno** — `File.Delete` na adresář vždy vyhodí výjimku |
| M-01 | Enumerace uživatelů při registraci | 🟠 **Otevřeno** |
| M-02 | Únik filesystem paths | 🟡 **Částečně** — `RecordingDTO` už cesty nevrací; `/processing/{id}/transcript` vrací `filePath` |
| M-03 | Únik interních chyb Whisperu | ✅ **Vyřešeno** — `WhisperException` se spolkne, klient dostane generické `Problem(...)` |
| M-04 | Žádná paginace | 🟠 **Otevřeno** |
| M-05 | Chybějící validace vstupů | 🟠 **Otevřeno** (+ libovolný `model`) |
| M-06 | Globální předměty | ✅ **Vyřešeno** — `Subject.UserId`, unikátní index `(UserId, Name)` |
| M-07 | Nekonzistentní error handling | 🟡 **Částečně** — `NotFoundException`/`ProblemDetails` existují, ale callback padá na NRE a mazání předmětu na 500 |
| M-08 | CORS / security headers | 🟠 **Otevřeno** — CORS je teď explicitně `AllowAnyOrigin/Header/Method` |
| M-09 | Kontejnery bez hardeningu | 🟡 **Částečně** — produkční `Dockerfile` má `USER app`; dev běží jako root |
| M-10 | Whisper bez auth | 🟠 **Otevřeno** — submodul je nově pinnutý na commit `769329e`, ale zůstává neauditovaný |
| M-11 | Slabá ochrana dat v mobilu | 🟡 **Částečně** — `allowBackup=false`; SQLCipher je na Androidu stále vypnutý, file sharing zapnutý |
| M-12 | Secure storage / cert pinning | 🟠 **Otevřeno a nově relevantní** — auth je implementován, JWT se ukládá do plaintext SQLite |
| M-13 | Stored XSS v renderu LLM/HTML | ✅ **Vyřešeno / N/A** — v aplikaci není `WebView` ani `dangerouslySetInnerHTML`, vše se renderuje jako `<Text>` |
| M-14 | Prompt injection v LLM | 🟠 **Otevřeno** |
| M-15 | JWT bez revokace | 🟠 **Otevřeno** |
| M-16 | Zranitelné závislosti | 🟠 **Otevřeno** (viz sekce 7) |
| L-01 | Scalar/OpenAPI v Development | 🟠 **Otevřeno** (ale viz **H-11**) |
| L-02 | `weatherforecast` v `api.http` | 🟠 **Otevřeno** |
| L-03 | Mrtvý seed uživatele | 🟠 **Otevřeno** |
| L-04 | Příliš benevolentní práva souborů | 🟠 **Otevřeno** |
| L-05 | Chybějící whitelist přípon | 🟠 **Otevřeno** (traversal ověřen jako nemožný — `Path.GetExtension` separátory nevrací) |
| L-06 | Chybí anotace na DTO | 🟠 **Otevřeno** |
| L-07 | Nekontrolované `int.Parse` | 🟠 **Otevřeno** |
| L-08 | Code smell v controlleru | ✅ **Vyřešeno** — `PathUtil` je statický, adresáře se v ctoru nevytvářejí (zůstal jen `Console.Write`) |
| L-09 | `dotenv` / mrtvé client services | 🟡 **Částečně** — `TranscriptionService` smazán, ale `dotenv` zůstává a `useSummaryService`/`useGeneratedText` volají neexistující `/summary` |
| L-10 | Generický deep-link scheme | 🟠 **Otevřeno** |
| L-11 | Chybí volume v `.prod` + callback host | 🟠 **Otevřeno** |
| L-12 | Chybí healthcheck API/Whisper | 🟡 **Částečně** |
| L-13 | Nepinované image digesty | 🟠 **Otevřeno** |
| L-14 | `.gitignore` výjimka pro mp3 | 🟠 **Otevřeno** (soubor v gitu není, výjimka ale zůstává) |
| L-15 | Prázdné CI | 🟠 **Otevřeno** (`ci.yml` má 0 B) |

### Nové nálezy

| ID | Severity | Nález |
|---|---|---|
| **C-05** | 🔴 Critical | Live Google Gemini API klíč committed v `.env.example` |
| **H-11** | 🟠 High | `docker-compose.server.yml` nasazuje **Development** konfiguraci (Scalar, dev JWT fallback, default DB heslo) na veřejnou proxy síť |
| **H-12** | 🟠 High | Gemini pipeline: neomezená rekurze + neawaitované fire-and-forget úlohy |
| **H-13** | 🟠 High | Mobilní JWT uložen v plaintext SQLite + token uniká do konzolových logů |
| **N-01** | 🟡 Medium | `API_CALLBACK_BASE_URL` je mrtvá konfigurace, callback host je hardcoded |
| **N-02** | 🟡 Medium | `Recording.UserId` je nullable + `OnDelete(SetNull)` → osiřelé nahrávky vidí všichni |
| **N-03** | 🟡 Medium | Neomezené placené LLM endpointy (notes/script/audio/model-list) bez kvóty |
| **N-04** | 🔵 Low | Mrtvá závislost `Anthropic` + povinný `ANTHROPIC_API_KEY`, který se nepoužívá |
| **N-05** | 🔵 Low | Název předmětu v query stringu (PII v logech), bez délkového limitu |
| **N-06** | 🔵 Low | Nevyužité `language`/`model` query parametry u `transcribe` |
| **N-07** | 🔵 Low | `console.log` v mobilu (base URL, axios instance, request config) |
| **N-08** | 🔵 Low | `jobId.ToString()` nad `string?`, mrtvé `ex`, synchronní EF volání v async akcích |
| **N-09** | 🔵 Low | Expirované session rows s tokeny zůstávají v mobilní DB |

### Přehled otevřených nálezů

| Severity | Otevřeno | Vyřešeno |
|---|---:|---:|
| 🔴 Critical | 4 | 1 (C-04) |
| 🟠 High | 12 | 1 (H-06) |
| 🟡 Medium | 16 | 3 (M-03, M-06, M-13) |
| 🔵 Low | 20 | 1 (L-08) |
| **Celkem** | **52** | **6** |

---

## 1. Executive summary

Architektura se znatelně zlepšila: **předměty jsou per-user**, transcript/notes/script/audio endpointy **ověřují vlastnictví**, přepisy už nejdou číst přes path traversal a `/summary` je pod autentizací. To je posun od „kdokoli čte vše“ k „autentizovaný uživatel čte skoro vše“.

Zůstávají ale **tři systemicé problémy**:

1. **Neúplný ownership model** — `GET /recordings` vrací nahrávky všech uživatelů a `PATCH`/`DELETE /recordings/{id}` pracují s libovolným ID (C-01). Kdokoli s účtem tedy stále vidí, přejmenuje a smaže cizí data.
2. **Neautentizovaný callback z Whisperu** (C-02), který umí přepsat přepis libovolné nahrávky a v `failed` větvi spustit **nekonečný retry loop**.
3. **Otevřená registrace bez verifikace** (C-03), díky které si útočník vyrobí „platný“ účet během sekundy.

K tomu nově přistupuje **C-05: reálný Google Gemini klíč v `.env.example`**, který `scripts/init.sh` zkopíruje do `.env` každé nové instalace. Pokud je repo veřejné, je klíč kompromitovaný a je potřeba ho **okamžitě rotovat**, ne jen smazat z HEAD.

---

## 2. Architektura a attack surface (aktuální)

- **API**: ASP.NET Core (`net10.0`), JWT Bearer (`MapInboundClaims=false`), Identity (`IdentityUserContext<User, int>`), EF Core + PostgreSQL, Scalar/OpenAPI pouze v Development.
- **Endpointy**:
  - veřejné: `POST /auth/register`, `POST /auth/login`, `GET /health`, `POST /processing/{id}/transcription-callback`
  - `[Authorize]`: `GET /auth/me`, `recordings/*`, `processing/{id}/transcribe`, `processing/{id}/transcript[/file]`, `subjects/*`, `summary-gemini/*`
- **Processing**: URL upload → uložení do `/var/recordings/{guid}/audio{ext}` → `POST {WHISPER_URL}/transcribe` s callback URL → Whisper zavolá `processing/{id}/transcription-callback` → uložení `transcript.json` + `transcript.txt` → Gemini notes → script → TTS (`podcast.wav`).
- **Klient**: Expo Router, auth přes `AuthContext` + axios interceptor, JWT v lokální SQLite (`sessions`), data v SQLite.
- **Dev compose** publikuje API `5125`, Whisper `8000`, PostgreSQL `5432`; `docker-compose.server.yml` připojuje API do externí sítě `proxy-public`.

---

## 3. Critical findings

### C-01 — Neúplná objektová autorizace (IDOR/BOLA) u nahrávek

**Severity:** 🔴 Critical (zúženo z původního rozsahu) · **CWE-639 / CWE-284**
**Stav:** 🟡 Částečně vyřešeno
**Lokace:** `api/Controllers/RecordingController.cs:92–94`, `:96–112`, `:114–132`, `:134–147`; `api/Services/RecordingService.cs:22–35`

**Vyřešeno:** `GetRecordingState`, `Upload`, `ProcessingController` (`transcribe`, `transcript`, `transcript/file`) i celý `SummaryControllerGemini` ověřují `UserId`; `SubjectService` je kompletně per-user.

**Stále otevřeno:**

```csharp
// RecordingController.cs:92 — vrací nahrávky VŠECH uživatelů
public async Task<IEnumerable<RecordingDTO>> GetAll(CancellationToken ct) =>
    (await _recordingService.GetRecordingsAsync(ct)).Select(r => r.Dto());

// :104, :122, :138 — načtení bez UserId
var recording = await _recordingService.GetRecordingByIdAsync(id, ct);
```

`PatchTitle`, `PatchSubject` i `Delete` tedy pracují s **libovolným `id`**. `RecordingService.GetRecordingsAsync` je `db.Recordings.ToListAsync()` bez filtru i bez `AsNoTracking`.

**Dopad:** Autentizovaný útočník (účet zdarma, C-03) stále:

- vypíše **všechny nahrávky** (název, předmět, čas, `UserId`) — přehled o provozu školy,
- přejmenuje cizí nahrávku a přeřadí ji do svého předmětu (`PatchSubject` ověří vlastnictví **nového** předmětu, ne nahrávky),
- smaže cizí nahrávku (a tím spustí H-10).

**Doporučení:** ve všech třech endpointech použít `GetRecordingByIdAsync(id, User.GetUserId(), ct)` s `404`, `GetAll` filtrovat `Where(r => r.UserId == userId)` + `Skip/Take` + `AsNoTracking`. Ideálně EF **global query filter** přes `ICurrentUser`, aby se na filtr nedalo zapomenout.

---

### C-02 — Anonymní a neautentizovaný transcription callback

**Severity:** 🔴 Critical · **CWE-306 / CWE-345 / CWE-73**
**Stav:** 🟠 Otevřeno (beze změny konceptu, nové chyby v implementaci)
**Lokace:** `api/Controllers/ProcessingController.cs:60–109`; `api/Services/ProcessingService.cs:49–57`

**Popis:** `[AllowAnonymous]` callback nemá žádné ověření volajícího — žádný HMAC/shared secret, žádná validace `job_id` proti dříve založenému jobu, žádná kontrola vlastnictví:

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

Nové problémy v této verzi:

- **Null-forgiving `!`** (`:98`) — pro neexistující `id` následuje `NullReferenceException` → 500 (místo 404); `GetTranscriptPath(recording.FileGUID)` spadne dřív, než se cokoli zapíše.
- **Retry amplification** (`:99–103`) — `failed` callback okamžitě **znovu zařadí** přepis do Whisperu. Útočník posílá `failed` ve smyčce → neomezené fronty, CPU a náklady, bez čítače pokusů.
- **Přepis cizí nahrávky** — `id` není nijak svázáno s `job_id`, takže lze overwritnout `transcript.json`/`transcript.txt` komukoli.
- **Log injection** — `_logger.LogInformation(status)` (`:95`) loguje uživatelský vstup.
- 50 MB limit, žádný rate limit, zápis i pro `recording == null` už sice nehrozí kvůli NRE, ale chybí validace schématu a velikosti `payload.Text`.

**Doporučení:**

1. Podepsat callback: HMAC-SHA256 těla + `job_id` + timestamp (Whisper i API sdílí secret), nebo mTLS v privátní síti.
2. Ověřit `job_id` proti uloženému jobu a stavu `queued`; `failed` řešit s **max. počtem pokusů** a exponenciálním backoffem.
3. Na `recording == null` vracet `404`, nikdy `!`.
4. Zapsat soubory jen po úspěšné validaci; omezit velikost `Text`, přidat rate limit.
5. Zvážit polling místo callbacku — anonymous endpoint úplně zmizí.

---

### C-03 — Otevřená registrace bez verifikace + okamžité vydání tokenu

**Severity:** 🔴 Critical (v kombinaci s C-01) · **CWE-620 / CWE-287**
**Stav:** 🟠 Otevřeno
**Lokace:** `api/Controllers/AuthController.cs:11–14`; `api/Services/AuthService.cs:13–32`; `api/Program.cs:61–70`

`POST /auth/register` je `[AllowAnonymous]`, bez e-mailové verifikace, invite ani doménového omezení, a hned vrací platný JWT. `RequireConfirmedEmail` není nastaveno (`SignIn` options se vůbec nekonfigurují).

**Dopad:** Kdokoli na internetu získá „authenticated“ účet a s ním přístup ke všemu, co chrání jen `[Authorize]` (a kvůli C-01 i k cizím datům).

**Doporučení:** doménové omezení (`@skola.cz`) nebo invite kódy/školní SSO; `RequireConfirmedEmail = true`; nevydávat token před verifikací; zvážit ruční schválení účtu.

---

### C-04 — Neautentizovaný LLM endpoint `/summary` — ✅ VYŘEŠENO

Původní `SummaryController` byl odstraněn. `SummaryControllerGemini` má `[Authorize]` na úrovni controlleru a u každé akce ověřuje `q.Id == recordingId && q.UserId == User.GetUserId()`. Zbývající riziko je už jen **cost/DoS při zneužití vlastního účtu** — viz H-09 / N-03.

---

### C-05 — 🆕 Live Google Gemini API klíč committed v `.env.example`

**Severity:** 🔴 Critical · **CWE-798 / CWE-540**
**Lokace:** `.env.example:25`; `scripts/init.sh:11`

```
GEMINI_API_KEY=AIzaSyAJK2Vr6zc7h9Kamk5EzsnIs0Vkp21RLPo
```

Klíč byl přidán commitem `c186d4d` („gemini tts“) a **není to placeholder** — má formát reálného Google API klíče (39 znaků, prefix `AIza`). Navíc `scripts/init.sh` dělá:

```bash
cp .env.example .env
```

takže každá nová instalace **automaticky použije tento klíč** a `docker-compose.yml` ho vyžaduje (`${GEMINI_API_KEY:?...}`). Klíč je tedy zároveň „dokumentace“ i runtime secret.

**Dopad:**

- Kdokoli s přístupem k repu (a při veřejném repu kdokoli) může klíč použít pro Gemini API na cizí účet — finanční ztráta, zneužití kvót, případně access k projektovým zdrojům, které klíč povoluje.
- Klíč zůstává v **git historii** i po smazání z HEAD, takže ho nelze „odstranit“ commitem.
- Stejný klíč sdílí všichni vývojáři a všechny instalace → nelze auditovat, kdo co spotřeboval.

**Doporučení (incident response):**

1. **Okamžitě rotovat** klíč v Google Cloud Console (API keys → delete/regenerate) a zkontrolovat billing/audit logy za dobu existence.
2. Do `.env.example` dát jen `GEMINI_API_KEY=your-key-here`.
3. Vyčistit historii (`git filter-repo` / BFG) a force-push; informovat všechny s klonem.
4. Zapnout **secret scanning** (GitHub push protection / gitleaks) v CI.
5. Omezit klíč aplikačně (API restrictions na Generative Language API, quota cap, samostatný klíč per prostředí).

---

## 4. High findings

### H-01 — Žádný rate limit ani lockout u přihlášení/registrace

**Stav:** 🟠 Otevřeno · **CWE-307 / CWE-799** · `api/Services/AuthService.cs:34–41`; `api/Program.cs` (chybí `AddRateLimiter`)

`LoginAsync` používá `userManager.CheckPasswordAsync`, což **obchází lockout** (`AccessFailedAsync` se nikdy nezavolá, `IsLockedOutAsync` se nekontroluje). Bez rate limitu a CAPTCHA je možné neomezené hádání hesel a credential stuffing; registrace je také neomezená.

**Doporučení:** `AddRateLimiter` (per IP + per účet na `/auth/*`), `SignInManager` nebo ruční `AccessFailedAsync`/`IsLockedOutAsync`, CAPTCHA, alerting na 401 spike.

---

### H-02 — Velmi slabá password policy

**Stav:** 🟠 Otevřeno · **CWE-521** · `api/Program.cs:61–70`

Všechny složitostní požadavky jsou vypnuté (`RequireNonAlphanumeric/Uppercase/Lowercase/Digit = false`), platí jen defaultní minimální délka 6.

**Doporučení:** min. 12 znaků (`RequiredLength`), kontrola proti breached listům (`IPasswordValidator` + HIBP), zákaz e-mailu jako hesla.

---

### H-03 — Committed dev JWT secret + fallback v compose

**Stav:** 🟠 Otevřeno (nově je ale vynucená min. délka) · **CWE-798 / CWE-547**
**Lokace:** `api/appsettings.Development.json:10`; `docker-compose.yml:26`; `docker-compose.server.yml:24`; `.env.example:20`

Stejný `dev-only-insecure-...` secret je v repu na čtyřech místech a `Program.cs:72–74` kontroluje jen délku (≥ 32 B), ne entropii ani shodu s dev hodnotou. Kdokoli s dev secretem si vyrobí token s `role=Admin` pro jakékoli prostředí, které ho omylem použije.

**Doporučení:** odstranit secret z repa (user-secrets/vault), v `Program.cs` odmítnout start, pokud secret obsahuje `change-me`/`insecure`, zavést rotaci a `kid`.

---

### H-04 — Produkční DB má fallback na `postgres/postgres`

**Stav:** 🟠 Otevřeno · **CWE-1392 / CWE-1188** · `.prod:13–14`, `:52–53`; `docker-compose.server.yml:17–18`; `api/Program.cs:24–25`

```yaml
POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-postgres}
```

API navíc používá **superuser `postgres`**, ne least-privilege účet. V `.prod` je DB heslo volitelné, zatímco JWT secret povinný — nekonzistentní.

**Doporučení:** `POSTGRES_PASSWORD:?` i pro DB, silné heslo, dedikovaný uživatel s minimálními právy (jen CRUD na vlastní schéma), žádné publikované porty.

---

### H-05 — Chybí vynucení HTTPS/HSTS

**Stav:** 🟠 Otevřeno · **CWE-319** · `api/Program.cs` (chybí `UseHttpsRedirection`/`UseHsts`); `.prod:7–8`

`.prod` mapuje `5125:8080` přímo bez TLS. Aplikace HTTPS nevynucuje ani nepřesměrovává. Klient sice míří na `https://lectora.slavetraders.tech`, ale API samo o TLS nic neví a `http://IP:5125` funguje.

**Doporučení:** TLS terminace v proxy + `UseForwardedHeaders` s důvěryhodnými proxy, `UseHttpsRedirection`, HSTS, neexponovat API port přímo.

---

### H-06 — Path traversal v transcript endpointech — ✅ VYŘEŠENO

Endpointy jsou nyní `int id` a cesty se skládají z **uloženého `FileGUID`** přes `PathUtil` (`transcript.txt`), takže uživatelský vstup do cesty nevstupuje. Zbývá jen návratová hodnota `filePath` (M-02) a chybějící whitelist přípon při uploadu (L-05).

---

### H-07 — Nevalidovaný upload souborů

**Stav:** 🟠 Otevřeno · **CWE-434 / CWE-20** · `api/Controllers/RecordingController.cs:56–90`; `api/Services/RecordingService.cs:45–64`

Upload stále:

- neověřuje MIME/content-type ani magic bytes,
- bere **libovolnou příponu** z `file.FileName` (`Path.GetExtension`), bez whitelistu,
- neověřuje délku/trvání audia,
- nemá per-user kvótu ani rate limit (jen 100 MB na request).

Soubor pak dekóduje Whisper (ffmpeg/native). (Pozitivně: `FileMode.CreateNew` v novém GUID adresáři brání přepsání; traversal přes příponu není možný, protože `Path.GetExtension` vrací prázdno, pokud narazí na separator.)

**Doporučení:** whitelist přípon/MIME + magic bytes (mp3/m4a/wav/ogg/flac), serverem generované jméno (`audio.bin` + typ v DB), limity trvání, kvóty, sandbox Whisperu (non-root, read-only FS, seccomp), obsahová kontrola.

---

### H-08 — Forwarded headers důvěřují komukoli

**Stav:** 🟠 Otevřeno · **CWE-290 / CWE-348** · `api/Program.cs:28–34`

```csharp
options.KnownIPNetworks.Clear();
options.KnownProxies.Clear();
```

`X-Forwarded-For`/`X-Forwarded-Proto` se přijímají od libovolného klienta → spoofovatelná IP i scheme, což podkopává logování, případné IP rate limity i rozhodnutí o HTTPS.

**Doporučení:** konkrétní `KnownProxies`/`KnownIPNetworks` (Docker síť / proxy), `ForwardLimit`, forwarded hodnoty nepoužívat pro bezpečnostní rozhodnutí bez důvěryhodné proxy.

---

### H-09 — Chybí kvóty a rate limity → disk/CPU/cost DoS

**Stav:** 🟠 Otevřeno · **CWE-770**
**Lokace:** `RecordingController.cs:56–58`; `ProcessingController.cs:60–63`; `Program.cs` (chybí rate limiter); `GeminiService.cs` (volání placených API)

100 MB upload, 50 MB callback, žádný limit počtu nahrávek na uživatele, žádný rate limit. Nově k tomu přibyly **placené Gemini endpointy** (`notes`, `script`, `audio`), které může uživatel volat libovolně často — každý přepis generuje notes → script → TTS (dvě LLM volání + TTS) a `forceNew=true` to celé zopakuje.

**Doporučení:** per-user kvóta (počet nahrávek, GB, počet LLM úloh/den), `AddRateLimiter` (fixed/sliding window per user i per IP), celkový budget/alarm na Gemini a Anthropic, monitoring volného místa, asynchronní fronta s limity.

---

### H-10 — Mazání nahrávky nemaže soubory — zhoršeno

**Stav:** 🟠 Otevřeno (nová chyba) · **CWE-459 / CWE-212** · `api/Controllers/RecordingController.cs:136–146`

```csharp
await _recordingService.DeleteRecordingAsync(recording, ct);   // :142 — smaže DB řádek
System.IO.File.Delete(PathUtil.GetDirectory(recording.FileGUID)); // :144 — adresář!
```

`File.Delete` **neumí smazat adresář** — na Unixu vyhodí `UnauthorizedAccessException`. Protože DB řádek je už smazaný, request skončí **500**, nahrávka zmizí z výpisu, ale **audio, transcript.txt/json, notes.txt, script.txt i podcast.wav zůstanou na disku** (a in-flight Gemini úlohy je mohou dál přepisovat).

**Dopad:** právo na výmaz (GDPR) není splněno a uživatel dostane chybu u operace, která „částečně proběhla“.

**Doporučení:** `Directory.Delete(dir, recursive: true)` s validací, že cesta leží pod `/var/recordings` (`Path.GetFullPath` + prefix check); mazat až po úspěšném smazání souborů nebo v transakci/outboxu; zrušit běžící processing joby; případně soft-delete + retenční job.

---

### H-11 — 🆕 `docker-compose.server.yml` nasazuje Development konfiguraci na veřejnou síť

**Severity:** 🟠 High · **CWE-489 / CWE-16 / CWE-1188**
**Lokace:** `docker-compose.server.yml:5–7`, `:14`, `:18`, `:24`, `:37`, `:84–85`

Tento compose je zjevně určen pro server (připojuje API do externí `proxy-public` sítě, používá host volume `./data`), ale:

- buildí `Dockerfile.dev` a spouští `dotnet watch` (`ASPNETCORE_ENVIRONMENT: Development`),
- tím pádem je **veřejně dostupné Scalar/OpenAPI** (`/scalar`) s kompletní dokumentací API a v Development režimu i **developer exception page se stack trace**,
- používá **dev JWT fallback secret** (`:24`), takže při zapomenutém `.env` běží server s veřejně známým podpisovým klíčem → kdokoli si vyrobí token,
- používá **`postgres/postgres`** fallback (`:18`),
- běží jako root s bind-mountem zdrojáků a `dotnet watch` (auto-restart při změně souborů v mountu).

**Doporučení:** použít produkční `Dockerfile` + `ASPNETCORE_ENVIRONMENT=Production`, `JWT_SECRET:?`, `POSTGRES_PASSWORD:?`, žádný bind-mount zdrojáků, Scalar úplně vypnout v produkci, ověřit, že doména `lectora.slavetraders.tech` neběží na této konfiguraci.

---

### H-12 — 🆕 Gemini pipeline: neomezená rekurze a neawaitované úlohy

**Severity:** 🟠 High · **CWE-674 / CWE-770 / CWE-391**
**Lokace:** `api/Services/GeminiService.cs:40–45`, `:135–143`, `:247–256`; `api/Controllers/SummaryControllerGemini.cs:58`, `:86`, `:110`; `api/Services/ProcessingService.cs:56`

Tři problémy v jednom toku:

1. **Nekonečná rekurze** — když Gemini vrátí `null`/prázdný text, metoda volá sama sebe bez limitu:

```csharp
if (summary == null) { await TakeNotes(recording, transcriptPath, model); return; }   // :43
if (string.IsNullOrWhiteSpace(dialogueScript)) { CreateScript(recording); return; }    // :141
if (inlineData?.Data is null) { CreateAudio(recording); return; }                      // :254
```

Při trvale prázdné odpovědi (safety filter, vyčerpaná kvóta, přetížení) to skončí **StackOverflow → pád procesu**, a každá iterace je **placené volání API**.

2. **Fire-and-forget bez pozorování** — controller volá `_geminiService.TakeNotes(...)`, `CreateScript(...)`, `CreateAudio(...)` **bez `await`** (build hlásí `CS4014`), takže výjimky jsou nespotřebované, request scope se mezitím disposeuje a klient dostane `202` i když úloha spadne. `AcceptTranscription` (`ProcessingService.cs:56`) dělá totéž.

3. **Žádná synchronizace** — dvě souběžné úlohy pro stejné `recordingId` (např. dvojklik na `notes?forceNew=true`) píšou stejné soubory a přepisují si stav (`UpdateState` last-write-wins).

**Doporučení:** rekurzi nahradit smyčkou s max. počtem pokusů a backoffem; dlouhé úlohy přesunout do fronty/`BackgroundService` s `CancellationToken` a per-recording zámkem (`SemaphoreSlim`/DB advisory lock); chyby logovat a ukládat do `ProcessingResults`; `await` nebo explicitní `Task.Run` s `IHostApplicationLifetime` a error handlerem; nikdy nevolat `UpdateState` z detached entity.

---

### H-13 — 🆕 Mobilní JWT v plaintext SQLite + token v konzolových logech

**Severity:** 🟠 High · **CWE-312 / CWE-532 / CWE-522**
**Lokace:** `app/src/services/useAuthenticationService.tsx:123`, `:148`; `app/src/models/DB/Database.ts:647–652`; `app/app.json:71–83`; `app/src/services/useRecordingService.tsx:127`, `:130`

Auth je nyní implementován a token se ukládá takto:

```ts
await database.createSession(data.user.id, data.expiresAt, data.accessToken); // raw JWT do SQLite
```

ale `app.json` má SQLCipher **vypnutý pro Android** (`android.useSQLCipher: false`), takže `lectra.db` je čitelná v plaintextu (root, forenzní extrakce, obnovená záloha). Zároveň se do logů dostává:

```ts
console.log(api);                                             // axios instance
console.log(JSON.stringify((error as AxiosError).config));    // včetně Authorization headeru
console.log(process.env.EXPO_PUBLIC_BASE_URL);                // :71
```

**Dopad:** token s platností 60 minut uniká do device logů / crash reportů / `adb logcat`; na Androidu je navíc dostupný v plaintext DB. S tokenem útočník čte a maže data oběti (C-01).

**Doporučení:** ukládat JWT přes `expo-secure-store` (Keychain/Keystore) místo SQLite; zapnout SQLCipher i na Androidu s klíčem v SecureStore; odstranit `console.log` s objekty/configem (nebo `__DEV__`-only); zvážit kratší access token + refresh; cert pinning.

---

## 5. Medium findings

| ID | Stav | Nález | Lokace | Popis / dopad |
|---|---|---|---|---|
| M-01 | 🟠 | Enumerace uživatelů při registraci | `AuthService.cs:24–28` | Filtruje se jen `DuplicateUserName`; `DuplicateEmail` se vrací klientovi → potvrzení existence e-mailu. Filtrovat i `DuplicateEmail`, vracet generickou chybu. |
| M-02 | 🟡 | Únik filesystem paths | `ProcessingController.cs:123–128` | `RecordingDTO` už cesty nevrací, ale `GET /processing/{id}/transcript` vrací absolutní `filePath` (`/var/recordings/...`). Nevracet. |
| M-04 | 🟠 | Žádná paginace/limity | `RecordingService.cs:22–25` | `GET /recordings` načte vše (a všech uživatelů). Přidat filtr, `Skip/Take`, `AsNoTracking`. |
| M-05 | 🟠 | Chybějící validace vstupů | `RecordingController.cs:96–132`; `SubjectController.cs:19–31`; `SummaryControllerGemini.cs:42–43`; DTO | `PatchTitle` přijme `null`/libovolnou délku (DB max 200 → 500); `Create(string name)` z query bez limitu; `RenameSubjectRequest` bez validace; `model` je libovolný string do Gemini. Přidat `[Required]`, `[MaxLength]`, `ModelState`, whitelist modelů. |
| M-07 | 🟡 | Nekonzistentní error handling | `ProcessingController.cs:98`; `SubjectService.cs:51–58`; `SummaryControllerGemini.cs:45,67,80,96,119` | `!` → NRE/500; smazání předmětu s nahrávkami → `DeleteBehavior.Restrict` → 500; ownership failure vrací `BadRequest` místo `404`; synchronní `FirstOrDefault` v async akcích. Zavést jednotné `NotFoundException` + `ProblemDetails`. |
| M-08 | 🟠 | CORS a chybějící security headers | `Program.cs:37–47` | CORS je nastaveno jako `AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()`. Bez cookies to není přímá zranitelnost, ale pokud se někdy přidá cookie auth, je to okamžitě CORS misconfiguration. Žádné `X-Content-Type-Options`, `Referrer-Policy`, `Cache-Control`, HSTS. Omezit origins (jen Expo web doména), přidat headers. |
| M-09 | 🟡 | Kontejnery bez hardeningu | `Dockerfile.dev`; `docker-compose.yml:1–56` | Produkční image má `USER app` ✅. Dev běží root s bind-mountem a `dotnet watch`; whisper/postgres publikované na host; žádné `cap_drop`, `no-new-privileges`, `read_only`, resource limits. |
| M-10 | 🟠 | Whisper bez autentizace | `docker-compose.yml:41–56`; `.gitmodules` | Whisper nemá auth a je dostupný přes host port 8000; submodul z externího GitHubu (nově pinnutý na `769329e`, ale neauditovaný). Izolovat síť, přidat shared secret, auditovat kód. |
| M-11 | 🟡 | Slabá ochrana dat v mobilu | `app/app.json:28–44`, `:55–60`, `:71–83` | `allowBackup=false` ✅, ale Android SQLCipher vypnutý, `enableFileSharing: true`, zbytečně široká storage oprávnění (`READ/WRITE_EXTERNAL_STORAGE`). Nahrávky/přepisy čitelné z Files/iTunes a z DB. |
| M-12 | 🟠 | Chybí SecureStore / cert pinning | `app/package.json`; `useAuthenticationService.tsx` | `expo-secure-store` není v závislostech; token jde do SQLite. Doplnit SecureStore a zvážit pinning (viz H-13). |
| M-14 | 🟠 | Prompt injection v LLM | `GeminiService.cs:22–38`, `:80–133` | `TakeNotes` posílá přepis jako **celý prompt bez system instruction**; `CreateScript` má system prompt, ale data nejsou oddělená značkami. Útočník (přes vlastní nahrávku nebo podvržený callback C-02) může ovlivnit výstup, obejít anonymizaci a vložit HTML do notes/scriptu. Oddělit instrukce a data, validovat výstup, nepovažovat redakci za bezpečnostní kontrolu. |
| M-15 | 🟠 | JWT bez revokace | `AuthService.cs:47–78` | 60 min token, žádný refresh/revoke; změna hesla/role nezruší existující tokeny (`SecurityStamp` se nevaliduje). Zavést krátké access tokeny + refresh rotaci, validovat security stamp. |
| M-16 | 🟠 | Zranitelné závislosti | `api/api.csproj`; `app/package-lock.json` | Viz sekce 7. Beze změny: `Microsoft.Bcl.Cryptography 10.0.2` (High) a `Microsoft.AspNetCore.Identity.EntityFrameworkCore 10.0.12` (Moderate); npm 4× moderate. |
| N-01 | 🆕 | Mrtvá konfigurace callbacku | `ProcessingService.cs:27`; `.env.example:5`; compose | `API_CALLBACK_BASE_URL` je nastaveno ve všech env souborech, ale kód ho **nečte** a hardcoduje `http://lectora-api:8080`. V `.prod` se služba jmenuje `api` → callback se nikdy nedoručí (přepisy zůstanou „queued“). Načítat z konfigurace, validovat absolutní URL, v `.prod` nastavit správný host. |
| N-02 | 🆕 | Osiřelé nahrávky vidí všichni | `Recording.cs:23`; `RecordingConfiguration.cs:17–20`; `RecordingService.cs:22–25` | `UserId` je nullable a `OnDelete(SetNull)`, takže po smazání uživatele zůstanou nahrávky bez vlastníka — a protože `GET /recordings` nefiltruje (C-01), vidí je **všichni**. Navíc chybí index na `UserId`. Udělat non-nullable + Cascade, přidat index. |
| N-03 | 🆕 | Neomezené placené LLM endpointy | `SummaryControllerGemini.cs:35–40`, `:42–61`, `:76–90`, `:103–113` | Autentizovaný uživatel může libovolně volat `notes` (i `forceNew`), `script`, `audio` a `model-list`; každé volání spotřebovává kredity. Bez kvóty/rate limitu. Přidat per-user limity, cache výsledků, zákaz `forceNew` častěji než 1×/min. |

---

## 6. Low findings

| ID | Stav | Nález | Lokace | Poznámka |
|---|---|---|---|---|
| L-01 | 🟠 | Scalar/OpenAPI v Development | `Program.cs:145–149` | OK pro lokální dev, ale **H-11** ho vystavuje na serveru. V produkci vypnout i kdyby env omylem byl Development. |
| L-02 | 🟠 | Zbytkový `weatherforecast` | `api/api.http:3` | Kosmetika, ukazuje nedokončený template. |
| L-03 | 🟠 | Mrtvý seed uživatele | `Program.cs:141–142` | `db.Users.Add(new(){Id=1})` bez `SaveChanges`; pokud by se uložil, vznikne uživatel bez hesla a s `Id=1`. Odstranit. |
| L-04 | 🟠 | Příliš benevolentní práva souborů | `RecordingService.cs:51–64` | Audio se ukládá s default umask (0644), adresář 0755 → čitelné pro ostatní lokální uživatele. `File.SetUnixFileMode` 0600/0700. |
| L-05 | 🟠 | Chybějící whitelist přípon | `RecordingService.cs:45–47` | `Path.GetExtension` bez whitelistu (`.exe`, `.html`, …). Traversal přes příponu **není** možný (separator ukončí extension), ale whitelist + magic bytes patří k H-07. |
| L-06 | 🟠 | Chybí anotace na DTO | `AuthDTOs.cs`, `SubjectDTOs.cs`, `RecordingDTOs.cs` | Žádné `[EmailAddress]`, `[MaxLength]`, `[Required]`; spoléhá se na Identity/DB → nekonzistentní 400/500. |
| L-07 | 🟠 | Nekontrolované `int.Parse` | `Program.cs:22`; `AuthService.cs:52` | `POSTGRES_PORT`/`JWT_EXPIRES_MINUTES` můžou být obrovské/záporné; validovat rozsah (např. 1–1440 min). |
| L-09 | 🟡 | `dotenv` + mrtvé client services | `app/package.json:10`; `useSummaryService.tsx`; `useGeneratedText.tsx` | `TranscriptionService` smazán, ale `dotenv` zůstává v závislostech a oba hooky volají `/summary`, který na API **neexistuje** (endpoint je `/summary-gemini/notes`). Odstranit mrtvý kód i závislost. |
| L-10 | 🟠 | Generický deep-link scheme | `app/app.json:8` | `scheme: "app"` → při budoucích citlivých deep linkech hrozí hijack. Použít unikátní scheme (`lectora`). |
| L-11 | 🟠 | Chybí volume v `.prod` + callback host | `.prod:21`, `:48–61` | Žádný volume pro `/var/recordings` → data se ztratí při redeployi; `GEMINI_API_KEY` v `.prod` **chybí**, i když je Gemini součást pipeline (a `ANTHROPIC_API_KEY` je naopak povinný, ale nepoužívá se). |
| L-12 | 🟡 | Chybí healthcheck API/Whisper | `docker-compose.yml`, `.prod`, `docker-compose.server.yml` | `/health` existuje, ale compose ho nepoužívá; `depends_on` je jen `service_started` pro whisper. Přidat `healthcheck` + `condition: service_healthy`. |
| L-13 | 🟠 | Nepinované image digesty | `docker-compose*.yml`, `Dockerfile` | `postgres:17`, `dotnet/sdk:10.0`, `mcr...aspnet:10.0` bez digestu → supply chain. Pinovat digesty. |
| L-14 | 🟠 | `.gitignore` povoluje konkrétní mp3 | `.gitignore:9` | Výjimka `!data/01a211f9-....mp3`; soubor v gitu není, ale výjimka zůstává a může vést k omylnému commitu reálné nahrávky. Odstranit. |
| L-15 | 🟠 | Prázdné CI | `.github/workflows/ci.yml` (0 B) | Žádný build/test/SAST/dependency/secret scan. Doplnit alespoň `dotnet build`, `npm audit`, `gitleaks`. |
| N-04 | 🆕 | Mrtvá Anthropic závislost + secret | `api.csproj:9`; `.env.example:24`; compose | Balíček `Anthropic` je odkazován, ale kód ho nepoužívá (jen `using Anthropic.Models...` v ProcessingControlleru), a compose **vyžaduje** `ANTHROPIC_API_KEY`. Odstranit závislost i povinný secret → menší attack surface a žádný zbytečný klíč. |
| N-05 | 🆕 | Název předmětu v query stringu | `SubjectController.cs:19–20` | `POST /subjects?name=...` — PII (jméno studenta/předmětu) jde do access logů a proxy logů; bez `[MaxLength]` (DB max 200 → 500 při delším). Přesunout do body + validace. |
| N-06 | 🆕 | Nevyužité `language`/`model` u transcribe | `ProcessingController.cs:42–43` | Parametry se přijmou, ale `StartTranscription` je ignoruje (posílá `language: null, model: null`). Pokud se někdy propojí, jde o nevalidovaný vstup do Whisperu. Odstranit nebo validovat whitelistem. |
| N-07 | 🆕 | `console.log` úniky v mobilu | `useRecordingService.tsx:102–130`; `useAuthenticationService.tsx:71–138`; `useSubjectService.tsx:72–78` | Loguje se base URL, axios instance a `AxiosError.config` (Authorization header). Odstranit nebo omezit na `__DEV__`. Souvisí s H-13. |
| N-08 | 🆕 | Drobné code-quality/robustness chyby | `WhisperClient.cs:31`; `ProcessingService.cs:43`; `SummaryControllerGemini.cs:45,67,80,96,119`; `GeminiService.cs:46–67` | `jobId.ToString()` nad `string?` (CS8602, NRE při null); nevyužitá `ex`; synchronní EF dotazy v async akcích; `ILogger` resolvovaný jako `GetRequiredService<ILogger>()` (nevalidní registrace → výjimka v catch bloku). |
| N-09 | 🆕 | Expirované sessions zůstávají v DB | `Database.ts:657–694` | `deactivateAllUserSessions` jen posune `expires_at`; řádky s tokeny se nikdy nemažou. Při odhlášení token fyzicky smazat, případně `DELETE FROM sessions WHERE expires_at < now`. |

---

## 7. Zranitelné závislosti (re-run 2026-12-16)

### .NET — `dotnet list package --vulnerable --include-transitive`

| Balíček | Verze | Severity | Advisory | Poznámka |
|---|---|---|---|---|
| `Microsoft.Bcl.Cryptography` (transitive) | 10.0.2 | 🟠 High (7.5) | [GHSA-jhxf-6qff-p2jg](https://github.com/advisories/GHSA-jhxf-6qff-p2jg) | Crafted JSON/CBOR → excessive CPU (DoS). Fix: 10.0.16. |
| `Microsoft.AspNetCore.Identity.EntityFrameworkCore` | 10.0.12 | 🟡 Moderate (6.5) | [GHSA-47j5-f64q-w7xc](https://github.com/advisories/GHSA-47j5-f64q-w7xc) | Passkey attestation/assertion DoS. App passkeys nepoužívá, ale update na 10.0.16. |

`dotnet build` projde (0 errors, 13 warnings — mj. `CS4014` u Gemini pipeline = H-12, `CS8602` u WhisperClient = N-08).

**Doporučení:** sjednotit ASP.NET/Identity/EF balíčky na `10.0.16+`, přegenerovat lockfile, spustit `dotnet list package --vulnerable` v CI a build brát jako failing při `NU1902/NU1903`.

### npm — `npm audit --package-lock-only`

| Balíček | Severity | Poznámka |
|---|---|---|
| `minimatch` (přes `expo` → `@expo/fingerprint`) | Moderate | 3 advisory (DoS, escape, cache key); „fix“ nabízí downgrade na Expo 52 → nevhodné. Sledovat upstream. |
| `terser` | Moderate | Input sourcemap `sourcesContent` leak — build tooling. `npm audit fix` bez breaking change. |

Celkem: **4 moderate, 0 high, 0 critical** (dříve 4 moderate + 1 low `node-forge` — už zmizel). Runtime dopad nízký, ale držet Expo SDK aktuální.

---

## 8. Soukromí, GDPR a compliance

Beze změny platí, navíc s konkrétnějšími dopady:

- **Hlasové nahrávky a přepisy studentů** jsou osobní údaje; přepisy obsahují jména a kontext výuky.
- **C-01 + C-03** znamenají, že data jsou dostupná komukoli s e-mailem. **N-02** navíc vytváří trvale „bezvlastnické“ nahrávky viditelné všem.
- **Výmaz nefunguje** (H-10) — po „smazání“ zůstává audio, přepis, poznámky, skript i podcast na disku.
- **Data at rest nejsou šifrovaná** (server ani Android) — viz M-11/H-13.
- **Přepisy se posílají do Google Gemini** (`notes`, `script`, `audio`) — potřeba DPA, právní základ, informace o přeshraničním přenosu; prompt-based redakce jmen není spolehlivá.
- **Committed Gemini klíč (C-05)** znamená, že volání mohla probíhat pod cizím projektem; prověřit billing a logy.
- `enableFileSharing` na iOS vystavuje nahrávky Files/iTunes.
- `.gitignore` výjimka pro konkrétní mp3 (L-14).

**Doporučení:** DPIA, informační povinnost, retenční politika, šifrování at rest, DPA s Google, zákaz nahrávání do gitu, minimalizace přístupu.

---

## 9. Prioritizovaný plán oprav

### P0 — ihned

1. **Rotovat Gemini klíč** a vyčistit git historii (C-05). Zapnout secret scanning.
2. **Doplnit ownership** do `GET /recordings`, `PATCH /recordings/{id}/{title,subject}` a `DELETE /recordings/{id}` (C-01).
3. **Zabezpečit callback** (HMAC + `job_id` + stav + max. pokusy) nebo ho nahradit pollingem (C-02).
4. **`FallbackPolicy = RequireAuthenticatedUser`** + explicitní `[AllowAnonymous]` jen pro `/auth/*`, `/health`; `/summary` už je pod auth.
5. **Omezit registraci** (doména/invite/verifikace) (C-03).
6. **Opravit mazání** (`Directory.Delete` + validace cesty + mazání přepisů) (H-10).
7. **`docker-compose.server.yml` přepnout na Production** a povinné secrety (H-11).

### P1 — do několika dnů

8. Rate limiting + lockout + silná password policy (H-01, H-02).
9. HTTPS/HSTS, forwarded headers s důvěryhodnými proxy, secret management, povinné DB heslo (H-03, H-04, H-05, H-08).
10. Validace uploadů + sandbox Whisperu + kvóty + budget na Gemini (H-07, H-09, N-03).
11. Gemini pipeline: pryč s rekurzí, fronta, `await`, zámky (H-12).
12. Mobilní token: SecureStore, SQLCipher na Androidu, žádné logování tokenu (H-13, M-12).
13. Update zranitelných .NET balíčků (M-16).

### P2 — hardening

14. Security headers, CORS allowlist, audit logging, monitoring (M-08, M-15).
15. `UserId` non-nullable + Cascade + index; callback URL z konfigurace (N-01, N-02).
16. Container hardening, pinning image digestů, audit Whisper submodulu (M-09, M-10, L-13).
17. Sanitizace/oddělení LLM vstupů (M-14).
18. CI: build, testy, `dotnet list package --vulnerable`, `npm audit`, gitleaks, SAST (L-15).
19. GDPR/DPIA a retenční politika (sekce 8).
20. Zbytek Low nálezů (dead code, mrtvé závislosti, healthchecks, validace DTO…).

---

## 10. Verifikační checklist

- [x] `POST /summary` bez tokenu vrací 401 (endpoint nahrazen `/summary-gemini`, `[Authorize]`).
- [x] `GET /recordings/{id}/transcript` s `..%2f` nevrací soubor mimo root (`int id` + `FileGUID`).
- [x] Uživatel A nedokáže číst přepis/notes/script uživatele B přes `processing/*` a `summary-gemini/*`.
- [x] Build projde (`dotnet build`, 0 errors).
- [ ] Uživatel A nedokáže `GET /recordings` (nevidí B) ani `PATCH`/`DELETE` nahrávky B (C-01).
- [ ] `POST /processing/{id}/transcription-callback` bez platného podpisu vrací 401/403 (C-02).
- [ ] `failed` callback se neopakuje donekonečna (C-02).
- [ ] `POST /auth/register` s existujícím e-mailem nevrací info o existenci (M-01).
- [ ] `POST /auth/login` po N neúspěších lockout/rate limit (H-01).
- [ ] Upload `.exe`/`.html`/fake MIME je odmítnut (H-07).
- [ ] `DELETE /recordings/{id}` skutečně odstraní audio, `.txt`, `.json`, `notes`, `script`, `podcast` a vrátí 204 (H-10).
- [ ] Server nevrací `filePath` v žádné odpovědi (M-02).
- [ ] `dotnet list package --vulnerable` je čistý (M-16).
- [ ] `npm audit` bez high/critical (M-16).
- [ ] HTTP request je přesměrován na HTTPS, HSTS hlavička přítomna (H-05).
- [ ] Server neběží s `ASPNETCORE_ENVIRONMENT=Development` a `/scalar` je nedostupné (H-11).
- [ ] V repu ani historii není žádný API klíč (C-05) a `gitleaks` je v CI (L-15).

---

## 11. Omezení auditu

- `whisper/` je prázdný submodul (pin `769329e`) → **whisper/ffmpeg nebyl auditován**; doporučuji samostatný review a kontrolu, že pin odpovídá auditovanému commitu.
- Nebyl proveden dynamický test ani penetrační test; nálezy jsou statické (např. reálná zneužitelnost C-02 závisí na síťové dostupnosti API).
- Nebyla auditována produkční infrastruktura (reverse proxy, TLS, firewall, zálohy); nelze potvrdit, který compose soubor reálně běží na `lectora.slavetraders.tech` — pokud `docker-compose.server.yml`, je **H-11** aktivní.
- Nebyla provedena kontrola celé git historie na secrety (`gitleaks`/`trufflehog` doporučuji); nalezen byl jeden klíč v `.env.example`, je možné, že jich je v historii víc.
- Platnost nalezeného Gemini klíče nebyla ověřena voláním externího API (záměrně, abychom klíč nezneužili); rotace je nutná bez ohledu na výsledek.
