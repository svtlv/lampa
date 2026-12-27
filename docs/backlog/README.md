# Backlog navigation

The linked record contains the requirements, status, and priority. This list does not authorize implementation or deployment.

## First: connection recovery (medium)

1. [Recover the Keycloak connection after a network change](20261216-keycloak-check-stale-http2-connection.md).
   Keep the recorded medium priority. Verify health-check recovery and the separate login-client requirement; login impact is not yet verified.

## Public access through the gateway

- [A missing `accs.db` leaves TorrServer streams open](20261227-torrserver-missing-accs-db.md) (medium).
- [MSX cannot use the public address](20261227-msx-public-address.md) (low).
- [The TorrServer password goes to the log when local storage is full](20261227-torrserver-password-quota-log.md) (low).
- [A TorrServer link with a trailing slash gives `//stream/`](20261227-torrserver-stream-double-slash.md) (low).

## Existing plans

The completed plans in `../plans/completed/` retain earlier implementation and owner decisions. They do not prove completion of this connection-recovery item. Do not restore the earlier retired migration or capacity work.