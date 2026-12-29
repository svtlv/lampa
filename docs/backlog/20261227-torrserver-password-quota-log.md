---
finding_key: lampa-torrserver-password-quota-log
status: open
priority: low
component: app.min.js (Storage.set)
created: 2026-12-27
---

# The TorrServer password goes to the log when local storage is full

## Problem

The settings input passes the TorrServer password to `Storage.set` (`app.min.js:65460`).
When local storage exceeds its quota, `Storage.set` logs the raw value
(`app.min.js:66698`).

The bundle replaces `console.log` with its own logger. The logger keeps each message for
the in-app console. Thus the password can show there and in the browser console.

## Evidence

Read from the source code. Not reproduced with a full local storage.

`svtlv/account-sync.js` also applies synced values with `Storage.set`, so a synced password
uses the same path.

The keyboard log in the settings input also recorded the value, on each normal entry. That
cause is fixed. This item covers only the full-storage cause.

## Impact

A person who can read a console of the device can read the password. The log line needs a
full local storage.

## Proposal

Do not log the value in the quota message. The message with the key name is sufficient.
This is a change to the upstream bundle, so mark it as a fork patch.
