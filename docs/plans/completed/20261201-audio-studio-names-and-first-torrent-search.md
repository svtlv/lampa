# Show audio studio names and fix the first TorrServer search

## Overview

Show the studio name when the audio track metadata supplies one. Keep the language, channel count, and codec as fallback details.

Fix the first search for TorrServer with Jackett through Torznab. Verify the fix in Torznab and Both modes with the card’s Torrents action and the actual Update action.

## Context

- `app.min.js` contains the audio menu, Parser, Request, and the torrent activity. Lampa ships this ES5 bundle directly.
- The audio menu gives per-track translation metadata priority. FFprobe can supply a track title or handler name. HLS, DASH, native players, and external audio also supply track metadata.
- The card’s Torrents action prepares the query and pushes an activity. The activity calls Parser and then filters and displays the results. Update replaces the activity with the same search parameters. Destruction clears the old Parser callbacks.
- Before this change, both TorrServer search providers used a 15-second default per attempt. Torznab now uses 50 seconds per attempt when no numeric timeout is saved. Browser Ajax and the Android bridge receive the provider timeout. Each provider can fall back once to the other distinct TorrServer link.
- A controlled check drove the original Parser and Request through both transport paths. A Torznab result due at 40 seconds timed out. In Both mode, a quick empty RuTor response made the combined result empty. A second request with the same query returned a row after two seconds. This check ran at the Parser boundary. Task 3 will exercise the card and Update.
- The official client documents about 40 seconds for Jackett `all` when an indexer fails. Its 100-second jsoup setting provides about 50 seconds for the response. The pinned TorrServer queries configured Torznab providers in sequence and uses Go’s default HTTP client. These sources support a bounded client default. Total server time can vary with the provider configuration. [Official client search](https://github.com/YouROK/TorrServe/blob/master/app/src/main/java/ru/yourok/torrserve/server/api/Api.kt) · [MatriX.150 Torznab code](https://github.com/YouROK/TorrServer/blob/MatriX.150/server/torznab/torznab.go)
- MatriX.150 can turn an upstream error into an empty HTTP 200 array. Lampa receives the same payload for a valid search with no matches. [MatriX.150 search handler](https://github.com/YouROK/TorrServer/blob/MatriX.150/server/web/api/torznab.go)
- The user confirmed the TorrServer and Jackett path. No known failing title or recorded live response is available in the checkout. The controlled check used no credentials or deployed service.
- An earlier Node run found 28 failures in `tests/settings-visibility.test.cjs` from a generated variable name. An in-memory fixture repair passed all 28. The ES5 gate also passed.

## Development Approach

- Use test-driven development for both fixes. Run each regression against the original bundle before editing production code.
- Use the existing Node VM pattern. Control network responses and time at the Ajax and Android bridge boundaries.
- Run the focused tests, full Node suite, and ES5 gate before moving to the next fix.
- Commit the settings fixture repair separately. Put each fix, its tests, and its backlog deletion in one commit.
- Exclude `.agrouter/config`, `.dockerignore`, and `.autopilot/` from task edits and commits.

## Implementation Steps

### Task 1: Restore the Node test baseline

Files — `tests/settings-visibility.test.cjs`

- [x] Update the fixture to find the receiver used by the extracted full-card code. Keep the existing assertions.
- [x] Run the focused settings test and `node --test tests/*.test.cjs`. Commit the test-only repair separately.

### Task 2: Show studio names in the audio track menu

Files — `app.min.js`, `tests/player-audio-labels.test.cjs`, `docs/backlog/show-audio-track-studio-names.md`

- [x] Exercise the audio menu with tracks that share a language, channel count, and codec but have different studio names. Cover missing, blank, generic, and malformed metadata.
- [x] Prefer meaningful studio labels from the metadata that the current sources supply. Keep translation priority, `ignore_translate`, and the current source order. Use the existing language, channel count, and codec details when the metadata supplies no studio name.
- [x] Validate the FFprobe title before choosing it over the handler name. Test a valid studio handler with a blank, generic, or malformed title.
- [x] Test the audio menu with GStreamer’s actual track fields and label format. Show the studio title when valid. Keep the codec, channel count, and sample rate as fallback text.
- [x] Render metadata as text. Test markup, ampersands, and template tokens through the menu. Verify track order, selected state, and the selection callback after reopening the menu.
- [x] Run the focused tests, full Node suite, and ES5 gate. Remove the audio backlog file in the verified fix commit.

### Task 3: Fix the first TorrServer search through Jackett

Files — `app.min.js`, `tests/torrent-search.test.cjs`, `tests/torrserver-one-link.test.cjs` if needed, `README.md`, `docs/backlog/torrent-search-shows-results-only-after-update.md`

- [x] Start from the card’s Torrents action and select the actual Update button. Trace the prepared query, `Parser.get`, the TorrServer provider, `Torserver.request`, and `Request.native`. Follow the response through filtering and display. Verify that Update destroys the activity and sends the same query.
- [x] Use a known failing query or a redacted recording if one becomes available. Otherwise, use a clock-controlled fixture with a cold Torznab result at 40 seconds and a faster result on Update. In `torznab` mode, assert the original connection error. In `both` mode, assert that a fast empty RuTor response leads to the original no-results screen. Verify that Update shows the expected row in both modes.
- [x] Confirm the client deadline before changing it. Test a timely HTTP 200 empty array, an HTTP error or invalid payload, and a result excluded by a filter. Verify the expected screen for each case. Record when TorrServer returns HTTP 200 empty for an upstream failure.
- [x] Give `/torznab/search/` a 50-second default per attempt if the regression confirms the 15-second deadline. Use the official client’s effective response window to set this budget. Apply it through the existing request options. Keep RuTor and the direct parser defaults at 15 seconds.
- [x] Honor stored numeric timeout selections, including 15 seconds, on both links. Check stored presence before applying the default. Exercise an unset value after a prior `Storage.field` read, a stored override, and a setting change between searches. Check reserve storage if the selected accessor uses it. Document when the Torznab default applies and how explicit settings override it.
- [x] Show the effective default in the timeout setting, including both provider deadlines in Both mode. Add a Default option that restores the effective default after a numeric selection. Test the unset display, a numeric selection, and a return to Default.
- [x] Verify that the fixed first search displays the cold result in both modes. Check the timeout passed to Ajax and the Android bridge. Verify fallback from either selected TorrServer link with one attempt per distinct search endpoint. Compare the URLs after search normalization. Test that a failed search makes one attempt when two links differ only by the `/ts` suffix. Check cancellation on Back and replacement, and discard callbacks after a connection setting changes. Keep the existing merge and error rules.
- [x] Test Back followed by immediate re-entry before the 200 ms destruction delay expires. Verify that delayed cleanup cancels only the old activity’s work. Verify that the new search still completes and displays its result.
- [x] Run the focused tests, full Node suite, and ES5 gate for the controlled fix.

The controlled card search used the same query on both transports. The original 15-second deadline showed a connection error in Torznab mode.
In Both mode, the fast empty RuTor response produced the no-results screen. Update destroyed the old activity and displayed the result after two seconds.
With the new default, both modes displayed the first result after 40 seconds. A timely empty response and a filtered result showed their respective empty screens.
The fixture verifies the client timeout mechanism. The reported incident still needs a known title and live response on the affected device.

### Task 4: Verify acceptance criteria

Files — `.github/workflows/tests.yaml`, `tests/torrent-search.test.cjs`

- [x] Add `tests/player-audio-labels.test.cjs` and `tests/torrent-search.test.cjs` to the frontend CI job. Run the matching CI commands locally.
- [x] Add focused checks for the 15-second default in direct Jackett and Prowlarr searches. Run `node --test tests/*.test.cjs`.
- [x] Run `for script in svtlv/*.js app.min.js; do npx --yes acorn@8.14.0 --ecma5 --silent "$script" || exit 1; done`.
- [x] Review V8 coverage where it maps the extracted code reliably. Use the focused tests to verify each changed behavior.
- [x] Check that each fix commit includes its tests. Check that the verified audio fix removes its backlog file. Keep the torrent backlog file for the pending live check. Check that the Autopilot setup values remain intact.

### Task 5: Check documentation and report the evidence

- [x] Check the documented Torznab default, numeric overrides, and per-link fallback against the tests. Run the relevant documentation checks after edits.
- [x] Report the controlled first-search result, the faster Update result, and the remaining live checks. State that the controlled result verifies the client timeout mechanism.
- [x] Record search request ownership, URL comparison, and the focused checks in `AGENTS.md` and `CLAUDE.md`.

The controlled browser and Android bridge tests verify the client timeout mechanism. With a 15-second timeout, the first card search showed a connection error in Torznab mode. In Both mode, the fast empty RuTor response led to the no-results screen. Update sent the same query and showed the result after two seconds. With the 50-second Torznab default, the first search showed the result after 40 seconds in both modes.

The tests also verify the saved numeric override, one full timeout for each distinct link, and an empty response that completes on the first link. The documentation checks, all 787 Node tests, and the ES5 check passed. The live search and TV audio checks remain below.

After code review, all 794 Node tests and the ES5 check passed. The Go tests, race tests, linter, and Compose validation also passed. The review verified that mixed search responses keep usable rows and that audio labels fill in missing track details.

## Post-Completion

When a known failing title becomes available, compare the first card search and Update with the same query on the affected device. Record the mode, selected link, timeout, elapsed time, and response type. Live confirmation must establish whether the reported incident used the same timeout mechanism. Keep `docs/backlog/torrent-search-shows-results-only-after-update.md` open until this check passes.

On a supported TV, open the audio menu for media with named and unnamed tracks. Verify the labels and select both tracks with the remote.
