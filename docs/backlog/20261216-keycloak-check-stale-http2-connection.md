---
finding_key: lampa-keycloak-check-stale-http2-connection
status: open
priority: medium
component: backend/pkg/health (KeycloakCheck), OIDC login client
created: 2026-12-16
---

# Keycloak discovery check stays failed for about 15 minutes after a host network change

## Problem

After the host changes its internet route (for example, from Ethernet to Wi-Fi), the
`keycloak` check of `lampa-api` can stay failed for 15 to 17 minutes. Keycloak itself
is healthy during this time, and a new request from the same container succeeds. The
check recovers by itself only when TCP closes the broken connection.

## Evidence (2026-12-16, sanitized)

- The failure occurred three times on one day. Each time, it started within about
  one minute of a host route change: 19:38 to 20:00 UTC, 20:21 to 20:37 UTC, and from
  22:20 UTC. Keycloak readiness and the `database` check stayed healthy.
- During the third failure, the `lampa-api` network namespace had one ESTABLISHED TCP
  connection to the Keycloak HTTPS endpoint (port 443). The kernel showed this state on
  that connection: retransmission timer active, 9 retransmissions, 305 bytes not
  acknowledged in the send queue. No other connection to port 443 was open.
- `KeycloakCheck` creates one `http.Client` for the life of the process with the
  default transport. The discovery endpoint negotiates HTTP/2. The default HTTP/2
  transport sends no health ping (`ReadIdleTimeout` is 0). When a request reaches the
  3-second check timeout, only the HTTP/2 stream is reset, not the connection. Thus
  each new check uses the same dead connection.
- The host uses `net.ipv4.tcp_retries2 = 15`. TCP stops the retransmissions after about
  15 to 16 minutes. This agrees with the observed failure time.
- The containers did not restart. The check recovered without operator action in the
  first two events.

## Impact

- A false `keycloak` Warning and an owner page after each network change.
- Probable (not verified): the OIDC login client of `lampa-api` has the same behavior.
  If it uses a shared or similar long-lived transport, user sign-in can fail for about
  15 minutes after a network change.

## Proposal

- Configure the HTTP/2 transport of the health check and of the OIDC/login HTTP client
  with `ReadIdleTimeout` (for example 15 to 30 s) and `PingTimeout` (for example 5 to
  10 s). Use `golang.org/x/net/http2.ConfigureTransports` or the equivalent
  `http.Transport.HTTP2` settings of the Go version in use.
- Alternative or addition: after a failed or timed-out discovery request, call
  `CloseIdleConnections()` on the client, so the next check opens a new connection.

## Acceptance criteria

- A test with a server that stops answering on an open connection (no RST) shows that
  the check uses a new connection within two check intervals (120 s).
- The login client recovers within the same time.
- Normal healthy checks continue to reuse one connection (no new TLS handshake for
  each check).
- No change to the check timeout, the threshold or the monitoring configuration.
