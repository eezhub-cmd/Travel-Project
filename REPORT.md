# GraceLink metasearch: delivery report

## 1. Stack and why

| Part | Choice | Reason |
|---|---|---|
| Public site | **Astro** (static output) on **Cloudflare Pages** | Pages are pre-rendered HTML, so route and destination pages are crawlable and fast (good LCP/CLS). Only small scripts ship for search, results and the currency switch. |
| Admin panel | **Preact** SPA at `/admin` (same Pages project) | Rich, interactive wizard at about 10 KB of framework; it never touches the public pages' performance. |
| Backend | **Hono** on a **Cloudflare Worker** | Runs next to Pages on the same network; a service binding exposes it at `/api` on the site's own origin, so admin cookies can be `SameSite=Strict` with no CORS. Parallel `fetch` to partners with per-call timeouts fits the Workers model well. |
| Database | **Cloudflare D1** (SQLite) | Managed, no servers. It holds connectors and versions, encrypted secrets, clicks, conversions, logs, CMS and settings. The schema is plain SQL (`apps/api/migrations`), so it can move to Postgres later if volume demands. |
| Cache | Workers **Cache API** | Caches merged searches and per-connector results (keyed by connector version, so edits take effect at once). |
| Rate limiting | Workers **Rate Limiting binding** + D1 counters | Edge limiter for public endpoints; D1 fixed-window counters for the admin-set limit, outbound per-connector limits and login attempts. |
| Scheduling | Cron trigger every 15 min | Connector health and log/data retention. |
| Local dev | Same Hono app on Node 22 with `node:sqlite` | Fast loop and tests without Cloudflare; `wrangler dev` also works. |

Everything runs on one Cloudflare account; there is no separate server to operate.

## 2. Normalized schema

Every connector, built-in or admin-created, returns offers in this shape (`packages/core/src/schema.ts`). The visual mapper maps partner fields onto these names.

| Group | Fields |
|---|---|
| Common (all categories) | `price` (required, total), `currency`, `deeplink` (partner link or path; the affiliate URL is only built at click time), `provider_offer_id`, `title`, `subtitle`, `image`, `rating` (0–10), `reviews` |
| Set by the engine | `id`, `category`, `provider_id`, `provider_name`, `display_price` / `display_currency` (converted to the traveller's currency), `alternatives` (other partners selling the same item) |
| Flights | `airline`, `airline_name`, `flight_number`, `origin`, `destination`, `depart_at`, `arrive_at`, `duration` (min), `stops`, `return_depart_at`, `return_arrive_at`, `return_duration`, `return_stops`, `cabin` |
| Hotels | `hotel_name`, `stars` (0–5), `address`, `city`, `lat`, `lng`, `check_in`, `check_out`, `price_per_night` |
| Own bookings | `own_booking` (`own_fare` for fares the GraceLink team enters, `rule` for partner flights the team can also ticket, plus an optional note), `baggage` |
| Cars, tours, insurance, eSIM, transfers, other | `location`, `duration_text`, plus `address`/`city`/`lat`/`lng`/`duration` where relevant |

A search request is normalized too (`SearchQuery`: category, trip type, origin, destination, dates, legs for multi-city, travellers, rooms, cabin, location, currency, locale, country). A response carries the offers, the per-partner status (ok, error, timeout, skipped, rate-limited, cached, with timings) and, for multi-city, offers grouped by leg.

Shared adapter interface (`packages/core/src/adapter.ts`), used by the generic connector, Travelpayouts and GraceLink's own fares alike: `search(query)`, `normalize(raw)`, `buildDeepLink(offer, click)`, `healthCheck()`, plus `allowedRedirectHosts()`.

Duplicates are merged on airline + flight number + departure minute + route (+ return) for flights, and on name + location + dates for hotels; the cheapest wins and the others are kept as alternatives. Sorting: cheapest, fastest, and best (a weighted mix of price, duration and stops for flights, or price and rating for hotels).

## 3. Travelpayouts: what works now vs. what needs approval

Sources: Travelpayouts help centre and API docs (support.travelpayouts.com articles 210995808, 203956083, 30565016140434, 25289759198226, 29534131568530, 203955653, 360019864079; travelpayouts.github.io/slate). The help centre blocks automated fetching, so these were read through search results and cached copies; please re-check them in your dashboard.

| Feature | Status | In this build |
|---|---|---|
| **Data API (cached prices)**: `aviasales/v3/prices_for_dates`, grouped prices, city directions, calendar | Available to every partner after sign-up. Token in `X-Access-Token`. Prices are what Aviasales users found in roughly the last 48 hours; data can be 2–7 days old. | **Working**: flight results, price calendar strip, route-page prices, popular directions, health check. Results are labelled as recently seen prices. |
| **Autocomplete** (`autocomplete.travelpayouts.com/places2`) | Public | **Working** (verified live against the service); falls back to a built-in airport list. |
| **Affiliate deep links** (link + `marker`) | Available | **Working**: `https://www.aviasales.com<link>&marker=MARKER.SUBID`. Travelpayouts' documented sub-ID convention is `marker.subid`, so each click carries its own sub-ID. |
| **Partner Links API** (`POST /links/v1/create`, up to 10 links per call, 100 requests/min) | Available (needs `trs`, the project ID) | Implemented as an option with fallback to direct links. The response field name could not be verified (see placeholders). |
| **Widgets** | Available; script URL carries your marker | Admin → Content → Widgets; only Travelpayouts widget hosts are accepted; loaded lazily. |
| **Real-time Flight Search API** | **Needs approval.** Current requirement: at least **50,000 monthly active users**, granted per partner. Default limit about 100 requests/hour per user IP. | Built and switched **off**: one toggle in the admin once access is granted. Start/results URLs and signature are configuration points to confirm against the docs you receive. |
| **Hotellook** (hotels) | **Closed on 20 October 2025** (API, widgets and landing pages) | Not used. Hotels come from other connectors. |
| **Conversion postbacks / statistics API** | A statistics API exists. No official postback format could be verified, and some accounts reportedly have no postbacks. | Postback endpoint is ready; parameter names are configurable. Defaults (`sub_id`, `action_id`, `price`, `profit`, `currency`, `state`) are a **placeholder**. |

Commission rates and payout terms were not looked up and are not stored anywhere in the code.

What was tested: autocomplete against the live service; the cached-price adapter, deep links and signature against recorded response shapes in unit tests. **A real Data API search was not run, because no Travelpayouts token was available.** Do this first: Admin → Aviasales → save the token → **Test request**.

## 4. Placeholders and configuration points

| Item | Where | Action |
|---|---|---|
| D1 `database_id` | `apps/api/wrangler.jsonc` | Paste the ID from `wrangler d1 create` |
| Site domain `gracelinktravel.com` (assumed) | `PUBLIC_SITE_URL`, `SITE_URL` | Set your real domain |
| Exchange rates GBP, EUR, AED (SAR/USD 3.75 is the real peg) | Admin → Settings | Update or connect a rates feed |
| Travelpayouts marker, token, `trs` | Admin → Aviasales | Enter from your Travelpayouts account |
| Travelpayouts real-time search URLs and signature | Admin → Aviasales (off) | Confirm with the docs you get on approval |
| Partner Links API response field (`links[0].partner_url` assumed) | `packages/core/src/adapters/travelpayouts.ts` | Confirm with one real call, or keep "direct link" mode |
| Travelpayouts postback parameter names | Admin → Aviasales → postback | Match what your account sends |
| Widget script URLs | Admin → Content → Widgets | Copy from the Travelpayouts widget builder |
| Airline logos from `pics.avs.io` | results page | Commonly used Aviasales logo CDN; not formally documented |
| `example-hotels.com` connector | `examples/connectors/` | Illustrative only; not a real partner |
| WhatsApp number for GraceLink fares | Admin → GraceLink fares | Defaults to the contact WhatsApp number; set the number your booking team uses |
| LiteAPI API key, white-label domain, margin | Admin → API connectors (import `examples/connectors/liteapi-hotels.json`) | Key into `api_key`; replace `whitelabel.example.com` in the deep link and allowed hosts; margin is set in LiteAPI's dashboard |
| LiteAPI postback | connector postback (off) | LiteAPI's docs show no webhook; parameter names are placeholders |
| WhatsApp number for visa requests | Admin → Visa services | Defaults to the contact WhatsApp number |
| Visa fees | Admin → Visa services → Services | None built in; add a price note per service if you want |
| Tamreer App ID and App Key | Admin → Visa services → Muqeem check | From vv.muqeem.sa → Direct Integration (API); start in the Test environment |
| Tamreer daily limit and public checks | Admin → Visa services → Muqeem check | Default 200 checks a day, public checks off; confirm your Tamreer terms allow public checks |
| Tamreer test sign-in host | Admin → Visa services → Muqeem check (test only) | Default: production host (see limitations) |
| Muqeem main API (issue/extend visas) | not connected | Sold by Elm/Rabet to sponsoring establishments; not needed for checks |
| Contact emails and office addresses | Admin → Content → Contacts | Empty; phone numbers are filled in |
| Destination images and copy | Admin → Content | Short default texts; add your own images |
| Commission reporting | Dashboard | Summed as reported by partners; mixed currencies are not converted |

## 5. Known limitations and notes

- `npm audit`: zod 3 has a high-severity advisory (memory exhaustion when validating oversized constrained collections). It is mitigated by request body limits (64 KB public, 1 MB admin). The fix (zod 4) changes default-value behaviour, so upgrade with tests. Astro/Vite advisories are moderate and build-time only.
- Cached Travelpayouts prices have no arrival times (time zones differ), so arrival is not shown for them.
- Multi-city with cached data searches each leg separately and shows legs as tabs; partners that support true multi-city can be connected as generic connectors.
- GraceLink fares (booked over WhatsApp) are shown as entered by the team, with no availability check, and a request is logged when the traveller presses the button, whether or not they then send the WhatsApp message. Own fares are kept separate from partner offers when results are merged, so the traveller always sees both.
- **LiteAPI hotels** (example connector): unverified until a sandbox test: whether `iataCode` accepts city codes (`LON`) or only airports, and whether `guestNationality` is required (the docs disagree; the connector sends it). The hotel form does not ask for children's ages, so children are not sent. Bookings and margin do not arrive by postback (no webhook documented); they can be matched by the `CLICK_ID` custom tag in LiteAPI's booking list.
- **KSA visa services**: requests (issue, extend, final exit) go to the team on WhatsApp. Visa **checks** use Tamreer, the API of Muqeem's Visa Validity Portal, built from "Tamreer REST Services – Integration Guide" v1.2 (sign-in with App ID/App Key, then `er/check` for residents' exit/re-entry visas and `visit/check` for visit visas; hosts `https://vv.muqeem.sa/api` and `/api/test`). Tested against a mock built from the guide's test data, not against Tamreer itself (no keys in this environment). Unconfirmed:
  - **Test sign-in:** a probe without keys showed only the production sign-in answering publicly, so test checks sign in there; this can be switched in the admin.
  - **Not-found answer:** the guide doesn't show it; `success: false` is treated as "not found".
  - **Token fields:** the guide spells them two ways (`expireIn`/`expiresIn`, `Id_token`/`id_token`); both are accepted.
  - **Cost and terms:** each check is billed (published fees from SAR 3.00 to SAR 0.50 per check plus VAT, "subject to final approval"), and Tamreer names airlines and ground handlers as its users. Public checks are therefore off by default, limited per visitor and per day, and show no name, passport or birth date. The check log stores only the last 4 digits.
  - **Bot protection:** public checks use rate limits and a honeypot field; adding Cloudflare Turnstile would harden them further.
  - **Muqeem main API:** sold by Elm/Rabet for the sponsor's own passport operations; not used here.
- The public site is pre-rendered: CMS changes go live after **Rebuild site** (Pages deploy hook, Git integration). Prices refresh in the browser.

## 6. Recommended next referral partners

These are suggestions to evaluate. Access rules, commission rates and API availability were **not** verified; check each program's current terms before integrating.

1. **Hotels** (the biggest gap since Hotellook closed): **LiteAPI** is ready to import (`examples/connectors/liteapi-hotels.json`; sandbox key and white-label site needed). Also Booking.com Affiliate Partner Programme, Agoda Partners (strong in the Gulf), and the Expedia Group affiliate program (Hotels.com / Expedia).
2. **More brands inside Travelpayouts**: the same account gives access to other travel programs (car rental, eSIM, tours and activities, transfers, insurance). Many have deep-link-only offers that fit the generic connector or simple CMS deals. Check the Travelpayouts program catalogue for current brands and terms.
3. **Flights beyond Aviasales**: the Kiwi.com and Skyscanner partner programs, and Wego's affiliate program (MENA-focused). Their APIs usually require approval or minimum traffic.
4. **Tours and transfers**: GetYourGuide and Klook affiliate programs; Kiwitaxi or similar airport-transfer partners.
5. **eSIM**: Airalo's affiliate program; it suits the eSIM category already in the schema.

Each of these can be added through **Admin → API connectors → + New connector**, without code, as long as the partner offers an HTTPS JSON or XML API; deep-link-only partners can be used through CMS deals and widgets.
