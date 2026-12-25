// ==UserScript==
// @name         YouTube Auto Subtitles (Configurable L1/L2)
// @namespace    https://github.com/taragay-mk/youtube-auto-subtitles
// @version      3.3
// @description  Configurable YouTube auto-subtitles: pick your native language (L1) and fallback language (L2), with options to hide subtitles on L1 videos, force yellow subtitles, and stick to original audio (avoiding dubbed tracks). Alt+C cycles L1 / L2 / Off; Alt+Shift+C opens settings.
// @author       taragay-mk
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js
// @downloadURL  https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles-configurable.user.js
// ==/UserScript==

(function () {
  'use strict';

  const OFF = 'off';
  const STORAGE_KEY = 'yt_auto_sub_config';
  const DEFAULTS = {
    l1: 'tr',
    l2: 'en',
    l1Off: false,
    yellowSubtitles: true,
    forceOriginalAudio: true,
  };
  const MAX_RETRIES = 25;
  const RETRY_DELAY_MS = 400;
  const TOAST_ID = 'yt-auto-sub-toast';
  const MODAL_ID = 'yt-auto-sub-settings';
  const YELLOW_STYLE_ID = 'yt-auto-sub-yellow-style';

  const ORIGINAL_NAME_RE = /original|orijinal|originale|origine|原声|オリジナル|원본/i;
  const AUTO_DUB_NAME_RE =
    /auto[- ]?dub|\bdub(bed|bing)?\b|automatic(?:ally)?\s*dub|otomatik\s*dublaj|doublage\s*auto|doblaje\s*auto|自动配音|自動吹き替え/i;

  // Unambiguous script hints for title-based fallback detection.
  const TITLE_HINTS = {
    tr: /[ğĞşŞıİ]/,
    ja: /[\u3040-\u30ff]/,
    ko: /[\uac00-\ud7af]/,
    zh: /[\u4e00-\u9fff]/,
    ru: /[\u0400-\u04ff]/,
    uk: /[іїєґІЇЄҐ]/,
    ar: /[\u0600-\u06ff]/,
    fa: /[\u0600-\u06ff]/,
    he: /[\u0590-\u05ff]/,
    el: /[\u0370-\u03ff]/,
    th: /[\u0e00-\u0e7f]/,
    hi: /[\u0900-\u097f]/,
  };

  const FALLBACK_LANGS = [
    'ar', 'az', 'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fr',
    'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'no', 'pl', 'pt', 'ro',
    'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh-Hans', 'zh-Hant',
  ];

  const LANG_CODE_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

  let handledVideoId = null;
  let audioCheckedVideoId = null;
  let switchedAudioVideoId = null;
  let currentMode = null; // language code or 'off'
  let retryTimer = null;
  let reapplyTimer = null;
  let audioRecheckTimer = null;
  let toastTimer = null;

  const displayNames =
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'language' })
      : null;

  function normalizeLangCode(code) {
    if (typeof code !== 'string') return '';
    const cleaned = code.trim().replace(/_/g, '-');
    return LANG_CODE_RE.test(cleaned) ? cleaned : '';
  }

  function baseLang(code) {
    if (typeof code !== 'string') return '';
    return code.trim().toLowerCase().split(/[-_.]/)[0];
  }

  function matchesLang(code, target) {
    if (!code || !target) return false;
    const c = code.trim().toLowerCase().replace(/_/g, '-');
    const t = target.trim().toLowerCase().replace(/_/g, '-');
    if (c === t) return true;
    // Match regional subtags (e.g. "en-US" matches "en", "zh-Hans" matches "zh").
    if (!t.includes('-') && c.startsWith(`${t}-`)) return true;
    return false;
  }

  function getLanguageLabel(code, knownName) {
    if (knownName) return knownName;
    if (!code) return '';
    try {
      const formatted = displayNames?.of(code);
      if (formatted && formatted.toLowerCase() !== code.toLowerCase()) {
        return formatted;
      }
    } catch (_) {}
    return code.toUpperCase();
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      return {
        l1: normalizeLangCode(parsed.l1) || DEFAULTS.l1,
        l2: normalizeLangCode(parsed.l2) || DEFAULTS.l2,
        l1Off: Boolean(parsed.l1Off),
        yellowSubtitles:
          typeof parsed.yellowSubtitles === 'boolean'
            ? parsed.yellowSubtitles
            : DEFAULTS.yellowSubtitles,
        forceOriginalAudio:
          typeof parsed.forceOriginalAudio === 'boolean'
            ? parsed.forceOriginalAudio
            : DEFAULTS.forceOriginalAudio,
      };
    } catch (_) {
      return { ...DEFAULTS };
    }
  }

  function saveConfig(cfg) {
    const clean = {
      l1: normalizeLangCode(cfg.l1) || DEFAULTS.l1,
      l2: normalizeLangCode(cfg.l2) || DEFAULTS.l2,
      l1Off: Boolean(cfg.l1Off),
      yellowSubtitles: Boolean(cfg.yellowSubtitles),
      forceOriginalAudio: Boolean(cfg.forceOriginalAudio),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (_) {}
    return clean;
  }

  function getCycleOrder(cfg) {
    if (matchesLang(cfg.l1, cfg.l2) && matchesLang(cfg.l2, cfg.l1)) {
      return [cfg.l1, OFF];
    }
    return [cfg.l1, cfg.l2, OFF];
  }

  function getVideoId() {
    if (window.location.pathname !== '/watch') return null;
    return new URLSearchParams(window.location.search).get('v');
  }

  function getTrackName(track) {
    if (!track) return '';
    if (typeof track.displayName === 'string') return track.displayName;
    if (typeof track.name === 'string') return track.name;
    if (typeof track.name?.simpleText === 'string') return track.name.simpleText;
    if (Array.isArray(track.name?.runs)) {
      return track.name.runs.map((r) => r?.text || '').join('');
    }
    return '';
  }

  function getTrackKey(track) {
    if (!track) return '';
    if (track.vssId) return `vss:${track.vssId}`;
    return `meta:${baseLang(track.languageCode)}|${track.kind || ''}|${getTrackName(track)}`;
  }

  function isDubbedAudioTrack(audioTrack) {
    if (!audioTrack) return false;
    if (audioTrack.isAutoDubbed === true) return true;
    const name = getTrackName(audioTrack);
    if (name && AUTO_DUB_NAME_RE.test(name)) return true;
    const id = audioTrack.audioTrackId || audioTrack.id || '';
    if (/\.10$/.test(id)) return true;
    return false;
  }

  function getAutoDubbedCaptionKeys(renderer) {
    const keys = new Set();
    const audioTracks = renderer?.audioTracks || [];
    const captionTracks = renderer?.captionTracks || [];
    if (audioTracks.length === 0 || captionTracks.length === 0) return keys;

    const dubbedIndices = new Set();
    const nonDubbedIndices = new Set();
    for (const at of audioTracks) {
      const list = Array.isArray(at?.captionTrackIndices) ? at.captionTrackIndices : [];
      if (isDubbedAudioTrack(at)) {
        for (const i of list) dubbedIndices.add(i);
      } else {
        for (const i of list) nonDubbedIndices.add(i);
      }
    }

    for (const i of nonDubbedIndices) {
      dubbedIndices.delete(i);
    }
    for (const i of dubbedIndices) {
      const key = getTrackKey(captionTracks[i]);
      if (key) keys.add(key);
    }
    return keys;
  }

  function isDubbedTrack(track, autoDubbedKeys) {
    if (!track) return false;
    if (autoDubbedKeys && autoDubbedKeys.has(getTrackKey(track))) return true;
    const nameText = getTrackName(track);
    const vss = track.vssId || '';
    return AUTO_DUB_NAME_RE.test(nameText) || /dub/i.test(vss);
  }

  function showToast(text) {
    const container = document.getElementById('movie_player');
    if (!container) return;

    let toast = document.getElementById(TOAST_ID);
    if (!toast || toast.parentElement !== container) {
      if (toast) toast.remove();
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      Object.assign(toast.style, {
        position: 'absolute',
        top: '16px',
        right: '16px',
        zIndex: '9999',
        padding: '6px 12px',
        borderRadius: '6px',
        background: 'rgba(15, 15, 15, 0.85)',
        color: '#fff',
        fontSize: '14px',
        fontWeight: '600',
        fontFamily: 'YouTube Sans, Roboto, Arial, sans-serif',
        pointerEvents: 'none',
        transition: 'opacity 0.2s ease',
        opacity: '0',
      });
      container.appendChild(toast);
    }

    toast.textContent = text;
    toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = '0';
    }, 1400);
  }

  function applyYellowSubtitles(player, enabled) {
    const existing = document.getElementById(YELLOW_STYLE_ID);
    if (enabled) {
      if (!existing) {
        const style = document.createElement('style');
        style.id = YELLOW_STYLE_ID;
        style.textContent = '.ytp-caption-segment { color: #ffff00 !important; }';
        (document.head || document.documentElement).appendChild(style);
      }
      try {
        const current = player?.getOption?.('captions', 'displaySettings');
        const next =
          current && typeof current === 'object'
            ? { ...current, color: '#ffff00' }
            : { color: '#ffff00' };
        player?.setOption?.('captions', 'displaySettings', next);
      } catch (_) {}
    } else if (existing) {
      existing.remove();
    }
  }

  function extractTrackStrings(track) {
    const strings = [];
    const seen = new Set();
    const visit = (val, depth) => {
      if (val == null || depth > 2) return;
      if (typeof val === 'string') {
        if (val.length > 0 && val.length < 120) strings.push(val);
        return;
      }
      if (typeof val !== 'object' || seen.has(val) || Array.isArray(val)) return;
      seen.add(val);
      for (const v of Object.values(val)) {
        visit(v, depth + 1);
      }
    };
    visit(track, 0);
    return strings;
  }

  function getOriginalAudioIdFromResponse(player, expectedVideoId) {
    try {
      const resp = getFreshPlayerResponse(player, expectedVideoId);
      if (!resp) return '';
      const renderer = resp?.captions?.playerCaptionsTracklistRenderer;
      const audioTracks = renderer?.audioTracks || [];
      const nonDubbed = audioTracks.filter((a) => !isDubbedAudioTrack(a));
      if (nonDubbed.length > 0) {
        const picked =
          nonDubbed.find((a) => ORIGINAL_NAME_RE.test(a.displayName || '') || a.isOriginal === true) ||
          nonDubbed.find((a) => a.audioIsDefault) ||
          nonDubbed.find((a) => /\.(?:4|0)$/.test(a.audioTrackId || a.id || '')) ||
          nonDubbed[0];
        const id = picked?.audioTrackId || picked?.id || '';
        if (id) return id;
      }
      const formats = resp?.streamingData?.adaptiveFormats || [];
      for (const fmt of formats) {
        const at = fmt?.audioTrack;
        if (!at || isDubbedAudioTrack(at)) continue;
        const id = at.id || at.audioTrackId || '';
        if (ORIGINAL_NAME_RE.test(at.displayName || '') || at.isOriginal === true || /\.(?:4|0)$/.test(id)) {
          if (id) return id;
        }
      }
    } catch (_) {}
    return '';
  }

  function scoreLiveAudioTrack(track, targetOriginalId) {
    const strings = extractTrackStrings(track);
    const joined = strings.join(' | ');
    const isDubbed =
      track?.isAutoDubbed === true ||
      AUTO_DUB_NAME_RE.test(joined) ||
      strings.some((s) => /\.10$/.test(s) && s.length <= 16);

    let score = 0;
    if (isDubbed) score -= 200;
    if (targetOriginalId && strings.includes(targetOriginalId)) score += 120;
    if (track?.isOriginal === true || ORIGINAL_NAME_RE.test(joined)) score += 80;
    if (strings.some((s) => /^[a-z]{2,3}(?:[-_][a-z0-9]+)?\.(?:4|0)$/i.test(s))) score += 40;
    if (!isDubbed && track?.isDefault === true) score += 10;
    return { score, isDubbed, joined };
  }

  function getAudioTrackId(track) {
    if (!track || typeof track !== 'object') return '';
    if (typeof track.audioTrackId === 'string' && track.audioTrackId) return track.audioTrackId;
    if (typeof track.id === 'string' && track.id) return track.id;
    const strings = extractTrackStrings(track);
    return strings.find((s) => /^[a-z]{2,3}(?:[-_][a-z0-9]+)?\.\d+$/i.test(s)) || '';
  }

  function forceOriginalAudio(player, expectedVideoId) {
    if (expectedVideoId && switchedAudioVideoId === expectedVideoId) {
      return true;
    }
    if (
      typeof player?.getAvailableAudioTracks !== 'function' ||
      typeof player?.setAudioTrack !== 'function'
    ) {
      return false;
    }

    let tracks;
    try {
      tracks = player.getAvailableAudioTracks();
    } catch (_) {
      return false;
    }
    if (!Array.isArray(tracks) || tracks.length <= 1) {
      return Array.isArray(tracks) && tracks.length === 1;
    }

    const targetOriginalId = getOriginalAudioIdFromResponse(player, expectedVideoId);
    let bestTrack = null;
    let bestInfo = { score: -Infinity, isDubbed: true, joined: '' };

    for (const track of tracks) {
      const info = scoreLiveAudioTrack(track, targetOriginalId);
      if (info.score > bestInfo.score) {
        bestInfo = info;
        bestTrack = track;
      }
    }

    if (!bestTrack || bestInfo.isDubbed || bestInfo.score <= 0) {
      return false;
    }

    try {
      const active = player.getAudioTrack?.() ?? null;
      if (active === bestTrack) {
        audioCheckedVideoId = expectedVideoId;
        return true;
      }
      if (active) {
        const activeId = getAudioTrackId(active);
        const bestId = getAudioTrackId(bestTrack);
        const activeStrings = extractTrackStrings(active);
        const activeInfo = scoreLiveAudioTrack(active, targetOriginalId);
        const activeMatchesTargetId =
          Boolean(targetOriginalId) &&
          (activeId === targetOriginalId ||
            (!activeInfo.isDubbed && activeStrings.includes(targetOriginalId)));
        const activeMatchesBestId = Boolean(activeId && bestId && activeId === bestId);
        if (
          activeMatchesTargetId ||
          activeMatchesBestId ||
          (!activeInfo.isDubbed && activeInfo.joined === bestInfo.joined)
        ) {
          audioCheckedVideoId = expectedVideoId;
          return true;
        }
      }
      switchedAudioVideoId = expectedVideoId;
      audioCheckedVideoId = expectedVideoId;
      player.setAudioTrack(bestTrack);
      console.log('[YT Auto Sub] Switched audio to original track:', bestInfo.joined);
      return true;
    } catch (err) {
      console.warn('[YT Auto Sub] setAudioTrack failed:', err);
      return false;
    }
  }

  function setCaptionsButtonState(enabled) {
    const ccBtn = document.querySelector('.ytp-subtitles-button');
    if (!ccBtn) return;
    const isPressed = ccBtn.getAttribute('aria-pressed') === 'true';
    if (enabled && !isPressed) ccBtn.click();
    if (!enabled && isPressed) ccBtn.click();
  }

  function getFreshPlayerResponse(player, expectedVideoId) {
    const resp = player.getPlayerResponse?.();
    if (resp?.videoDetails?.videoId === expectedVideoId) return resp;
    return null;
  }

  function getFreshTracklist(player, expectedVideoId) {
    const videoData = player.getVideoData?.();
    if (!videoData || videoData.video_id !== expectedVideoId) return null;

    if (typeof player.loadModule === 'function') {
      player.loadModule('captions');
    }

    let tracklist = player.getOption?.('captions', 'tracklist');
    if (!Array.isArray(tracklist) || tracklist.length === 0) {
      const resp = getFreshPlayerResponse(player, expectedVideoId);
      if (resp) {
        tracklist =
          resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      }
    }
    return Array.isArray(tracklist) && tracklist.length > 0 ? tracklist : null;
  }

  function detectVideoLanguage(player, tracklist, cfg, expectedVideoId) {
    const resp = getFreshPlayerResponse(player, expectedVideoId);
    const renderer = resp?.captions?.playerCaptionsTracklistRenderer;
    const autoDubbedKeys = getAutoDubbedCaptionKeys(renderer);

    // 1. Check original audio track metadata in playerResponse (best defense against auto-dubs)
    try {
      const audioTracks = renderer?.audioTracks || [];
      const nonDubbedAudio = audioTracks.filter((a) => !isDubbedAudioTrack(a));

      if (nonDubbedAudio.length > 0) {
        const defaultIdx = renderer?.defaultAudioTrackIndex;
        const defaultTrack =
          Number.isInteger(defaultIdx) && !isDubbedAudioTrack(audioTracks[defaultIdx])
            ? audioTracks[defaultIdx]
            : null;

        const originalAudio =
          nonDubbedAudio.find((a) => /original/i.test(a.displayName || '') || a.isOriginal === true) ||
          nonDubbedAudio.find((a) => a.audioIsDefault) ||
          defaultTrack ||
          nonDubbedAudio.find((a) => /\.(?:4|0)$/.test(a.audioTrackId || a.id || '')) ||
          nonDubbedAudio[0];

        const audioId = originalAudio?.audioTrackId || originalAudio?.id || '';
        if (audioId) {
          return { lang: audioId.split('.')[0], source: 'original-audioTrack' };
        }
      }

      // 1b. Check streamingData.adaptiveFormats[].audioTrack as secondary metadata source
      const formats = resp?.streamingData?.adaptiveFormats || [];
      const candidates = [];
      for (const fmt of formats) {
        const at = fmt?.audioTrack;
        if (!at || isDubbedAudioTrack(at)) continue;
        const id = at.id || at.audioTrackId || '';
        const lang = id.split('.')[0];
        if (!lang) continue;
        const priority =
          /original/i.test(at.displayName || '') || at.isOriginal === true
            ? 3
            : at.audioIsDefault || /\.(?:4|0)$/.test(id)
              ? 2
              : 1;
        candidates.push({ lang, priority });
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.priority - a.priority);
        return { lang: candidates[0].lang, source: 'adaptiveFormats-audioTrack' };
      }
    } catch (_) {}

    // 2. Check non-dubbed ASR tracks in tracklist
    const asrTracks = tracklist.filter(
      (t) =>
        (t.kind === 'asr' || /^a\./i.test(t.vssId || '')) &&
        !isDubbedTrack(t, autoDubbedKeys)
    );
    const l1Asr = asrTracks.find(
      (t) =>
        matchesLang(t.languageCode, cfg.l1) ||
        matchesLang((t.vssId || '').replace(/^a\./i, ''), cfg.l1)
    );
    if (l1Asr) return { lang: l1Asr.languageCode || cfg.l1, source: 'tracklist-asr' };
    if (asrTracks.length > 0 && asrTracks[0].languageCode) {
      return { lang: asrTracks[0].languageCode, source: 'tracklist-asr-other' };
    }

    // 3. Check playerResponse captionTracks for non-dubbed L1 ASR
    try {
      const respTracks = renderer?.captionTracks || [];
      const respL1Asr = respTracks.find(
        (t) =>
          (t.kind === 'asr' || /^a\./i.test(t.vssId || '')) &&
          !isDubbedTrack(t, autoDubbedKeys) &&
          (matchesLang(t.languageCode, cfg.l1) ||
            matchesLang((t.vssId || '').replace(/^a\./i, ''), cfg.l1))
      );
      if (respL1Asr) {
        return { lang: respL1Asr.languageCode || cfg.l1, source: 'response-asr' };
      }

      // 4. Fallback: unambiguous script characters for L1 in video title
      const l1Base = baseLang(cfg.l1);
      const hintRe = TITLE_HINTS[l1Base];
      if (hintRe) {
        const title = resp?.videoDetails?.title || player.getVideoData?.()?.title || '';
        if (hintRe.test(title)) {
          return { lang: cfg.l1, source: 'title-script-hint' };
        }
      }
    } catch (_) {}

    // 5. Sole manual track
    if (tracklist.length === 1 && tracklist[0].languageCode) {
      return { lang: tracklist[0].languageCode, source: 'sole-manual' };
    }

    return { lang: 'unknown', source: 'default-l2' };
  }

  function pickTrack(tracklist, targetLang, autoDubbedKeys) {
    const isTarget = (t) => matchesLang(t.languageCode, targetLang);

    const manual = tracklist.find(
      (t) => isTarget(t) && t.kind !== 'asr' && !isDubbedTrack(t, autoDubbedKeys)
    );
    if (manual) return { track: manual, translate: false, target: targetLang };

    const auto = tracklist.find((t) => isTarget(t) && !isDubbedTrack(t, autoDubbedKeys));
    if (auto) return { track: auto, translate: false, target: targetLang };

    const anyMatch = tracklist.find((t) => isTarget(t));
    if (anyMatch) return { track: anyMatch, translate: false, target: targetLang };

    const manualAny = tracklist.find(
      (t) => t.kind !== 'asr' && !isDubbedTrack(t, autoDubbedKeys)
    );
    const base =
      manualAny ||
      tracklist.find((t) => !isDubbedTrack(t, autoDubbedKeys)) ||
      tracklist[0];
    if (base) return { track: base, translate: true, target: targetLang };

    return null;
  }

  function getTranslationLangList(player, expectedVideoId) {
    const live = player.getOption?.('captions', 'translationLanguages');
    if (Array.isArray(live) && live.length > 0) return live;
    const resp = expectedVideoId ? getFreshPlayerResponse(player, expectedVideoId) : player.getPlayerResponse?.();
    const fallback = resp?.captions?.playerCaptionsTracklistRenderer?.translationLanguages;
    return Array.isArray(fallback) ? fallback : [];
  }

  function getTranslationLangObj(player, targetLang, expectedVideoId) {
    const langs = getTranslationLangList(player, expectedVideoId);
    const match =
      langs.find((l) => (l.languageCode || '').toLowerCase() === targetLang.toLowerCase()) ||
      langs.find((l) => matchesLang(l.languageCode, targetLang));
    if (match) {
      const name =
        typeof match.languageName === 'string'
          ? match.languageName
          : match.languageName?.simpleText ||
            match.languageName?.runs?.map((r) => r.text).join('') ||
            getLanguageLabel(match.languageCode);
      return { languageCode: match.languageCode, languageName: name };
    }
    return {
      languageCode: targetLang,
      languageName: getLanguageLabel(targetLang),
    };
  }

  function clearReapplyTimer() {
    clearTimeout(reapplyTimer);
    reapplyTimer = null;
  }

  function applyMode(player, tracklist, mode, showFeedback = false, expectedVideoId = null) {
    clearReapplyTimer();

    if (mode === OFF) {
      try {
        player.setOption('captions', 'track', {});
      } catch (_) {}
      setCaptionsButtonState(false);
      currentMode = OFF;
      if (showFeedback) showToast('Subtitles: OFF');
      console.log('[YT Auto Sub] Mode → OFF');
      return;
    }

    const resp = expectedVideoId ? getFreshPlayerResponse(player, expectedVideoId) : null;
    const autoDubbedKeys = getAutoDubbedCaptionKeys(resp?.captions?.playerCaptionsTracklistRenderer);
    const choice = pickTrack(tracklist, mode, autoDubbedKeys);
    if (!choice) {
      if (showFeedback) showToast(`Subtitles: No ${mode.toUpperCase()} track`);
      return;
    }

    setCaptionsButtonState(true);
    applyYellowSubtitles(player, loadConfig().yellowSubtitles);

    const payload = {
      languageCode: choice.track.languageCode,
    };
    if (choice.track.kind) payload.kind = choice.track.kind;
    if (choice.track.vssId) payload.vssId = choice.track.vssId;

    if (choice.translate) {
      payload.translationLanguage = getTranslationLangObj(player, choice.target, expectedVideoId);
    }

    try {
      const targetVideoId = expectedVideoId || getVideoId();
      player.setOption('captions', 'translationLanguage', {});
      player.setOption('captions', 'track', payload);
      reapplyTimer = setTimeout(() => {
        reapplyTimer = null;
        if (getVideoId() !== targetVideoId) return;
        if (currentMode === mode) {
          player.setOption('captions', 'track', payload);
        }
      }, 300);

      currentMode = mode;
      const label = choice.translate
        ? `Subtitles: ${mode.toUpperCase()} (auto)`
        : `Subtitles: ${mode.toUpperCase()}`;
      if (showFeedback) showToast(label);
      console.log('[YT Auto Sub] APPLIED:', payload);
    } catch (err) {
      console.warn('[YT Auto Sub] setOption failed:', err);
    }
  }

  function applySubtitles(attempt = 0, force = false) {
    const videoId = getVideoId();
    if (!videoId) return;
    if (!force && handledVideoId === videoId) return;

    const player = document.getElementById('movie_player');
    if (!player || typeof player.setOption !== 'function') {
      scheduleRetry(attempt);
      return;
    }

    const cfg = loadConfig();
    applyYellowSubtitles(player, cfg.yellowSubtitles);
    if (cfg.forceOriginalAudio && (force || audioCheckedVideoId !== videoId)) {
      forceOriginalAudio(player, videoId);
    }

    const tracklist = getFreshTracklist(player, videoId);
    if (!tracklist) {
      scheduleRetry(attempt);
      return;
    }

    const detected = detectVideoLanguage(player, tracklist, cfg, videoId);
    const isL1 = matchesLang(detected.lang, cfg.l1);
    const desiredMode = isL1 ? (cfg.l1Off ? OFF : cfg.l1) : cfg.l2;

    console.log(
      '[YT Auto Sub] DEBUG',
      videoId,
      'cfg:',
      cfg,
      'tracks:',
      tracklist.map((t) => `${t.languageCode}(${t.kind || 'manual'},${t.vssId || ''})`),
      'detected:',
      detected,
      'desired:',
      desiredMode
    );

    handledVideoId = videoId;
    applyMode(player, tracklist, desiredMode, false, videoId);
  }

  function cycleSubtitleMode() {
    const videoId = getVideoId();
    if (!videoId) return;

    const player = document.getElementById('movie_player');
    if (!player || typeof player.setOption !== 'function') return;

    const tracklist = getFreshTracklist(player, videoId);
    if (!tracklist) {
      showToast('Subtitles: Unavailable');
      return;
    }

    const cfg = loadConfig();
    const order = getCycleOrder(cfg);
    const currentIdx = order.findIndex((m) =>
      m === OFF ? currentMode === OFF : matchesLang(currentMode, m)
    );
    const nextMode = order[(currentIdx + 1) % order.length];
    handledVideoId = videoId;
    applyMode(player, tracklist, nextMode, true, videoId);
  }

  function getLanguageOptions(player, expectedVideoId, cfg) {
    const map = new Map();

    const add = (code, rawName) => {
      const clean = normalizeLangCode(code);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { code: clean, label: getLanguageLabel(clean, rawName) });
      }
    };

    const ytLangs = getTranslationLangList(player, expectedVideoId);
    for (const item of ytLangs) {
      const name =
        typeof item?.languageName === 'string'
          ? item.languageName
          : item?.languageName?.simpleText ||
            item?.languageName?.runs?.map((r) => r.text).join('');
      add(item?.languageCode, name);
    }

    for (const code of FALLBACK_LANGS) add(code);
    add(cfg.l1);
    add(cfg.l2);

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }

  function closeSettingsModal() {
    const existing = document.getElementById(MODAL_ID);
    if (existing) existing.remove();
  }

  function openSettingsModal() {
    const existing = document.getElementById(MODAL_ID);
    if (existing) {
      existing.remove();
      return;
    }

    const container = document.getElementById('movie_player');
    if (!container) return;

    const cfg = loadConfig();
    const videoId = getVideoId();
    const options = getLanguageOptions(container, videoId, cfg);

    const panel = document.createElement('div');
    panel.id = MODAL_ID;
    Object.assign(panel.style, {
      position: 'absolute',
      top: '16px',
      right: '16px',
      zIndex: '10000',
      width: '260px',
      padding: '14px',
      borderRadius: '10px',
      background: 'rgba(18, 18, 18, 0.94)',
      color: '#f1f1f1',
      fontSize: '13px',
      fontFamily: 'YouTube Sans, Roboto, Arial, sans-serif',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxSizing: 'border-box',
    });

    const title = document.createElement('div');
    title.textContent = 'Auto Subtitles Settings';
    Object.assign(title.style, {
      fontWeight: '600',
      fontSize: '14px',
      marginBottom: '10px',
    });
    panel.appendChild(title);

    function createSelectRow(labelText, selectedCode) {
      const wrap = document.createElement('label');
      Object.assign(wrap.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        marginBottom: '10px',
      });

      const span = document.createElement('span');
      span.textContent = labelText;
      span.style.color = '#ccc';

      const select = document.createElement('select');
      Object.assign(select.style, {
        padding: '6px 8px',
        borderRadius: '6px',
        border: '1px solid rgba(255,255,255,0.22)',
        background: '#2a2a2a',
        color: '#fff',
        fontSize: '13px',
      });

      const selLower = selectedCode.toLowerCase();
      for (const opt of options) {
        const el = document.createElement('option');
        el.value = opt.code;
        el.textContent = `${opt.label} (${opt.code})`;
        if (opt.code.toLowerCase() === selLower) el.selected = true;
        select.appendChild(el);
      }

      wrap.appendChild(span);
      wrap.appendChild(select);
      panel.appendChild(wrap);
      return select;
    }

    const l1Select = createSelectRow('L1 (Native / Primary language)', cfg.l1);
    const l2Select = createSelectRow('L2 (Fallback / Other videos)', cfg.l2);

    function createCheckboxRow(labelText, checked) {
      const row = document.createElement('label');
      Object.assign(row.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginBottom: '8px',
        color: '#ddd',
        cursor: 'pointer',
      });
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = checked;
      const text = document.createElement('span');
      text.textContent = labelText;
      row.appendChild(input);
      row.appendChild(text);
      panel.appendChild(row);
      return input;
    }

    const l1OffCheck = createCheckboxRow('Hide subtitles on L1 videos', cfg.l1Off);
    const yellowCheck = createCheckboxRow('Force yellow subtitle color', cfg.yellowSubtitles);
    const origAudioCheck = createCheckboxRow('Stick to original audio (no dub)', cfg.forceOriginalAudio);
    origAudioCheck.parentElement.style.marginBottom = '12px';

    const actions = document.createElement('div');
    Object.assign(actions.style, {
      display: 'flex',
      justifyContent: 'flex-end',
      gap: '8px',
    });

    const btnStyle = {
      padding: '6px 12px',
      borderRadius: '6px',
      border: 'none',
      cursor: 'pointer',
      fontSize: '13px',
      fontWeight: '600',
    };

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancel';
    Object.assign(cancelBtn.style, btnStyle, {
      background: 'rgba(255,255,255,0.14)',
      color: '#fff',
    });
    cancelBtn.addEventListener('click', closeSettingsModal);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.textContent = 'Save';
    Object.assign(saveBtn.style, btnStyle, {
      background: '#3ea6ff',
      color: '#0f0f0f',
    });
    saveBtn.addEventListener('click', () => {
      const updated = saveConfig({
        l1: l1Select.value,
        l2: l2Select.value,
        l1Off: l1OffCheck.checked,
        yellowSubtitles: yellowCheck.checked,
        forceOriginalAudio: origAudioCheck.checked,
      });
      closeSettingsModal();
      const player = document.getElementById('movie_player');
      applyYellowSubtitles(player, updated.yellowSubtitles);
      const l1Tag = updated.l1Off ? `${updated.l1.toUpperCase()}:OFF` : updated.l1.toUpperCase();
      showToast(`Saved: ${l1Tag} / ${updated.l2.toUpperCase()}`);
      if (getVideoId()) {
        audioCheckedVideoId = null;
        applySubtitles(0, true);
      }
    });

    actions.appendChild(cancelBtn);
    actions.appendChild(saveBtn);
    panel.appendChild(actions);

    // Prevent YouTube player hotkeys while interacting with the settings panel.
    panel.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeSettingsModal();
      }
      ev.stopPropagation();
    });
    panel.addEventListener('click', (ev) => ev.stopPropagation());

    container.appendChild(panel);
    l1Select.focus();
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.isContentEditable) return true;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    return Boolean(el.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && document.getElementById(MODAL_ID)) {
      e.preventDefault();
      closeSettingsModal();
      return;
    }

    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const isCKey = e.code === 'KeyC' || (typeof e.key === 'string' && e.key.toLowerCase() === 'c');
    if (!isCKey) return;

    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
      return;
    }

    e.preventDefault();
    if (e.shiftKey) {
      openSettingsModal();
    } else {
      cycleSubtitleMode();
    }
  }

  function scheduleRetry(attempt) {
    if (attempt >= MAX_RETRIES) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => applySubtitles(attempt + 1), RETRY_DELAY_MS);
  }

  function onNavigate() {
    closeSettingsModal();
    clearReapplyTimer();
    clearTimeout(audioRecheckTimer);

    const cfg = loadConfig();
    applyYellowSubtitles(document.getElementById('movie_player'), cfg.yellowSubtitles);

    const videoId = getVideoId();
    if (!videoId) {
      handledVideoId = null;
      audioCheckedVideoId = null;
      switchedAudioVideoId = null;
      currentMode = null;
      clearTimeout(retryTimer);
      return;
    }
    if (videoId === handledVideoId) return;

    handledVideoId = null;
    audioCheckedVideoId = null;
    if (videoId !== switchedAudioVideoId) {
      switchedAudioVideoId = null;
    }
    currentMode = null;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => applySubtitles(0), 600);
    // Re-check original audio slightly later in case YouTube switches after buffering.
    audioRecheckTimer = setTimeout(() => {
      if (getVideoId() !== videoId || switchedAudioVideoId === videoId) return;
      const latestCfg = loadConfig();
      if (!latestCfg.forceOriginalAudio) return;
      const player = document.getElementById('movie_player');
      if (player) forceOriginalAudio(player, videoId);
    }, 1500);
  }

  window.addEventListener('yt-navigate-finish', onNavigate);
  document.addEventListener('keydown', onKeyDown, true);
  onNavigate();
})();
