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
2. Click the raw script link to install:
   [Install youtube-auto-subtitles.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js)
