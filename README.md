# Lampa

Lampa is a free media catalog and player interface designed for televisions,
set-top boxes, phones, and desktop devices. It uses public sources to display
information about films, television series, new releases, and popular titles.
The application does not operate its own media-distribution servers.

> [!IMPORTANT]
> This repository contains the ready-to-run Lampa distribution, not its original
> source project. The source code and build system are maintained separately in
> [yumata/lampa-source](https://github.com/yumata/lampa-source).

## Supported platforms

- LG webOS
- Samsung Tizen
- MSX
- Android
- macOS
- Windows

The distribution consists entirely of static files and can also be served by a
regular web server for use in a compatible browser.

## Audio track names

During playback, open **Audio tracks** to see the available tracks. Lampa shows
the studio name when the track data supplies one. Otherwise, the menu shows
available details such as the language, channel count, and codec.

## Repository contents

| Path | Purpose |
| --- | --- |
| `index.html` | Application entry point and script loader |
| `app.min.js` | Complete prebuilt application bundle |
| `css/app.css` | Compiled application styles |
| `lang/` | Runtime translation files |
| `msx/start.json` | MSX application descriptor |
| `vender/` | Browser libraries loaded by `index.html` |
| `svtlv/` | Fork-only ES5 Account sign-in and TorrServer membership add-ons, plus the storage-scope allowlist |
| `Dockerfile` | Apache-based production image |
| `devops/docker-compose.yaml` | Shared web, API and PostgreSQL settings |
| `devops/docker-compose.override.yaml` | Local web and API builds |
| `devops/docker-compose.server.yaml` | Published Lampa images, server network settings, TorrServer, Jackett and FlareSolverr |
| `devops/.env.example` | Template for the local `devops/.env` (gitignored) |
| `.github/workflows/tests.yaml` | Backend lint, tests and race, frontend Node checks and ES5 parsing, and a Compose config check on PRs and pushes to `svtlvtv` |
| `.github/workflows/deploy-docker.yaml` | Manual Svtlv deployment workflow |
| `backend/` | `lampa-api`, a fork-only Go service that stores user data in PostgreSQL; see [`backend/README.md`](backend/README.md) |
| `docs/` | Designs and completed implementation plans |

Despite its name, `app.min.js` is readable compiled output. Edit it and the
compiled CSS directly. The web application has no package manager or build
command. Run `node --test tests/*.test.cjs` from the repository root. CI checks
ES5 syntax and runs focused tests for audio track labels and torrent search.
Verify changes on the target browser or TV. See [`backend/README.md`](backend/README.md)
for the Go module's tests and linter.

## Run locally

### Static web server

Any static HTTP server can serve the repository root. For example, with Python:

```bash
python -m http.server 8080
```

Then open <http://localhost:8080>. Using an HTTP server is recommended instead of
opening `index.html` through a `file://` URL because the application loads scripts,
translations, and other resources dynamically.

### Docker

The Docker build requires the public domain or IP address that MSX will use. Pass
the host without a protocol and provide the protocol separately:

```bash
docker build \
  --build-arg domain=lampa.example.com \
  --build-arg prefix=https:// \
  -t lampa-web:local .

docker run --rm \
  --name lampa-web \
  -p 8092:80 \
  lampa-web:local
```

Open <http://localhost:8092>. During the image build, the `domain` and `prefix`
values replace the `{domain}` and `{PREFIX}` placeholders in `msx/start.json`.

### Docker Compose

Compose loads `devops/docker-compose.yaml` and `devops/docker-compose.override.yaml` automatically.
It builds `lampa-web:dev` and `lampa-api:dev` and starts them with PostgreSQL on the default Compose network.
Compose reads the settings from `devops/.env`, which is gitignored. Use `devops/.env.example`
as the template. Compose reads all required settings even when you start one service.

```bash
cd devops
cp .env.example .env                               # replace the placeholder secrets
docker compose -p lampa up -d --build
```

Use the same Compose project name on later commands to use the same PostgreSQL volume.

The API runs in the `Test` environment by default; see
"Configuration" and "Local run" in [`backend/README.md`](backend/README.md),
including the Development mode (a host `go run` against the published database).

Local Compose uses `http://localhost:8092` for MSX, publishes the web service on
`0.0.0.0:8092`, and publishes PostgreSQL on host interfaces at port `5434`. Its `.env` contains
only the environment selector and secrets:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `LAMPA_ENVIRONMENT` | No | `Test` | `lampa-api` environment: `Development`, `Test` or `Production` |
| `LAMPA_DB_PASSWORD` | Yes | None | Password of the `lampa` database role (`openssl rand -hex 32`) |
| `LAMPA_API_DATA_KEY` | Yes | None | Base64 of 32 bytes that seal stored credentials (`openssl rand -base64 32`) |
| `LAMPA_KEYCLOAK_CLIENT_SECRET` | Yes | None | Secret of the `svtlv-lampa` Keycloak client |

`lampa-api` publishes no port: browsers reach it only through the `/api/v1/`
proxy in `lampa-web`, and its health port 8081 stays container-internal. None of
the published ports collide with Svtlv's (`8080` is Keycloak, `5433` is Svtlv's
database). The Keycloak client setup is in
[`backend/README.md`](backend/README.md#keycloak-prerequisites).

Check or stop the local services with:

```bash
docker compose -p lampa ps
docker compose -p lampa logs --tail 100 lampa-web lampa-api
docker compose -p lampa down
```

## Install in MSX

For a manual installation:

1. Host the repository contents on your own HTTPS web server.
2. Replace `{PREFIX}` and `{domain}` in `msx/start.json` with the public address.
3. Confirm that the descriptor is available at
   `https://lampa.example.com/msx/start.json`.
4. Add that descriptor URL in MSX and launch Lampa.

For example, the relevant values in the published descriptor should resolve to:

```json
{
  "parameter": "content:https://lampa.example.com/msx/start.json",
  "action": "link:https://lampa.example.com"
}
```

The Docker image performs this substitution automatically from its `domain` and
`prefix` build arguments.

## Manual deployment to the Svtlv server

The **Build and Deploy Lampa** GitHub Actions workflow runs only when an operator
starts it manually. Pushing or merging a commit does not deploy the application.
It must be started from the default branch (`svtlvtv`) and fails otherwise,
because the deploy pulls the `latest` images that only the default branch
publishes.

Deployments are serialized so that two workflow runs cannot update the server at
the same time.

Every deployment redeploys TorrServer and Jackett too and can interrupt playback
and search. The workflow neither migrates data nor makes backups. Preserve the
existing project, database volume and bind paths described in [Operations](#operations).

The workflow has a single input:

| Input | Default | Description |
| --- | --- | --- |
| `environment` | `Production` | `lampa-api` environment written to the server `.env` as `LAMPA_ENVIRONMENT`: `Development`, `Test` or `Production`. Development is for a local `go run` only (a container cannot reach the database), so the workflow rejects it before building or stopping anything |

The workflow performs the following operations:

1. Validates the branch and all required repository secrets and variables,
   including the format of `LAMPA_DB_PASSWORD` and `LAMPA_API_DATA_KEY`.
2. Builds `ghcr.io/<owner>/lampa-web` and `ghcr.io/<owner>/lampa-api` and publishes
   them to GitHub Container Registry (GHCR) with the branch, `<branch>-<sha>` and
   `latest` tags.
3. Connects the GitHub-hosted runner to the server's tailnet and configures SSH.
4. Copies `docker-compose.yaml` and `docker-compose.server.yaml` from `devops/` to `DEPLOY_DIR`.
   It writes `COMPOSE_FILE` and `LAMPA_IMAGE_BASE` to the server `.env` to select the files and published images.
5. Logs the server in to GHCR and checks the Compose configuration. It pulls the images,
   stops the running containers and starts all six services with `docker-compose`.
6. Prunes old images after `docker-compose up -d --no-build` succeeds.

The workflow does not poll container health. Compose still waits for a healthy
database before starting the API. Use [Verify a deployment](#verify-a-deployment)
to check the running stack.
The workflow does not run the backend tests either; the **Tests** workflow (`tests.yaml`) gates PRs and pushes to
`svtlvtv`, so merge only green changes before deploying.

### Server prerequisites

The target server must have:

- Docker Engine;
- the `docker-compose` executable;
- an SSH user that can create `DEPLOY_DIR` and run Docker commands;
- Tailscale connectivity from the GitHub Actions runner to `svtlv`;
- port `8092` available for `lampa-web`, reachable through LAN or Tailscale;
- TCP port `5434` (`lampa-db`) available;
- TCP ports `8090` and `9117` and container names `torrserver` and `jackett`
  available for their Compose services, with the persistent bind directories available;
- a `svtlv-lampa` client in the Svtlv Keycloak realm, set up as described in
  [`backend/README.md`](backend/README.md#keycloak-prerequisites);
- `torrserver/config/accs.db` below `DEPLOY_DIR`, and `python3` and root access to
  create it; see [TorrServer password file](#torrserver-password-file).

Local Compose and automated deployments use port `8092` because port `8080` is
already used by Keycloak on the Svtlv server. The API publishes no port; it is
reached through the `/api/v1/` proxy in `lampa-web`.

### Required GitHub Actions secrets

Configure these under **Repository settings → Secrets and variables → Actions →
Secrets**:

| Secret | Description |
| --- | --- |
| `DEPLOY_DIR` | Existing deployment path `/home/deploy/svtlvtv`; preserve its basename for project/volume identity |
| `TAILSCALE_AUTHKEY` | Auth key for runner tailnet access |
| `SSH_USER` | User that performs the remote deployment |
| `SSH_PRIVATE_KEY` | Private SSH key authorized for `SSH_USER` on the server |
| `GHCR_PAT` | GitHub personal access token with `read:packages` permission |
| `LAMPA_DB_PASSWORD` | 64 lowercase hex characters (`openssl rand -hex 32`) |
| `LAMPA_API_DATA_KEY` | Base64 of exactly 32 bytes (`openssl rand -base64 32`) |
| `LAMPA_KEYCLOAK_CLIENT_SECRET` | Secret of the `svtlv-lampa` Keycloak client |

**Back up `LAMPA_API_DATA_KEY` outside GitHub.** It seals values selected by the
client's `encrypt` list, currently TorrServer login/password. Jackett and Prowlarr
credentials remain local. Losing or changing the key makes sealed values unreadable;
key rotation is not implemented. `LAMPA_DB_PASSWORD` applies only when the
`lampa_db_data` volume is first initialized; see
[`backend/README.md`](backend/README.md) for rotating it.

`GITHUB_TOKEN` is supplied automatically by GitHub Actions and is used to check
out the repository and push the images produced by the workflow.

The workflow hardcodes `svtlv:8092` and `http://` in the MSX build, connects to
`svtlv` over Tailscale, and publishes the released web service as `8092:80` on all
host interfaces. The Keycloak Authority is checked into the environment-specific
appsettings files. The API takes the public origin from each request.

### TorrServer password file

The server Compose file turns on TorrServer HTTP Basic auth (`TS_HTTPAUTH=1`).
TorrServer reads the users from `accs.db` in its config directory. Create this
file **before the deployment**. If the file is missing or unreadable, `/stream`
and `/play` accept any torrent without a login, and the deployment does not stop.

First, sign in to the server as `SSH_USER` and create the deployment directory.
If a root shell creates it, root owns it, and the workflow cannot copy its files
there.

```bash
mkdir -p /home/deploy/svtlvtv
```

TorrServer runs as root and owns its config directory, so open a root shell next:

```bash
sudo -i
```

Then run these commands in the root shell. The user name must not contain `:`.
Do not put a space or a byte order mark (U+FEFF) at the start or the end of the
user name or the password, because Lampa removes it when you edit the value. Do
not use emoji or other characters above U+FFFF, because Lampa encodes them
incorrectly and cannot sign in. Use a strong password.

```bash
TS_DIR=/home/deploy/svtlvtv/torrserver/config
TS_NEW= # cleanup removes only the file from this attempt
read -r -p 'TorrServer user: ' TS_USER &&
  IFS= read -r -s -p 'TorrServer password: ' TS_PASSWORD && echo &&
  mkdir -p "$TS_DIR" &&
  TS_NEW=$(mktemp "$TS_DIR/accs.db.XXXXXX") && # mode 600
  printf '%s' "$TS_PASSWORD" |
  python3 -c 'import json, sys; json.dump({sys.argv[1]: sys.stdin.read()}, sys.stdout)' "$TS_USER" > "$TS_NEW" &&
  python3 -c 'import json, sys; users = json.load(open(sys.argv[1])); sys.exit(not (users and all(u and u == u.strip() == u.strip("\ufeff") and ":" not in u for u in users) and all(p and p == p.strip() == p.strip("\ufeff") for p in users.values()) and max("".join(users) + "".join(users.values())) <= "\uffff"))' "$TS_NEW" &&
  [ ! -d "$TS_DIR/accs.db" ] && # mv would put the file inside it
  mv "$TS_NEW" "$TS_DIR/accs.db" &&
  echo OK || { rm -f "$TS_NEW"; echo FAILED; }
unset TS_PASSWORD
```

If an input ends before you press Enter, the commands stop. Otherwise, they write
a temporary file and check it. Only a valid file replaces
`accs.db`, and the commands print `OK`. If they print `FAILED`, an existing
`accs.db` does not change. If `accs.db` is a directory, the commands print
`FAILED`; remove the directory and run them again. The output does not show the
password.
TorrServer reads `accs.db` only at start. After each change, restart it with
`docker restart torrserver`. A restart interrupts playback; see
[Operations](#operations) for a graceful shutdown.

### Run a deployment

The workflow file must exist on the repository's default branch before GitHub shows
the **Run workflow** button. Once it is available:

Before the first deployment, create the [TorrServer password file](#torrserver-password-file)
and keep the public TorrServer route of the gateway disabled. See
[Public access through the gateway](#public-access-through-the-gateway).

1. Open the repository on GitHub.
2. Select **Actions → Build and Deploy Lampa**.
3. Select **Run workflow**.
4. Start the run, monitor every step, then verify container and application health.

No deployment occurs until an operator completes these steps.

The workflow creates the directory configured by `DEPLOY_DIR` automatically.
With `DEPLOY_DIR=/home/deploy/svtlvtv`, the deployment layout includes its
existing persistent data:

```text
/home/deploy/svtlvtv/
├── .env
├── docker-compose.yaml
├── docker-compose.server.yaml
├── torrserver/
│   ├── config/
│   └── cache/
└── jackett/
    └── config/
```

The generated `.env` file is set to mode `600`. Its `COMPOSE_FILE` selects the shared file and server override.
It also records `LAMPA_IMAGE_BASE`, `LAMPA_ENVIRONMENT`, the Keycloak client secret, the database password and the data key;
SSH, Tailscale, and registry credentials are not written into it or into the
application images. It sets no `COMPOSE_PROJECT_NAME`, so the project name stays
the `DEPLOY_DIR` basename and container and volume names are stable across
deployments.

### Verify a deployment

On the server:

```bash
DEPLOY_DIR=/home/deploy/svtlvtv
cd "$DEPLOY_DIR"
PUBLIC_URL=http://svtlv:8092
docker-compose ps
docker inspect --format '{{.State.Health.Status}}' svtlvtv_lampa_web
docker-compose logs --tail 100 lampa-web
curl --fail "$PUBLIC_URL/"
```

The web port is published on all host interfaces; checking the public URL also
verifies the intended client route.

Also check the API and its database. The health port is not published on the
host, so query it from inside the container:

```bash
docker inspect --format '{{.State.Health.Status}}' svtlvtv_lampa_api svtlvtv_lampa_db
docker exec svtlvtv_lampa_api curl -s http://localhost:8081/health
curl -s -w ' %{http_code}\n' "$PUBLIC_URL/api/v1/session"
docker-compose logs lampa-api | grep -m1 Environment
```

`/health` lists a `keycloak` check that is advisory: it reports `Degraded`, never
unhealthy, when Keycloak is unreachable. The session request goes through the web
proxy and answers `200` with `{"authenticated":false}`. The startup log names the
environment selected by the workflow input.

Check the vendor health states too:

```bash
docker inspect --format '{{.Name}} {{.State.Status}} {{.State.Health.Status}}' torrserver jackett flaresolverr
```

Healthy HTTP endpoints do not establish working searches, saved data or playback.
After an upgrade, compare retained settings, saved torrents, indexers and credentials
privately and check the affected client operation. Do not put configuration exports
or credentials in Git or shared logs. See [Operations](#operations) for safe changes.

### Public access through the gateway

The public address is `https://svtlvtv.fly.dev`. The gateway is in the
`svtlv-gateway` repository. It ends TLS and reaches the server over Tailscale.

```text
browser --HTTPS--> Fly gateway --HTTP over Tailscale--> svtlv:8092  Lampa       (path /)
                        |
                        +-------HTTP over Tailscale--> svtlv:8090  TorrServer  (path /torrserver/)

LAN or Tailscale --HTTP--> svtlv:8092 and svtlv:8090
```

**Note:** Lampa is open on each route. TorrServer asks for its password on each route.

#### Deployment order

1. Keep the public TorrServer route of the gateway disabled.
2. Create the [TorrServer password file](#torrserver-password-file).
3. Set up the Keycloak client for the public address; see
   [`backend/README.md`](backend/README.md#keycloak-prerequisites).
4. Deploy.
5. Run the [access checks](#access-checks) on LAN and Tailscale. Do not continue if a check fails.
6. Enable the public TorrServer route in the gateway. The route must meet all
   [gateway requirements](#gateway-requirements), with the security headers.
7. Run the access checks on the public address.

Disable the public route again **before a rollback**. A version without
`TS_HTTPAUTH` leaves TorrServer open.

#### Access checks

Run the checks on all three routes. Set `TS_URL` to one route at a time:
`http://<server LAN address>:8090`, `http://svtlv:8090` or
`https://svtlvtv.fly.dev/torrserver`.

```bash
TS_URL=http://svtlv:8090
read -r -p 'TorrServer user: ' TS_USER

# no login: must print 401
curl -s -o /dev/null -w '%{http_code}\n' "$TS_URL/play/0000000000000000000000000000000000000000/1"

# no login: must print 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' \
  -d '{"action":"list"}' "$TS_URL/torrents"

# with login: curl asks for the password; must print 200
curl -s -o /dev/null -w '%{http_code}\n' -u "$TS_USER" -H 'Content-Type: application/json' \
  -d '{"action":"list"}' "$TS_URL/torrents"
```

On the public address, check the security headers too:

```bash
curl -s -D - -o /dev/null https://svtlvtv.fly.dev/torrserver/echo |
  grep -i -E '^(content-security-policy|x-content-type-options):'
```

The output must show `Content-Security-Policy: sandbox` and
`X-Content-Type-Options: nosniff`. Disable the route if a header is missing.

A `500` from the `/play` check shows that auth is off for `/play`. Check
`accs.db` and restart TorrServer. Do not use `/echo` to check the password,
because `/echo` accepts any password.

#### Client setup

In Lampa, open **Settings → TorrServer**. Turn on **Password login** and enter
the login and password. Lampa has only two links, **Main Link** and
**Additional link**. The public TorrServer address is
`https://svtlvtv.fly.dev/torrserver`. Enter it without a trailing slash, or
playback requests get a `//stream/` path. A public path must not end in `/ts`,
because search removes that suffix.

A browser keeps Lampa data separately for each Lampa address. Lampa at
`https://svtlvtv.fly.dev` does not see guest settings or guest memberships that
you saved at a LAN or Tailscale address. Sign in to get your synced settings and
account memberships. A guest must enter the TorrServer settings again.

My Torrents records one membership ID for each URL and reads only the IDs of the
two configured links. Select the link for the public address with care:

| Where you put the public address | Effect on My Torrents |
| --- | --- |
| In an empty link | The current memberships stay visible |
| Instead of the LAN link | Memberships recorded only under the LAN address disappear |
| Instead of the Tailscale link | Memberships recorded only under the Tailscale address disappear |

This applies to account and guest memberships. They are not deleted and show
again when you restore the old address. For a signed-in user, the two links sync
to the other devices.

Other TorrServer API clients now need the login.

#### Gateway requirements

For the TorrServer route, the gateway must:

- match `/torrserver` and `/torrserver/*`. Lampa checks the link status with
  `/torrserver` without a final `/`;
- remove the `/torrserver` prefix, and send the bare path as `/`;
- keep the `Host` header;
- set `X-Forwarded-Proto: https`;
- pass the `Authorization` header;
- add `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff` to
  each response.

The two response headers are a security requirement. TorrServer sends an `.html`
or `.svg` file from a torrent as a web page, and `/stream` needs no password for a
known hash. On the public address, Lampa and TorrServer share one origin. Without
`sandbox`, a script in such a file can read the Lampa storage, with the TorrServer
password, and can call the API with your session.

The Lampa route also needs `Host` and `X-Forwarded-Proto: https`, so that sign-in
uses the public HTTPS origin.

#### Limits

- With auth on, `/stream` (with `play` or `m3u`) and `/play` stay open for a torrent
  that the server already has, if the caller knows its hash.
- A video player sends no login, so it cannot add a removed torrent again. TorrServer
  removes an idle torrent that is not saved. A copied link or a long-paused external
  player then gets `401`. Start the file from Lampa again.
- `/echo`, `/playlist`, `/subs` and `/gst` also need no password.
- A LAN address uses plain HTTP. Lampa and the access checks send the TorrServer
  login and password on it in readable form. A person who can read that traffic can
  then use them on the public address. Run the LAN checks only on a LAN that you
  trust.
- To select another link does not protect the password. When the selected link
  fails, Lampa sends the login and password to the other link. Before you use a
  network that you do not trust, remove each plain-HTTP LAN address from both links.
  Keep a Tailscale address only while Tailscale is connected. For a signed-in user,
  a removed link is also removed on the other devices.
- An HTTPS page cannot call plain-HTTP TorrServer or Jackett addresses.
- Video through Fly uses Fly bandwidth.
- Use a strong password, because Lampa adds no login rate limit on the public address.
- The TorrServer web page does not work below `/torrserver`. Open it through LAN
  or Tailscale.
- MSX setup does not work from the public address, because `msx/start.json` points
  to `http://svtlv:8092`.

#### Optional: Tailscale route without a password

This repository does not build this route. To use TorrServer from your tailnet
without a password, run a small proxy on the server that adds the
`Authorization` header to each request to TorrServer. Bind the proxy to
`127.0.0.1` only and publish it with `tailscale serve`. Keep the proxy
credentials out of Git. **Each device in the tailnet then needs no password.**

### Operations

`devops/docker-compose.yaml` and `devops/docker-compose.server.yaml` define server images, paths, ports and runtime settings.
Keep `DEPLOY_DIR=/home/deploy/svtlvtv` and its project identity unchanged
so deployments reuse the `svtlvtv_lampa_db_data` database volume.

| Persistent host directory | Container path | Application UID:GID |
| --- | --- | --- |
| `/home/deploy/svtlvtv/torrserver/config` | `/opt/ts/config` | `0:0` |
| `/home/deploy/svtlvtv/torrserver/cache` | `/opt/ts/torrents` | `0:0` |
| `/home/deploy/svtlvtv/jackett/config` | `/config` | `1000:1000` |

Back up the complete bind directories, PostgreSQL data and protected `.env`,
including `LAMPA_API_DATA_KEY`. Use stopped writers or application-supported
consistent backups, preserve ownership/permissions and verify recovery material
before upgrades. Never regenerate credentials or recursively chown all data to
`deploy`; the applications use the identities above. Do not delete these binds
or the database volume during routine container replacement.

Every deployment can interrupt playback/search. TorrServer's `TS_DONTKILL=1`
ignores SIGTERM, so ordinary stop/down can reach Docker's forced-kill deadline.
For graceful maintenance, prevent automatic restart, use the supported
authenticated `GET /shutdown`, then confirm the process has exited. That endpoint
is mutating and must never be a health probe.

FlareSolverr solves Cloudflare challenges for Jackett indexers that need it. It
publishes no port and keeps no data. To use it, open the Jackett dashboard, set
**FlareSolverr API URL** to `http://flaresolverr:8191`, keep the default
**FlareSolverr Max Timeout** and select **Apply server settings**. Then test the
indexers that reported Cloudflare errors.

Jackett uses the default Docker network. Svtlv Monitoring uses the shared
`svtlv_monitoring_external` network to check `http://flaresolverr:8191/health`.
Containers on that network can also access the FlareSolverr API. Do not publish
port `8191` on the host. After deployment, make sure that Svtlv Monitoring reports
a new `Healthy` result for `flaresolverr`.

In **Settings → Parser**, the **Default** timeout gives each Torznab request
through TorrServer 50 seconds per attempt. RuTor and direct Jackett and Prowlarr
searches get 15 seconds per attempt. **Both** mode uses 15 seconds for RuTor and
50 seconds for Torznab. A numeric choice, including 15 seconds, applies to every
provider and both TorrServer links. Select **Default** to restore the provider
timeouts.

After a failed TorrServer request, Lampa tries the other configured link once
if it gives a different search URL. Lampa removes a trailing `/ts` from the
server path. The comparison treats host names without regard to case and treats
explicit default ports as equivalent to omitted ports. Each attempt gets the
full timeout for that provider.

TorrServer MatriX.150 can return an empty HTTP 200 array when an upstream indexer
fails and the search produces no results. Lampa accepts the empty array as a
successful response. If the full search has no results, Lampa shows the
no-results screen.
[TorrServer indexer search](https://github.com/YouROK/TorrServer/blob/MatriX.150/server/torznab/torznab.go)
[TorrServer search handler](https://github.com/YouROK/TorrServer/blob/MatriX.150/server/web/api/torznab.go)

TorrServer settings changes require the **full settings object**, not a sparse
patch, and reconnect the torrent client, dropping active torrents. Change settings
only while idle, keep a private complete rollback export, and verify full readback
and functionality afterward. An HTTP success alone does not prove a settings save.

Monitoring and incident history belong in the administration workspace, not an
open-ended application backlog. Create focused items for evidence-backed defects
or deliberately scheduled improvements. For a bounded read-only resource sample on
the Linux Docker host (Bash and Python 3.8+):

```sh
umask 077
bash devops/measure-playback.sh --duration 60 --interval 5 > "$HOME/playback-metrics.jsonl"
```

Keep output private and outside Git. The collector does not start playback, change
settings or establish supported capacity.

### Roll back

The workflow has no rollback inputs. To roll back, revert the offending commit on
`svtlvtv` and start the workflow again; it rebuilds and deploys `latest`. The
`lampa_db_data` volume survives redeployments. If the gateway publishes
TorrServer, disable that route first: a version without `TS_HTTPAUTH` leaves
TorrServer open.

Reverting a vendor image does not restore bind data rewritten by the newer binary.
Stop writers, preserve post-upgrade state, and restore a verified compatible backup
when needed. Reconcile new writes before accepting an older recovery point; never
run old and new writers against the same writable state.

### Troubleshooting

- **Missing required repository secret or variable** — add the named secret or
  variable and start the workflow again.
- **Tailscale ping fails** — confirm the auth key is valid and `svtlv` is
  reachable from the same tailnet.
- **SSH authentication fails** — verify `SSH_USER`, the private key, and the matching
  public key in the server user's `authorized_keys` file.
- **GHCR returns `denied` or `unauthorized`** — verify that `GHCR_PAT` belongs
  to a user with package access and includes `read:packages`.
- **Port is already allocated** — identify the conflicting service before changing
  anything; the stack uses ports `8092`, `5434`, `8090` and `9117`.
- **Container is unhealthy** — inspect
  `docker-compose logs --tail 100 lampa-web` and confirm that Apache can serve
  `/` inside the container.
- **Stack startup failed** — inspect the Compose error and the affected service's
  health and bounded logs. For API failures, inspect
  `docker-compose logs --tail 100 lampa-api lampa-db`; the usual causes are a
  wrong `LAMPA_DB_PASSWORD` for an already initialized database volume or a
  malformed `LAMPA_API_DATA_KEY`.
- **Development is for a local go run only** — the workflow rejects
  `environment: Development` because it points the API at `localhost` inside its
  container; deploy Test or Production.
- **Deploy must run from the default branch** — start the workflow from
  `svtlvtv`; merge the change there first.
- **Tests fail** — run `make lint`, `make test` and `make race` in `backend/` as
  described in [`backend/README.md`](backend/README.md).

## Working with this distribution repository

The upstream project publishes generated files into this repository. In particular:

- edit `app.min.js` directly for upstream application changes;
- put fork-only features in `svtlv/` as add-ons that use only `window.Lampa`, never
  in `app.min.js`, `css/app.css` or `lang/*`, and keep the marked
  `<!-- svtlv:begin -->` … `<!-- svtlv:end -->` block of `index.html` when taking
  upstream files;
- edit `css/app.css` directly for style changes;
- update both the inline `ru`/`en` dictionaries in `app.min.js` and the matching
  `lang/ru.js` or `lang/en.js` file when adding translations;
- keep changes small because upstream updates frequently replace the complete bundle;
- verify changes by serving the repository and exercising them in the target browser
  or television environment.

The stable plugin API is exposed through `window.Lampa`. Internal variable
suffixes inside the compiled bundle are build artifacts and should not be treated
as public API.

## Security

Lampa supports third-party plugins. Plugins execute code inside the application
and must be treated as untrusted unless you have reviewed their source. Install
plugins only from sources you trust and review the repository's
[security policy](SECURITY.md) before deploying the application for other users.

Never commit SSH keys, Tailscale auth keys, GitHub tokens, or generated deployment
environment files to this repository.

## License

This distribution is licensed under the [GNU General Public License version 2](LICENSE).
