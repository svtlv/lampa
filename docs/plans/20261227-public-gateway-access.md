# Lampa side of public access through the Fly gateway

## Overview

Make Lampa ready for public access through `svtlvtv.fly.dev`. The gateway is in the `svtlv-gateway` repository. This plan does not change that repository.

```
browser --HTTPS--> Fly gateway --Tailscale, HTTP--> svtlv:8092  Lampa        (path /)
                        |
                        +-------Tailscale, HTTP--> svtlv:8090  TorrServer   (path /torrserver/, prefix removed)

LAN / Tailscale --HTTP--> svtlv:8092 and svtlv:8090  (same addresses as now)
```
**Note:** TLS ends at Fly. Lampa is open. TorrServer asks for its password on each route.

The plan does these changes:
- Turn on TorrServer HTTP Basic auth in the server Compose file.
- Make Apache accept `X-Forwarded-Proto: https` from the gateway.
- Prove with tests that the `/torrserver` base path stays in search and stream requests.
- Fix the subtitle font request, which sends no login. LAN and Tailscale then continue to work as now.
- Document the deployment steps, the limits and an optional password-free Tailscale route.

## Context

- Files involved:
  - `devops/docker-compose.server.yaml`, `Dockerfile`, `app.min.js`, `assembly.json`
  - `tests/container-compose.test.cjs`, `tests/torrent-search.test.cjs`, `tests/torrserver-one-link.test.cjs`
  - `README.md`, `backend/README.md`, `CLAUDE.md`, `AGENTS.md`, `docs/backlog/`
- TorrServer MatriX.150 facts, from its source:
  - TorrServer reads `<config>/accs.db` only at start. The format is `{"user":"password"}`.
  - A missing or unreadable `accs.db` opens `/stream` and `/play` to any torrent.
  - With auth active, `/stream` (with `play` or `m3u`) and `/play` stay open for a torrent that the server has.
  - `/echo`, `/playlist`, `/subs/*` and `/gst/*` also need no password. The healthcheck continues to work.
- The Lampa bundle already sends the login with API calls, except one subtitle font request. Task 4 fixes it. It changes `&preload` to `&play` before playback.
- Search removes only a final `/ts` (`app.min.js:10018`). The path `/torrserver` stays. No change is necessary there.
- In `app.min.js`, only the marked patch of Task 4 and its version stamp change.
- Backend code does not change. It already reads `X-Lampa-Proto` (`backend/pkg/api/origin.go`).

## Development Approach

- **Testing approach**: Regular (code first, then tests).
- Complete each task fully before you start the next task.
- **CRITICAL: each task that changes code or configuration includes new or updated tests.**
- **CRITICAL: all tests must pass before the next task starts.**
- **CRITICAL: each test uses its own new folder from `mktemp -d` (or `fs.mkdtempSync`). A test never deletes or writes the autopilot state folder, a flow file or another worktree.** This rule applies to each task.
- Never put a real password in Git, in a test, in a log or on a command line. Tests use fake values only.
- Fix a small issue inside this scope now. Record each other real issue as one file in `docs/backlog/`.

## Safety rules for every task (autopilot)

- Run each test or smoke test with your own folder: make it with `mktemp -d`, keep it in a variable with a new name (for example `TMP_STATE`) and use it inside one shell call.
- Never delete or write the live autopilot state folder (`~/.local/state/autopilot`), a flow file, the state mirror or the worktree of another story.
- Never run `rm` on this worktree, the state root or the mirror, or on `AUTOPILOT_STATE_DIR` or another variable that the runner set.

## Implementation Steps

### Task 1: Turn on TorrServer HTTP Basic auth

**Files:**
- Modify: `devops/docker-compose.server.yaml`
- Modify: `tests/container-compose.test.cjs`

- [x] Add `TS_HTTPAUTH: "1"` to the `torrserver` environment.
- [x] Add a comment: `accs.db` must be in the bound config directory before the start.
- [x] Keep the image, ports, volumes, networks and the `/echo` healthcheck.
- [x] Update the environment assertion and the "no auth flags" comment in the test. Assert that the Compose file contains no password and no `accs.db` content.
- [x] Run `node --test tests/container-compose.test.cjs`. It must pass before Task 2.

### Task 2: Accept the forwarded HTTPS scheme in Apache

**Files:**
- Modify: `Dockerfile`
- Modify: `tests/container-compose.test.cjs`

- [x] Keep `RequestHeader set X-Lampa-Proto "expr=%{REQUEST_SCHEME}"`.
- [x] Add a second line after it: `RequestHeader set X-Lampa-Proto https "expr=%{HTTP:X-Forwarded-Proto} =~ /^https$/"`.
- [x] Add a short comment: the gateway sends this header, and other values keep the Apache scheme.
- [x] Add a test that reads `Dockerfile` and checks both lines and their order.
- [x] If a Docker daemon is available, build the image with `--build-arg domain=lampa.example.test`. The build fails without `domain`.
- [x] Check the built image with a header-echo container. Give it a unique name and the network alias `lampa-api`. Use a new `mktemp -d` folder, unique resource names and no published fixed port.
  - No header gives `http`. The value `https` gives `https`. The values `ftp` and `https, http` give `http`.
  - A client `X-Lampa-Proto: https` without the forwarded header gives `http`.
  - Remove only the resources that this step made. If Docker is not available, report that this check did not run.
- [x] Run `node --test tests/container-compose.test.cjs`. It must pass before Task 3.

### Task 3: Prove that the `/torrserver` base path stays

**Files:**
- Modify: `tests/torrent-search.test.cjs`
- Modify: `tests/torrserver-one-link.test.cjs`

- [x] In the search test, set the TorrServer URL to `https://svtlvtv.fly.dev/torrserver`. Assert the path `/torrserver/torznab/search/` and the RuTor path `/torrserver/search/`.
- [x] Do the same check with a trailing slash in the URL.
- [x] In the link test, assert that the stream URL starts with `https://svtlvtv.fly.dev/torrserver/stream/`, for `play` and `preload`.
- [x] In the link test, assert that an API request (`/torrents`) keeps `/torrserver` and sends the `Authorization` header.
- [x] Do not change `app.min.js` in this task.
- [x] Run `node --test tests/torrent-search.test.cjs tests/torrserver-one-link.test.cjs`. They must pass before Task 4.

### Task 4: Send the login with the subtitle font file list

**Files:**
- Modify: `app.min.js`, `assembly.json`
- Modify: `tests/torrserver-one-link.test.cjs`

Audit of the direct `fetch` and `XMLHttpRequest` calls in `app.min.js` (line numbers before the patch):

| Call | TorrServer route | Result |
|---|---|---|
| `listFiles` (`:37642`) | `POST /torrents` | Defect. Fix it. |
| `range`, `full$2` (`:37674`, `:37695`) | `/stream` with `play` | Open for a known hash. Send no login. |
| `readAudioMetadata` (`:9419`), `openStream` (`:28648`, `:28732`) | the player address, `/stream` with `play` for a torrent | No change. Send no login. |
| Speed test (`:72762`) | `/download/300` | Sends the login already. |
| Other calls | not TorrServer | No change. |

No other direct call has the same defect. Calls through `Request` and `Torserver` send the login already.

- [x] In `listFiles`, when `Storage.field('torrserver_auth')` is on, add the `Authorization` header to the `POST /torrents` request.
  - Use the same value as `torrserverRequest`: `'Basic ' + Base64.encode(Storage.get('torrserver_login') + ':' + Storage.value('torrserver_password'))`.
  - With `torrserver_auth` off, keep the request unchanged: no `headers` key.
- [x] Keep the patch small, ES5 only and marked with `// svtlv:`.
- [x] Do not change `range`, `full$2` or `url$1`. Send the login to no `/stream` request and to no other host.
- [x] Update the stamp as earlier fork patches did (`71fcb11`, `dce5d80`).
  - Set `app_version` to the next patch number in `Manifest` and `assembly.json`, and set `app_digital` to match.
  - Set a new `time` and a new 32-character `hash` in `assembly.json`. Put the same hash in `console.log('App', 'hash', ...)`.
  - Do not change `css_version` or `css_digital`.
- [x] Add a Node test that runs `listFiles` from the bundle with a stubbed `fetch` and the base `https://svtlvtv.fly.dev/torrserver`.
  - Login on: the URL is `https://svtlvtv.fly.dev/torrserver/torrents`, and the header is correct.
  - Login off: the request has no `Authorization` header and no `headers` key.
  - Use fake credentials only.
- [x] Run `node --test tests/torrserver-one-link.test.cjs tests/torrserver-ownership.test.cjs tests/torrserver-playback.test.cjs`.
- [x] Run `npx --yes acorn@8.14.0 --ecma5 --silent app.min.js`.
- [x] Run `go test ./pkg/storage/` in `backend/`. It checks the version stamp. All these checks must pass before Task 5.

### Task 5: Record the side findings

**Files:**
- Create: `docs/backlog/20261227-msx-public-address.md`
- Create: `docs/backlog/20261227-torrserver-password-quota-log.md`
- Modify: `docs/backlog/README.md`

- [x] Record this issue: the deploy workflow builds `msx/start.json` with `http://svtlv:8092`. MSX cannot use it from the public address.
- [x] Record the password logging defect. The settings input passes the TorrServer password to `Storage.set` (`app.min.js:65426`). When local storage exceeds its quota, `Storage.set` logs the raw value (`app.min.js:66664`).
- [x] Add the two items to the backlog index. Do not fix them.
- [x] Record each other real issue that the work found, one file for each issue.
  - Found in Task 3: `url$6` (`app.min.js:10084`) keeps a trailing slash of the link, so the stream URL contains `//stream/`. API and search requests remove it. The TorrServer answer to `//stream/` is not verified.
  - Recorded: `20261227-torrserver-stream-double-slash.md`.
  - Found in Task 1: a missing `accs.db` leaves `/stream` and `/play` open. Recorded: `20261227-torrserver-missing-accs-db.md`.
- [x] Run `node --test tests/operations-docs.test.cjs`. It must pass before Task 6.

### Task 6: Verify acceptance criteria

- [x] Run `node --test tests/*.test.cjs`.
- [x] Run `npx --yes acorn@8.14.0 --ecma5 --silent` for each `svtlv/*.js` file and for `app.min.js`.
- [x] Run `docker compose --env-file .env.example config --quiet` in `devops/`.
- [x] Confirm that `git diff` shows no change in `css/`, `lang/`, `index.html` or `backend/` code.
- [x] Confirm that `git diff app.min.js` shows only the marked patch of Task 4 and its version stamp.
- [x] Confirm that the diff contains no password.

### Task 7: Update documentation

**Files:**
- Modify: `README.md`, `backend/README.md`, `CLAUDE.md`, `AGENTS.md`

- [ ] README, before the deployment: create `/home/deploy/svtlvtv/torrserver/config/accs.db`.
  - Give commands that read the password with `read -s`, write valid JSON, set mode `600` and check the JSON.
  - Tell the user that a change needs a TorrServer restart.
- [ ] README, after the deployment: give these checks. Run them on all three routes: LAN, Tailscale and public.
  - `GET /play/0000000000000000000000000000000000000000/1` without a login must give `401`. The code `500` shows that auth is off.
  - `POST /torrents` with `{"action":"list"}` without a login must give `401`.
  - The same request with `curl -u <user>` must give `200`. `curl` asks for the password.
  - Do not use `/echo` to check the password, because it accepts any password.
- [ ] README, deployment order: keep the public TorrServer route disabled until both authentication checks pass on LAN and Tailscale. Disable it again before a rollback.
- [ ] README, client setup: enter the login in Lampa. Lampa has only two links, link 1 and link 2.
  - The public address is `https://svtlvtv.fly.dev/torrserver`.
  - A public path must not end in `/ts`, because search removes that suffix.
  - My Torrents uses one membership ID for each URL and reads only the two configured IDs (`svtlv/torrserver-ownership.js:152` and `:336`).
  - If a link is empty, put the public address there. The current memberships stay visible.
  - If the public address replaces the LAN link, memberships recorded only under the LAN address disappear from My Torrents.
  - If it replaces the Tailscale link, memberships recorded only under the Tailscale address disappear from My Torrents.
  - This applies to account and guest memberships. They are not deleted and show again when the old address is restored.
  - Other TorrServer API clients now need the login.
- [ ] README, gateway requirements: remove the `/torrserver` prefix, keep `Host`, set `X-Forwarded-Proto: https` and pass `Authorization`.
- [ ] README, limits:
  - `/stream` and `/play` stay open for a known hash. `/playlist`, `/subs` and `/gst` also need no password.
  - An HTTPS page cannot call plain-HTTP TorrServer or Jackett addresses.
  - Video through Fly uses Fly bandwidth.
  - Use a strong password, because the public address has no login rate limit in Lampa.
  - The TorrServer web page does not work below `/torrserver`. Open it through LAN or Tailscale.
- [ ] README, optional password-free Tailscale route: describe a small proxy that adds the `Authorization` header. Bind it to `127.0.0.1` and publish it with `tailscale serve`. State that each tailnet device then needs no password. Do not build it.
- [ ] `backend/README.md`: add the redirect URI `https://svtlvtv.fly.dev/api/v1/auth/callback` and the post-logout URI `https://svtlvtv.fly.dev/`. The user configures the Keycloak client.
- [ ] `backend/README.md`: explain the `X-Forwarded-Proto` rule.
- [ ] `CLAUDE.md` and `AGENTS.md`: record the auth, `accs.db`, forwarded scheme and `/torrserver` rules.
- [ ] `CLAUDE.md` and `AGENTS.md`: add the subtitle font login patch to the patches to apply again after an upstream update.
- [ ] Run `node --test tests/*.test.cjs`. It must pass.
- [ ] Move this plan to `docs/plans/completed/`.

## Post-Completion

These steps are manual. Do them in this order:
1. Make sure that the public TorrServer route in `svtlv-gateway` is disabled. Keep it disabled until step 5 passes.
2. Create `accs.db` on the server before the deployment.
3. Configure the Keycloak client with the two URIs.
4. Deploy.
5. Run both authentication checks from the README directly on LAN and Tailscale. Do not continue if one check fails.
6. Change the gateway in `svtlv-gateway` and enable the public route.
7. Run the same checks on the public address.
8. Check playback, ASS subtitles with torrent fonts, external audio tracks, search, sign-in and My Torrents in a browser and on a TV, through LAN, Tailscale and the public address.

Rollback: disable the public route first, then roll back. A version without `TS_HTTPAUTH` leaves TorrServer open.
