# YouTube Auto Subtitles (Türkçe için TR, Diğerleri için EN / TR for Turkish, EN for Others)

[Türkçe](#türkçe) | [English](#english)

## Türkçe

Otomatik olarak şunları görüntüleyen bir Violentmonkey/Tampermonkey kullanıcı betiğidir:
- Türkçe YouTube videoları için **Türkçe** altyazılar.
- İngilizce dahil diğer tüm diller için **İngilizce** altyazılar (gerektiğinde otomatik çevrilmiş olarak).

### Özellikler
- Orijinal konuşulan dili algılar ve otomatik dublajlı ses/ASR parçalarını yok sayar.
- Her video yüklenişinde **orijinal sesi** zorunlu kılar (mümkün olduğunda dublajlı / otomatik dublajlı ses parçalarından geçiş yapar).
- Hem oynatıcı `displaySettings` ayarı hem de CSS aracılığıyla **sarı altyazı rengini** (`#ffff00`) zorunlu kılar.
- Otomatik oluşturulan altyazılar yerine manuel altyazıları tercih eder.
- Ekran göstergesi ile **TR → EN → KAPALI** (veya **L1 → L2 → KAPALI**) arasında geçiş yapmak için **`Alt + C`** klavye kısayolu.
- Arama çubuklarına veya yorum kutularına yazarken tuş vuruşlarını güvenli bir şekilde yok sayar.
- YouTube'un tek sayfalı gezinme (SPA) yapısıyla uyumlu çalışır.

### Kurulum
1. [Violentmonkey](https://violentmonkey.github.io/) eklentisini kurun.
2. Eklenti özelliklerinde şu seçenekleri etkinleştirin:
   - **Görev çubuğuna sabitle**
   - **Kullanıcı betiklerine izin ver**
3. İki sürümden birini seçin:
   - **Standart (TR / EN, `v2.8`):** [youtube-auto-subtitles.user.js dosyasını kur](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js)
   - **Yapılandırılabilir (L1 / L2, `v3.3`):** [youtube-auto-subtitles-configurable.user.js dosyasını kur](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js) — varsayılan olarak sarı altyazılar ve zorunlu orijinal ses açık şekilde `TR`/`EN` gelir; **L1**, **L2**, L1 videolarında altyazıları gizleme, sarı altyazı rengi ve orijinal ses zorlama ayarlarını yapılandırmak için video oynatıcının içindeyken **`Alt + Shift + C`** tuşlarına basın.

Değişiklik geçmişi için [CHANGELOG.md](CHANGELOG.md) dosyasına bakın.

---

## English

A Violentmonkey/Tampermonkey userscript that automatically displays:
- **Turkish** subtitles for Turkish YouTube videos.
- **English** subtitles (auto-translated when necessary) for all other languages, including English.

### Features
- Detects original spoken language and ignores auto-dubbed audio/ASR tracks.
- Forces **original audio** on every video load (switching away from dubbed / auto-dubbed audio tracks when available).
- Forces **yellow subtitle color** (`#ffff00`) via both player `displaySettings` and CSS.
- Prefers manual captions over auto-generated ones.
- **`Alt + C`** keyboard shortcut to cycle **TR → EN → OFF** (or **L1 → L2 → OFF**) with an on-screen indicator.
- Safely ignores keystrokes when typing in search bars or comment boxes.
- Works with YouTube's single-page navigation.

### Install
1. Install [Violentmonkey](https://violentmonkey.github.io/).
2. In extension properties, enable:
   - **Pin to taskbar**
   - **Allow user scripts**
3. Choose one of the two variants:
   - **Standard (TR / EN, `v2.8`):** [Install youtube-auto-subtitles.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js)
   - **Configurable (L1 / L2, `v3.3`):** [Install youtube-auto-subtitles-configurable.user.js](https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js) — defaults to `TR`/`EN` with yellow subtitles and forced original audio on; press **`Alt + Shift + C`** inside the video player to configure **L1**, **L2**, hiding subtitles on L1 videos, yellow subtitle color, and original audio forcing.

See [CHANGELOG.md](CHANGELOG.md) for the release and fix history.
