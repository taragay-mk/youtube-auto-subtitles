// ==UserScript==
// @name         YouTube Auto Subtitles (TR for Turkish, EN for Others)
// @namespace    https://github.com/taragay-mk/youtube-auto-subtitles
// @version      2.8
// @description  Shows Turkish subtitles for Turkish YouTube videos, and English subtitles (auto-translated if needed) for all other languages. Forces yellow subtitles and original audio (avoiding dubbed tracks). Press Alt+C to cycle TR / EN / Off.
// @author       taragay-mk
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js
// @downloadURL  https://raw.githubusercontent.com/taragay-mk/youtube-auto-subtitles/main/youtube-auto-subtitles.user.js
// ==/UserScript==

(function () {
  'use strict';

  const EN = 'en';
  const TR = 'tr';
  const OFF = 'off';
  const CYCLE_ORDER = [TR, EN, OFF];
  const MAX_RETRIES = 25;
  const RETRY_DELAY_MS = 400;
  const YELLOW_STYLE_ID = 'yt-auto-sub-yellow-style';
  const ORIGINAL_NAME_RE = /original|orijinal|originale|origine|原声|オリジナル|원본/i;
  const AUTO_DUB_RE =
    /auto[- ]?dub|\bdub(bed|bing)?\b|automatic(?:ally)?\s*dub|otomatik\s*dublaj|doublage\s*auto|doblaje\s*auto|自动配音|自動吹き替え/i;

  let handledVideoId = null;
  let audioCheckedVideoId = null;
  let switchedAudioVideoId = null;
  let currentMode = null; // 'tr', 'en', or 'off'
  let retryTimer = null;
  let subtitleReapplyTimer = null;
  let audioRecheckTimer = null;
  let toastTimer = null;

  function getVideoId() {
    if (window.location.pathname !== '/watch') return null;
    return new URLSearchParams(window.location.search).get('v');
  }

  function showToast(text) {
    const container = document.getElementById('movie_player');
    if (!container) return;

    let toast = document.getElementById('yt-auto-sub-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'yt-auto-sub-toast';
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

  function applyYellowSubtitles(player) {
    if (!document.getElementById(YELLOW_STYLE_ID)) {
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
      const resp = player.getPlayerResponse?.();
      if (!resp || (expectedVideoId && resp?.videoDetails?.videoId !== expectedVideoId)) {
        return '';
      }
      const renderer = resp?.captions?.playerCaptionsTracklistRenderer;
      const audioTracks = renderer?.audioTracks || [];
      const nonDubbed = audioTracks.filter(
        (a) =>
          !a.isAutoDubbed &&
          !AUTO_DUB_RE.test(a.displayName || '') &&
          !/\.10$/.test(a.audioTrackId || a.id || '')
      );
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
        if (!at || at.isAutoDubbed || AUTO_DUB_RE.test(at.displayName || '')) continue;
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
      AUTO_DUB_RE.test(joined) ||
      strings.some((s) => /\.[1][0]$/.test(s) && s.length <= 16);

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

  function getFreshTracklist(player, expectedVideoId) {
    const videoData = player.getVideoData?.();
    if (!videoData || videoData.video_id !== expectedVideoId) return null;

    if (typeof player.loadModule === 'function') {
      player.loadModule('captions');
    }

    let tracklist = player.getOption?.('captions', 'tracklist');
    if (!Array.isArray(tracklist) || tracklist.length === 0) {
      const resp = player.getPlayerResponse?.();
      if (resp?.videoDetails?.videoId === expectedVideoId) {
        tracklist =
          resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      }
    }
    return Array.isArray(tracklist) && tracklist.length > 0 ? tracklist : null;
  }

  function isDubbedTrack(track) {
    const nameText =
      (typeof track.displayName === 'string' && track.displayName) ||
      track.name?.simpleText ||
      track.name?.runs?.map((r) => r.text).join('') ||
      '';
    const vss = track.vssId || '';
    return /dub|auto-dub|dubbed/i.test(nameText) || /dub/i.test(vss);
  }

  function detectVideoLanguage(player, tracklist) {
    const isTrCode = (code) => /^(tr|tur)(-|_|$)/i.test(code || '');

    // 1. Check original audio track metadata in playerResponse (best defense against auto-dubs)
    try {
      const resp = player.getPlayerResponse?.();
      const renderer = resp?.captions?.playerCaptionsTracklistRenderer;
      const audioTracks = renderer?.audioTracks || [];

      if (audioTracks.length > 0) {
        const originalAudio =
          audioTracks.find((a) =>
            /original/i.test(a.displayName || '')
          ) ||
          audioTracks.find((a) => a.audioIsDefault) ||
          audioTracks[renderer?.defaultAudioTrackIndex ?? 0];

        const audioId = originalAudio?.audioTrackId || '';
        if (audioId) {
          const langFromAudio = audioId.split('.')[0];
          return { lang: langFromAudio, source: 'original-audioTrack' };
        }
      }
    } catch (_) {}

    // 2. Check non-dubbed ASR tracks in tracklist (and vssId like "a.tr")
    const asrTracks = tracklist.filter(
      (t) =>
        (t.kind === 'asr' || /^a\./i.test(t.vssId || '')) && !isDubbedTrack(t)
    );
    const trAsr = asrTracks.find(
      (t) => isTrCode(t.languageCode) || /^a\.tr/i.test(t.vssId || '')
    );
    if (trAsr) return { lang: trAsr.languageCode || 'tr', source: 'tracklist-asr' };
    if (asrTracks.length > 0 && asrTracks[0].languageCode) {
      return { lang: asrTracks[0].languageCode, source: 'tracklist-asr-other' };
    }

    // 3. Check playerResponse captionTracks for non-dubbed ASR
    try {
      const resp = player.getPlayerResponse?.();
      const respTracks =
        resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

      const respTrAsr = respTracks.find(
        (t) =>
          (t.kind === 'asr' || /^a\./i.test(t.vssId || '')) &&
          !isDubbedTrack(t) &&
          (isTrCode(t.languageCode) || /^a\.tr/i.test(t.vssId || ''))
      );
      if (respTrAsr) {
        return { lang: respTrAsr.languageCode || 'tr', source: 'response-asr' };
      }

      // 4. Fallback: Turkish-specific characters in video title
      const title = resp?.videoDetails?.title || player.getVideoData?.()?.title || '';
      if (/[ğĞşŞıİ]/.test(title)) {
        return { lang: 'tr', source: 'title-turkish-chars' };
      }
    } catch (_) {}

    // 5. Sole manual track
    if (tracklist.length === 1 && tracklist[0].languageCode) {
      return { lang: tracklist[0].languageCode, source: 'sole-manual' };
    }

    return { lang: 'unknown', source: 'default-en' };
  }

  function pickTrack(tracklist, targetLang) {
    const isTarget = (t) =>
      (t.languageCode || '').toLowerCase().startsWith(targetLang);

    const manual = tracklist.find(
      (t) => isTarget(t) && t.kind !== 'asr' && !isDubbedTrack(t)
    );
    if (manual) return { track: manual, translate: false, target: targetLang };

    const auto = tracklist.find((t) => isTarget(t) && !isDubbedTrack(t));
    if (auto) return { track: auto, translate: false, target: targetLang };

    const anyMatch = tracklist.find((t) => isTarget(t));
    if (anyMatch) return { track: anyMatch, translate: false, target: targetLang };

    const manualAny = tracklist.find(
      (t) => t.kind !== 'asr' && !isDubbedTrack(t)
    );
    const base = manualAny || tracklist.find((t) => !isDubbedTrack(t)) || tracklist[0];
    if (base) return { track: base, translate: true, target: targetLang };

    return null;
  }

  function getTranslationLangObj(player, targetLang) {
    const langs = player.getOption?.('captions', 'translationLanguages');
    if (Array.isArray(langs)) {
      const match = langs.find((l) => l.languageCode === targetLang);
      if (match) return match;
    }
    return {
      languageCode: targetLang,
      languageName: targetLang === EN ? 'English' : 'Turkish',
    };
  }

  function applyMode(player, tracklist, mode, showFeedback = false) {
    if (mode === OFF) {
      clearTimeout(subtitleReapplyTimer);
      subtitleReapplyTimer = null;
      try {
        player.setOption('captions', 'track', {});
      } catch (_) {}
      setCaptionsButtonState(false);
      currentMode = OFF;
      if (showFeedback) showToast('Subtitles: OFF');
      console.log('[YT Auto Sub] Manual toggle → OFF');
      return;
    }

    const choice = pickTrack(tracklist, mode);
    if (!choice) {
      if (showFeedback) showToast(`Subtitles: No ${mode.toUpperCase()} track`);
      return;
    }

    setCaptionsButtonState(true);
    applyYellowSubtitles(player);

    const payload = {
      languageCode: choice.track.languageCode,
    };
    if (choice.track.kind) payload.kind = choice.track.kind;
    if (choice.track.vssId) payload.vssId = choice.track.vssId;

    if (choice.translate) {
      payload.translationLanguage = getTranslationLangObj(player, choice.target);
    }

    try {
      const targetVideoId = getVideoId();
      player.setOption('captions', 'translationLanguage', {});
      player.setOption('captions', 'track', payload);
      clearTimeout(subtitleReapplyTimer);
      subtitleReapplyTimer = setTimeout(() => {
        subtitleReapplyTimer = null;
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

  function applySubtitles(attempt = 0) {
    const videoId = getVideoId();
    if (!videoId || handledVideoId === videoId) return;

    const player = document.getElementById('movie_player');
    if (!player || typeof player.setOption !== 'function') {
      scheduleRetry(attempt);
      return;
    }

    applyYellowSubtitles(player);
    if (audioCheckedVideoId !== videoId) {
      forceOriginalAudio(player, videoId);
    }

    const tracklist = getFreshTracklist(player, videoId);
    if (!tracklist) {
      scheduleRetry(attempt);
      return;
    }

    const detected = detectVideoLanguage(player, tracklist);
    const isTr = /^(tr|tur)(-|_|$)/i.test(detected.lang);
    const desiredLang = isTr ? TR : EN;

    console.log(
      '[YT Auto Sub] DEBUG',
      videoId,
      'tracks:',
      tracklist.map((t) => `${t.languageCode}(${t.kind || 'manual'},${t.vssId || ''})`),
      'detected:',
      detected,
      'desired:',
      desiredLang
    );

    handledVideoId = videoId;
    applyMode(player, tracklist, desiredLang, false);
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

    const currentIdx = CYCLE_ORDER.indexOf(currentMode);
    const nextMode = CYCLE_ORDER[(currentIdx + 1) % CYCLE_ORDER.length];
    handledVideoId = videoId;
    applyMode(player, tracklist, nextMode, true);
  }

  function onKeyDown(e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const isCKey = e.code === 'KeyC' || (typeof e.key === 'string' && e.key.toLowerCase() === 'c');
    if (!isCKey) return;

    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) {
      return;
    }

    e.preventDefault();
    cycleSubtitleMode();
  }

  function scheduleRetry(attempt) {
    if (attempt >= MAX_RETRIES) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => applySubtitles(attempt + 1), RETRY_DELAY_MS);
  }

  function onNavigate() {
    clearTimeout(audioRecheckTimer);
    const videoId = getVideoId();
    if (!videoId) {
      handledVideoId = null;
      audioCheckedVideoId = null;
      switchedAudioVideoId = null;
      currentMode = null;
      clearTimeout(retryTimer);
      clearTimeout(subtitleReapplyTimer);
      subtitleReapplyTimer = null;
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
    clearTimeout(subtitleReapplyTimer);
    subtitleReapplyTimer = null;
    applyYellowSubtitles(document.getElementById('movie_player'));
    retryTimer = setTimeout(() => applySubtitles(0), 600);
    // Re-check original audio slightly later in case YouTube switches after buffering.
    audioRecheckTimer = setTimeout(() => {
      if (getVideoId() !== videoId || switchedAudioVideoId === videoId) return;
      const player = document.getElementById('movie_player');
      if (player) forceOriginalAudio(player, videoId);
    }, 1500);
  }

  window.addEventListener('yt-navigate-finish', onNavigate);
  document.addEventListener('keydown', onKeyDown);
  onNavigate();
})();
