# GraceLink Travel & Tourism: travel metasearch

Travellers search flights, hotels and other travel products, compare prices from affiliate partners, and are redirected to the partner to book. GraceLink earns commission through affiliate tracking. Partners are connected from the admin panel without code changes or redeploys; Travelpayouts (Aviasales) is built in.

```
apps/web       Public site (Astro, static) + admin panel (Preact SPA at /admin) → Cloudflare Pages
apps/api       Backend (Hono on a Cloudflare Worker) + D1 database          → Cloudflare Workers
packages/core  Shared engine: normalized schema, templates, JSONPath/XPath mapping,
               SSRF-safe HTTP, auth (API key/Bearer/Basic/OAuth2/HMAC), generic connector,
               Travelpayouts adapter, merge/de-dupe/sort
examples/      Connector export files used in the guide below
```

See [REPORT.md](REPORT.md) for the stack decision, the normalized schema, Travelpayouts findings, placeholders and recommended next partners.

## How it fits together

```
Browser ──► Cloudflare Pages (static pages + /admin)
              └─ /api/*  Pages Function ──(service binding, same origin)──► Worker "gracelink-api"
                                                                              ├─ D1 (connectors, encrypted secrets, clicks, conversions, logs, CMS)
                                                                              ├─ Cache API (search + provider caches)
                                                                              └─ partner APIs (parallel, rate-limited, time-boxed)
```

- `POST /api/search` calls every enabled connector for the category in parallel, skips the ones that are slow, failing or rate-limited, converts currencies, merges duplicates (keeping the cheapest and listing the others as alternatives), caches the merged result and stores it for 6 hours so redirects can be rebuilt on the server.
- `GET /api/go/:searchId/:offerId` builds the partner deep link on the server with a fresh sub-ID, checks the host against the connector's allow-list, logs the click and answers with a 302. Failed redirects are logged and sent to `/redirect-error/`.
- `GET|POST /api/postback/:connectorId/:token` receives conversion and commission postbacks and matches them to clicks by sub-ID.
- A cron trigger every 15 minutes updates connector health and prunes old logs.

## Local development

Requirements: Node 22+ (the dev server uses the built-in `node:sqlite`).

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
# put a key in ENCRYPTION_KEY:  openssl rand -base64 32
# set DEV_ALLOW_PRIVATE_NETWORK=true if you want to try the local mock partner

npm run dev:api        # API on http://localhost:8787 (Node + SQLite file apps/api/dev.sqlite)
npm run dev:web        # site on http://localhost:4321, /api proxied to :8787
npm run mock --workspace apps/api   # optional: fake hotel partner on :8790 (needs X-Api-Key: demo-key)
#   it also mocks Tamreer (Muqeem visa checks): set DEV_TAMREER_BASE=http://localhost:8790 in apps/api/.dev.vars, then use App ID TestApp1 / App Key test-app-key-123
```

Open http://localhost:4321/admin/, enter the `SETUP_TOKEN` from `.dev.vars`, and create the super admin.

To run the real Workers runtime locally instead: `npm run db:migrate:local --workspace apps/api` then `npm run dev:worker --workspace apps/api`.

Checks:

```bash
npm test               # 37 tests: engine, mapping, SSRF, auth, Travelpayouts adapter, API end to end
npm run typecheck      # core, API, site and the Pages Function
npm run build:web
```

The same checks run on GitHub Actions (`.github/workflows/ci.yml`) for every pull request and every push to `main`. CI also bundles the API Worker with `wrangler deploy --dry-run` (no deployment, no Cloudflare credentials needed).

## Configuration

### Backend Worker (`apps/api/wrangler.jsonc`)

Non-secret variables (`vars`):

| Variable | Example | Purpose |
|---|---|---|
| `ENVIRONMENT` | `production` | `development` relaxes cookie names for localhost only |
| `PUBLIC_SITE_URL` | `https://gracelinktravel.com` | Origin of the public site: used in postback URLs, redirect-error links and the admin Origin check. **Set your real domain.** |
| `ALLOWED_ORIGINS` | *(empty)* | Comma-separated extra origins allowed for CORS. Leave empty when the site calls the API through the Pages proxy (recommended). |

Secrets (set with `wrangler secret put`, never in files):

| Secret | Purpose |
|---|---|
| `ENCRYPTION_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts partner keys and tokens at rest (AES-256-GCM). Keep a backup: secrets saved with it cannot be read without it. |
| `SETUP_TOKEN` | One-time token required to create the first super admin. |
| `IP_HASH_SALT` | Salt for hashing IP addresses in logs (no raw IPs are stored). |

Bindings: D1 database `DB`, Rate Limiting `RL_PUBLIC` (60 requests/minute per IP on public endpoints, on top of the admin-configurable per-minute search limit), cron `*/15 * * * *`.

Partner credentials are **not** environment variables. They are entered in the admin panel, encrypted, shown masked, and never sent to the browser.

### Site (`apps/web`)

Build-time variables (Cloudflare Pages → Settings → Variables, or your shell):

| Variable | Example | Purpose |
|---|---|---|
| `SITE_URL` | `https://gracelinktravel.com` | Canonical URLs, sitemap, hreflang |
| `API_BUILD_URL` | `https://gracelink-api.<account>.workers.dev` | Where the build reads CMS content, popular routes and cached prices for pre-rendered pages. Without it the build uses the default content in `packages/core/src/content-defaults.ts`. |
| `PUBLIC_API_BASE` | *(empty)* | Only if the browser must call the API on another origin. Leave empty to use the same-origin `/api` proxy. |
| `API_DEV_URL` | `http://localhost:8787` | Local dev proxy target |

**Logo.** The GraceLink Travel & Tourism logo (English only, without the Arabic line) lives in `apps/web/public/brand/`. The globe and plane are animated: the earth turns slowly and the plane flies round it with its gold trail streaming out behind it, passing behind the globe and back in front. This is plain SVG and CSS (`apps/web/src/lib/logo-mark.ts`, `src/styles/logo-mark.css`), with no JavaScript loop. For visitors whose device asks for reduced motion, the logo stands still. Speeds: the globe turns once in 60 s (`.glm-spin` in the CSS) and the plane and its trail circle once in 16 s (`DUR` in `logo-mark.ts`, where `TRAIL_LEN` and `TRAIL_WIDTH` set the trail's length and thickness).

| File | Used for |
|---|---|
| `earth-gold.webp`, `earth-white.webp` | The turning world map inside the globe (gold for dark backgrounds, white for the blue version). Natural Earth map data, public domain. |
| `plane-gold.webp`, `plane-blue.webp` | The orbiting plane, pointing right |
| `wordmark-gold.webp` | "TRAVEL & TOURISM / GRACELINK" next to the globe: site header and admin sidebar |
| `wordmark-gold-tag.webp` | The same with "THE NAME YOU CAN TRUST": site footer |
| `wordmark-blue-tag.webp` | Blue and gold text: admin sign-in, with the blue globe |
| `gracelink-logo.png` | Still logo for search engines (structured data) |
| `favicon-32.png`, `favicon-192.png`, `apple-touch-icon.png` | Browser tab and home-screen icons |

**Home page opening.** The home page opens in space, with a close-up of the Earth at night and the Sun about to rise over its edge. The page title is shown over it, and the section stays pinned while scrolling moves the scene in three chapters:
1. **"Wake up to the whole world":** the Sun rises over the edge of the Earth, above the city lights of Egypt, Arabia and Europe.
2. **"Follow the sun":** the camera pulls back and the Sun swings round until daylight reaches Arabia.
3. **"Touch down anywhere"** (twice as long as the others): the camera zooms in on Arabia, dives through the atmosphere and a deck of clouds, and comes out below them close to the ground, turning to look up into the sky. By day it is a blue sky with drifting clouds; by night the Sun sets during the dive, through dusk to a starry sky with clouds lit softly from below by the city (see **Day and night** below).

The menu bar stays fixed at the top of the screen on every page. Over the opening it is see-through with a light shadow behind it; once the content after the picture reaches it, or as soon as any other page scrolls, it gets a dark background (`.site-header` in `global.css`, script at the end of `Base.astro`). The Earth also keeps turning slowly by itself (a full turn in 4 minutes), even while nobody scrolls. At the end the picture slides up to fill the top half of the screen and the search box rises into the lower half. The top edge of the search box is a runway: a strip of asphalt with side stripes, edge lights, a dashed centre line, threshold markings at both ends and aiming points ("home: the search box's top edge is a runway" in `global.css`). The search box is transparent glass with a dark edge and shadow (`.search-card` in `global.css`, on every page), and every button and field in it is blurred glass too. On the home page the picture shows through behind the whole box: it slides up less where the box is tall (phones), so it still reaches below the box (`SLIDE` and `BELOW_BOX` in `journey.ts`; the page background starts at `--reveal`). From there the page scrolls normally, with picture, menu and search together forming the page's header.

**Day and night.** The public site has a light theme by day and a dark one by night, following whether the Sun is up where the visitor is:
- **How it decides:** a small script at the top of `Base.astro` works out the Sun's height for the visitor's location and the current time before the page is drawn, so the page never flashes the wrong colours. It switches at sunrise and sunset (the Sun's top edge on the horizon), checking again every minute and whenever the tab comes back into view, and the colours fade across.
- **Where the visitor is:** in order: the location Cloudflare gives from their IP address (asked once a week from `/api/geo`, answered by the Pages Function and kept only in the visitor's own browser, not on the server); before that answer, the main city of their device's time zone (a list of about 80 common zones); otherwise a rough guess from the time zone's offset and region. Nothing asks the visitor for permission. On your own server there is no IP location, so the time zone is used.
- **What changes:** light theme: cream page, white cards, navy text, light frosted glass with navy selected buttons. Dark theme: night-sky navy page, deep blue cards, light text, gold for links, highlights and selected buttons, and smoky dark glass. The opening's last chapter ends in the matching sky, and if the theme turns while the visitor is watching, the sky fades across too. The admin panel keeps its own light look.
- **Settings:** the colours of each theme are at the top of `global.css` (`:root` for day, `[data-theme="dark"]` for night). Add `?theme=day` or `?theme=night` to any page address to see one regardless of the time.

- **How it is drawn:** live, in the browser, with WebGL2 (`apps/web/src/scripts/space-scene.ts` and `space-shader.ts`). Nothing is a video or a frame sequence, so the picture is sharp on every screen, from a phone to a 4K monitor, and fits any shape: wide screens see the Earth to the right of the text, tall screens see it below. It has day and night sides, clouds and their shadows, city lights, ocean glints, a glowing atmosphere, the Sun with its glare and stars; close to the ground, a blue sky by day, or by night a sunset turning to a starry sky with the city's glow on the horizon, and a layer of clouds (`CLOUD_ALT` in `space-shader.ts`): a deck seen from above, mist while passing through it, and clouds seen from below, grey-bottomed with bright edges by day and lit warmly by the city at night.
- **Maps** (`apps/web/public/space/v1/`): Earth day map at 2K, 4K and 8K, night lights and clouds at 2K and 4K. A light 2K set (about 0.7 MB) loads first, after the page has finished loading. Sharper maps follow only when the screen can show the difference and the device has the memory: 8K only on screens large enough and devices reporting at least 8 GB, nothing beyond 2K on 2G/3G connections. Made from the sources by `python3 tools/make-space-assets.py <source folder>` (needs Pillow).
- **Credits:** Earth day, night and cloud maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, based on NASA imagery). CC BY needs the credit shown, so it is in the site footer.
- **Speed:** the first paint is a still image of the opening (`still-wide-*.webp` and `still-tall-*.webp`, 34–88 KB), the page's largest element. The scene starts after the load event and replaces the still image when its first frame is drawn. It draws only while something moves and the section is on screen, caps pixel density at 2 and the canvas at 3840 × 2160 pixels, and draws fewer pixels by itself if a device cannot keep up. `/space/v1/*` is cached for a year, so a new version of the maps or stills goes in a new folder (`v2`).
- **Stills:** after changing the scene, remake them from the scene itself with `node tools/make-space-stills.mjs` while `npm run dev:web` runs (see the comment at the top of the file for the Playwright set-up).
- **Fallback:** without WebGL2 the still image stays and the captions still follow the scroll. Without JavaScript, with reduced motion or with Data Saver on, the top of the page is a still banner with the title and the search box right below it.
- **Text:** the title and subtitle come from the CMS banner, or from `hero.*` in `apps/web/src/lib/i18n.ts`. The captions and "Scroll to explore" are `journey.*`. All of them can be overridden on the admin Translations page.
- **Earth spin and clouds:** `SPIN_RATE` in `space-scene.ts` sets the spin speed in degrees per second. The spin slows to a stop as the camera comes down into the sky, and from there the low clouds drift slowly and change shape instead (`WIND`). While only the spin or the clouds move, the scene draws about 30 times a second, and never off screen or in a background tab. The Sun's path for the day and night endings is `SUN_ANGLE_DAY` and `SUN_ANGLE_NIGHT`.
- **Timing:** the opening takes four screen heights of scrolling (`--screens` on the section in `Journey.astro`): one each for the first two chapters, two for the dive. The landing takes half a screen (`LANDING` in `journey.ts`), and where each chapter starts is `BOUNDS` in `journey.ts`. `SLIDE` in `journey.ts` sets how far the frozen picture slides up. The camera, Earth and Sun follow keyframes at the top of `space-scene.ts`.

## Deployment

There are two ways to run it:
- **Your own server:** see [deploy/server/README.md](deploy/server/README.md). It runs on one Linux server with Docker, like the one behind labayak.com. `./setup.sh <domain>` then `./deploy.sh`, and Caddy handles HTTPS. It can also sit behind a reverse proxy that is already on the server.
- **Cloudflare:** the steps below. The test server already runs this way; see [Test server (staging)](#test-server-staging).

### 1. Backend: Cloudflare Worker + D1

```bash
cd apps/api
npx wrangler login
npx wrangler d1 create gracelink            # copy the database_id into wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put ENCRYPTION_KEY      # openssl rand -base64 32
npx wrangler secret put SETUP_TOKEN         # a long random string
npx wrangler secret put IP_HASH_SALT        # another random string
# edit "vars" in wrangler.jsonc: PUBLIC_SITE_URL = your site origin
npm run deploy
```

### 2. Site: Cloudflare Pages

The site is static. `/api/*` is served by the Pages Function in `apps/web/functions/api/[[path]].ts`, which forwards to the Worker through a **service binding** named `API` (declared in `apps/web/wrangler.toml`). Same origin means the admin session cookie can be `SameSite=Strict` and no CORS is needed.

Direct upload (simplest):

```bash
npm install
SITE_URL=https://gracelinktravel.com API_BUILD_URL=https://gracelink-api.<account>.workers.dev npm run build:web
cd apps/web && npx wrangler pages deploy dist --project-name gracelink-web
```

Git integration (needed for the admin "Rebuild site" button, because Pages deploy hooks only exist for Git-connected projects):

- Root directory: `apps/web`
- Build command: `cd ../.. && npm ci && npm run build:web`
- Build output directory: `dist`
- Variables: `SITE_URL`, `API_BUILD_URL`, and `NODE_VERSION=22`
- Service binding: Settings → Bindings → Service binding `API` → `gracelink-api` (or keep it in `wrangler.toml`)
- Then create a deploy hook (Settings → Builds → Deploy hooks) and paste it in **Admin → Settings → Site rebuild**.

Add your custom domain to the Pages project, open `https://<domain>/admin/`, enter `SETUP_TOKEN` and create the super admin.

### 3. First configuration in the admin panel

1. **API connectors → Aviasales (Travelpayouts)**: enter your Partner ID (marker), save the API token, run **Test request**, then switch it on.
2. **Settings**: check currencies and replace the placeholder exchange rates (only SAR/USD is a real peg).
3. **Content**: review contacts, popular routes (shown as related routes on route pages) and destinations (their own pages), add Travelpayouts widget script URLs if you want widgets, then **Rebuild site**. The home page no longer lists deals, popular routes or destinations; deals saved in the admin are kept but not shown.
4. **Users & audit**: add managers (manage connectors, content, settings) and viewers (read-only).
5. **GraceLink fares** (optional): flights your own team issues, booked over WhatsApp. See the next section.
6. **Visa services** (optional): KSA exit/re-entry and related requests, sent to your team on WhatsApp, and instant visa checks through Muqeem's Tamreer API. See [Visa services](#visa-services-ksa-visa-requests-on-whatsapp-and-instant-visa-checks).
7. **Hotel APIs** (optional): connect hotel partners: LiteAPI in one click, or any other hotel API with the wizard. See [Hotel APIs](#hotel-apis).

Updating an existing deployment: run `npm run db:migrate:remote` in `apps/api` before `npm run deploy`, so new migrations (such as `0002_own_booking.sql`, `0003_visa_requests.sql` and `0004_tamreer.sql`) are applied.

## Test server (staging)

A live test copy of the whole platform runs on Cloudflare, separate from production. It rebuilds by itself on every push to any branch except `main`.

| Part | Where | What it uses |
| --- | --- | --- |
| Site | `https://claude-gracious-feynman-8ixz.gracelink-web.pages.dev` (Pages project `gracelink-web`, preview deployments) | `[env.preview]` in `apps/web/wrangler.toml` binds `/api` to the staging Worker |
| Admin | the site's `/admin/` | first run asks for the staging `SETUP_TOKEN` |
| Backend | `https://gracelink-api-staging.gracelink.workers.dev` (Worker `gracelink-api-staging`) | `env.staging` in `apps/api/wrangler.jsonc` |
| Database | D1 `gracelink-staging` (Western Europe) | its own data: connectors, keys, users, clicks and content are not shared with production |

How it works:

- **Site builds (Cloudflare Pages Git integration):**
  - Root directory `apps/web`, build command `cd ../.. && npm ci && npm run build:web`, output `dist`.
  - Every branch except `main` gets a preview deployment. The address is the branch name shortened to 28 characters, followed by `.gracelink-web.pages.dev`.
  - Production deployments of `main` are switched off until production is set up.
- **Backend builds (Workers Builds):** the trigger "Staging (every branch except main)" runs `npm ci` and then `npm run deploy:staging` (in `apps/api`). That applies new database migrations first, then deploys.
- **Test-site builds stay out of search engines:** a Pages build of any branch other than `PRODUCTION_BRANCH` (default `main`) adds `noindex` to every page, serves a `robots.txt` that blocks everything, and reads its build data from the staging API. `SITE_NOINDEX=1` does the same for any other build. Cloudflare also sends `X-Robots-Tag: noindex` on preview addresses.
- **Secrets:** the staging Worker has its own `ENCRYPTION_KEY`, `IP_HASH_SALT` and `SETUP_TOKEN`, set on Cloudflare only. Keys saved in the staging admin can't be read by production, and the reverse is true too.
- **Your current live site isn't touched:** the `gracelink-website` Worker and your DNS are left alone.

Deploying by hand instead (needs `npx wrangler login`): `npm run deploy:staging --workspace apps/api` for the backend, and `SITE_NOINDEX=1 API_BUILD_URL=https://gracelink-api-staging.gracelink.workers.dev npm run build:web && cd apps/web && npx wrangler pages deploy dist --project-name gracelink-web --branch staging` for the site.

Testing from another branch: its site address will differ. Change `PUBLIC_SITE_URL` in `env.staging` (used for click-tracking redirects and postback links) if you want that branch to be the main test site.

Want the test site private? In the Pages project, under Settings → General → Access policy, switch on Cloudflare Access for preview deployments. Only people you allow by email can then open it.

## GraceLink fares: flights issued by your team, booked over WhatsApp

[العربية](#بالعربية-أسعار-جريس-لينك-والحجز-عبر-واتساب) · the same guide in Arabic is below.

Some flights can be sold by the GraceLink team instead of a partner. The traveller picks the flight on the site, presses **Book with GraceLink on WhatsApp**, and WhatsApp opens with the flight details and a reference code already written. They press send, and your team takes it from there (confirming the fare, payment and ticketing happen outside the site).

Set it up in **Admin → GraceLink fares** (managers and super admins):

1. Switch it **on** and enter the WhatsApp number that receives requests (international format, for example `+966 55 043 0050`). Leave it empty to use the WhatsApp number from **Content → Contact details**. Save.
2. **Own fares**: add the fares you sell. Each fare has an airline, route (airport or city code: `LON` matches `LHR`, `LGW` and so on), round trip or one way, cabin, a window of departure dates, outbound and return flight numbers and times, price per adult (child price optional, infant price optional), currency, baggage and a short note in English and Arabic. On a matching search the fare shows as an offer from **GraceLink Travel** with an **Issued by GraceLink** badge. The total is worked out from the per-traveller prices.
3. **Rules**: mark partner results your team can also ticket, by airline, origin and destination (an empty list means any). Matching partner offers keep **Book on [partner]** (you still earn the affiliate commission) and get a second button, **Or book with our team on WhatsApp**.
4. **WhatsApp requests**: every press of a WhatsApp button is logged with its reference code, the flight, travellers and the price the traveller saw. Find the reference from the WhatsApp chat, then set the status (new, contacted, ticket issued, cancelled) and a note such as the PNR. The dashboard shows the number of requests and how many were issued.

Changes apply to searches straight away, with no rebuild. Nothing about this setup (the WhatsApp number, fares or rules) is published in the public content API; the number only appears in the redirect a traveller asks for.

Things to know:

- A request is logged when the traveller presses the button, before they press send in WhatsApp, so some requests will have no matching chat.
- The site shows the fare as entered; it does not check seat availability. Keep the date windows and prices current, and confirm with the traveller before issuing.
- The link uses `https://wa.me/<number>?text=…`, which works with the WhatsApp app or WhatsApp Web and needs no WhatsApp Business API account.

An Arabic version of this section follows.

<div dir="rtl" lang="ar">

### بالعربية: أسعار جريس لينك والحجز عبر واتساب

يستطيع فريق جريس لينك بيع بعض الرحلات بنفسه بدلاً من الشريك. يختار المسافر الرحلة في الموقع ويضغط زر **احجز مع جريس لينك عبر واتساب**، فيفتح واتساب برسالة جاهزة فيها تفاصيل الرحلة ورقم مرجعي. يضغط المسافر «إرسال»، ثم يتولى فريقكم الباقي. تأكيد السعر والدفع وإصدار التذكرة كلها تتم خارج الموقع.

يتم الإعداد من صفحة **GraceLink fares** في لوحة الإدارة، وهي متاحة لحسابات Manager و Super admin. لوحة الإدارة باللغة الإنجليزية، لذلك كُتبت أسماء الحقول والأزرار أدناه كما تظهر فيها.

1. **التفعيل ورقم واتساب:** شغّل المفتاح في أعلى الصفحة، وأدخل الرقم الذي يستقبل الطلبات في حقل **WhatsApp number for booking requests** بالصيغة الدولية، مثل <span dir="ltr">`+966 55 043 0050`</span>. إذا تركت الحقل فارغاً يُستخدم رقم واتساب المحفوظ في **Content ← Contact details**. ثم اضغط **Save**.
2. **Own fares (أسعاركم الخاصة):** أضف كل سعر تبيعونه بزر **+ Add**. لكل سعر: شركة الطيران، والمسار (رمز مطار أو مدينة، فرمز `LON` يشمل `LHR` و `LGW` وغيرهما)، وذهاب وعودة أو ذهاب فقط، والدرجة، وفترة تواريخ المغادرة، وأرقام الرحلات وأوقاتها ذهاباً وعودة، وسعر البالغ (سعر الطفل وسعر الرضيع اختياريان)، والعملة، والأمتعة، وملاحظة قصيرة بالعربية والإنجليزية. عند بحث مطابق يظهر السعر عرضاً من **GraceLink Travel** عليه شارة **صادرة من جريس لينك**، ويُحسب الإجمالي من أسعار المسافرين.
3. **Rules (القواعد):** حدّد عروض الشركاء التي يستطيع فريقكم إصدارها أيضاً، حسب شركة الطيران ومطار أو مدينة المغادرة والوصول. القائمة الفارغة تعني «أي». يبقى في هذه العروض زر **احجز عبر [اسم الشريك]**، فتبقى عمولة الإحالة محسوبة لكم، ويُضاف زر ثانٍ: **أو احجز مع فريقنا عبر واتساب**.
4. **WhatsApp requests (طلبات واتساب):** تُسجَّل كل ضغطة على زر واتساب مع رقمها المرجعي والرحلة وعدد المسافرين والسعر الذي رآه المسافر. ابحث عن الرقم المرجعي الوارد في محادثة واتساب، ثم اضغط **Update** واختر الحالة: New (جديد)، أو Contacted (تم التواصل)، أو Ticket issued (صدرت التذكرة)، أو Cancelled (ملغى)، وأضف ملاحظة مثل رقم الحجز PNR. تعرض لوحة التحليلات عدد الطلبات وعدد ما صدرت تذاكره منها.

تظهر التغييرات في نتائج البحث فوراً دون إعادة بناء الموقع. ولا يُنشر شيء من هذا الإعداد (رقم واتساب والأسعار والقواعد) في واجهة المحتوى العامة؛ يظهر الرقم فقط في رابط التحويل الذي يطلبه المسافر بنفسه.

ملاحظات:

- يُسجَّل الطلب لحظة ضغط المسافر على الزر، قبل أن يضغط «إرسال» في واتساب، لذلك قد لا تجد لبعض الطلبات محادثة مقابلة.
- يعرض الموقع السعر كما أدخلتموه ولا يتحقق من توفر المقاعد. حدّثوا الأسعار وفترات التواريخ باستمرار، وأكّدوا مع المسافر قبل إصدار التذكرة.
- الرابط بصيغة <span dir="ltr">`https://wa.me/<number>?text=…`</span>، ويعمل مع تطبيق واتساب أو واتساب ويب، ولا يحتاج إلى حساب WhatsApp Business API.

</div>

## Visa services: KSA visa requests on WhatsApp and instant visa checks

[العربية](#بالعربية-خدمات-التأشيرات) · the same guide in Arabic is below.

The site has a visa page (`/visa/` and `/ar/visa/`). It is linked in the header and the footer, and on the homepage when the service is on. A resident picks a service (exit/re-entry single or multiple, extension, final exit, or a status inquiry), enters their name and mobile number, and presses **Send to our team on WhatsApp**. The iqama number, nationality, visa duration, travel date and notes are optional. WhatsApp opens with the request and a reference code such as `VSP0U0M7DXWJ`; they press send and your team takes it from there.

Set it up in **Admin → Visa services** (managers and super admins):

1. Switch it **on**, enter the WhatsApp number that receives visa requests (empty = the contact WhatsApp number), and keep or change the official check link. Save.
2. **Services**: edit the names and descriptions in English and Arabic, reorder them, hide some, or add your own. No fees are built in; add a price note if you want to show them. Turn on **Ask for the visa duration** for services that need it. A link can preselect a service: `/visa/?service=final_exit`.
3. **Requests**: every request is listed with its reference, service, name, mobile number, the last 4 digits of the iqama number and the other details. Set the status (new, contacted, in progress, done, cancelled), add a team note, and delete requests you no longer need.

Privacy: the full iqama number only goes into the traveller's own WhatsApp message; the database keeps the last 4 digits. The form asks for consent to keep the name and mobile number, has a hidden spam trap, and allows 10 requests a minute per visitor. Every status change and deletion is in the audit log.

### Instant visa checks with Muqeem's Tamreer API

Tamreer is the API of Muqeem's Visa Validity Portal (vv.muqeem.sa → **Direct Integration (API)**). It answers whether a person can enter Saudi Arabia on their visa:

- **Residents:** the exit/re-entry visa, looked up by iqama number or visa number plus one matching detail (passport number, birth date, iqama or visa expiry date, or the other number).
- **Visitors:** the visit visa, looked up by visa number or border number plus birth date.

It does not issue or extend visas; those requests still come to your team through the form above. The platform follows "Tamreer REST Services – Integration Guide" v1.2: sign-in with App ID and App Key, then `er/check` and `visit/check` with the token.

Set it up in **Admin → Visa services → Muqeem check**:

1. On vv.muqeem.sa, open **Direct Integration (API)**, add an application (or use yours) and copy its **App ID** and **App Key**.
2. Paste them under **App ID and App Key** and press **Save keys**. They are encrypted, shown only masked, and never sent to the website. Press **Test sign-in**.
3. Switch **staff can run checks** on, keep **Environment: Test**, and save. Try **Check a visa for a customer** with the guide's test data, for example iqama `2000000001` with birth date `1999-01-02` (can enter) or iqama `2000000000` with passport `AA1234567` (cannot enter).
4. Set the **Daily limit** (all checks, protects your prepaid balance) and switch **Environment** to **Live** when you are ready.
5. Optional: switch on **Website visitors can check a visa**. A "Check a visa now" form then appears on the visa page. Visitors see whether the visa lets them enter, plus its status, type and dates. They don't see the name, passport number or birth date. Each visitor gets a limited number of checks per hour (5 by default). After a check, **Ask our team for help** opens the request form with the service you choose (default: extend an exit/re-entry visa).

What to know:

- **Cost:** each check is billed by Tamreer from your prepaid package. Tamreer's published fees run from SAR 3.00 down to SAR 0.50 per check depending on the package, plus VAT, and are marked as subject to final approval. Checks are never retried automatically.
- **Public checks:** check that your Tamreer terms allow offering checks to the public before you switch them on. Tamreer's service profile names airlines and ground handlers as its users.
- **Privacy:** the **Check log** keeps the last 4 digits, the result and the time; no names, passports or birth dates. Answers are never written to the logs.
- **Unconfirmed:**
  - **Test sign-in:** the guide lists the sign-in path on both hosts. A probe without keys showed only the production one answering as a public sign-in, so test checks sign in on the production host. Switch **Test: sign in on** if yours works differently.
  - **No match:** the guide doesn't show the answer when nothing matches; the platform treats a `success: false` answer as "not found".

**Muqeem's other API.** Elm also sells Muqeem's main API to establishments, directly and through Rabet, for passport operations on residents under their own sponsorship: issuing, extending and cancelling exit/re-entry visas, final exit, and iqama services. That is the sponsor's back office, not part of this platform.

<div dir="rtl" lang="ar">

### بالعربية: خدمات التأشيرات

في الموقع صفحة للتأشيرات (<span dir="ltr">`/ar/visa/`</span>)، وروابطها في أعلى الموقع وأسفله، وفي الصفحة الرئيسية عند تفعيل الخدمة. يختار المقيم الخدمة (خروج وعودة مفردة أو متعددة، أو تمديد، أو خروج نهائي، أو استعلام عن حالة تأشيرة)، ويكتب اسمه ورقم جواله، ثم يضغط **أرسل إلى فريقنا عبر واتساب**. رقم الإقامة والجنسية ومدة التأشيرة وتاريخ السفر والملاحظات اختيارية. يفتح واتساب برسالة فيها الطلب ورقم مرجعي، فيضغط «إرسال» ويتولى فريقكم الباقي.

الإعداد من صفحة **Visa services** في لوحة الإدارة:

1. فعّل الخدمة، وأدخل رقم واتساب الذي يستقبل طلبات التأشيرات (إذا تُرك فارغاً يُستخدم رقم واتساب في بيانات التواصل)، ثم اضغط **Save**.
2. **Services (الخدمات):** عدّل الأسماء والأوصاف بالعربية والإنجليزية، أو رتّبها، أو أخفِ بعضها، أو أضف خدمات جديدة. لا توجد رسوم مدخلة مسبقاً؛ أضف ملاحظة سعر إن أردت عرض الرسوم.
3. **Requests (الطلبات):** تظهر كل الطلبات مع الرقم المرجعي والخدمة والاسم والجوال وآخر 4 أرقام من الإقامة. اضغط **Update** لتغيير الحالة وإضافة ملاحظة، و **Delete** لحذف الطلبات التي لم تعد تحتاجها.

الخصوصية: رقم الإقامة الكامل يُرسل فقط ضمن رسالة واتساب الخاصة بالمسافر، ونحتفظ بآخر 4 أرقام فقط.

#### التحقق الفوري من التأشيرات عبر «تمرير»

«تمرير» هي الواجهة البرمجية لبوابة التحقق من التأشيرات في مقيم (vv.muqeem.sa ← **الربط المباشر (API)**). تُظهر هل يستطيع صاحب التأشيرة دخول المملكة: تأشيرة الخروج والعودة للمقيم (برقم الإقامة أو رقم التأشيرة مع بيان مطابقة)، وتأشيرة الزيارة للزائر (برقم التأشيرة أو رقم الحدود مع تاريخ الميلاد). لا تُصدر «تمرير» التأشيرات ولا تمددها؛ تلك الطلبات تصل إلى فريقكم كما سبق.

الإعداد من **Visa services ← Muqeem check**:

1. من بوابة مقيم افتح **الربط المباشر (API)** وانسخ **معرف التطبيق (App ID)** و**مفتاح التطبيق (App Key)**.
2. ألصقهما واضغط **Save keys**، ثم **Test sign-in**. يُحفظان مشفّرين ولا يُرسلان إلى الموقع.
3. فعّل **staff can run checks** واحفظ، وجرّب بيانات الاختبار في دليل الربط (بيئة **Test**)، ثم انتقل إلى **Live** عند الجاهزية، وحدّد **الحد اليومي** لحماية رصيد الباقة.
4. اختياري: فعّل **Website visitors can check a visa** ليظهر نموذج «تحقق من التأشيرة الآن» في صفحة التأشيرات. يرى الزائر هل يستطيع الدخول وحالة التأشيرة ونوعها وتواريخها، دون الاسم أو رقم الجواز أو تاريخ الميلاد. تأكد أن شروط «تمرير» تسمح بإتاحة التحقق للجمهور.

كل عملية تحقق تُحسب من باقتكم المدفوعة مسبقاً، ولا يحتفظ السجل إلا بآخر 4 أرقام.

</div>

## Hotel APIs

The search box always has these buttons: **Flights**, **Hotels**, **Rent a car**, **Tour packages** and **Visa services** (a link to the visa services page). Insurance, eSIM, transfers and "More" appear once one of their connectors is switched on. The list of always-on categories is `ALWAYS` in `apps/web/src/components/SearchForm.astro`.

- **Rent a car** asks for the pick-up city and the pick-up and drop-off dates; **Tour packages** asks for the destination, start and end dates and the number of travellers. Connect car and tour partners in **API connectors** (category `cars` or `tours`), the same way as any connector.
- **No partner switched on yet** for a category: the results page offers **Send my request on WhatsApp** instead (see below), so all these buttons are useful from day one.

Hotel partners are connected in **Admin → Hotel APIs**:

- **LiteAPI (ready-made):** **Add LiteAPI** adds the LiteAPI connector, switched off, and opens its keys step. Then follow [LiteAPI hotels](#liteapi-hotels) from step 3.
- **Sample hotel API (learn by example):** adds `examples/connectors/example-hotels-rest.json`, a fully filled-in hotel connector whose addresses are not a real partner. Replace them with your partner's values.
- **Any other hotel API (wizard):** **Open the wizard** (or **+ Connect a hotel API**) starts the connector wizard on a hotel template: category hotels, the usual search parameters (`{location}`, `{check_in}`, `{check_out}`, `{adults}`, `{rooms}`, `{currency}`, `{locale}`) and every hotel field ready to map (hotel name, total price, currency, price per night, stars, rating, reviews, address, city, photo, booking link). All the placeholder addresses and paths are examples: replace them using the partner's documentation, run **Test request** and click values to map them. REST, GraphQL and SOAP/XML, and every login method, work as for any connector ([Adding a new API](#adding-a-new-api-from-the-admin-panel-no-code-no-redeploy)).
- **Import a connector file:** a hotel connector exported from another GraceLink panel or prepared for you. Keys are never in these files.

The page lists your hotel APIs with health, calls, errors and an on/off switch, and says whether hotel search is live on the site. Every switched-on hotel API is searched at the same time and the results merged, like flights.

**Before any hotel API is on:** travellers can still search hotels. The results page then says online prices are coming soon and offers **Send my request on WhatsApp**, which opens WhatsApp to your contact number with the city, dates, adults and rooms filled in. The same happens for car rentals and tour packages (with the pick-up and drop-off dates, or the dates and travellers), and for any category searched while it has no partner switched on.

## LiteAPI hotels

LiteAPI (by Nuitee) sells hotel rooms through a hosted white-label booking site and pays you a margin on each booking. The connector is ready to import: `examples/connectors/liteapi-hotels.json`.

1. In LiteAPI's dashboard, copy your **sandbox API key** (it starts with `sand_` or `sandbox_`), set up your **white-label site** (it needs a sandbox payment key), and set your **default margin** in the commission section.
2. **Admin → Hotel APIs → Add LiteAPI** (or **API connectors → Import JSON** with the file). It is added switched off.
3. **Auth & secrets**: type the key into `api_key` and save it.
4. **Deep link**: replace `whitelabel.example.com` with your white-label domain in the template and in **Allowed hosts**.
5. **Test & map**: run **Test request** with a hotel search (destination `RUH`, for example). You should see hotel names, prices, stars and photos. Then **Save new version** and switch the connector on.
6. For live bookings: add a card in LiteAPI, switch to the production key (`prod_…`), save it as `api_key` again, set the environment to live, and fund your LiteAPI wallet.

How it works:

- Search calls `POST https://api.liteapi.travel/v3.0/hotels/rates` with the key in `X-API-Key`. The body sends:
  - the destination as `iataCode`
  - the dates and the currency
  - `guestNationality` (the visitor's country, default SA)
  - `includeHotelData: true`
  - the guests per room (`{occupancies|raw}`, for example `[{"adults":2},{"adults":1}]`)
- LiteAPI returns prices in `data[]` and hotel details in `hotels[]`. The mapping takes the cheapest room of each hotel (`roomTypes[*].offerRetailRate..amount` with the `min` transform). It reads the name, stars, rating, address and photo from `hotels[]` by ID, for example `$$.hotels[?(@.id == {{hotelId}})].name`.
- **Book on LiteAPI hotels** sends the traveller to `https://<your-white-label>/hotels/<hotelId>`. The link carries the dates, guests (`occupancies`, base64), currency and language, plus `clientReference` and `customTags={"CLICK_ID":"<sub-ID>"}`. LiteAPI stores the tags on the booking, so each booking can be matched to its click.

Check in the sandbox before going live:

- **City codes:** whether `iataCode` accepts them (`LON`) or only airports. If not, change the body to `cityName` + `countryCode`, or to `latitude`/`longitude`/`radius`.
- **Guest nationality:** LiteAPI's docs disagree on whether `guestNationality` is required; the connector always sends it.
- **Prices:** you may not sell below LiteAPI's `suggestedSellingPrice` in public. The mapping shows `offerRetailRate`, the price on the white-label site.

Not automatic yet:

- **Bookings and commission:** LiteAPI's docs show no webhook, so they don't arrive as postbacks. You can list bookings in LiteAPI filtered by the `CLICK_ID` tag; a scheduled import is a possible next step.
- **Children:** the hotel search form doesn't ask for children's ages, which LiteAPI needs, so children are not sent.

## Adding a new API from the admin panel (no code, no redeploy)

This walks through `examples/connectors/example-hotels-rest.json`, an **illustrative** hotel partner (`example-hotels.com` is not a real partner). Replace every URL, path and field with the values from your partner's documentation.

You can either **Import JSON** on the connectors page and adjust it, or build it in the wizard with **+ New connector**:

1. **Basics**: Name `Example Hotels`, category `hotels`, protocol `REST`, environment `sandbox`. Sandbox base URL `https://sandbox.example-hotels.com`, live base URL `https://api.example-hotels.com`. Add a global header `Accept-Language: {locale}`. Click **Create connector** (the connector must exist before secrets can be stored).
2. **Auth & secrets**: Add **API key**: in `header`, name `X-Api-Key`, secret `api_key`. Add **HMAC / signature**: mode `hash`, `sha256`, hex, header `X-Signature`, string to sign `{secret:api_key}{secret:api_secret}{timestamp}`. Type the values of `api_key` and `api_secret` and click **Save secret** for each. They are encrypted and from then on only shown as `••••last4`.
   OAuth2 client credentials (token URL, client ID and secret) are also available here; tokens are cached and refreshed automatically, including after a 401.
3. **Request**: `GET /v1/hotels/search` with query parameters `city={location}`, `checkin={check_in}`, `checkout={check_out}`, `adults={adults}`, `rooms={rooms}`, `currency={currency}`, `page={page}`, `page_size={page_size}`. Pagination: type `page`, page size 50, max pages 2. Variables can be copied from the chips, and filters such as `{depart_date|date:DD/MM/YYYY}` or `{currency|lower}` reformat values. For an async API, enable **polling** (search-ID path, poll path with `{search_id}`, interval, completion field). For GraphQL choose body type GraphQL and write the query document plus a variables template; for SOAP choose XML and write the envelope (values are XML-escaped automatically).
4. **Test & map**: set a sample search and click **Test request**. The raw (secret-masked) response appears on the left and the mapped offers on the right.
   - Click **use as results list** on the array of hotels → the results path becomes `$.data.hotels`.
   - Click ◎ next to a GraceLink field (for example *Total price*), then click the value in the response (`rate.total`). The path is filled in relative to the item and the wizard moves to the next unmapped field. The mapped table and the **Sample value** column update instantly as you edit.
   - Add transforms where needed: `upper` on currency, `number` on stars, `scale_5_to_10` on a 0–5 review score. Use `$$` to read a value outside the item (for example a currency given once per response). XML responses use XPath the same way (`//Hotel`, `Rate/@amount`).
5. **Deep link**: template `https://www.example-hotels.com/book/{deeplink}?aid={affiliate_id}&label={sub_id}&lang={locale}`, affiliate ID from your partner account, allowed hosts `example-hotels.com`. `{sub_id}` is required: it is the per-click ID that later matches commission to the click. The test shows a sample link.
6. **Limits & postback**: rate limit 60 per 60 s, timeout 6000 ms, 1 retry, cache 900 s, priority 50, currencies `SAR, GBP, USD`. Enable postbacks, set the parameter names the partner sends (`label`, `booking_id`, `booking_value`, `commission`, `currency`, `status`) and map their statuses (`booked→pending`, `stayed→confirmed`, `cancelled→cancelled`). Give the partner the postback URL shown here.
7. Click **Save new version**, then switch the connector **on** (on the connector page or the list). Hotel searches on the site now include it, with no deploy.

Later: every save is a new version (**Versions** tab: download any version or roll back), **Export** gives a JSON file you can import elsewhere, **Health check** runs the health endpoint (or a sample search), and **Logs** shows every request and response with secrets masked.

### Template variables

Search: `origin destination depart_date return_date adults children infants passengers cabin currency locale country rooms check_in check_out location trip_type one_way nights occupancies`
Runtime: `timestamp timestamp_ms nonce uuid page page_size offset cursor search_id marker affiliate_id request_method request_path request_body`, plus `{secret:name}` for stored secrets.
Deep links additionally: `deeplink provider_offer_id sub_id click_id price airline flight_number depart_at hotel_name title` and any extra affiliate parameter you define.
Guests per room: `{occupancies}` is JSON such as `[{"adults":2}]`. Insert it into a JSON body with `{occupancies|raw}` (the only variable `raw` accepts), or into a link with `{occupancies|base64|urlencode}`.
Mapping: `min` and `max` pick the lowest or highest of several values; `{{path}}` inside a `$$` path inserts a value from the current item, to look up related details by ID.

## Security summary

- Admin: PBKDF2 password hashing, `__Host-` session cookie (HttpOnly, Secure, SameSite=Strict, 8 h, 2 h idle), CSRF token header plus Origin check, login rate limiting and account lock-out, roles (super admin / manager / viewer), audit log of every change to connectors, secrets, content, settings and users.
- Secrets: AES-256-GCM at rest, bound to connector and secret name, write-only in the UI, masked in every log and test response.
- Universal connector: HTTPS only, standard ports, no credentials or IP literals in URLs, private/loopback/link-local/internal ranges blocked (also after DNS resolution and on every redirect), response size cap, timeouts, template and mapping validation, XML DOCTYPE/entity rejection, deep-link host allow-list.
- Public API: input validation (zod), per-IP rate limiting, request body limits, security headers and CSP.
