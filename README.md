# Wireless Dashboard

Internal account dashboard for John and the team. It is the Node.js port of the ASP.NET Core Iceboard app, plus the partner-portal tabs (online orders, SIP errors, ServiceNow, API Marketplace, and admin).

**You must be on the work VPN.** Phase 1 has no public hostname. The server is reached only from the company network, over HTTPS with a certificate from the internal CA. The partner portal embeds it in an iframe; the iframe connects only when the browser is on the VPN and trusts that CA.

The .NET app is in [`legacy/`](legacy/). This Node app is at the repository root so the internal host runs `npm start` without a nested path. `legacy/deploy/windows/` keeps the old IIS / Kestrel notes.

## Run locally (no Oracle)

```bash
cp .env.example .env
# .env.example already sets DATA_MODE=mock and AUTH_MODE=mock
npm install
npm test
npm start
```

Open `http://127.0.0.1:5088/dashboard?mps=mock-admin`.

`mock-admin` is an admin session. `mock-user` is a signed-in non-admin. There is no login form. Mock mode does not contact Oracle or the partner APIs.

## Sign-in

The partner portal is the only login. This app does not have its own sign-in screen.

The Webflow embed passes the portal session as `?mps=` (the same value as the `marketplaceSession` token) and as `#t=`. Every route except `GET /health` checks that token on the server:

- Missing or invalid token: **401**, with a page that says to open the dashboard from the partner portal. If the URL hash contains `#t=`, the page exchanges it for an httpOnly cookie and reloads. That exchange is not a login form.
- Valid token, Admin tab or `/api/portal/admin/*`: **403** unless `GET /portal/staff` on the API Marketplace says `admin: true`. The Admin link is omitted for everyone else.
- Failed token checks are rate-limited per IP (`AUTH_FAIL_LIMIT`, `AUTH_FAIL_WINDOW_MS`). A missing token does not count. After the limit, further bad tokens get **429**.

The gateway admin routes (`/marketplace/admin/audit`, `/locked`, `/unlock`, `/export.csv?view=audit`, `/admins`, `/create-login`) do not read cookies. They require `Authorization: Bearer <token>` ([Api_marketplace#7](https://github.com/JohnErwin99/Api_marketplace/pull/7)). This app calls them server-to-server and forwards the user's bearer token. That does not need a CORS change on the gateway, and credentialed CORS is not used. `ALLOWED_ORIGINS` here only labels responses from this app.

Online ordering is called the same way (`Authorization: Bearer`, and `x-dashboard-key` only if `ONLINE_ORDERING_DASHBOARD_KEY` is set). The live ordering service treats the dashboard key as retired and requires a portal admin. ServiceNow cases are loaded with `REPORTS_TOKEN` from `IRIS_REPORTS_BASE_URL` (`/reports/servicenow/cases`). None of those secrets are sent to the browser.

## Embed

`deploy/webflow/iceboard-embed.html` is the Webflow Embed snippet. Set `ICEBOARD_ORIGIN` to the internal HTTPS origin. It creates the iframe, passes the session, and sets the iframe height from `{ type: "iceboard-resize", height }`.

`ALLOWED_FRAME_ANCESTORS` is sent as `Content-Security-Policy: frame-ancestors …`. The app does not send `X-Frame-Options: DENY`. When the request is embedded (`embed=1`) and HTTPS is in front, the session cookie is `SameSite=None; Secure`.

## Configuration

Environment variables only, from the process environment or a `.env` file on the server (already-set variables win). See [`.env.example`](.env.example).

| Variable | Purpose |
|---|---|
| `HOST` / `PORT` | Bind address. Use `127.0.0.1` behind IIS or nginx. |
| `TRUST_PROXY` | `true`, `false`, a hop count, or `loopback`. Turn on behind a reverse proxy so `X-Forwarded-Proto` and `X-Forwarded-For` are honored. |
| `BASE_URL` | Internal HTTPS origin, for operators and the embed snippet. |
| `DATA_MODE` | `mock` or `oracle`. |
| `AUTH_MODE` | `mock` or `gateway`. Defaults to `mock` when `DATA_MODE=mock`. |
| `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_CONNECT_STRING` | Read-only Oracle. Format `host:port/service`, for example `192.168.135.24:1521/BILL_STD`. Thin mode, small pool. |
| `ACCOUNT_EXCLUSION_RULES_PATH` | JSON file for test/demo patterns. Must be writable. |
| `ALLOWED_FRAME_ANCESTORS` | CSP `frame-ancestors` source list. |
| `ALLOWED_ORIGINS` | Origins that may call this app from a browser without cookies. |
| `DIAG_TOKEN` | Required in addition to the portal session for `GET /diag/oracle`. |
| `MARKETPLACE_BASE_URL` | API Marketplace gateway. |
| `ONLINE_ORDERING_BASE_URL`, `ONLINE_ORDERING_DASHBOARD_KEY` | Ordering admin API. The key is optional. |
| `IRIS_REPORTS_BASE_URL`, `REPORTS_TOKEN` | ServiceNow report. Token stays on the server. |
| `AUTH_FAIL_LIMIT`, `AUTH_FAIL_WINDOW_MS` | Rate limit for rejected portal tokens. |

`GET /health` returns `{ "ok": true }` with no session. `GET /diag/oracle` checks Oracle (or reports mock mode) and the outbound IP from `https://api.ipify.org`.

Pages match the previous app: dashboard KPIs (SQL, chart, drill-down, PNG/PDF), line details, status events, analysis, reports with CSV (Excel is CSV bytes with an `.xlsx` name), and administration (database status, query diagnostics, status mapping, exclusion rules, settings). Global filters are provider (`ICENP` / `IRISWV`), dates, region, product, service type, status, search, and test/demo exclusion. Product `ICENP_MASTER` stays excluded. New active lines use `ACCOUNTS.REGISTRATIONDATE`.

## Deploy

- Windows / IIS, internal certificate, NSSM service: [`deploy/windows/DEPLOY-WINDOWS.md`](deploy/windows/DEPLOY-WINDOWS.md)
- Linux / systemd / nginx, internal certificate: [`deploy/linux/DEPLOY-LINUX.md`](deploy/linux/DEPLOY-LINUX.md)

Both terminate TLS at the proxy and forward `X-Forwarded-Proto: https`. Put the real `.env` on the server only.

## Publishing later

Phase 1 stays VPN-only. Later the same server can be published with a **Cloudflare Tunnel** so no inbound port is opened on the internal host. Cloudflare Access is optional and is not the plan. The partner portal sign-in remains the only login.

When a tunnel is added:

1. Run `cloudflared` on the internal server and point the tunnel at `http://127.0.0.1:5088`.
2. Keep `TRUST_PROXY=true` so the app trusts `X-Forwarded-*` from cloudflared / nginx.
3. Set `BASE_URL` to the published HTTPS origin.
4. Set `ALLOWED_FRAME_ANCESTORS` and `ALLOWED_ORIGINS` to the portal origin that embeds the app.
5. Leave the portal-token check in place. It already applies on every route except `/health`: no token is 401, a non-admin on Admin routes is 403, and failed token checks are rate-limited. Do not rely on Cloudflare Access for that.

The tunnel does not add a second login and does not relax the gateway bearer calls.

## Tests

```bash
npm test
```

The tests cover the Oracle SQL business rules, exclusion patterns, KPI math, provider selection, status labels, the 401/403/429 session rules, iframe cookie and `frame-ancestors` behavior, and the mock pages.

## Assumptions

- `GET /portal/staff` with `Authorization: Bearer` returns `{ staff, admin }`. `admin: true` is the admin check (`lib/admins.js` / `lib/session.js` in Api_marketplace).
- The bearer value is the portal `marketplaceSession` token, the same value the portal puts in `?mps=` and `#t=`.
- Ordering list endpoints are `GET /api/admin/orders` and `GET /api/admin/errors` on the online ordering service. The UI follows the columns on `admin/errors.html` (system, severity, customer, MIND account, numbers, order, UBoss job, detail).
- Marketplace screens in this app are Overview, Access, Usage, and Billing. Security, audit, admins, and partner-login creation are the separate Admin tab.
