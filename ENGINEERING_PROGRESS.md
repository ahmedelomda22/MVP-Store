# MVP Store — Engineering Progress Report

## Scope of this checkpoint
This is the first implementation checkpoint against the supplied `mvp-store.zip`. The original project structure and current JSON storage approach are retained. No existing customer, product, or order data was present in the uploaded archive; runtime smoke tests used a temporary `DATA_DIR` outside the project.

## Confirmed architecture
- Runtime: Node.js HTTP server (Node 18+), no npm runtime dependencies declared.
- Frontend: single-page HTML/CSS/JavaScript in `public/index.html`.
- Backend: `server.js`, built-in `http`, `crypto`, and filesystem APIs.
- Persistence: JSON file at `DATA_DIR/db.json`; uploaded images under `DATA_DIR/uploads`.
- Product stock: size-specific quantities (`S`, `M`, `L`, `XL`).
- Optional notifications: Telegram Bot API.

## Confirmed issue and repair
- **Cart drawer failure (confirmed):** `renderCart()` referenced `db.products` even though `db` was not defined in that function. Clicking the cart invoked this function before opening the drawer, causing a `ReferenceError`.
- **Repair applied:** `renderCart()` now obtains the catalog through `getDB()` and refreshes item prices before calculating and rendering totals.

## Additional observations from source audit
- The frontend contains overlapping/duplicate function declarations. Later declarations override earlier declarations; this should be consolidated carefully in a later checkpoint.
- The current product seed contains placeholder image identifiers for initial products; no actual product photography is included in the uploaded archive.
- Checkout currently supports cash on delivery only. Shipping is hard-coded (60 EGP, free above 1500 EGP).
- The current database is a JSON file, not SQLite/PostgreSQL. Persistent-volume hosting is required for reliable production persistence with this design.
- Current order API correctly derives line-item prices from server-side product records and decrements size-specific stock, but does not yet implement all requested payment, shipping, idempotency, return, and audit workflows.
- The requested AI sizing, fashion assistant, and virtual try-on are not present in the supplied source and have not been represented as working features.

## Tests executed
- `node --check server.js`: PASS
- `node --check database.js`: PASS
- Inline JavaScript syntax check: PASS
- Cart rendering unit test with stubbed DOM/data: PASS (live price refresh, cart item rendering, totals)
- Temporary-directory API initialization/data smoke test: PASS
- Temporary-directory order API smoke test: PASS (server-side price used despite client-supplied price; size-specific stock decremented)
- Static homepage HTTP delivery: PASS
- Real Chromium browser interaction test: NOT EXECUTED successfully; the environment blocked navigation with `ERR_BLOCKED_BY_ADMINISTRATOR`. This is an environment limitation, not a passing browser test.

## Not yet implemented
The remaining master-prompt phases are still pending, including the complete responsive hanger/photo experience, product detail improvements, configurable product-specific size charts and size recommendation, AI assistant, secure virtual try-on integration, full cart/checkout, repeat-purchase offer, InstaPay manual review, governorate shipping, order tracking/history, inventory ledger, wishlist/recommendations, moderated verified reviews, advanced coupons, official WhatsApp integration, returns/exchanges, full admin dashboard, RBAC/security hardening, accessibility/RTL audit, end-to-end tests, and deployment documentation.

## Data safety
- No database reset or destructive migration was performed.
- Smoke tests used a disposable temporary data directory.
- The project archive did not contain a `data/` directory or existing records.
- Before any schema migration on a populated installation, create and verify a backup and test the migration on a copy.

## Production status
**Not production-ready yet.** This checkpoint fixes the confirmed cart-opening root cause and verifies selected backend behavior. Full production readiness requires the pending implementation and tests listed above.

## Phase 2 — 2D hanging-clothes experience
- Replaced the Three.js/WebGL hanging-garment scene with a responsive horizontal photo rack built from the product's existing `image` field.
- Added a visible hanger silhouette above each garment, consistent card framing, contained image rendering, product name, and EGP price.
- Preserved horizontal drag interaction using Pointer Events and added smooth horizontal navigation buttons. A click without a drag opens the corresponding product route.
- Product detail rendering now uses the product's 2D image and no longer creates a 3D garment scene. Removed the Three.js CDN dependency and obsolete mesh/stage code.
- Simplified route handling so a product route is rendered once by the product-detail renderer instead of appending the former legacy gallery a second time.
- Existing product image identifiers and embedded image assets remain supported through the existing `src()` asset map. Existing `tex` fields are left untouched for backward compatibility; they are no longer used by the hanging rack.

### Phase 2 verification
- Inline frontend JavaScript syntax check: PASS (`node --check` on extracted inline script).
- Backend syntax checks (`server.js`, `database.js`): PASS.
- Temporary-data server startup and `/` delivery: PASS (HTTP 200).
- `/api/data` smoke test: PASS (four initial products returned with their existing IDs and image fields).
- Focused rack behavior test with a DOM stub: PASS (two product cards rendered, hanger and image markup present, click navigates to product, arrow scrolls horizontally).
- Full real-browser visual/gesture test: NOT COMPLETED. Chromium headless did not complete page navigation in this environment; no visual pass is claimed.

### Phase 2 limitations
- The archive contains its existing embedded product images, not a separate high-resolution photography library. The new rack displays the actual image configured on each product; it does not fabricate or generate product photography. Admin-uploaded product photography is required to guarantee the requested photographic realism and consistent studio quality for every SKU.
- The product detail page currently shows the existing product image and available size/stock controls. Color variants, product-specific size charts, related-product improvements, and the remaining master-prompt features are still pending.

## Phase 3 — Product-specific size charts and measurement recommendation
- Added backward-compatible `sizeChart` metadata per product. Existing records without this property are loaded with an empty chart; no guessed measurements are created and no product IDs or stock records are changed.
- Admin product creation and editing now support per-size chest, waist, shoulder, hip, height range, and weight range values. The server validates numeric bounds and rejects invalid charts.
- Product detail pages include a measurement assistant for height, weight, chest, waist, shoulder, and hip. It compares only values that exist in that product's configured chart and only considers sizes currently in stock.
- Recommendation output shows the nearest available size and relative chart deviation; it does not claim an AI confidence score or guaranteed fit. If no usable chart exists, the UI explicitly declines to guess.
- Manual size selection remains available.

### Phase 3 verification
- `node --check server.js`: PASS
- `node --check database.js`: PASS
- Inline frontend JavaScript syntax: PASS
- Temporary isolated server startup and homepage HTTP delivery: PASS
- Admin login and per-product chart save/read through API: PASS
- Invalid size-chart range rejected by server (HTTP 400): PASS
- Recommendation unit test chooses the nearest in-stock chart size: PASS
- Missing chart test confirms no fabricated recommendation: PASS
- Real-browser visual/accessibility/gesture test: NOT EXECUTED (browser navigation was blocked in this environment in Phase 2; no visual pass is claimed).

### Phase 3 limitations
- The recommendation is a deterministic chart comparison, not an external AI model. It requires the store admin to enter accurate manufacturer/body-size ranges for each product. It will not invent a chart for products whose measurements have not been supplied.
- Color variants are not yet implemented as independent stock dimensions; current inventory remains product + size.

## Phase 4 — bilingual catalog-backed shopping assistant
- Added a public `POST /api/assistantSearch` endpoint with per-client rate limiting and bounded input length.
- Added Arabic/English normalization, budget parsing (including Arabic-Indic numerals), supported color matching, and product-category intent matching for hoodies, sweatpants, and sets.
- Search results are derived only from active, non-deleted products with positive size-level stock. Budget, category, and detected color constraints are applied before returning results. The endpoint returns current server-side prices, available sizes, stock totals, and whether a product has a configured size chart.
- Added a responsive floating assistant panel in the storefront. Messages are rendered with DOM `textContent` rather than injecting customer or product text as HTML. Product cards open the matching product detail route.
- The assistant explicitly identifies itself as a catalog search/recommendation engine. No external generative AI API is configured, no AI-generated answer is claimed, and no unsupported fit, style, discount, or inventory claims are generated.

### Phase 4 verification
- `node --check server.js`: PASS
- `node --check database.js`: PASS
- Inline frontend JavaScript syntax check: PASS
- `node PHASE4_TEST.js`: PASS — Arabic search, English search, price ceiling, color matching, live stock filtering, no-result behavior, empty-input validation, Arabic-Indic numerals, and homepage widget delivery.
- Isolated HTTP integration tests ran against a temporary `DATA_DIR`; no project database or customer data was modified.
- Real-browser visual, keyboard, screen-reader, and touch testing: NOT EXECUTED. No visual-accessibility pass is claimed.

### Phase 4 limitations
- This is a deterministic bilingual catalog assistant, not a connected large language model. It supports explicit product/category/color/budget signals; free-form style interpretation and conversational memory are not implemented.
- Product color matching depends on color terms present in the actual product name/description/category. The catalog has no dedicated color-variant schema yet.
- The product schema currently stores size stock but not independent color-by-size inventory. The assistant does not invent color variants.
- External AI integration remains pending and would require server-side credentials, provider selection, consent/privacy review, and a tested deterministic fallback.

## Current release status after Phase 4
**Not production-ready.** The completed checkpoints are selected incremental repairs and additions only. Manual browser validation, full payment/shipping/order workflows, persistent deployment architecture review, security hardening, and end-to-end purchase tests remain outstanding.

## Phase 5 — deployment and browser-security baseline
- Added baseline HTTP response headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and same-origin isolation headers.
- Added `.env.example` with explicit production configuration guidance and placeholders only; no credentials or customer data are included.
- Added `.gitignore` entries for secrets, runtime data, uploads, logs, and dependency folders.
- Expanded deployment guidance for persistent storage, administrator bootstrap credentials, HTTPS, trusted proxy configuration, backup scope, and the current single-instance JSON persistence limitation.
- Added `PHASE5_TEST.js` to boot the server against a disposable data directory and verify homepage delivery and all configured security headers.

### Phase 5 verification
- `node --check server.js`: PASS
- `node --check database.js`: PASS
- `node PHASE3_TEST.js`: PASS
- `node PHASE4_TEST.js`: PASS
- `node PHASE5_TEST.js`: PASS — isolated server startup, HTTP 200 homepage, assistant widget delivery, and six response security headers.
- No live-browser visual, keyboard, screen-reader, or mobile gesture test was performed.

### Phase 5 limitations
- A strict Content Security Policy is not enabled because the current storefront still uses inline scripts and styles; enabling it without a nonce/hash migration would break functionality.
- These headers are a baseline, not a complete penetration test or production security certification.
- Gemini is not connected: the app still uses the local deterministic catalog assistant. No API key was supplied and no live provider call was tested.
- Virtual Try-On is not connected. The current Google Cloud Virtual Try-On documentation requires a Cloud project, API enablement, authentication, and billing; the feature must not be presented as free or active without a tested billing-aware implementation.

## Current release status after Phase 5
**Not production-ready.** The security/deployment baseline is improved and the existing automated suites pass, but the storefront still needs full order/payment/shipping workflows, real provider integrations, persistent transactional storage, browser-level QA, accessibility checks, and operational deployment validation.

## Phase 6 — Gemini assistant integration (2026-12-25)
- Added server-only Gemini Developer API integration through the supported `generateContent` REST endpoint; `GEMINI_API_KEY` is read only from the process environment and is never included in browser responses.
- Added `assistantChat` endpoint with per-IP throttling, a 15-second request timeout, bounded prompt/catalog context, and graceful fallback to the local deterministic catalog assistant when the key is absent or the provider errors.
- Product cards, prices, available sizes, and stock remain sourced from the local database response; generated prose cannot create product cards or alter checkout data.
- Updated storefront assistant copy and `.env.example`; documented setup and model/quota caveats in README.
- Tests: `node --check server.js`, PHASE3_TEST, PHASE4_TEST, PHASE5_TEST, and PHASE6_TEST all pass. PHASE6_TEST covers missing-key fallback, verified structured catalog results, and empty-input validation.
- Not yet verified: live Gemini call (requires the owner's API key), real-browser visual/mobile testing, and image-based Virtual Try-On. The existing endpoint uses `generateContent`; Google's current docs recommend Interactions API for new development while stating generateContent remains supported. A later migration can be considered after a live integration test.


## Phase 7 — Order lifecycle and inventory safeguards (2026-12-25)
- Added server-side order input limits: no more than 20 line items, positive safe-integer quantities, and a maximum of 50 units per product/size line group.
- Added explicit order-state transitions: Pending → Processing → Shipped → Delivered; cancellation is allowed only from Pending or Processing. Terminal states cannot be reopened or cancelled again.
- Stock is restored only when a valid cancellation transition occurs. This prevents a delivered order from being cancelled later and incorrectly increasing inventory.
- Added `PHASE7_TEST.js` to exercise invalid quantities, valid reservation, allowed transitions, blocked backward/terminal transitions, and exact stock restoration.
- Added `npm test` as the repeatable full automated test command.

### Phase 7 verification
- `node --check server.js`: PASS
- `node --check database.js`: PASS
- `node PHASE3_TEST.js`: PASS
- `node PHASE4_TEST.js`: PASS
- `node PHASE5_TEST.js`: PASS
- `node PHASE6_TEST.js`: PASS
- `node PHASE7_TEST.js`: PASS — quantity bounds, server-side stock reservation, order lifecycle enforcement, delivered-order cancellation rejection, and one-time stock restoration.
- All integration tests use disposable temporary data directories; the live `data/` directory is not included or modified.

### Remaining release gates
- Real-browser QA on mobile and desktop, including checkout, touch/drag behavior, and accessibility.
- Live Gemini verification with the store owner's API key and confirmed Google AI Studio quota/model availability.
- Production deployment validation with persistent storage, HTTPS, backup/restore rehearsal, and operational monitoring.
- A transactional database migration is still required before running multiple app instances or promising high-concurrency inventory safety.
- Virtual Try-On is intentionally excluded from the current scope.


## Phase 8 — API authorization regression coverage (2026-12-25)
- Added `PHASE8_TEST.js` to verify public data does not expose privileged Telegram/admin fields, unauthenticated callers cannot modify admin settings, customers cannot call admin product/settings/order-status endpoints, and customer responses omit password/reset hashes.
- Added negative tests for unknown API routes and GET requests to state-changing endpoints.
- Extended `npm test` to run the Phase 8 suite.

### Phase 8 verification
- `node PHASE8_TEST.js`: PASS — public/admin separation, role enforcement, sensitive-field redaction, unknown route handling, and method restrictions.
- Test uses an isolated temporary data directory and does not modify live store data.


## Phase 9 — Request and upload hardening
- Enforced API method/content-type rules, JSON parsing and object-shape validation, and a 6 MiB request-body ceiling.
- Added bounded PNG/WebP upload checks (2 MiB per image), container signature validation, and PNG dimension limits. These are format/signature checks, not a full image decoder.
- Escaped product metadata in generated share-preview HTML.
- Added PHASE9_TEST.js for malformed payloads, method restrictions, and upload validation. Full regression results are recorded with the release artifact.

## Phase 10 — Backup & Restore
- Added timestamped JSON snapshots with retention capped at 30 files.
- Added admin-only create/list/restore API actions; restore validates the backup filename and core database structure and snapshots the current database before replacement.
- Database writes use unique temporary files followed by atomic rename.
- Automated coverage verifies authorization, backup creation, restore behavior, invalid-name/path-traversal rejection, and pre-restore snapshot retention.
- Limitation: product uploads are stored separately and are not included in JSON database snapshots; deploy-time backup must include `data/uploads` as well.

## Phase 11 — Render deployment readiness
- Added a non-sensitive `/healthz` endpoint with writable data/uploads checks.
- Production now fails fast unless a valid admin email and a 12+ character admin password are supplied through environment secrets.
- Configured HTTP timeouts and graceful process shutdown for managed hosting.
- Added a Render Blueprint with persistent `/var/data` storage and a health check, plus a deployment runbook.
- Deployment remains unverified until the user connects a Git repository and supplies their own Render/Google secrets. Cloudflare requires a separate D1/R2 migration.

## Phase 12 — Database recovery hardening
- Added automatic recovery when `db.json` is malformed or fails schema validation: the application scans newest-first and restores the first valid timestamped backup using an atomic write.
- Corrupt/incompatible backup files are skipped; if no valid backup exists, startup fails closed with a clear Arabic error instead of silently creating an empty store.
- Added `PHASE12_TEST.js` for recovery, skipping invalid newest backups, and fail-closed behavior.
- Scope note: this recovery covers the JSON database only. Uploaded product images remain in `data/uploads` (or the configured persistent DATA_DIR) and require their own off-site backup strategy.


## Phase 13 — Full backup bundles
- Manual admin backup now packages db.json + uploads/ + SHA-256 manifest.
- Restore validates manifest paths, file sizes and hashes before swapping uploads; previous upload directory is rolled back if swap fails.
- Legacy DB-only backups remain supported. Automatic pre-save snapshots remain DB-only to avoid copying images on every mutation.
- Automated tests cover full backup/restore, tampered/missing image rejection, legacy restore and traversal rejection.

## Phase 14 — responsive UI and accessibility polish
- Added mobile/tablet breakpoints for navigation, catalog cards, filters, admin stats/tables, product details, and modal layouts, including narrow 320–350px screens.
- Added keyboard-visible focus states, a skip-to-content link, a keyboard-operable brand/home control, and accessible names for primary navigation, product search, and sorting.
- Added viewport safe-area support and improved touch target sizing while preserving RTL Arabic layout and reduced-motion support.
- Added `PHASE14_TEST.js` to the standard `npm test` suite.
- Validation: all Phase 3–14 automated tests pass. HTTP/browser visual validation was not completed in this environment; verify the storefront on actual Android/iOS and desktop browsers before release.


## Phase 15 — Customer checkout and admin order E2E
- Added `PHASE15_TEST.js`, an isolated HTTP end-to-end test using a temporary DATA_DIR.
- Verified storefront/checkout/admin-order UI delivery, invalid phone and size rejection, oversell protection, server-side order totals, stock reservation, order reference creation, admin lifecycle transitions, customer role restrictions, per-customer order privacy, cancellation restock exactly once, and duplicate cancellation rejection.
- Added Phase 15 to `npm test`.
- Test result: all Phase 15 end-to-end checks passed.
- No deployment, live customer data, or production account was used.

## Phase 16 — storefront source-level UI and accessibility audit
- Audited the actual Phase 15 HTML/CSS/inline JavaScript without resetting or migrating application data.
- Added explicit `type="button"` to all 18 static non-submit controls to prevent accidental form submissions when markup is later rearranged.
- Added an accessible Arabic name to the cart drawer close control and alternative text to product-detail and cart product images.
- Added safe-area inset padding for mobile devices with display cutouts/notches while retaining the existing viewport-fit setting and responsive breakpoints.
- Added `PHASE16_TEST.js` to validate static button types, image alternatives, Arabic RTL metadata, mobile safe-area and breakpoints, reduced-motion, skip navigation, visible focus, inline JavaScript syntax, checkout submit semantics, and key customer/admin views.
- Validation: `npm test` runs all Phase 3–16 suites. Real-browser visual QA is still not completed in this environment; these are source-level and automated integration checks, not a claim of pixel-perfect rendering on physical devices.


## Phase 17 — Security hardening
- Password hash verification now uses `crypto.timingSafeEqual` after strict hash-format validation.
- Bounded in-memory rate-limit tracking with periodic expiry cleanup.
- Password reset codes expire and are invalidated after five failed attempts; successful reset revokes existing sessions.
- Production responses add HSTS; API errors are non-cacheable and retain `nosniff`.
- Escaped user-controlled product, order, address, and review fields at storefront/admin HTML sinks.
- Added `PHASE17_TEST.js` with 13 security/source QA checks.


## Phase 18 — Commerce Rules & Checkout Integrity
- Added strict integer/range validation for product prices (maximum EGP 10,000,000), coupon percentages (0–90), coupon minimum order, and order totals (maximum EGP 100,000,000).
- Checkout now normalizes coupon codes and applies only structurally valid active discounts; subtotal, discount, shipping, and total are calculated server-side with safe-integer checks.
- Added PHASE18_TEST.js covering coupon bounds, non-finite/null payloads, case normalization, minimum-order threshold, shipping, and duplicate cart-line stock aggregation.
- Deployment remains intentionally deferred.


## Phase 19 — Egyptian governorate shipping (implemented)
- Added the canonical list of 27 Egyptian governorates to the API and checkout selector.
- Added a backward-compatible `settings.shipping` migration. Existing settings are merged; phone and policy are preserved. Defaults: EGP 60 per governorate and EGP 1,500 free-shipping threshold.
- Added an administrator-only `shipping` API operation and admin rate editor with integer/range validation. A zero threshold disables free shipping.
- Checkout requires a valid governorate and displays product subtotal, discount, governorate shipping and final total. The browser sends no trusted financial values; the order API calculates all amounts from database values.
- Orders persist governorate, delivery address, subtotal, discount amount, actual shipping amount and final total. Later rate changes do not alter historical order snapshots.
- Added `PHASE19_TEST.js`; updated legacy order fixtures in Phase 7, 15 and 18 to supply the now-required governorate.
- Verification: `npm test` PASS (Phase 3–19, including Phase 19 API/security/persistence scenarios); `node --check` PASS for server/database and inline storefront JavaScript.
- Browser-based visual testing was not executed in this environment. The existing project notes record prior browser automation restrictions; no visual browser pass is claimed.
- Database storage remains JSON at `DATA_DIR/db.json`; no destructive database recreation or data deletion was introduced.


## Phase 20 — Rack interaction polish and final regression pass (2026-12-26)
- Removed the capture-phase click handler that consumed the first touch/click on a garment merely to expand its preview. Product cards now open on the first tap/click; desktop mouse hover and keyboard focus continue to preview the garment.
- Re-ran the complete `npm test` suite after the change: PASS through Phase 19.
- Started the app with an isolated temporary data directory and confirmed the homepage responds with HTTP 200.
- Headless Chromium visual capture could not complete in this runtime, so physical-device/browser visual QA remains a release gate.
- The supplied archive contains no live product catalog or uploaded garment photos; populate products and upload real front/side images through the admin dashboard before evaluating the final clothing presentation.


## Phase 21 — Real-browser buying journey (2026-12-27)
- Added `E2E_BROWSER.js` (`npm run test:browser`, needs Playwright + Chromium; not part of `npm test`). It runs on a 390x844 phone viewport for the customer and 1280x800 for the admin, with all external network blocked.
- Journey covered: register, product page, add to cart, cart totals, checkout (governorate, address, phone), payment dialog, InstaPay receipt upload, admin approves transfer, customer sees approval, admin adds a product with an uploaded image, no broken local images, no console/page errors. Result: 18/18.
- Defects found in the browser and fixed in `public/index.html`:
  1. Mobile bottom dock (z-index 900) covered the cart's "checkout" button and the bottom of modals; overlays raised above it.
  2. Cart drawer was white with light text (dark theme targeted a non-existent `.cart-drawer` class); now uses theme colors.
  3. Cart said shipping was "free" before a governorate was chosen; now says it is calculated by governorate.
  4. Add-product modal had a stray `</div></details>` that pushed the save button outside the modal and squeezed it to ~175px on phones.
  5. Toast and assistant button were hidden behind the dock; toast moved to the top, assistant button moved above the dock.
  6. Coupon placeholder advertised codes that do not exist on a fresh database; receipt link was dark blue on a dark dialog; phone field had no label.
- Not covered: Safari/iOS, a real phone, rejected-transfer path, color-variant stock in the UI, Google Fonts and external images (blocked offline).

## Phase 22 — Payment rejection path and product page order (2026-12-27)
- Added `E2E_PAYMENT_REJECT.js` (part of `npm run test:browser`, 8/8): order reserves stock, admin rejects a transfer with a reason, customer sees the reason and re-uploads a receipt, status returns to review, admin cancellation restores stock, cancelled order offers no receipt upload.
- Product page: size picker, quantity and "add to cart" now sit directly under the price/stock; the long size assistant is a collapsible section below them (before, the buy button was ~1900px down on a phone).
- Still not covered: Safari/iOS and real devices, color-variant stock from the UI (the seeded catalog has no colored products), Google Fonts/external images (blocked offline).

## Phase 23 — Postgres storage mode (2026-12-28)
- `DATABASE_URL` switches storage to Postgres. State is one JSONB row in `app_state` with an optimistic version (a stale second instance exits instead of overwriting); images and receipts are rows in `files` (bytea); backups are rows in `backups`. The local disk is only a cache: missing files are restored from the database on first read.
- Entry point is `start.js` (`npm start`): connects first, then loads `server.js`. Without `DATABASE_URL` nothing changes (file mode, `node server.js` still works).
- API writes are acknowledged only after the database write completes (`store.flush()`); a failed write returns 503. SIGTERM flushes pending writes.
- `/healthz` does not touch the database (so Neon can sleep); `/healthz?deep=1` runs `SELECT 1`.
- New files: `PG_MODE_TEST.js` (uses `test-support/fake-pg`, a fake `pg` that persists to a JSON file, so it proves our logic but NOT real Postgres behavior), `PG_SMOKE_TEST.js` (run once against the real Neon database: `npm run test:pg-real`), `migrate-to-postgres.js`, `POSTGRES_DEPLOYMENT.md`, free `render.yaml` (old disk blueprint kept as `render.paid-disk.yaml`).
- Not verified: behavior against a real Postgres server (no Postgres or network in the build environment), Neon cold start timing, and the `pg` dependency install on Render.
