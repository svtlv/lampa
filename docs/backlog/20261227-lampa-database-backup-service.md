---
finding_key: lampa-database-backup-service
status: open
priority: high
component: Compose deployment, lampa-db
created: 2026-12-27
---

# Add a backup service for the Lampa database

## Problem

The `lampa` database has no automatic backup. The database holds the synced user data and the TorrServer hashes of each account. The deployment workflow makes no backups, and the [README](../../README.md#operations) gives only a manual procedure. A loss of the `lampa_db_data` volume thus causes a permanent loss of this data.

The owner decided on December 27, 2026 that the Lampa deployment must supply its own backup service.

## Proposed scope

- Add a backup service to the server Compose files. It must start with the full deployment and restart automatically.
- Make one backup of the `lampa` database each day. Use `pg_dump` in the custom format (`-Fc`) with a client version that is not older than the database server (PostgreSQL 18).
- Write the files to a host directory that is not in the database volume. Make the directory a setting in the server `.env` file.
- Keep the backups for 30 days. Make this time a setting.
- Give the service a health check that fails if there is no recent complete backup.

Select the implementation during planning. A small container with `pg_dump` and a schedule can be sufficient. The TorrServer and Jackett directories are not in this scope.

## Acceptance criteria

- [ ] The service makes one complete backup each day, and also after the first start if no recent backup exists.
- [ ] It writes to a temporary name and changes the name to `lampa_YYYYMMDD_HHMMSS.dump` (UTC) only after `pg_dump` completes. A failed or stopped run does not leave a file with the final name.
- [ ] A failed backup causes a clear error in the log and a failed health check. It does not delete earlier backups.
- [ ] The cleanup deletes only old files that agree with the backup name pattern. It never deletes the newest complete backup.
- [ ] Only the backup account can read the files. The password is not in the command line, the image, or the logs.
- [ ] A test restores a backup into an empty PostgreSQL 18 database. It compares the tables, the row counts, and the migration version.
- [ ] A test with synthetic data shows that `lampa-api` can read sealed credentials after a restore with the same `LAMPA_API_DATA_KEY`. The backup does not contain this key. The documentation tells the operator to keep the key in a separate safe location.
- [ ] The README describes the settings, the schedule, the restore procedure, and the rollback.

## After the deployment

The server has a daily check that restores the newest backups in an isolated container. When this service is active, the server administrator adds the Lampa backups to that check. The file name and the UTC time above make this possible.
