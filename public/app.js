(() => {
  'use strict';

  // ---- DOM references ----
  const el = {
    statusDot: document.getElementById('statusDot'),
    statusText: document.getElementById('statusText'),
    viewerCount: document.getElementById('viewerCount'),
    hostControlToggle: document.getElementById('hostControlToggle'),
    modeHostBtn: document.getElementById('modeHostBtn'),
    modeBothBtn: document.getElementById('modeBothBtn'),
    guestRoleBadge: document.getElementById('guestRoleBadge'),
    guestRoleText: document.getElementById('guestRoleText'),
    roleIcon: document.getElementById('roleIcon'),
    copyLinkBtn: document.getElementById('copyLinkBtn'),
    copyLinkLabel: document.getElementById('copyLinkLabel'),

    playerStage: document.getElementById('playerStage'),
    youtubeMount: document.getElementById('youtubeMount'),
    htmlVideo: document.getElementById('htmlVideo'),
    vimeoFrame: document.getElementById('vimeoFrame'),
    embedFrame: document.getElementById('embedFrame'),
    stageShield: document.getElementById('stageShield'),
    emptyState: document.getElementById('emptyState'),
    errorOverlay: document.getElementById('errorOverlay'),
    errorMessage: document.getElementById('errorMessage'),
    unlockOverlay: document.getElementById('unlockOverlay'),
    stageTopHud: document.getElementById('stageTopHud'),
    sourceBadge: document.getElementById('sourceBadge'),
    nowPlayingTitle: document.getElementById('nowPlayingTitle'),
    nativeControlsToggleBtn: document.getElementById('nativeControlsToggleBtn'),
    centerFlash: document.getElementById('centerFlash'),

    controlsBar: document.getElementById('controlsBar'),
    progressWrap: document.getElementById('progressWrap'),
    seekSlider: document.getElementById('seekSlider'),
    progressFill: document.getElementById('progressFill'),
    seekTooltip: document.getElementById('seekTooltip'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    playIcon: document.getElementById('playIcon'),
    pauseIcon: document.getElementById('pauseIcon'),
    back10Btn: document.getElementById('back10Btn'),
    fwd10Btn: document.getElementById('fwd10Btn'),
    currentTimeText: document.getElementById('currentTimeText'),
    durationText: document.getElementById('durationText'),
    muteBtn: document.getElementById('muteBtn'),
    volHighIcon: document.getElementById('volHighIcon'),
    volMuteIcon: document.getElementById('volMuteIcon'),
    volumeSlider: document.getElementById('volumeSlider'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    fsEnterIcon: document.getElementById('fsEnterIcon'),
    fsExitIcon: document.getElementById('fsExitIcon'),

    limitedSyncNote: document.getElementById('limitedSyncNote'),
    dockLockNote: document.getElementById('dockLockNote'),

    tabYoutube: document.getElementById('tabYoutube'),
    tabUrl: document.getElementById('tabUrl'),
    panelYoutube: document.getElementById('panelYoutube'),
    panelUrl: document.getElementById('panelUrl'),

    ytSearchForm: document.getElementById('ytSearchForm'),
    ytSearchInput: document.getElementById('ytSearchInput'),
    ytClearBtn: document.getElementById('ytClearBtn'),
    ytSearchBtn: document.getElementById('ytSearchBtn'),
    ytHint: document.getElementById('ytHint'),
    ytGrid: document.getElementById('ytGrid'),

    urlForm: document.getElementById('urlForm'),
    videoUrlInput: document.getElementById('videoUrlInput'),
    pasteUrlBtn: document.getElementById('pasteUrlBtn'),
    playUrlBtn: document.getElementById('playUrlBtn'),
    detectedTypePill: document.getElementById('detectedTypePill'),

    toast: document.getElementById('toast'),
  };

  // ---- Identity & Room ----
  const urlParams = new URLSearchParams(window.location.search);
  const roomId = (urlParams.get('room') || 'main')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40) || 'main';

  function getOrCreateClientId() {
    const key = 'sawa_client_id';
    try {
      let id = sessionStorage.getItem(key);
      if (!id || id.length < 6) {
        id = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`);
        sessionStorage.setItem(key, id);
      }
      return id;
    } catch {
      return `c${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  let clientId = getOrCreateClientId();

  // ---- App State ----
  let ws = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let serverClockOffsetMs = 0;
  let pingTimer = null;

  let roomState = {
    roomId,
    hostClientId: null,
    allowAllControl: false,
    viewerCount: 1,
    media: null,
    isPlaying: false,
    currentTime: 0,
    updatedAt: Date.now(),
    version: 0,
  };

  let activeMediaKey = '';
  let ytPlayer = null;
  let ytApiReady = false;
  let pendingYtId = null;
  let ytPlayerReady = false;
  let vimeoPlayer = null;
  let hlsInstance = null;

  let isApplyingRemote = false;
  let lastRemoteApplyAt = 0;
  let isSeekingUi = false;
  let userHasInteracted = false;
  let localVolume = 100;
  let localMuted = false;
  let nativeControlsOpen = false;
  let hideHudTimer = null;
  let toastTimer = null;
  let lastYtVideoIdLoaded = null;

  // ---- Helpers ----
  function isHost() {
    return Boolean(roomState.hostClientId && roomState.hostClientId === clientId);
  }

  function hasControl() {
    return Boolean(roomState.allowAllControl || isHost());
  }

  function serverNow() {
    return Date.now() + serverClockOffsetMs;
  }

  function expectedTime() {
    if (!roomState.media) return 0;
    let t = Number(roomState.currentTime) || 0;
    if (roomState.isPlaying) {
      t += Math.max(0, (serverNow() - roomState.updatedAt) / 1000);
    }
    const dur = getKnownDuration();
    if (dur > 0 && t > dur) t = dur;
    return Math.max(0, t);
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function showToast(msg, duration = 2600) {
    if (toastTimer) clearTimeout(toastTimer);
    el.toast.textContent = msg;
    el.toast.hidden = false;
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, duration);
  }

  function flashCenter(isPlay) {
    el.centerFlash.innerHTML = isPlay
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
    el.centerFlash.classList.remove('show');
    void el.centerFlash.offsetWidth;
    el.centerFlash.classList.add('show');
  }

  function showErrorOverlay(message) {
    el.errorMessage.textContent = message;
    el.errorOverlay.hidden = false;
  }

  function hideErrorOverlay() {
    el.errorOverlay.hidden = true;
  }

  function showUnlockOverlay() {
    el.unlockOverlay.hidden = false;
  }

  function hideUnlockOverlay() {
    el.unlockOverlay.hidden = true;
  }

  function detectUrlType(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(text)) {
      return { kind: 'youtube', label: 'YouTube — مزامنة كاملة' };
    }
    let u;
    try {
      u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      return null;
    }
    const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    const p = u.pathname.toLowerCase();
    if (host === 'youtu.be' || host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      return { kind: 'youtube', label: 'YouTube — مزامنة كاملة' };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      return { kind: 'vimeo', label: 'Vimeo — مزامنة كاملة' };
    }
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      return { kind: 'dailymotion', label: 'Dailymotion — مزامنة الفتح' };
    }
    if (host === 'twitch.tv') {
      return { kind: 'twitch', label: 'Twitch — مزامنة الفتح' };
    }
    if (p.endsWith('.m3u8') || u.search.toLowerCase().includes('.m3u8')) {
      return { kind: 'hls', label: 'بث HLS (M3U8) — مزامنة كاملة' };
    }
    if (/\.(mp4|webm|ogg|ogv|mov|m4v)$/.test(p)) {
      return { kind: 'direct', label: 'فيديو مباشر — مزامنة كاملة' };
    }
    return { kind: 'direct', label: 'رابط فيديو مباشر (سيتم التحقق عند التشغيل)' };
  }

  // ---- WebSocket Connection ----
  function wsUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  const pendingRpc = new Map();
  let rpcCounter = 0;

  function wsRpc(type, payload, responseType, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return reject(new Error('WS_NOT_OPEN'));
      }
      const requestId = `r${++rpcCounter}_${Date.now()}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(requestId);
        reject(new Error('RPC_TIMEOUT'));
      }, timeoutMs);
      pendingRpc.set(requestId, { responseType, resolve, reject, timer });
      const sent = sendWs({ type, requestId, ...payload });
      if (!sent) {
        clearTimeout(timer);
        pendingRpc.delete(requestId);
        reject(new Error('WS_SEND_FAILED'));
      }
    });
  }

  async function safeFetchJson(url) {
    const res = await fetch(url);
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('تعذر الاتصال بالخدمة حالياً، تأكد من اتصالك وحاول مجدداً.');
    }
    if (!res.ok) {
      throw new Error((data && data.error) || 'تعذر تنفيذ الطلب حالياً.');
    }
    return data;
  }

  function setConnectionUi(status) {
    el.statusDot.classList.remove('online', 'offline');
    if (status === 'online') {
      el.statusDot.classList.add('online');
      el.statusText.textContent = 'متصل ومتزامن';
    } else if (status === 'offline') {
      el.statusDot.classList.add('offline');
      el.statusText.textContent = 'انقطع الاتصال — إعادة المحاولة…';
    } else {
      el.statusText.textContent = 'جارٍ الاتصال…';
    }
  }

  function connectWs() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    setConnectionUi('connecting');
    ws = new WebSocket(wsUrl());

    ws.addEventListener('open', () => {
      reconnectAttempt = 0;
      setConnectionUi('online');
      sendWs({ type: 'join', roomId, clientId });
      sendWs({ type: 'ping', clientTime: Date.now() });
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        sendWs({ type: 'ping', clientTime: Date.now() });
      }, 10_000);
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'pong') {
        const rtt = Math.max(0, Date.now() - (Number(msg.clientTime) || Date.now()));
        const estimatedServerNow = (Number(msg.serverTime) || Date.now()) + rtt / 2;
        serverClockOffsetMs = estimatedServerNow - Date.now();
        return;
      }

      if ((msg.type === 'youtube_search_result' || msg.type === 'resolve_url_result') && msg.requestId) {
        const pending = pendingRpc.get(msg.requestId);
        if (pending && pending.responseType === msg.type) {
          clearTimeout(pending.timer);
          pendingRpc.delete(msg.requestId);
          pending.resolve(msg);
        }
        return;
      }

      if (msg.type === 'welcome') {
        if (msg.clientId && msg.clientId !== clientId) {
          clientId = msg.clientId;
          try { sessionStorage.setItem('sawa_client_id', clientId); } catch {}
        }
        if (msg.serverTime) {
          serverClockOffsetMs = msg.serverTime - Date.now();
        }
        if (msg.state) {
          applyRoomState(msg.state, true);
        }
        return;
      }

      if (msg.type === 'state' && msg.state) {
        if (msg.serverTime) {
          serverClockOffsetMs = msg.serverTime - Date.now();
        }
        applyRoomState(msg.state, false);
        return;
      }

      if (msg.type === 'sync_tick') {
        if (msg.serverTime) {
          serverClockOffsetMs = msg.serverTime - Date.now();
        }
        if (msg.version === roomState.version && roomState.media) {
          syncDriftTo(Number(msg.effectiveTime) || 0, Boolean(msg.isPlaying), false);
        }
        return;
      }

      if (msg.type === 'error' && msg.message) {
        showToast(msg.message);
      }
    });

    ws.addEventListener('close', () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      setConnectionUi('offline');
      const delay = Math.min(8000, 1000 * Math.pow(1.4, reconnectAttempt++));
      reconnectTimer = setTimeout(connectWs, delay);
    });
  }

  // ---- Permissions & Header UI ----
  function renderPermissionsUi() {
    const amHost = isHost();
    const canCtrl = hasControl();

    el.viewerCount.textContent = String(roomState.viewerCount || 1);

    if (amHost) {
      el.hostControlToggle.hidden = false;
      el.guestRoleBadge.hidden = true;
      el.modeHostBtn.classList.toggle('active', !roomState.allowAllControl);
      el.modeBothBtn.classList.toggle('active', roomState.allowAllControl);
      el.modeHostBtn.setAttribute('aria-pressed', String(!roomState.allowAllControl));
      el.modeBothBtn.setAttribute('aria-pressed', String(roomState.allowAllControl));
    } else {
      el.hostControlToggle.hidden = true;
      el.guestRoleBadge.hidden = false;
      if (roomState.allowAllControl) {
        el.guestRoleBadge.classList.add('shared');
        el.guestRoleText.textContent = 'التحكم مشترك متاح';
        el.roleIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
      } else {
        el.guestRoleBadge.classList.remove('shared');
        el.guestRoleText.textContent = 'المتحكم: المضيف فقط';
        el.roleIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
      }
    }

    el.playPauseBtn.disabled = !canCtrl;
    el.back10Btn.disabled = !canCtrl;
    el.fwd10Btn.disabled = !canCtrl;
    el.seekSlider.disabled = !canCtrl;
    el.dockLockNote.hidden = canCtrl;
    el.ytSearchBtn.disabled = false; // Guests can browse results, toast warns on click
    el.playUrlBtn.disabled = !canCtrl;

    if (!canCtrl && nativeControlsOpen) {
      nativeControlsOpen = false;
      el.playerStage.classList.remove('native-open');
      el.nativeControlsToggleBtn.classList.remove('active');
    }
    const showNativeBtn = Boolean(roomState.media && roomState.media.kind === 'youtube' && canCtrl);
    el.nativeControlsToggleBtn.hidden = !showNativeBtn;
  }

  function applyRoomState(nextState, isWelcome) {
    const prevMediaKey = activeMediaKey;
    const prevAllowAll = roomState.allowAllControl;
    const prevHost = roomState.hostClientId;
    roomState = { ...roomState, ...nextState };

    renderPermissionsUi();

    if (!isWelcome && prevAllowAll !== roomState.allowAllControl) {
      showToast(roomState.allowAllControl ? 'تم منح التحكم للاثنين' : 'أصبح التحكم بيد المضيف فقط');
    } else if (!isWelcome && prevHost && prevHost !== roomState.hostClientId && isHost()) {
      showToast('أصبحت أنت المضيف المتحكم الآن');
    }

    const media = roomState.media;
    if (!media) {
      activeMediaKey = '';
      teardownPlayers();
      el.emptyState.hidden = false;
      el.stageTopHud.hidden = true;
      el.controlsBar.hidden = true;
      el.stageShield.hidden = true;
      el.limitedSyncNote.hidden = true;
      hideErrorOverlay();
      hideUnlockOverlay();
      highlightActiveYtCard(null);
      return;
    }

    const nextKey = `${media.kind}:${media.videoId || media.twitchChannel || media.twitchVideo || media.url}`;
    el.emptyState.hidden = true;
    el.stageTopHud.hidden = false;
    el.nowPlayingTitle.textContent = media.title || 'فيديو';
    el.sourceBadge.textContent = sourceLabel(media.kind);
    el.limitedSyncNote.hidden = media.syncSupport !== 'limited';
    highlightActiveYtCard(media.kind === 'youtube' ? media.videoId : null);

    const isFullSync = media.syncSupport !== 'limited';
    el.controlsBar.hidden = !isFullSync;
    el.stageShield.hidden = !isFullSync;

    if (nextKey !== prevMediaKey) {
      activeMediaKey = nextKey;
      hideErrorOverlay();
      hideUnlockOverlay();
      loadMediaIntoPlayer(media, expectedTime(), roomState.isPlaying);
    } else if (isFullSync) {
      syncDriftTo(expectedTime(), roomState.isPlaying, true);
    }

    updatePlayButtonUi(roomState.isPlaying);
    scheduleHudAutoHide();
  }

  function sourceLabel(kind) {
    switch (kind) {
      case 'youtube': return 'YouTube';
      case 'hls': return 'HLS مباشر';
      case 'vimeo': return 'Vimeo';
      case 'dailymotion': return 'Dailymotion';
      case 'twitch': return 'Twitch';
      default: return 'فيديو مباشر';
    }
  }

  // ---- Player Abstraction ----
  function teardownPlayers() {
    el.youtubeMount.hidden = true;
    el.htmlVideo.hidden = true;
    el.vimeoFrame.hidden = true;
    el.embedFrame.hidden = true;

    try {
      el.htmlVideo.pause();
      el.htmlVideo.removeAttribute('src');
      el.htmlVideo.load();
    } catch {}

    if (hlsInstance) {
      try { hlsInstance.destroy(); } catch {}
      hlsInstance = null;
    }

    if (ytPlayer && ytPlayerReady) {
      try { ytPlayer.stopVideo(); } catch {}
    }

    if (vimeoPlayer) {
      try { vimeoPlayer.destroy(); } catch {}
      vimeoPlayer = null;
    }
    el.vimeoFrame.src = 'about:blank';
    el.embedFrame.src = 'about:blank';
  }

  function loadMediaIntoPlayer(media, startAt, shouldPlay) {
    teardownPlayers();
    nativeControlsOpen = false;
    el.playerStage.classList.remove('native-open');
    el.nativeControlsToggleBtn.classList.remove('active');

    if (media.kind === 'youtube') {
      el.youtubeMount.hidden = false;
      loadYouTubeVideo(media.videoId, startAt, shouldPlay);
      return;
    }

    if (media.kind === 'direct' || media.kind === 'hls') {
      el.htmlVideo.hidden = false;
      loadHtmlVideo(media, startAt, shouldPlay);
      return;
    }

    if (media.kind === 'vimeo') {
      el.vimeoFrame.hidden = false;
      loadVimeoVideo(media.videoId, startAt, shouldPlay);
      return;
    }

    if (media.kind === 'dailymotion') {
      el.embedFrame.hidden = false;
      el.embedFrame.src = `https://www.dailymotion.com/embed/video/${encodeURIComponent(media.videoId)}?autoplay=1&mute=0`;
      return;
    }

    if (media.kind === 'twitch') {
      el.embedFrame.hidden = false;
      const parent = window.location.hostname || 'localhost';
      if (media.twitchVideo) {
        el.embedFrame.src = `https://player.twitch.tv/?video=${encodeURIComponent(media.twitchVideo)}&parent=${encodeURIComponent(parent)}&autoplay=true`;
      } else {
        el.embedFrame.src = `https://player.twitch.tv/?channel=${encodeURIComponent(media.twitchChannel)}&parent=${encodeURIComponent(parent)}&autoplay=true`;
      }
      return;
    }
  }

  // ---- YouTube IFrame API ----
  window.onYouTubeIframeAPIReady = () => {
    ytApiReady = true;
    if (pendingYtId) {
      const id = pendingYtId;
      pendingYtId = null;
      loadYouTubeVideo(id, expectedTime(), roomState.isPlaying);
    }
  };

  function loadYouTubeVideo(videoId, startAt, shouldPlay) {
    lastYtVideoIdLoaded = videoId;
    if (!ytApiReady || !window.YT || !window.YT.Player) {
      pendingYtId = videoId;
      return;
    }

    if (ytPlayer && ytPlayerReady) {
      isApplyingRemote = true;
      lastRemoteApplyAt = Date.now();
      try {
        if (shouldPlay) {
          ytPlayer.loadVideoById({ videoId, startSeconds: startAt });
        } else {
          ytPlayer.cueVideoById({ videoId, startSeconds: startAt });
        }
        applyLocalVolume();
      } catch {}
      setTimeout(() => { isApplyingRemote = false; }, 600);
      return;
    }

    const holder = document.createElement('div');
    holder.id = 'ytPlayerInner';
    el.youtubeMount.innerHTML = '';
    el.youtubeMount.appendChild(holder);

    ytPlayer = new window.YT.Player('ytPlayerInner', {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: shouldPlay ? 1 : 0,
        controls: 1,
        modestbranding: 1,
        rel: 0,
        playsinline: 1,
        start: Math.floor(startAt || 0),
        fs: 0,
        iv_load_policy: 3,
      },
      events: {
        onReady: () => {
          ytPlayerReady = true;
          applyLocalVolume();
          if (roomState.media && roomState.media.kind === 'youtube') {
            if (roomState.media.videoId !== lastYtVideoIdLoaded) {
              loadYouTubeVideo(roomState.media.videoId, expectedTime(), roomState.isPlaying);
              return;
            }
            syncDriftTo(expectedTime(), roomState.isPlaying, true);
            maybeReportDuration(ytPlayer.getDuration());
          }
        },
        onStateChange: (ev) => {
          if (!roomState.media || roomState.media.kind !== 'youtube') return;
          const YTState = window.YT.PlayerState;
          if (ev.data === YTState.PLAYING) {
            hideUnlockOverlay();
            maybeReportDuration(ytPlayer.getDuration());
          }
          // Ignore automated remote state applies
          if (isApplyingRemote || Date.now() - lastRemoteApplyAt < 900) {
            return;
          }
          if (!hasControl()) {
            // Revert unauthorized change inside native YT iframe
            if (ev.data === YTState.PAUSED && roomState.isPlaying) {
              isApplyingRemote = true;
              lastRemoteApplyAt = Date.now();
              try { ytPlayer.playVideo(); } catch {}
              setTimeout(() => { isApplyingRemote = false; }, 500);
            }
            return;
          }
          if (ev.data === YTState.PLAYING && !roomState.isPlaying) {
            sendWs({ type: 'play', currentTime: getCurrentPlayerTime() });
          } else if (ev.data === YTState.PAUSED && roomState.isPlaying) {
            sendWs({ type: 'pause', currentTime: getCurrentPlayerTime() });
          }
        },
        onError: () => {
          showErrorOverlay('هذا الفيديو في يوتيوب لا يسمح بالتشغيل خارج موقع يوتيوب أو غير متاح حالياً.');
        },
      },
    });
  }

  // ---- HTML5 Video + HLS ----
  function loadHtmlVideo(media, startAt, shouldPlay) {
    const video = el.htmlVideo;
    applyLocalVolume();

    const onLoaded = () => {
      hideErrorOverlay();
      maybeReportDuration(video.duration);
      syncDriftTo(expectedTime(), roomState.isPlaying, true);
      video.removeEventListener('loadedmetadata', onLoaded);
    };
    video.addEventListener('loadedmetadata', onLoaded);

    if (media.kind === 'hls') {
      if (window.Hls && window.Hls.isSupported()) {
        hlsInstance = new window.Hls({ enableWorker: true });
        hlsInstance.loadSource(media.url);
        hlsInstance.attachMedia(video);
        hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
          if (shouldPlay) tryPlayHtmlVideo();
        });
        hlsInstance.on(window.Hls.Events.ERROR, (_e, data) => {
          if (data && data.fatal) {
            showErrorOverlay('تعذر تشغيل رابط البث (M3U8). تأكد من صلاحية الرابط وأنه يسمح بالبث المباشر.');
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = media.url;
        if (shouldPlay) tryPlayHtmlVideo();
      } else {
        showErrorOverlay('متصفحك لا يدعم تشغيل بث M3U8 مباشرة.');
      }
      return;
    }

    video.src = media.url;
    video.load();
    if (startAt > 0) {
      video.addEventListener('canplay', function seekOnce() {
        video.removeEventListener('canplay', seekOnce);
        try { video.currentTime = startAt; } catch {}
      });
    }
    if (shouldPlay) {
      tryPlayHtmlVideo();
    }
  }

  function tryPlayHtmlVideo() {
    const p = el.htmlVideo.play();
    if (p && typeof p.catch === 'function') {
      p.then(() => hideUnlockOverlay()).catch(() => {
        if (!userHasInteracted) {
          showUnlockOverlay();
        }
      });
    }
  }

  el.htmlVideo.addEventListener('error', () => {
    if (roomState.media && (roomState.media.kind === 'direct' || roomState.media.kind === 'hls')) {
      showErrorOverlay('تعذر تشغيل هذا الرابط. قد يكون الموقع يمنع التشغيل الخارجي أو أن الرابط ليس ملف فيديو مباشر (مثل MP4 أو M3U8).');
    }
  });

  el.htmlVideo.addEventListener('durationchange', () => {
    maybeReportDuration(el.htmlVideo.duration);
  });

  // ---- Vimeo Player API ----
  function loadVimeoVideo(videoId, startAt, shouldPlay) {
    el.vimeoFrame.src = `https://player.vimeo.com/video/${encodeURIComponent(videoId)}?controls=0&autoplay=${shouldPlay ? 1 : 0}&dnt=1`;
    if (!window.Vimeo || !window.Vimeo.Player) return;

    vimeoPlayer = new window.Vimeo.Player(el.vimeoFrame);
    vimeoPlayer.ready().then(() => {
      applyLocalVolume();
      vimeoPlayer.getDuration().then((d) => maybeReportDuration(d)).catch(() => {});
      syncDriftTo(startAt, shouldPlay, true);
    }).catch(() => {
      showErrorOverlay('تعذر تشغيل فيديو Vimeo. تأكد أن الفيديو عام ومسموح بتضمينه.');
    });
  }

  function maybeReportDuration(dur) {
    const d = Number(dur);
    if (Number.isFinite(d) && d > 0 && roomState.media && Math.abs((roomState.media.duration || 0) - d) > 2) {
      roomState.media.duration = d;
      if (hasControl()) {
        sendWs({ type: 'duration_update', duration: d });
      }
    }
  }

  // ---- Local Volume (Always independent for each user) ----
  function applyLocalVolume() {
    const vol = localMuted ? 0 : localVolume;
    el.htmlVideo.muted = localMuted || vol === 0;
    el.htmlVideo.volume = Math.max(0, Math.min(1, vol / 100));

    if (ytPlayer && ytPlayerReady) {
      try {
        if (localMuted || vol === 0) ytPlayer.mute();
        else {
          ytPlayer.unMute();
          ytPlayer.setVolume(vol);
        }
      } catch {}
    }

    if (vimeoPlayer) {
      try {
        vimeoPlayer.setVolume(Math.max(0, Math.min(1, vol / 100)));
      } catch {}
    }

    const mutedNow = localMuted || vol === 0;
    el.volHighIcon.hidden = mutedNow;
    el.volMuteIcon.hidden = !mutedNow;
    el.volumeSlider.value = String(localMuted ? 0 : localVolume);
  }

  function getCurrentPlayerTime() {
    if (!roomState.media) return 0;
    if (roomState.media.kind === 'youtube' && ytPlayer && ytPlayerReady) {
      try { return Number(ytPlayer.getCurrentTime()) || 0; } catch { return 0; }
    }
    if (roomState.media.kind === 'direct' || roomState.media.kind === 'hls') {
      return Number(el.htmlVideo.currentTime) || 0;
    }
    return expectedTime();
  }

  function getKnownDuration() {
    if (!roomState.media) return 0;
    if (roomState.media.kind === 'youtube' && ytPlayer && ytPlayerReady) {
      try {
        const d = Number(ytPlayer.getDuration());
        if (Number.isFinite(d) && d > 0) return d;
      } catch {}
    }
    if (roomState.media.kind === 'direct' || roomState.media.kind === 'hls') {
      const d = Number(el.htmlVideo.duration);
      if (Number.isFinite(d) && d > 0) return d;
    }
    return Number(roomState.media.duration) || 0;
  }

  function syncDriftTo(targetTime, shouldPlay, force) {
    if (!roomState.media) return;
    const kind = roomState.media.kind;
    if (kind === 'dailymotion' || kind === 'twitch') return;

    const threshold = force ? 0.6 : 1.6;
    isApplyingRemote = true;
    lastRemoteApplyAt = Date.now();

    if (kind === 'youtube' && ytPlayer && ytPlayerReady) {
      try {
        const cur = Number(ytPlayer.getCurrentTime()) || 0;
        if (Math.abs(cur - targetTime) > threshold) {
          ytPlayer.seekTo(targetTime, true);
        }
        const st = ytPlayer.getPlayerState();
        const YTState = window.YT.PlayerState;
        if (shouldPlay && st !== YTState.PLAYING && st !== YTState.BUFFERING) {
          ytPlayer.playVideo();
          // Detect autoplay block shortly after
          setTimeout(() => {
            try {
              if (roomState.isPlaying && !userHasInteracted && ytPlayer.getPlayerState() === YTState.UNSTARTED) {
                showUnlockOverlay();
              }
            } catch {}
          }, 900);
        } else if (!shouldPlay && (st === YTState.PLAYING || st === YTState.BUFFERING)) {
          ytPlayer.pauseVideo();
        }
      } catch {}
    } else if (kind === 'direct' || kind === 'hls') {
      const cur = Number(el.htmlVideo.currentTime) || 0;
      if (Number.isFinite(targetTime) && Math.abs(cur - targetTime) > threshold) {
        try { el.htmlVideo.currentTime = targetTime; } catch {}
      }
      if (shouldPlay && el.htmlVideo.paused) {
        tryPlayHtmlVideo();
      } else if (!shouldPlay && !el.htmlVideo.paused) {
        el.htmlVideo.pause();
      }
    } else if (kind === 'vimeo' && vimeoPlayer) {
      vimeoPlayer.getCurrentTime().then((cur) => {
        if (Math.abs(cur - targetTime) > threshold) {
          return vimeoPlayer.setCurrentTime(targetTime);
        }
      }).catch(() => {});
      if (shouldPlay) {
        vimeoPlayer.play().catch(() => {
          if (!userHasInteracted) showUnlockOverlay();
        });
      } else {
        vimeoPlayer.pause().catch(() => {});
      }
    }

    setTimeout(() => { isApplyingRemote = false; }, 650);
  }

  // ---- UI Progress Loop ----
  function updatePlayButtonUi(isPlaying) {
    el.playIcon.hidden = isPlaying;
    el.pauseIcon.hidden = !isPlaying;
  }

  setInterval(() => {
    if (!roomState.media || roomState.media.syncSupport === 'limited') return;
    const dur = getKnownDuration();
    const cur = isSeekingUi
      ? (Number(el.seekSlider.value) / 1000) * dur
      : (roomState.isPlaying ? Math.max(0, getCurrentPlayerTime()) : expectedTime());

    el.currentTimeText.textContent = formatTime(cur);
    el.durationText.textContent = dur > 0 ? formatTime(dur) : 'مباشر';

    if (!isSeekingUi) {
      const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
      el.progressFill.style.width = `${pct}%`;
      el.seekSlider.value = String(Math.round(pct * 10));
    }
  }, 250);

  // ---- Synced Actions ----
  function requireControlOrToast() {
    if (hasControl()) return true;
    showToast('التحكم حالياً بيد المضيف فقط');
    return false;
  }

  function togglePlayPause() {
    userHasInteracted = true;
    hideUnlockOverlay();
    if (!roomState.media) return;
    if (!requireControlOrToast()) return;

    const nowPlaying = !roomState.isPlaying;
    const t = getCurrentPlayerTime();
    flashCenter(nowPlaying);
    sendWs({ type: nowPlaying ? 'play' : 'pause', currentTime: t });
    scheduleHudAutoHide();
  }

  function seekBy(deltaSec) {
    userHasInteracted = true;
    if (!roomState.media) return;
    if (!requireControlOrToast()) return;
    const dur = getKnownDuration();
    let target = Math.max(0, getCurrentPlayerTime() + deltaSec);
    if (dur > 0) target = Math.min(dur, target);
    sendWs({ type: 'seek', currentTime: target, isPlaying: roomState.isPlaying });
  }

  function loadMediaPayload(media) {
    userHasInteracted = true;
    if (!requireControlOrToast()) return false;
    const sent = sendWs({ type: 'load_media', media });
    if (!sent) {
      showToast('لا يوجد اتصال بالخادم حالياً، انتظر لحظة وحاول مجدداً.');
      return false;
    }
    return true;
  }

  // ---- Fullscreen ----
  function isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function toggleFullscreen() {
    const target = el.playerStage;
    if (!isFullscreen()) {
      const req = target.requestFullscreen || target.webkitRequestFullscreen;
      if (req) req.call(target).catch(() => {});
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document).catch(() => {});
    }
  }

  function updateFullscreenIcon() {
    const fs = isFullscreen();
    el.fsEnterIcon.hidden = fs;
    el.fsExitIcon.hidden = !fs;
  }

  document.addEventListener('fullscreenchange', updateFullscreenIcon);
  document.addEventListener('webkitfullscreenchange', updateFullscreenIcon);

  // ---- HUD Auto Hide ----
  function scheduleHudAutoHide() {
    el.playerStage.classList.remove('controls-hidden', 'hide-cursor');
    if (hideHudTimer) clearTimeout(hideHudTimer);
    if (!roomState.media || !roomState.isPlaying || nativeControlsOpen) return;
    hideHudTimer = setTimeout(() => {
      if (roomState.isPlaying && !isSeekingUi && !nativeControlsOpen) {
        el.playerStage.classList.add('controls-hidden');
        if (isFullscreen()) el.playerStage.classList.add('hide-cursor');
      }
    }, 3000);
  }

  el.playerStage.addEventListener('mousemove', scheduleHudAutoHide);
  el.playerStage.addEventListener('touchstart', scheduleHudAutoHide, { passive: true });
  el.playerStage.addEventListener('mouseleave', () => {
    if (roomState.media && roomState.isPlaying && !isFullscreen() && !nativeControlsOpen) {
      el.playerStage.classList.add('controls-hidden');
    }
  });

  // ---- Event Wiring ----
  el.modeHostBtn.addEventListener('click', () => {
    if (isHost()) sendWs({ type: 'set_control_mode', allowAllControl: false });
  });

  el.modeBothBtn.addEventListener('click', () => {
    if (isHost()) sendWs({ type: 'set_control_mode', allowAllControl: true });
  });

  el.copyLinkBtn.addEventListener('click', async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    el.copyLinkBtn.classList.add('copied');
    el.copyLinkLabel.textContent = 'تم النسخ!';
    showToast('تم نسخ رابط التطبيق — أرسله لصديقك للمشاهدة سَوا');
    setTimeout(() => {
      el.copyLinkBtn.classList.remove('copied');
      el.copyLinkLabel.textContent = 'نسخ الرابط';
    }, 2000);
  });

  el.playPauseBtn.addEventListener('click', togglePlayPause);
  el.back10Btn.addEventListener('click', () => seekBy(-10));
  el.fwd10Btn.addEventListener('click', () => seekBy(10));
  el.fullscreenBtn.addEventListener('click', toggleFullscreen);
  el.syncNowBtn.addEventListener('click', () => {
    userHasInteracted = true;
    sendWs({ type: 'request_sync' });
    syncDriftTo(expectedTime(), roomState.isPlaying, true);
    showToast('تمت إعادة المزامنة');
  });

  el.stageShield.addEventListener('click', () => {
    userHasInteracted = true;
    if (!roomState.media) return;
    if (!el.unlockOverlay.hidden) {
      hideUnlockOverlay();
      syncDriftTo(expectedTime(), roomState.isPlaying, true);
      return;
    }
    if (hasControl()) {
      togglePlayPause();
    } else {
      showToast('التحكم حالياً بيد المضيف فقط');
      scheduleHudAutoHide();
    }
  });

  el.stageShield.addEventListener('dblclick', (e) => {
    e.preventDefault();
    toggleFullscreen();
  });

  el.unlockOverlay.addEventListener('click', () => {
    userHasInteracted = true;
    hideUnlockOverlay();
    applyLocalVolume();
    syncDriftTo(expectedTime(), roomState.isPlaying, true);
  });

  el.nativeControlsToggleBtn.addEventListener('click', () => {
    if (!requireControlOrToast()) return;
    nativeControlsOpen = !nativeControlsOpen;
    el.playerStage.classList.toggle('native-open', nativeControlsOpen);
    el.nativeControlsToggleBtn.classList.toggle('active', nativeControlsOpen);
    scheduleHudAutoHide();
    showToast(nativeControlsOpen ? 'يمكنك الآن استخدام أزرار يوتيوب (الجودة / الترجمة)' : 'تم العودة لأزرار المزامنة');
  });

  el.muteBtn.addEventListener('click', () => {
    userHasInteracted = true;
    localMuted = !localMuted;
    applyLocalVolume();
  });

  el.volumeSlider.addEventListener('input', () => {
    userHasInteracted = true;
    localVolume = Number(el.volumeSlider.value);
    localMuted = localVolume === 0;
    applyLocalVolume();
  });

  // Seek bar
  el.seekSlider.addEventListener('input', () => {
    if (!hasControl()) return;
    isSeekingUi = true;
    const pct = Number(el.seekSlider.value) / 10;
    el.progressFill.style.width = `${pct}%`;
    const dur = getKnownDuration();
    if (dur > 0) {
      el.currentTimeText.textContent = formatTime((pct / 100) * dur);
    }
  });

  el.seekSlider.addEventListener('change', () => {
    if (!hasControl()) {
      isSeekingUi = false;
      return;
    }
    const dur = getKnownDuration();
    const target = dur > 0 ? (Number(el.seekSlider.value) / 1000) * dur : 0;
    isSeekingUi = false;
    sendWs({ type: 'seek', currentTime: target, isPlaying: roomState.isPlaying });
  });

  el.progressWrap.addEventListener('mousemove', (e) => {
    const dur = getKnownDuration();
    if (dur <= 0) {
      el.seekTooltip.hidden = true;
      return;
    }
    const rect = el.progressWrap.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.seekTooltip.textContent = formatTime(ratio * dur);
    el.seekTooltip.style.left = `${ratio * 100}%`;
    el.seekTooltip.hidden = false;
  });

  el.progressWrap.addEventListener('mouseleave', () => {
    el.seekTooltip.hidden = true;
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (!roomState.media) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      localMuted = !localMuted;
      applyLocalVolume();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekBy(5);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-5);
    }
  });

  // ---- Two-Feature Tabs ----
  function switchTab(tab) {
    const isYt = tab === 'youtube';
    el.tabYoutube.classList.toggle('active', isYt);
    el.tabYoutube.setAttribute('aria-selected', String(isYt));
    el.tabUrl.classList.toggle('active', !isYt);
    el.tabUrl.setAttribute('aria-selected', String(!isYt));
    el.panelYoutube.hidden = !isYt;
    el.panelUrl.hidden = isYt;
  }

  el.tabYoutube.addEventListener('click', () => switchTab('youtube'));
  el.tabUrl.addEventListener('click', () => switchTab('url'));

  // ---- Feature 1: YouTube Search in Same Window ----
  el.ytSearchInput.addEventListener('input', () => {
    el.ytClearBtn.hidden = !el.ytSearchInput.value.trim();
  });

  el.ytClearBtn.addEventListener('click', () => {
    el.ytSearchInput.value = '';
    el.ytClearBtn.hidden = true;
    el.ytGrid.hidden = true;
    el.ytGrid.innerHTML = '';
    el.ytHint.hidden = false;
    el.ytHint.textContent = 'اكتب اسم أي فيديو أو قناة أو بث مباشر، أو الصق رابط يوتيوب ليفتح مباشرة في نفس النافذة.';
    el.ytSearchInput.focus();
  });

  function renderYtSkeleton() {
    el.ytHint.hidden = true;
    el.ytGrid.hidden = false;
    el.ytGrid.className = 'yt-loading';
    el.ytGrid.innerHTML = Array.from({ length: 4 })
      .map(
        () => `<div class="skeleton-card"><div class="skeleton-thumb"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`
      )
      .join('');
  }

  function highlightActiveYtCard(videoId) {
    const cards = el.ytGrid.querySelectorAll('.yt-card');
    cards.forEach((c) => {
      c.classList.toggle('active', Boolean(videoId && c.dataset.videoId === videoId));
    });
  }

  function renderYtResults(items) {
    if (!items.length) {
      el.ytGrid.hidden = true;
      el.ytHint.hidden = false;
      el.ytHint.textContent = 'لم يتم العثور على نتائج مطابقة.';
      return;
    }

    el.ytHint.hidden = true;
    el.ytGrid.hidden = false;
    el.ytGrid.className = 'yt-grid';
    el.ytGrid.innerHTML = '';

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yt-card';
      btn.dataset.videoId = item.videoId;
      if (roomState.media && roomState.media.kind === 'youtube' && roomState.media.videoId === item.videoId) {
        btn.classList.add('active');
      }

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'yt-thumb-wrap';
      const img = document.createElement('img');
      img.src = item.thumbnail;
      img.alt = item.title;
      img.loading = 'lazy';
      thumbWrap.appendChild(img);

      if (item.durationText || item.isLive) {
        const durBadge = document.createElement('span');
        durBadge.className = item.isLive ? 'yt-duration live' : 'yt-duration';
        durBadge.textContent = item.isLive ? 'مباشر' : item.durationText;
        thumbWrap.appendChild(durBadge);
      }

      const body = document.createElement('div');
      body.className = 'yt-card-body';
      const title = document.createElement('span');
      title.className = 'yt-card-title';
      title.dir = 'auto';
      title.textContent = item.title;
      const meta = document.createElement('span');
      meta.className = 'yt-card-meta';
      meta.dir = 'auto';
      meta.textContent = [item.channel, item.ago].filter(Boolean).join(' · ');
      body.appendChild(title);
      body.appendChild(meta);

      btn.appendChild(thumbWrap);
      btn.appendChild(body);

      btn.addEventListener('click', () => {
        const loaded = loadMediaPayload({
          kind: 'youtube',
          videoId: item.videoId,
          url: item.url || `https://www.youtube.com/watch?v=${item.videoId}`,
          title: item.title,
          channel: item.channel || 'YouTube',
          thumbnail: item.thumbnail,
          duration: item.duration || 0,
        });
        if (loaded) {
          showToast(`تم تشغيل: ${item.title}`);
        }
      });

      el.ytGrid.appendChild(btn);
    }
  }

  async function runYouTubeSearch(query) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        const res = await wsRpc('youtube_search', { q: query }, 'youtube_search_result');
        if (!res.ok) throw new Error(res.error || 'تعذر البحث في يوتيوب حالياً.');
        return res.results || [];
      } catch (err) {
        if (err && err.message && !['WS_NOT_OPEN', 'RPC_TIMEOUT', 'WS_SEND_FAILED'].includes(err.message)) {
          throw err;
        }
      }
    }
    const data = await safeFetchJson(`/api/youtube/search?q=${encodeURIComponent(query)}`);
    return data.results || [];
  }

  async function runResolveUrl(rawUrl) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        const res = await wsRpc('resolve_url', { url: rawUrl }, 'resolve_url_result');
        if (!res.ok || !res.media) throw new Error(res.error || 'تعذر قراءة الرابط.');
        return res.media;
      } catch (err) {
        if (err && err.message && !['WS_NOT_OPEN', 'RPC_TIMEOUT', 'WS_SEND_FAILED'].includes(err.message)) {
          throw err;
        }
      }
    }
    const data = await safeFetchJson(`/api/resolve?url=${encodeURIComponent(rawUrl)}`);
    if (!data.media) throw new Error('تعذر قراءة الرابط.');
    return data.media;
  }

  el.ytSearchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = el.ytSearchInput.value.trim();
    if (!q) return;

    // Direct YouTube URL pasted inside YouTube search bar
    const directInfo = detectUrlType(q);
    if (directInfo && directInfo.kind === 'youtube' && (q.includes('http') || q.includes('youtu'))) {
      if (!requireControlOrToast()) return;
      el.ytSearchBtn.disabled = true;
      try {
        const media = await runResolveUrl(q);
        loadMediaPayload(media);
        showToast('تم فتح فيديو يوتيوب متزامناً');
        return;
      } catch {
        // Fall through to normal search
      } finally {
        el.ytSearchBtn.disabled = false;
      }
    }

    el.ytSearchBtn.disabled = true;
    renderYtSkeleton();
    try {
      const results = await runYouTubeSearch(q);
      renderYtResults(results);
    } catch (err) {
      el.ytGrid.hidden = true;
      el.ytHint.hidden = false;
      el.ytHint.textContent = (err && err.message) || 'تعذر جلب النتائج حالياً.';
    } finally {
      el.ytSearchBtn.disabled = false;
    }
  });

  // ---- Feature 2: Paste Any Video URL ----
  el.videoUrlInput.addEventListener('input', () => {
    const info = detectUrlType(el.videoUrlInput.value);
    if (info) {
      el.detectedTypePill.textContent = info.label;
      el.detectedTypePill.hidden = false;
    } else {
      el.detectedTypePill.hidden = true;
    }
  });

  el.pasteUrlBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        el.videoUrlInput.value = text.trim();
        el.videoUrlInput.dispatchEvent(new Event('input'));
        el.videoUrlInput.focus();
      }
    } catch {
      showToast('اضغط Ctrl+V أو لصق داخل الخانة');
      el.videoUrlInput.focus();
    }
  });

  el.urlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!requireControlOrToast()) return;

    const rawUrl = el.videoUrlInput.value.trim();
    if (!rawUrl) {
      showToast('الصق رابط الفيديو أولاً');
      return;
    }

    el.playUrlBtn.disabled = true;
    el.playUrlBtn.querySelector('span').textContent = 'جارٍ الفتح…';
    try {
      const media = await runResolveUrl(rawUrl);
      if (media.warning) {
        showToast(media.warning, 4000);
      }
      loadMediaPayload(media);
    } catch (err) {
      showToast((err && err.message) || 'حدث خطأ أثناء التحقق من الرابط');
    } finally {
      el.playUrlBtn.disabled = !hasControl();
      el.playUrlBtn.querySelector('span').textContent = 'تشغيل متزامن';
    }
  });

  // ---- Init ----
  applyLocalVolume();
  connectWs();
})();
