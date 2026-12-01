---
worth: yes
where: app.min.js:8655
added: 2026-12-01
---
# Show dubbing studio names in the audio track menu

The player can show labels such as `ru / 2 Ch / EAC3`. These labels can look the same for tracks from different studios.

Use the dubbing studio name as the main label when the track metadata provides one. For example, show `HDrezka Studio` or `LostFilm`. Keep the language, channel count, and codec as fallback details when the studio name is unknown.
