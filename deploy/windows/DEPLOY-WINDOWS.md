# Windows Server / IIS

The dashboard runs on an internal server that can reach Oracle `192.168.135.24:1521/BILL_STD`. Users open it over the work VPN. There is no public hostname.

Node listens on `127.0.0.1`. IIS terminates HTTPS with an internal certificate and reverse-proxies to Node.

The previous ASP.NET Core scripts are in `legacy/deploy/windows/`.

## Prerequisites

- Windows Server 2019 or 2022.
- Node.js 20 or newer on `PATH`.
- IIS with URL Rewrite and Application Request Routing (ARR). In ARR, enable **Enable proxy**.
- NSSM (Non-Sucking Service Manager), or another Windows service wrapper.
- The server can open a TCP connection to `192.168.135.24:1521`.
- An internal DNS name, for example `iceboard.internal.example`, that resolves only on the company network. Do not create a public DNS record.

## HTTPS with an internal certificate

1. Ask the internal CA (Active Directory Certificate Services or the company CA) for a certificate whose subject or SAN is the internal DNS name.
2. Import the certificate, including the private key, into **Local Computer → Personal**.
3. Confirm workstations on the VPN trust that CA. Browsers will otherwise warn, and the embedded iframe will not load.
4. In IIS Manager, add a site:
   - Site name: `IceBoard`
   - Physical path: `C:\Apps\IceBoard\iis` (this folder only needs `web.config`)
   - Binding: **https**, port **443**, host name set to the internal DNS name, certificate from step 2.
5. Do not add a public binding. If you keep an HTTP binding, use it only to redirect to HTTPS on the internal name.
6. Copy `deploy/windows/web.config` into the IIS site folder.
7. Allow the rewrite server variables once, elevated:

```powershell
& "$env:windir\system32\inetsrv\appcmd.exe" set config -section:system.webServer/rewrite/allowedServerVariables /+"[name='HTTP_X_FORWARDED_PROTO']" /commit:apphost
& "$env:windir\system32\inetsrv\appcmd.exe" set config -section:system.webServer/rewrite/allowedServerVariables /+"[name='HTTP_X_FORWARDED_HOST']" /commit:apphost
& "$env:windir\system32\inetsrv\appcmd.exe" set config -section:system.webServer/rewrite/allowedServerVariables /+"[name='HTTP_X_FORWARDED_FOR']" /commit:apphost
```

Node itself does not load the certificate. `TRUST_PROXY=true` makes Express honor `X-Forwarded-Proto: https` so the session cookie can be `Secure`.

### iisnode

iisnode can host `server.js` inside the IIS worker instead of a Windows service. ARR in front of a service is the path this folder ships. If you use iisnode, point its handler at `server.js`, still terminate TLS in IIS, and still set `TRUST_PROXY=true`. Do not expose the Node port on the network.

## Install the app

```powershell
New-Item -ItemType Directory -Force -Path C:\Apps\IceBoard | Out-Null
# Copy the repo (without node_modules and without .env) to C:\Apps\IceBoard
cd C:\Apps\IceBoard
npm ci --omit=dev
Copy-Item .env.example .env
notepad .env
```

Set at least:

- `DATA_MODE=oracle`
- `AUTH_MODE=gateway`
- `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_CONNECT_STRING=192.168.135.24:1521/BILL_STD`
- `BASE_URL=https://<internal-dns-name>`
- `TRUST_PROXY=true`
- `ALLOWED_FRAME_ANCESTORS=https://partner.iristel.com`
- `DIAG_TOKEN` to a long random string
- `ACCOUNT_EXCLUSION_RULES_PATH` to a writable file, for example `C:\Apps\IceBoard\data\account-exclusion-rules.json`
- `REPORTS_TOKEN` when ServiceNow should call Iris

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\windows\install-service.ps1 -InstallPath C:\Apps\IceBoard
Start-Service IceBoard
```

## VPN

People using the dashboard, including the Webflow iframe, must be on the work VPN. The internal name does not resolve, and the server does not accept traffic, from the public internet. The partner portal page itself may load anywhere; the iframe connects only when the browser is on the VPN and trusts the internal certificate.
