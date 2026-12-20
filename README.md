# YouTube Auto Subtitles (TR for Turkish, EN for Others)

A Violentmonkey/Tampermonkey userscript that automatically displays:
- **Turkish** subtitles for Turkish YouTube videos.
- **English** subtitles (auto-translated when necessary) for all other languages, including English.

## Features
- Detects original spoken language and ignores auto-dubbed audio/ASR tracks.
- Forces **original audio** on every video load (switching away from dubbed / auto-dubbed audio tracks when available).
- Forces **yellow subtitle color** (`#ffff00`) via both player `displaySettings` and CSS.
- Prefers manual captions over auto-generated ones.
- **`Alt + C`** keyboard shortcut to cycle **TR → EN → OFF** (or **L1 → L2 → OFF**) with an on-screen indicator.
- Safely ignores keystrokes when typing in search bars or comment boxes.
- Works with YouTube's single-page navigation.

## Install
1. Install [Violentmonkey](https://violentmonkey.github.io/).
2. Choose one of the two variants:
   - **Standard (TR / EN, `v2.7`):** [Install youtube-auto-subtitles.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js)
   - **Configurable (L1 / L2, `v3.2`):** [Install youtube-auto-subtitles-configurable.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js) — defaults to `TR`/`EN` with yellow subtitles and forced original audio on; press **`Alt + Shift + C`** inside the video player to configure **L1**, **L2**, hiding subtitles on L1 videos, yellow subtitle color, and original audio forcing.
