# YouTube Auto Subtitles (TR for Turkish, EN for Others)

A Violentmonkey/Tampermonkey userscript that automatically displays:
- **Turkish** subtitles for Turkish YouTube videos.
- **English** subtitles (auto-translated when necessary) for all other languages, including English.

## Features
- Detects original spoken language and ignores auto-dubbed audio/ASR tracks.
- Prefers manual captions over auto-generated ones.
- **`Alt + S`** keyboard shortcut to cycle **TR → EN → OFF** with an on-screen indicator.
- Safely ignores keystrokes when typing in search bars or comment boxes.
- Works with YouTube's single-page navigation.

## Install
1. Install [Violentmonkey](https://violentmonkey.github.io/).
2. Choose one of the two variants:
   - **Standard (TR / EN, `v2.5`):** [Install youtube-auto-subtitles.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js)
   - **Configurable (L1 / L2, `v3.0`):** [Install youtube-auto-subtitles-configurable.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js) — defaults to `TR`/`EN`, press **`Alt + Shift + S`** inside the video player to pick your own **L1** (primary) and **L2** (fallback) languages (plus an option to hide subtitles on L1 videos).
