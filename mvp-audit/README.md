# MVP Store

1. ثبّت Node.js 18 أو أحدث.
2. `npm start` وافتح http://localhost:3000
3. بيانات الأدمن بتظهر في الشاشة السودا أول تشغيل بس (أو حدد ADMIN_EMAIL و ADMIN_PASSWORD).
4. كود الداتا بيز في database.js. البيانات والصور في فولدر data: خد منه نسخة احتياطية. للنشر استخدم HTTPS و NODE_ENV=production.
5. تيليجرام: اعمل بوت من @BotFather، ومن الرقم المستقبل اضغط Start، وبعدين من لوحة الأدمن "إشعارات تيليجرام".
6. لو الاستضافة وراها proxy حدد TRUST_PROXY=1. النسخ الاحتياطية في data/backup.

## Engineering checkpoint
See `ENGINEERING_PROGRESS.md` for the audit findings, completed repairs, test results, and remaining implementation phases. The hanging-clothes rack uses the existing product image field; upload real product photography through the admin product workflow for best visual quality.

## Product size charts
From the admin product create/edit form, enter only verified product size-chart values for each size. Chest, waist, shoulder, and hip are in centimeters; height ranges are in centimeters; weight ranges are in kilograms. Empty values are intentionally ignored. Customers can use the measurement assistant on a product page; it compares only against the chart saved for that product and does not fabricate a recommendation when chart data is missing.

## Phase 4 — Shopping assistant
The storefront includes a bilingual catalog-backed assistant. It searches active products and checks current size-level stock and server-side prices. It supports basic category, color, and budget filters in Arabic and English. This version is a deterministic local search engine, not an external generative-AI integration. It does not invent product details or size recommendations. Run `node PHASE4_TEST.js` to execute its isolated HTTP integration tests.

## Deployment baseline (Phase 5)
- Use a persistent writable volume for `DATA_DIR`; this app stores JSON data and uploaded product images there. Ephemeral serverless filesystems are not suitable for durable orders/inventory.
- Set `ADMIN_EMAIL` and a unique, long `ADMIN_PASSWORD` through the host's secret manager before first start. Do not rely on the one-time generated console password for a public deployment.
- Set `NODE_ENV=production` only behind HTTPS. The session cookie is marked `Secure` in production.
- Set `TRUST_PROXY=1` only if the trusted hosting proxy overwrites `X-Forwarded-For`; otherwise leave it disabled.
- Keep `.env`, `data/`, and uploaded customer/product files out of source control. Back up the complete `data/` directory, including `uploads/`, not just `db.json`.
- The app currently uses a single JSON file and is not designed for multiple concurrent app instances sharing a non-transactional filesystem. Use one app instance with persistent storage until the persistence layer is migrated and concurrency-tested.
- Current browser security headers include MIME sniffing protection, clickjacking protection, a restrictive referrer policy, permissions policy, and same-origin isolation headers. A strict Content Security Policy is deferred because the current HTML uses inline JavaScript and CSS; migrate those to nonce/hash-based policy before enabling CSP.
- Gemini is optionally connected server-side in Phase 6. Virtual Try-On is intentionally out of scope for the current release.


## Phase 6 — Gemini shopping assistant
- The shopping assistant can use the Gemini Developer API when `GEMINI_API_KEY` is configured in the server environment. The key is never sent to the browser.
- Set `GEMINI_MODEL` to a model enabled for your Google AI Studio project (default: `gemini-2.5-flash`). Model availability, quota, and pricing depend on Google's current terms and your project.
- If the key is absent, the request fails, or the service times out, the assistant falls back to the local catalog search. Product cards, prices, and available sizes always come from the store database, not from generated text.
- Obtain/manage a key at https://aistudio.google.com/app/apikey. Never paste the key into `public/index.html`, chat messages, or source control.
- The integration uses the supported Gemini `generateContent` REST endpoint; Google currently recommends the Interactions API for new development, while `generateContent` remains supported.


## Phase 7 — Order and inventory safeguards
- Orders accept at most 20 line items and enforce positive integer quantities with a per-size quantity cap. Stock and prices continue to be calculated by the server.
- Order statuses now follow an explicit lifecycle: Pending → Processing → Shipped → Delivered. Cancellation is allowed only from Pending or Processing. Delivered, Shipped, and Cancelled orders cannot be cancelled or moved backwards.
- Inventory is restored only on a permitted cancellation, preventing a delivered order from being cancelled later to create stock.
- Run `npm test` to execute syntax checks and the isolated Phase 3–7 test suites. Tests use temporary data directories and do not touch the store's live `data/` folder.


## Phase 8 — API authorization regression tests
- Added automated checks for public/admin data separation, customer/admin role boundaries, credential-field redaction, unknown API routes, and method restrictions.
- Run `npm test` to include the Phase 8 access-control suite.


## Phase 9 — Request and upload hardening
- API routes now enforce the expected method and JSON content type, reject malformed/non-object JSON payloads, and cap request bodies at 6 MiB.
- Product image uploads are limited to 2 MiB each, validate the declared format against PNG/WebP container signatures, and reject unreasonable PNG dimensions (signature-level checks, not a full image decoder).
- Product share metadata escapes user-controlled text before inserting it into HTML.
- Run `npm test` to execute the Phase 3–9 isolated regression suites.

## Phase 10 — النسخ الاحتياطي والاستعادة
- النسخ الاحتياطية تُحفظ داخل `data/backup` بأسماء مؤرخة، مع الاحتفاظ بآخر 30 نسخة.
- عمليات إنشاء النسخ وعرضها واستعادتها متاحة للأدمن المسجل فقط عبر `POST /api/backupCreate` و`POST /api/backupList` و`POST /api/backupRestore`.
- الاستعادة تتحقق من اسم الملف وبنية قاعدة البيانات، وتنشئ نسخة من الحالة الحالية قبل الاستبدال.
- Phase 13: زر النسخ الاحتياطي ينشئ حزمة كاملة تضم `db.json` ومجلد `uploads/` وملف `manifest.json` ببصمات SHA-256 لكل صورة. الاستعادة تتحقق من سلامة الملفات قبل استبدال صور المتجر، وتظل نسخ قاعدة البيانات القديمة قابلة للاستعادة.
- يحتفظ النظام بآخر 30 نسخة إجمالاً (كاملة أو قاعدة بيانات فقط). النسخ التلقائية قبل حفظ التغييرات تظل قاعدة بيانات فقط لتجنب نسخ الصور مع كل تعديل.
- احتفظ بنسخة خارج السيرفر وعلى وسيط منفصل. لا تعتمد على النسخ الموجودة على نفس القرص كخطة تعافٍ وحيدة.

## Phase 11 — Render production deployment
- Added `/healthz` for host health checks; it verifies that the data directory and uploads directory are writable without exposing store data.
- Added production startup guards requiring a valid `ADMIN_EMAIL` and an `ADMIN_PASSWORD` of at least 12 characters.
- Added bounded HTTP header/request/keep-alive timeouts and graceful SIGTERM/SIGINT shutdown handling.
- Added `render.yaml` with a Node web service, `/var/data` persistent disk, production environment, secret prompts, and health check configuration.
- Follow `RENDER_DEPLOYMENT.md` before deploying. The configured Starter service and 1GB disk are paid; Render Free filesystems are ephemeral and are not suitable for real store data.
- Cloudflare deployment requires a separate persistence/runtime migration (D1 + R2); do not upload this Node/JSON build as a static Pages site.
- Run `npm test` to execute all isolated regression suites through Phase 11.

### Phase 12 — استعادة قاعدة البيانات تلقائياً
إذا تلف ملف `db.json` أو أصبح غير صالح، يحاول النظام استعادته من أحدث نسخة احتياطية سليمة. يتجاهل النسخ التالفة، وإذا لم يجد نسخة صالحة يتوقف برسالة واضحة بدلاً من إنشاء متجر فارغ فوق البيانات التالفة. هذه الآلية تخص قاعدة البيانات؛ يجب الاحتفاظ بنسخة مستقلة من مجلد `uploads` للصور.


## Phase 13 — النسخ الاحتياطي الكامل
- إنشاء نسخة كاملة يدوية تشمل قاعدة البيانات وجميع ملفات الصور مع أحجامها وبصمات SHA-256.
- التحقق من manifest والمسارات والملفات قبل الاستعادة، ورفض الملفات المفقودة أو المعدلة.
- تجهيز مجلد الصور البديل قبل تبديله، مع محاولة إرجاع المجلد السابق عند فشل عملية التبديل.
- دعم استعادة نسخ JSON القديمة دون تغيير ملفات الصور.
- النسخ الموجودة على نفس القرص ليست حماية من فقدان القرص؛ احتفظ بنسخة خارجية مشفرة/محمية على وسيط أو خدمة منفصلة.

### Phase 14 — واجهة الموبايل وإمكانية الوصول
- تم تحسين توزيع الهيدر والقوائم والمنتجات والفلاتر والنوافذ على الشاشات الصغيرة، مع دعم عرض يبدأ من 320px.
- تمت إضافة تنقل بلوحة المفاتيح، ومؤشر واضح للعنصر المحدد، ورابط لتخطي القائمة إلى المحتوى، وتسميات مساعدة لعناصر البحث والترتيب.
- تم الحفاظ على اتجاه RTL ودعم تقليل الحركة حسب إعدادات الجهاز.
- شغّل `npm test` لتشغيل اختبارات المراحل 3 إلى 14.
- يلزم إجراء مراجعة بصرية على أجهزة ومتصفحات فعلية قبل الإطلاق؛ الاختبارات الآلية لا تغني عن ذلك.


## Phase 15 — اختبار رحلة الشراء وإدارة الطلبات

أضيف اختبار تكاملي يشغّل الخادم بقاعدة بيانات مؤقتة معزولة، ثم يتحقق من: تحميل المتجر وحقول إتمام الشراء ولوحة الطلبات، رفض رقم الهاتف والمقاس غير الصحيحين، منع تجاوز المخزون، إنشاء طلب وحساب الإجمالي على الخادم، حجز المخزون، تحديث حالات الطلب من Pending إلى Processing ثم Shipped ثم Delivered، منع العميل من تعديل الحالة، عزل طلبات العملاء، وإرجاع المخزون مرة واحدة فقط عند إلغاء طلب مسموح.

تشغيل كل الاختبارات: `npm test` (يتضمن PHASE15_TEST.js).

### Phase 16 UI audit
- Static non-submit buttons now declare `type="button"` explicitly.
- Product images in detail and cart views expose alternative text; the cart close control has an accessible name.
- Mobile safe-area insets are respected for devices with display cutouts.
- Run `npm test` to include the Phase 16 source-level UI checks.
- Note: automated source checks do not replace manual visual testing in current Android/iOS and desktop browsers.


### Phase 17 security hardening
- Password verification uses a constant-time comparison for the stored scrypt digest.
- Rate-limit memory is bounded and expired entries are periodically removed.
- Password reset codes expire and are locked after five incorrect attempts; resetting a password revokes the user's active sessions.
- Production responses include HSTS, and API errors are not cached.
- User-controlled content is HTML-escaped in the affected storefront and admin rendering paths.
- Run `npm test` to include Phase 17 security checks.


## Phase 18 — مراجعة منطق التجارة الإلكترونية
- التحقق من أسعار المنتجات كأعداد صحيحة موجبة وبحد أقصى 10,000,000 جنيه عند الإضافة والتعديل.
- رفض إجماليات الطلب غير الآمنة أو التي تتجاوز 100,000,000 جنيه.
- التحقق الصارم من كود الخصم والنسبة (0–90%) والحد الأدنى للطلب، مع تجاهل الأكواد غير المطابقة للشروط.
- توحيد حالة كود الخصم عند الشراء وحساب الخصم والشحن على الخادم.
- أضيفت اختبارات لحدود الخصم والسعر والإجمالي والشحن وتكرار سطور المنتج لمنع تجاوز المخزون.


## Phase 19 — Egyptian governorate shipping
- Checkout requires one of the 27 standardized Egyptian governorates.
- Shipping prices are stored under `settings.shipping.rates`; the free-shipping threshold is `settings.shipping.freeShippingMinimum`.
- First-run and legacy-database defaults are EGP 60 per governorate and EGP 1,500 for free shipping. Set the threshold to `0` to disable free shipping.
- Administrators manage rates from **إدارة أسعار الشحن** in the admin dashboard. The API enforces administrator authorization and validates integer, non-negative rates.
- The order endpoint recalculates subtotal, eligible discount, shipping and final total from server-side catalog and shipping settings. Historical orders retain `governorate`, `subtotal`, `discountAmount`, `shippingAmount` and `totalAmount` snapshots.
- Run `npm test` to execute the Phase 3–19 regression suite.
