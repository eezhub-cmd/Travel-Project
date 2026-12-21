# GraceLink on your own server

This runs the whole platform on one Linux server (a VPS, like the one behind labayak.com):
- the public site
- the admin panel
- the API
- the database

It's an alternative to Cloudflare; the code is the same.

Two containers do the work:

| Container | What it does |
| --- | --- |
| `api` | The GraceLink backend (the same app as the Cloudflare Worker) with its SQLite database. It also builds the public site from the CMS content: when it starts, every 24 hours, and when you press **Rebuild site** in the admin. |
| `web` | [Caddy](https://caddyserver.com). It serves the site and admin, sends `/api/*` to the backend, and gets and renews the HTTPS certificate. |

Data lives in Docker volumes and survives updates and restarts:
- `data`: the database
- `site`: the built site
- `caddy_data`: the certificates

## What you need

- A Linux server with Docker and the Compose plugin. On Ubuntu, follow the official steps at https://docs.docker.com/engine/install/ubuntu/. `docker compose version` should work.
- The repository on the server: `git clone https://github.com/isabella-grimes/Gracelink_ota.git`. If the repository is private, use a deploy key.
- At least 1 GB of RAM and 3 GB of free disk. The first build downloads Node packages.

## Install

### A. The server only runs GraceLink (Caddy here handles HTTPS)

```bash
cd Gracelink_ota/deploy/server
./setup.sh gracelinktravel.com
```

Point the domain's DNS A record at the server's IP. If the domain is on Cloudflare, use **DNS only** (grey cloud), as labayak.com does. Then:

```bash
./deploy.sh
```

Ports 80 and 443 must be open in the server's firewall.

### B. The server already has a reverse proxy (like labayak's Caddy)

labayak.com's server already answers on ports 80 and 443 with Caddy. GraceLink then listens only on `127.0.0.1:8080`, and the existing Caddy forwards the domain to it:

```bash
cd Gracelink_ota/deploy/server
./setup.sh gracelinktravel.com --behind-proxy 8080
./deploy.sh
```

Then add this to the existing Caddyfile and reload that Caddy (`caddy reload`, or `docker exec <caddy> caddy reload --config /etc/caddy/Caddyfile`):

```
gracelinktravel.com {
    reverse_proxy 127.0.0.1:8080
}
```

If that Caddy itself runs in Docker, `127.0.0.1` means its own container. In that case, connect it to GraceLink's network with `docker network connect gracelink_default <caddy container>` and use `reverse_proxy gracelink-web-1:80`.

### First sign-in

`setup.sh` prints a one-time setup token; it is also `SETUP_TOKEN` in `.env`.
1. Open `https://<your domain>/admin/`.
2. Enter the token, your email and a password to create the super admin.
3. Continue with "First configuration in the admin panel" in the main README.

Add `--test` to `setup.sh` for a test server: every page then gets `noindex`, and `robots.txt` blocks search engines.

## Everyday use

| Task | Command (in `deploy/server`) |
| --- | --- |
| Update to the latest code | `./deploy.sh` (pulls, rebuilds, restarts; the database is kept) |
| Status | `docker compose ps` |
| Logs | `docker compose logs -f` (or `logs -f api`) |
| Back up the database | `./backup.sh` → `backups/gracelink-<time>.sqlite` (keeps the newest 14) |
| Restart | `docker compose restart` |
| Stop | `docker compose down` (data stays; `down -v` would delete it) |

Run `./backup.sh` daily from cron, for example `15 3 * * * /path/to/Gracelink_ota/deploy/server/backup.sh`, and copy `backups/` off the server.

**Keep a safe copy of `.env`.** Its `ENCRYPTION_KEY` encrypts every partner key saved in the admin. A backup of the database can't be used without it, and `setup.sh` never overwrites an existing `.env`.

## Settings (`.env`)

| Variable | Meaning |
| --- | --- |
| `COMPOSE_FILE` | `compose.yml:compose.standalone.yml` (ports 80/443) or `compose.yml:compose.behind-proxy.yml` (127.0.0.1:`WEB_PORT`) |
| `SITE_ADDRESS` | Your domain in mode A (comma-separate more names, e.g. `gracelinktravel.com, www.gracelinktravel.com`); `:80` in mode B |
| `WEB_PORT`, `TRUSTED_PROXIES` | Mode B: the local port, and which proxies may pass on the visitor's IP (`private_ranges`) |
| `PUBLIC_SITE_URL` | The address visitors use; used in redirects, postback links, the sitemap and canonical URLs |
| `SITE_REBUILD_HOURS` | How often the site is rebuilt from the CMS (default 24; 0 = only from the admin button) |
| `SITE_NOINDEX` | `1` for a test server |
| `ENCRYPTION_KEY`, `SETUP_TOKEN`, `IP_HASH_SALT` | Secrets written by `setup.sh`; never commit them |

After changing `.env`, run `docker compose up -d`.

## How it differs from Cloudflare

| | Cloudflare | Your server |
| --- | --- | --- |
| **Database** | D1 | A SQLite file. Migrations are applied when the API starts, and back-ups are your job (`backup.sh`). |
| **Cache and rate limits** | Kept by Cloudflare | Kept in the API's memory. They reset on restart, which is fine for one server. |
| **Visitor IP** | Read from Cloudflare's headers | Comes only from Caddy (`X-Real-IP`). Headers a visitor sends are dropped, so rate limits and click logs can't be spoofed. If you later turn on Cloudflare's proxy (orange cloud) in front, every visitor will show up with a Cloudflare address. |
| **Connections to partners** | Checked when added | Also checked by the server at the moment it connects. A partner address that resolves to a private or internal network address is refused, even if its DNS changes after it was added. |
| **Site rebuilds** | A Pages deploy hook | The server rebuilds the site itself, with no hook to set up. Admin → Settings → Site rebuild shows this. |
