# Linux: systemd and nginx

The dashboard runs on an internal server that can reach Oracle `192.168.135.24:1521/BILL_STD`. Users open it over the work VPN. There is no public hostname.

Node listens on `127.0.0.1`. nginx terminates HTTPS with an internal certificate and proxies to Node.

## Prerequisites

- Node.js 20 or newer.
- nginx.
- A user account `iceboard`.
- Outbound TCP to `192.168.135.24:1521`.
- An internal DNS name that resolves only on the company network.

## HTTPS with an internal certificate

1. Issue a certificate from the internal CA for the internal DNS name. This is not a public Let's Encrypt name.
2. Install the full chain and key, for example:
   - `/etc/ssl/iceboard/fullchain.pem`
   - `/etc/ssl/iceboard/privkey.pem`
   - Mode `640`, group `nginx` or `www-data`, key not world-readable.
3. Distribute the CA to VPN clients so browsers trust the certificate. An untrusted certificate breaks the partner-portal iframe.
4. Copy `deploy/linux/nginx.conf` to `/etc/nginx/conf.d/iceboard.conf` and replace `server_name` and the certificate paths.
5. `nginx -t` and reload nginx.
6. Do not open port 443 to the public internet. Restrict it to the VPN interface or the internal firewall.

Node does not terminate TLS. `TRUST_PROXY=true` and nginx's `X-Forwarded-Proto https` let the app mark the session cookie `Secure`.

## Install the app

```bash
sudo useradd --system --home /opt/iceboard --shell /usr/sbin/nologin iceboard || true
sudo mkdir -p /opt/iceboard
sudo rsync -a --exclude node_modules --exclude .env ./ /opt/iceboard/
sudo chown -R iceboard:iceboard /opt/iceboard
sudo -u iceboard bash -lc 'cd /opt/iceboard && npm ci --omit=dev'
sudo -u iceboard cp /opt/iceboard/.env.example /opt/iceboard/.env
sudo editor /opt/iceboard/.env
```

Set `DATA_MODE=oracle`, `AUTH_MODE=gateway`, the Oracle variables (`ORACLE_CONNECT_STRING=192.168.135.24:1521/BILL_STD`), `BASE_URL` to the internal HTTPS URL, `TRUST_PROXY=true`, `ALLOWED_FRAME_ANCESTORS`, and `DIAG_TOKEN`.

```bash
sudo cp deploy/linux/iceboard.service /etc/systemd/system/iceboard.service
sudo systemctl daemon-reload
sudo systemctl enable --now iceboard
sudo systemctl status iceboard
```

`GET /health` on the Node port should return `{"ok":true}` without a portal token. Every other route requires the portal session.

## VPN

Clients must be on the work VPN. The internal name is not published in public DNS, and the host firewall should not accept this site from the internet.
