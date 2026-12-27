# Backlog navigation

The linked record contains the requirements, status, and priority. This list does not authorize implementation or deployment.

## High priority: database backup

- [Add a backup service for the Lampa database](20261227-lampa-database-backup-service.md).
  The database has no automatic backup now.

## First: connection recovery (medium)

1. [Recover the Keycloak connection after a network change](20261216-keycloak-check-stale-http2-connection.md).
   Keep the recorded medium priority. Verify health-check recovery and the separate login-client requirement; login impact is not yet verified.

## Existing plans

The completed plans in `../plans/completed/` retain earlier implementation and owner decisions. They do not prove completion of this connection-recovery item. Do not restore the earlier retired migration or capacity work.