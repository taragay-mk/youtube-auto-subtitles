# Changelog

All notable changes to both userscript variants are documented in this file.

- **Standard (TR / EN):** `youtube-auto-subtitles.user.js`
- **Configurable (L1 / L2):** `youtube-auto-subtitles-configurable.user.js`

---

## 2026-12-25 — Standard `v2.8` / Configurable `v3.3`

### Fixed
- **0:00 playback restart loop from repeated audio-track switches** ([#1](https://github.com/taragay-mk/youtube-auto-subtitles/pull/1), [#2](https://github.com/taragay-mk/youtube-auto-subtitles/pull/2)):
  - Added a per-video `switchedAudioVideoId` guard so `player.setAudioTrack()` runs at most once per video ID (reset in `onNavigate()` when leaving `/watch` or switching to a different video, and preserved across duplicate `yt-navigate-finish` events and Settings Save).
  - Guarded the 1500ms audio recheck timer against re-switching a video that was already switched.
  - Checked `player.getAudioTrack?.()` against the target original track ID (`getAudioTrackId()`) before calling `setAudioTrack()`, in addition to object-reference and non-dubbed metadata-string checks.
  - Hardened the 300ms subtitle reapply timer to verify `getVideoId()` and clear stale pending timers on `onNavigate()`, mode toggle to `OFF`, or reschedule so fast video switches don't replay stale caption state.

### Docs
- Updated `README.md` version labels to `v2.8` / `v3.3` ([#3](https://github.com/taragay-mk/youtube-auto-subtitles/pull/3)).

---

## 2026-12-22

- Added MIT `LICENSE` (`68b2795`).

---

## 2026-12-20 — Standard `v2.7` / Configurable `v3.2`

- Switched keyboard shortcuts to `Alt + C` (cycle modes) and `Alt + Shift + C` (open settings in the configurable variant) (`7f6c27c`).
- Added Turkish README section before English (`f8ba47e`).

## 2026-12-20 — Standard `v2.6` / Configurable `v3.1`

- Added forced yellow subtitles (`#ffff00`) and forced original audio track selection (avoiding dubbed/auto-dubbed tracks) to both scripts (`99d0bf1`).

## 2026-12-20 — Configurable `v3.0`

- Added configurable L1/L2 variant (`youtube-auto-subtitles-configurable.user.js`) (`473da33`).

## 2026-12-20 — Standard `v2.5`

- Initial commit (`678086f`).
