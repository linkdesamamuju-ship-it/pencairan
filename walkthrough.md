# Security Summary

**Reviewed Files**: 34
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Weak Input Validation on Sync Restore | `server.ts` | 1189 | The `POST /api/sync/restore` schema used `z.any()` for arrays and settings objects, allowing malformed or oversized records to enter the server store. | Medium | Fixed | Replaced `z.any()` with typed strict schemas (`restorePengajuanItemSchema`, `restoreMasterDesaItemSchema`, `restoreSettingsSchema`, `restoreRiwayatItemSchema`) with bounded lengths, strict URL checks, and explicit field mapping. |
| Unbounded Rate-Limit & Proxy IP Spoofing | `server.ts` | 565 | In-memory rate-limit maps for login and WebSocket chat could grow without bound, and Express lacked `trust proxy` configuration behind reverse proxies. | Medium | Fixed | Enabled `app.set('trust proxy', 1)`, capped rate-limit maps at 2,000 entries via `pruneRateLimitMap`, and set HTTP hardening headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) without blocking iframe preview. |
| Uncapped WebSocket Payload & Connections | `server.ts` | 909 | The WebSocket server had no `maxPayload` limit or active connection cap, allowing oversized frames or connection floods to exhaust memory. | Medium | Fixed | Enforced `maxPayload: 64 * 1024`, capped concurrent connections at `MAX_WS_CLIENTS = 500`, and bounded auth token length checks. |
| Account Email Exposure in Listing API | `server.ts` | 1197 | `GET /api/pengajuan` and `GET /api/pengajuan/:id` returned raw operator/approver email identifiers in `created_by` and actor fields to non-admin roles. | Low | Fixed | Added `toPublicPengajuanItem` to mask email identifiers for non-admin callers and standardized approver display fields to `safeActorDisplay`. |
| Spreadsheet Formula Injection | `src/lib/formatters.ts` | 111 | Exported Excel workbooks in `excelUtils.ts` and `ekinerjaExport.ts` wrote user-supplied strings (village names, notes, descriptions, profile fields) verbatim, which Excel/LibreOffice could evaluate as formulas if starting with `=`, `+`, `-`, `@`, tab, or CR. | Medium | Fixed | Added `sanitizeExcelCell` and applied it to all text cells across `src/lib/excelUtils.ts` and `src/lib/ekinerjaExport.ts`, prefixing formula-triggering prefixes with `'` while preserving literal `'-'`. |
| Unguarded Link `href` Rendering | `src/components/PengajuanView.tsx` | 411 | Document PDF links and Google Cloud Console action links were rendered directly in `<a href=...>` without confirming the URL uses `https://` at render time. | Medium | Fixed | Guarded every external `<a href>` in `PengajuanView.tsx`, `PengaturanAdminView.tsx`, and `PengajuanFormModal.tsx` with `isValidHttpsUrl`, falling back to plain non-clickable text when invalid. |
| Unvalidated Error Activation URL | `src/lib/drive.ts` | 62 | `parseDriveError` accepted `activationUrl` metadata directly from Drive error JSON without scheme verification. | Low | Fixed | Verified extracted activation URLs with `isValidHttpsUrl` before attaching them to `DriveApiError`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Password Security | `server.ts` | Local accounts hash passwords with per-user random salts via Node `crypto.scryptSync` and verify with `crypto.timingSafeEqual`. Sessions use 256-bit random tokens stored hashed (SHA-256) on the server, and initial/reset logins enforce password updates before full access. |
| Role-Based Access Control | `server.ts` | Protected `/api/*` endpoints enforce `requireAuth` and explicit `requireRoles(...)` checks (`admin`, `pmd`, `kaban`, `pptk`). Kaban delegation checks server-side active status and expiration date (`YYYY-MM-DD`). |
| Admin Google Verification | `server.ts` | Admin Google Sign-In tokens are verified server-side against Firebase Auth / Google endpoints (`verifyGoogleIdToken`), requiring verified email ownership matching the primary admin address (`linkdesamamuju@gmail.com`) or a super-admin-linked account. |
| Firestore Rules & Schema Alignment | `firestore.rules` | Default-deny catch-all rule (`allow read, write: if false`), verified-admin enforcement on all collections, strict field allowlists (`hasAll`/`hasOnly`), immutable audit logs (`riwayat`), and `^https://` enforcement on PDF links; `firebase-blueprint.json` updated to match `created_by_name`. |
| Server-Side AI Proxy | `server.ts` | Calls to Gemini for PDF field extraction execute exclusively on the server using `process.env.GEMINI_API_KEY` (with payload size validation), ensuring no private API keys enter the client bundle. |
| Real-Time WebSocket Isolation | `server.ts` | WebSocket clients must authenticate within 10 seconds using a valid session token. Private chat messages are filtered strictly to the sender and recipient roles (`canUserReadChat`), and chat sends are rate-limited. |
| Client UI & Dependency Posture | `src/App.tsx` | All views use safe React JSX bindings with zero `dangerouslySetInnerHTML`, `eval`, `new Function`, or browser token persistence (`localStorage`/`sessionStorage`). The single transitive dependency advisory (`unzipper` inside `exceljs@4.4.0`) executes strictly in client browser memory with no server filesystem writes. |

---

## PoC Verification

### 1. Strict Schema Validation on Sync Restore (`POST /api/sync/restore`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Input Validation |
| Impact | Medium |
| Affected File | `server.ts:1189` |
| Test Scenario | Sending a malformed `POST /api/sync/restore` payload containing a `javascript:alert(1)` link inside `desa_pencairan_2027[0].dokumen_pdf` or an extra unvalidated property inside `desa_settings_2027`. |

#### How It Was Fixed
Replaced `z.any()` in `restoreSchema` with explicit typed schemas (`restorePengajuanItemSchema`, `restoreMasterDesaItemSchema`, `restoreSettingsSchema`, `restoreRiwayatItemSchema`) that enforce `isValidHttpsUrl`, strict enum checks, safe ID characters, and bounded string/array lengths, followed by explicit property mapping in the route handler.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin request hits `POST /api/sync/restore` (`server.ts:3071`) | `requireAuth` and `requireRoles(['admin'])` verify session & role |
| 2 | Payload is validated by `restoreSchema.safeParse(req.body)` (`server.ts:3076`) | `restorePengajuanItemSchema.dokumen_pdf.refine(isValidHttpsUrl)` rejects `javascript:alert(1)` |
| 3 | Handler checks `!parsed.success` (`server.ts:3077-3080`) | Returns HTTP `400` (`Format payload sinkronisasi tidak valid.`) without modifying `store` |

#### Conclusion
**Fix Verified** - Non-HTTPS links, invalid enums, and arbitrary unvalidated objects in sync restore payloads are rejected before reaching the server store.

---

### 2. WebSocket Payload Limit & Connection Cap

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unbounded Real-Time Resource Consumption |
| Impact | Medium |
| Affected File | `server.ts:909` |
| Test Scenario | Opening more than 500 concurrent WebSocket connections to `/ws` or sending an oversized (>64 KB) WebSocket frame. |

#### How It Was Fixed
Configured `maxPayload: 64 * 1024` on the `WebSocketServer` instance, added a `MAX_WS_CLIENTS = 500` check on new connections, and added a 8,192-character token length bound during WebSocket auth.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Oversized frame (>64 KB) arrives on `/ws` (`server.ts:910-914`) | `ws` engine terminates frame above `maxPayload: 64 * 1024` before `JSON.parse` runs |
| 2 | New connection opens when `wsClients.size >= 500` (`server.ts:917-924`) | Server immediately calls `ws.close(1013, ...)` and exits handler |

#### Conclusion
**Fix Verified** - Oversized frames and excessive WebSocket connections are rejected before allocating application memory.

---

### 3. Bounded Rate-Limit Tracking & Reverse-Proxy Client IP Identification

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unbounded In-Memory Tracking & Missing Security Headers |
| Impact | Medium |
| Affected File | `server.ts:565`, `server.ts:1222` |
| Test Scenario | Simulating >2,000 distinct client IPs hitting `/api/auth/local` behind a reverse proxy or requesting HTTP responses without hardening headers. |

#### How It Was Fixed
Enabled `app.set('trust proxy', 1)`, added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` middleware (preserving preview iframe compatibility), and bounded both `loginAttempts` and `chatRateLimits` with `MAX_RATE_LIMIT_BUCKETS = 2000` and `pruneRateLimitMap`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Incoming HTTP request reaches Express (`server.ts:1222-1230`) | Proxy client IP is resolved accurately and hardening headers are attached |
| 2 | Brute-force or multi-IP requests hit `checkLoginRateLimit` (`server.ts:579-592`) | Exceeding 20 requests/minute returns HTTP `429`; exceeding 2,000 buckets invokes `pruneRateLimitMap` (`server.ts:568-577`) |

#### Conclusion
**Fix Verified** - Rate-limit maps stay bounded in memory while rate limiting enforces per-client thresholds accurately behind a proxy.

---

### 4. Non-Admin Email Redaction in Pengajuan API

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unnecessary Account Email Exposure |
| Impact | Low |
| Affected File | `server.ts:1197` |
| Test Scenario | Non-admin user (`pmd`, `kaban`, or `pptk`) requests `GET /api/pengajuan` or `GET /api/pengajuan/:id` when a record contains an email address in `created_by` or approver fields. |

#### How It Was Fixed
Added `toPublicPengajuanItem(item, viewerRole)` on both `GET /api/pengajuan` and `GET /api/pengajuan/:id` and normalized PPTK/settings actor writes to `safeActorDisplay`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-admin caller requests `GET /api/pengajuan` (`server.ts:1698`) or `GET /api/pengajuan/:id` (`server.ts:1710`) | Response items pass through `toPublicPengajuanItem(item, viewerRole)` |
| 2 | `toPublicPengajuanItem` checks `EMAIL_REGEX` (`server.ts:1198-1217`) | Email addresses in `created_by`, `created_by_name`, `kaban_approved_by`, and `pptk_verified_by` are replaced with generic role labels |

#### Conclusion
**Fix Verified** - Non-admin API responses do not leak personal or admin email addresses while keeping internal e-Kinerja matching intact.

---

### 5. Spreadsheet Formula Injection Defense in Excel Exports

#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `src/lib/formatters.ts:111`, `src/lib/excelUtils.ts:78`, `src/lib/ekinerjaExport.ts:183` |
| Test Scenario | Exporting an Excel workbook containing a village note or name such as `=HYPERLINK("https://evil.example","Klik")` or `+cmd|' /C calc'!A0`. |

#### How It Was Fixed
Implemented `sanitizeExcelCell` in `src/lib/formatters.ts` and wrapped every user-controlled string cell in `exportPengajuanToExcel` (`src/lib/excelUtils.ts`) and `exportEkinerjaToExcel` (`src/lib/ekinerjaExport.ts`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User clicks "Ekspor Excel" in `PengajuanView` or `EkinerjaView` | `exportPengajuanToExcel` / `exportEkinerjaToExcel` processes each record |
| 2 | `sanitizeExcelCell` checks leading characters (`src/lib/formatters.ts:114-118`) | Detects leading `=`, `+`, `@`, `\t`, `\r`, or `-` (length > 1) and prepends `'` |
| 3 | ExcelJS writes the cell value into the `.xlsx` sheet | Treated strictly as plain literal text when opened in spreadsheet software |

#### Conclusion
**Fix Verified** - Leading formula characters are neutralized so exported `.xlsx` workbooks cannot execute formulas on open.

---

### 6. Render-Time HTTPS Link Validation Across UI & Drive Error Helpers

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link Scheme Handling |
| Impact | Medium |
| Affected File | `src/components/PengajuanView.tsx:411`, `src/components/PengaturanAdminView.tsx:360`, `src/components/PengajuanFormModal.tsx:426`, `src/lib/drive.ts:62` |
| Test Scenario | Attempting to render an item or error notice whose URL property contains `javascript:alert(1)` or `data:text/html,...`. |

#### How It Was Fixed
Applied `isValidHttpsUrl` to `parseDriveError` activation URL extraction (`src/lib/drive.ts`) and wrapped every external `<a href>` link in `PengajuanView.tsx`, `PengaturanAdminView.tsx`, and `PengajuanFormModal.tsx`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Data or error object enters `PengajuanView`, `PengaturanAdminView`, `PengajuanFormModal`, or `parseDriveError` | URL string is passed to `isValidHttpsUrl` (`src/lib/formatters.ts:102-109`) |
| 2 | `new URL(urlStr.trim())` checks `parsed.protocol === 'https:'` | Returns `false` for `javascript:`, `data:`, or `http:` schemes |
| 3 | Component renders fallback non-clickable badge/text instead of `<a href>` | Link cannot be navigated or executed |

#### Conclusion
**Fix Verified** - Only valid `https://` links are rendered as clickable anchors across all PDF and Drive UI components.
