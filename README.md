# DastyabPlus.pk - local services marketplace (frontend + PHP backend)

> **Running locally (start here)**
> - Windows: double-click `START-LOCAL.bat` - or, with Node installed, run `npm run dev`. Open http://localhost:8080/
> - Local runs use the built-in **SQLite** database (nothing to install). Your Supabase settings in `api/config.local.php` are not touched; to use Supabase locally start with `DP_DB_DRIVER=pgsql` (PowerShell: `$env:DP_DB_DRIVER="pgsql"; npm run dev`).
> - Environment variables (`DP_ENV`, `DP_DB_*`, `DP_MAIL_DRIVER`) override `api/config.local.php`.
> - Blank page or an error box? Look at the terminal window running the server: PHP prints the exact error there. Do not open `index.html` by double-click or with VS Code Live Server - the PHP backend must serve it.
> - Save PHP files as **UTF-8 without BOM** (Notepad and PowerShell's `Set-Content -Encoding UTF8` add a BOM, which breaks `declare(strict_types=1)`).

Vanilla HTML/CSS/JS frontend + PHP 8 REST API + MySQL (or SQLite). No frameworks, no build step, **no npm dependencies**.

## Quick start - `npm run dev`
Requirements: **Node.js 16+** (only to launch the dev server) and **PHP 8.1+** with `pdo_sqlite` or `pdo_mysql`, `mbstring`, `openssl`, `gd`
(XAMPP on Windows has everything; macOS `brew install php`; Linux `apt install php-cli php-mysql php-sqlite3 php-mbstring php-gd`).

```bash
npm run dev          # nothing to npm install
```
It finds PHP (PATH, XAMPP, Homebrew, `PHP_BIN`), prepares the database (**MySQL** if it is running - default XAMPP login `root` / no password -
otherwise a built-in **SQLite** file, so it works with zero setup), and serves the site at **http://localhost:8080/** (next free port if busy).

| Command | What it does |
|---|---|
| `npm run dev` | install/upgrade tables and start the site (`PORT=3000`, `HOST=0.0.0.0`, `PHP_BIN=...`, `DP_DB_DRIVER=mysql\|sqlite`, `--open` are optional) |
| `npm run install-db` | only create / upgrade the tables |
| `npm run make-admin -- you@example.com` | create the first admin (or promote an existing account) |
| `npm run remove-demo-data` | preview the removal of old demo accounts; add `-- --yes` to really delete them |

Windows without Node: double-click `START-LOCAL.bat` (same thing). To create the admin account, double-click `MAKE-ADMIN.bat` and type an email (and a password when asked). XAMPP / Apache also works: copy the folder to `htdocs/dastyabplus`, start Apache + MySQL, run `php api/install.php`, open `http://localhost/dastyabplus/`.
Custom database settings: copy `api/config.local.sample.php` to `api/config.local.php`.
The login page is where everything starts - **do not open `index.html` as a file** (`file://`); it needs the PHP backend.

## Accounts, roles and the provider flow
There is **one** sign-up for everybody (`pages/signup.html`) with only: User name (letters and single spaces, 4-30), Email (standard address: letters, digits and `. _ % + -`), Mobile (exactly 11 digits), Password + Confirm (min 6, show/hide).
Every new account is a **User**; it is signed in immediately and lands on the home screen.

**Become a Service Provider** (button in the header and the menu, visible to Users only):

1. **Section A - Personal information**: Full name and primary mobile are pre-filled from sign-up; optional secondary mobile; CNIC with the fixed mask `*****-*******-*` (e.g. `35202-1234567-1`, dashes are added while typing); CNIC front and back pictures (opens the device gallery / file picker, images only); years of experience (dropdown) plus an optional note. Every field shows its own error message under it, and the server re-checks everything.
2. **Section B - Gig**: your existing gig editor, unchanged, opens right after Section A is saved.
3. When the gig is published the role changes **User -> Provider** in the database (one transaction, so a half-finished onboarding never creates a provider). The menus switch to the provider layout immediately.

| Role | Can do |
|---|---|
| **User** | browse / search gigs, book, chat, review, favourites. Never sees any provider's CNIC, photos or phone numbers. |
| **Provider** | manage their gig and jobs, edit their own **Personal Info** (Section A) at any time. |
| **Admin** | new tab **Provider Info** (*Provider Personal Details*): view-only list of every provider's name, both mobiles, CNIC, both CNIC pictures and experience, with search. Admins cannot edit it, and the admin screens/APIs contain **no data about ordinary users** (the old "Users" tab was removed). |

Privacy design: CNIC pictures are re-encoded and stored in `api/storage/cnic/` (outside the public web root, blocked by `.htaccess` / the dev router) and are streamed only by `GET /api/index.php?r=/provider/cnic` to their owner or an admin. Provider personal details are never part of `/bootstrap`, so no other screen can leak them.

## Google / Facebook sign-in (Firebase)
Real Google and Facebook sign-in use Firebase Authentication (popup with the browser's own account chooser; the server verifies the Firebase ID token). Until you add your project's **public** web config the buttons say sign-in is not configured:
1. Firebase console -> Authentication -> Sign-in method: enable Google and Facebook (Facebook needs your App ID + App Secret **entered in the Firebase console only - never in this project**). Add your domain (`localhost` is allowed by default) under Authorized domains.
2. Project settings -> Your apps -> Web app: copy `apiKey`, `authDomain`, `projectId`, `appId`.
3. Put them in `api/config.local.php` (see `config.local.sample.php`) or the env vars `DP_FIREBASE_API_KEY`, `DP_FIREBASE_AUTH_DOMAIN`, `DP_FIREBASE_PROJECT_ID`, `DP_FIREBASE_APP_ID`.
A social sign-in also creates a normal **User**; they add their mobile number when they become a provider.

## Payments
There is no wallet and no fake balance. The app only **records amounts**: what the customer spent (Payments screen) and what the provider received (Earnings screen) for completed / cancelled bookings. Real payment collection is not included.

## Upgrading an older install
Run `npm run install-db` (or `php api/install.php`) - it is idempotent and non-destructive. It adds the `provider_profiles` table and copies existing providers into it.
**Existing providers must open "Personal Info" once and upload their CNIC front/back pictures** (the old project never stored them); until then their provider home shows a reminder and the admin list marks them "Not submitted".
Old demo accounts can be removed with `npm run remove-demo-data`. The password rule is now **min 8 characters** everywhere (sign-up, reset, `make-admin`).

## Public homepage, login flow and access control
- **First page:** `index.html` now opens on the public **homepage** (hero, category menu, *Popular Local Services* storefronts, how-it-works, join band) instead of the login page. Visitors can read it without an account. Signed-in users still land on their normal Browse screen. Code: `js/app/guest.js`, `css/landing.css`, hero photo `img/home-hero.jpg` (replace that file to change the hero picture).
- **Header:** unchanged. For visitors it additionally shows **Log in** and **Join Free**; every other header control is still there and sends a visitor to the login page when it needs an account.
- **Join Free / Log in:** open the existing `pages/signup.html` and `pages/login.html` (same forms, validation and backend). Both pages now show a *Log in | Join Free* switch.
- **Book a Service as a visitor:** *Book Now* (or opening a gig, favouriting, Inbox, Bookings, Profile, Become a Service Provider, View All, a category) sends the visitor to `pages/login.html?next=...`. After logging in **or** joining, the app opens exactly what they asked for (e.g. the provider's page with the booking form open, or the chosen category). `next` accepts only a view name or `view/<id>` - never a URL - so it cannot be used as an open redirect.
- **Direct URLs:** typing `index.html#/bookings`, `#/gig/12`, `#/book/12`, `#/settings` ... as a visitor is treated the same way and ends on the login page.
- **Backend enforcement:** unchanged and still the real gatekeeper - every private API route calls `require_user(...)` (401 when signed out, 403 for the wrong role). The single new route is `GET /api/index.php?r=/public/popular`: read-only, 8 top-rated available gigs, card fields only (no owner id, description, reviews or contact data).
- **Logout** returns to the homepage. Sessions, cookies, CSRF and roles are untouched; **no database change and no migration.**
- **Light theme is now Blue + White** (Dark is unchanged). Colours live in the `[data-theme="light"]` rules of `css/*.css` (variables at the top of `css/base.css`). While recolouring I also fixed text that was unreadable (white on white) in light mode: the login/signup headings and social buttons, status pills, field hints and the provider-onboarding step badges.
- Environment variables are optional - see `.env.example` (PHP does not read that file itself; use your server environment or `api/config.local.php`).

## Shop street (gig cards)
Every gig is a real-looking shop. The building is a **photographic render** (`img/shops/shop-<colour>.webp`, 12 awning colours: blue, red, green, purple, brown, teal, pink, indigo, gold, cyan, slate, lime): stone/brick pillars, glass shop front, striped awning, wall lanterns and lamps, shrubs in clay pots on both sides, trees and an imperfect paved street. The photos were cut from your reference image (`Popular Local Services` row) and recoloured; **only two parts are live and are laid exactly on them**:
- **Banner:** the provider's uploaded cover photo fills the shop opening behind glass (cropped to fit, never stretched; a soft cast shadow from the awning, edge shading and glass reflections; skeleton while it loads; themed placeholder if there is no picture or the URL is broken). There is no shop interior.
- **Signboard:** a real-looking plate (grain, gloss, bevel) carrying the **gig title in raised, reflective 3D letters**. No icons.
Light mode shows the street by day; Dark mode dims it to dusk and lights the lanterns and lamps. Hovering (or keyboard focus) lifts the shop and tilts it toward the cursor.

| Gig data | Shop |
|---|---|
| `title` | raised letters on the signboard |
| `thumbnail` (cover photo) | banner in the shop opening |
| `skill` (service) -> category | which of the 12 shop colours |
| `img`, `name` | seller photo and name |
| `price`, `rating`, `reviewCount`, `city` | From Rs ..., stars + count, location |
| `verified` | blue tick - only when the API sends `verified: true` (the current backend does not) |

- **Gig title rule (new and edited gigs):** 5-22 characters after trimming spaces. The editor shows a live counter (`12/22`), a clear message and blocks *Publish / Save* otherwise; the server enforces the same rule (`api/src/routes/catalog.php`, error 422). Nothing is cut silently: an older gig whose title is longer than 22 characters keeps its full title, shown on 2-3 smaller lines, until its owner edits it (the server lets an unchanged long title through).
- **Code:** `js/app/shop-card.js` (`ThreeDStorefront`, `ThreeDSignboard`, `GigBanner`, `ShopLighting`, `ShopInfoPanel`, `ShopGigCard.render / renderList / skeleton`) and `css/shop.css`. `gigCardHTML()` in `js/app/views-user.js` calls it, so Browse, favourites, search/city results, the homepage and "My Gig" share one card. The gig editor's *Live Preview* is the real shop and follows the draft.
- **Changing the shop photos:** every photo is 760 x 628 px. `css/shop.css` records where the banner (`--bx/--by/--bw/--bh`) and the sign (`--sx/--sy/--sw/--sh`) sit on each of the four base photos (blue/cyan/slate, red/brown/gold, green/teal/lime, purple/pink/indigo). To use your own photos (for example with a metal shutter or a wooden door), keep the same framing or adjust those numbers; the opening should be left empty/dark and the sign area clear.
- **Motion** (`css/shop.css`, `css/motion.css`): shops rise in as they scroll into view, lift and tilt on hover, clicking steps toward the shop before the page opens, banners fade in, skeleton shops show while loading, screens fade between pages, homepage sections reveal on scroll, buttons lift/press. Only opacity/transform are animated, **nothing loops while idle**, and everything is switched off for `prefers-reduced-motion`.
- **Unchanged:** search, filters, sorting, category chips, favourites, sharing, booking, gig details, the seller dashboard, uploads, payments. **No database change and no migration.** Backend changes: `reviewCount` in the services payload, the public `/public/popular` route, and the title rule above.
- **Performance:** big lists draw the first 36 shops at once and the rest in the background; off-screen shops are skipped by the browser (`content-visibility`); a shop photo is ~45 KB and cached after first use; cover photos are lazy and async. A browser from 2023+ is required (container query units, `:has`, WebP).
- **Tests:** open the app and press **Ctrl+Shift+T** (built-in dev panel): it includes shop, title-rule and homepage tests.

## Folder structure
```
index.html            the app (browse, bookings, map, chat, dashboards) - requires login
package.json          npm scripts only (no dependencies)
scripts/              dev.js (npm run dev launcher), dev-router.php (blocks private paths on php -S)
START-LOCAL.bat       Windows one-click launcher
pages/                login.html, signup.html, forgot.html, reset.html
img/                  home-hero.jpg (homepage) and shops/ (the 12 photographic shop images)
css/                  stylesheets (provider.css = onboarding, admin details, header button; shop.css = photographic shop cards; landing.css = public homepage; motion.css = page/button/section animations)
js/shared/            storage, data, state, api client, utils, validation (shared sign-up / onboarding rules)
js/auth/              login / signup / forgot / reset page scripts
js/app/               app screens (provider-onboarding.js = Section A, views-admin.js = Provider Personal Details, shop-card.js = shop gig card, guest.js = public homepage for visitors)
api/index.php         front controller:  api/index.php?r=/route
api/src/              core.php, Schema.php, Firebase.php, routes/ (auth, state, catalog, bookings, social, account, provider)
api/tools/            command-line helpers: make-admin, remove-demo-data, test-mail (blocked from the web)
api/storage/          private files: SQLite database, private CNIC pictures, mail log (blocked from the web)
database/schema.sql  MySQL schema for phpMyAdmin import
uploads/              public photos (avatars, gig pictures); PHP execution blocked
```

## Going live (production checklist)
1. Create `api/config.local.php` with `'env' => 'production'`, real DB credentials, `'app_url' => 'https://your-domain.pk'` and your mail settings. Production turns off the web installer, dev reset links and logging of email bodies.
2. Serve over **HTTPS** (the session cookie becomes `Secure` automatically).
3. Install the database from the command line: `php api/install.php`. Then delete `api/install.php`.
4. Create your admin: `php api/tools/make-admin.php you@your-domain.pk`.
5. Set up email so password resets arrive and test it: `php api/tools/test-mail.php you@gmail.com`.
6. Make `api/storage/` and `uploads/` writable by the web server; keep the `.htaccess` files (Apache). On **nginx** deny `api/src`, `api/lib`, `api/tools`, `api/storage` (this folder holds the private CNIC pictures) and PHP execution inside `uploads/`.
7. Add your Firebase web config (above) for Google / Facebook sign-in.

## Email (password reset)
Set the `mail` block in `api/config.local.php`:
```php
'mail' => ['host' => 'mail.your-domain.pk', 'port' => 587, 'secure' => 'tls',
           'user' => 'no-reply@your-domain.pk', 'pass' => '...', 'from' => 'no-reply@your-domain.pk']
```
Port 587 = `'tls'`, port 465 = `'ssl'`. Add SPF, DKIM and DMARC DNS records to avoid the spam folder. With no `host`, local mode only writes messages to `api/storage/mail.log`.

## What the backend does
- **Auth**: PHP sessions (HttpOnly, SameSite=Lax), `password_hash`, CSRF token on every POST, login throttling, single-use hashed reset tokens, Firebase ID-token verification for social sign-in.
- **Validation on the server** for every rule shown in the forms (names, e-mail characters, 11-digit mobiles, CNIC mask, images, prices, dates) - field errors come back per field and are shown under the matching input.
- **Roles enforced on every route** (`require_user`), plus client-side navigation guards (`guardView` in `js/app/router.js`) so nobody lands on a screen of another role.
- **Uploads**: images are validated, re-encoded to JPEG with GD (strips hidden data) and given random names.
- **Chat and notifications** are stored in the database; the UI refreshes every 12 seconds.

## API (JSON; mutations are POST + `X-CSRF-Token`)
`GET /session` `GET /bootstrap` - `POST /auth/login|signup|logout|forgot|reset|social` - `GET /auth/firebase-config` -
`GET|POST /provider/profile` (own Section A) - `GET /provider/cnic` (owner / admin only) - `GET /admin/providers` (admin only, view only) -
`POST /services/save|review` - `POST /favorites/toggle` - `POST /bookings/create|advance|cancel` - `POST /notifications/read|clear` -
`POST /chat/send|read` - `POST /profile/update|avatar|avatar/remove` - `POST /upload`

## Known limits
- CNIC details are collected for admin review; they are not verified by a third party and there is no approve / reject workflow yet (the admin tab is view-only by design).
- The storefront's verified tick is wired to `gig.verified`, which the backend does not set yet; it stays hidden until you add a real verification flow.
- Chat uses 12-second polling, not WebSockets.

## Security & fixes in this version (v2.1)
- **Safe default environment:** `env` is now `production` unless `DP_ENV=local` is set. `npm run dev` and `START-LOCAL.bat` set it for you. Under XAMPP/Apache for local testing add `'env' => 'local'` to `api/config.local.php`. In production, password-reset links are **never** returned in the API response, debug errors are hidden, and the web installer is off.
- **Uploads belong to their owner:** a gig can only use pictures its owner uploaded in the current session (or already has), and a picture is only deleted when nothing else still uses it.
- **Login / sign-up throttling:** failed logins are counted per *email + IP* (a stranger can no longer lock out the real owner); max 10 new accounts per IP per hour; 15 booking requests per customer per hour; 40 uploads per session per hour. Behind Cloudflare or a reverse proxy set `'trust_proxy' => true` in `config.local.php`.
- **Email & name rules:** emails are no longer rewritten (`john_doe+x@my-company.pk` is accepted as typed); user names may contain single spaces.
- **Passwords:** minimum 8 characters.
- **Providers can decline** a pending request (`POST /bookings/decline`) and **pause / resume** their gig (`POST /services/status`). A job can only be completed on or after its booking date.
- **Admin moderation:** Provider Info now has *Suspend / Restore provider* (`POST /admin/provider/status`): account disabled, gig hidden, user signed out.
- **Ratings** are recomputed from the real reviews (no rounding drift).
- **Performance:** `/bootstrap` supports `ETag` / `304 Not Modified`, so the 12-second poll costs almost nothing when nothing changed.
- **Hardening:** `.htaccess` at the project root blocks README / package.json / .env.example / `database/` / `scripts/`, adds security headers (X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS on HTTPS) and caching/compression. The developer test panel (Ctrl+Shift+T) only opens on `localhost`.
- **UI:** visitor header no longer overflows on phones, larger tap targets, keyboard-operable header icons, unknown `#/routes` show a message instead of a stale page, self-hosted default avatar and favicon, `robots.txt`.
- **Not included (needs a decision / external service):** e-mail verification, SMS/OTP, CNIC verification workflow, encryption of CNIC images at rest and an admin access log, online payments.
