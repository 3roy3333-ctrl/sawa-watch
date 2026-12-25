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

  // ---- Config ----
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];
  const PIPED_INSTANCES = [
    'https://api.piped.private.coffee',
  ];
  const PRESENCE_STALE_MS = 26_000;
  const HEARTBEAT_MS = 7_000;
  const SYNC_TICK_MS = 4_000;

  // ---- Room & Identity ----
  function randomToken(len = 8) {
    const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    const arr = new Uint8Array(len);
    if (window.crypto && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
      for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
    } else {
      for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function resolveRoomId() {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get('room') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    if (raw) return raw;
    const generated = `r-${randomToken(7)}`;
    params.set('room', generated);
    const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    try {
      window.history.replaceState({}, '', nextUrl);
    } catch {}
    return generated;
  }

  function getOrCreateIdentity(room) {
    const key = `sawa_id_${room}`;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (saved && typeof saved.clientId === 'string' && saved.clientId.length >= 6 && Number.isFinite(saved.joinedAt)) {
        return saved;
      }
      const fresh = { clientId: `u_${randomToken(10)}`, joinedAt: Date.now() };
      sessionStorage.setItem(key, JSON.stringify(fresh));
      return fresh;
    } catch {
      return { clientId: `u_${randomToken(10)}`, joinedAt: Date.now() };
    }
  }

  const roomId = resolveRoomId();
  const identity = getOrCreateIdentity(roomId);
  const clientId = identity.clientId;
  const TOPIC_BASE = `sawa-watch-app/v1/${roomId}`;
  const TOPIC_PRESENCE_PREFIX = `${TOPIC_BASE}/presence/`;
  const TOPIC_MY_PRESENCE = `${TOPIC_PRESENCE_PREFIX}${clientId}`;
  const TOPIC_STATE = `${TOPIC_BASE}/state`;
  const TOPIC_CMD = `${TOPIC_BASE}/cmd`;

  // ---- App State ----
  let mqttClient = null;
  let brokerIndex = 0;
  let joined = false;
  let joinTimer = null;
  let heartbeatTimer = null;
  let syncTickTimer = null;
  let peerPruneTimer = null;

  const peers = new Map(); // clientId -> { clientId, joinedAt, aliveAt }
  let roomState = {
    hostClientId: null,
    allowAllControl: false,
    media: null,
    isPlaying: false,
    currentTime: 0,
    updatedAt: Date.now(),
    version: 0,
  };
  let hasReceivedRetainedState = false;

  let activeMediaKey = '';
  let ytPlayer = null;
  let ytApiReady = false;
  let pendingYtId = null;
  let ytPlayerReady = false;
  let lastYtVideoIdLoaded = null;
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

  // ---- Helpers ----
  function isHost() {
    return Boolean(roomState.hostClientId && roomState.hostClientId === clientId);
  }

  function hasControl(id = clientId) {
    if (!id) return false;
    return Boolean(roomState.allowAllControl || (roomState.hostClientId && roomState.hostClientId === id));
  }

  function activePeersList() {
    const now = Date.now();
    const list = [];
    for (const [id, p] of peers.entries()) {
      if (id === clientId || now - (p.aliveAt || 0) <= PRESENCE_STALE_MS) {
        list.push(p);
      } else {
        peers.delete(id);
      }
    }
    list.sort((a, b) => (a.joinedAt - b.joinedAt) || a.clientId.localeCompare(b.clientId));
    return list;
  }

  function expectedTime() {
    if (!roomState.media) return 0;
    let t = Number(roomState.currentTime) || 0;
    if (roomState.isPlaying) {
      t += Math.max(0, (Date.now() - (Number(roomState.updatedAt) || Date.now())) / 1000);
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
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function showToast(msg, duration = 2600) {
    if (toastTimer) clearTimeout(toastTimer);
    el.toast.textContent = msg;
    el.toast.hidden = false;
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, duration);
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

  // ---- URL Parsing ----
  function extractYouTubeId(input) {
    const text = String(input || '').trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(text)) return text;
    let parsed;
    try { parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
    const host = parsed.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
    }
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v');
        return /^[a-zA-Z0-9_-]{11}$/.test(v || '') ? v : null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v'].includes(parts[0]) && /^[a-zA-Z0-9_-]{11}$/.test(parts[1] || '')) {
        return parts[1];
      }
    }
    return null;
  }

  function deriveFileTitle(parsed) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (!last) return parsed.hostname.replace(/^www\./, '');
    try { return decodeURIComponent(last).slice(0, 90); } catch { return last.slice(0, 90); }
  }

  function parseMediaUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    const ytId = extractYouTubeId(trimmed);
    if (ytId) {
      return {
        kind: 'youtube',
        videoId: ytId,
        url: `https://www.youtube.com/watch?v=${ytId}`,
        thumbnail: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        title: 'فيديو يوتيوب',
        channel: 'YouTube',
        duration: 0,
        syncSupport: 'full',
      };
    }

    let parsed;
    try { parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`); } catch { return null; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

    const host = parsed.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    const p = parsed.pathname.toLowerCase();

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = parsed.pathname.match(/(?:\/video)?\/(\d{6,12})/);
      if (m) {
        return {
          kind: 'vimeo',
          videoId: m[1],
          url: parsed.href,
          thumbnail: '',
          title: 'فيديو Vimeo',
          channel: 'Vimeo',
          duration: 0,
          syncSupport: 'full',
        };
      }
    }

    if (host === 'dai.ly' || host === 'dailymotion.com') {
      const dmId = host === 'dai.ly'
        ? parsed.pathname.split('/').filter(Boolean)[0]
        : (parsed.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]{5,12})/) || [])[1];
      if (dmId && /^[a-zA-Z0-9]{5,12}$/.test(dmId)) {
        return {
          kind: 'dailymotion',
          videoId: dmId,
          url: parsed.href,
          thumbnail: `https://www.dailymotion.com/thumbnail/video/${dmId}`,
          title: 'فيديو Dailymotion',
          channel: 'Dailymotion',
          duration: 0,
          syncSupport: 'limited',
        };
      }
    }

    if (host === 'twitch.tv') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] === 'videos' && /^\d+$/.test(parts[1] || '')) {
        return {
          kind: 'twitch',
          twitchVideo: parts[1],
          twitchChannel: null,
          url: parsed.href,
          thumbnail: '',
          title: 'فيديو Twitch',
          channel: 'Twitch',
          duration: 0,
          syncSupport: 'limited',
        };
      }
      if (parts.length === 1 && /^[a-zA-Z0-9_]{3,32}$/.test(parts[0])) {
        return {
          kind: 'twitch',
          twitchChannel: parts[0],
          twitchVideo: null,
          url: parsed.href,
          thumbnail: '',
          title: `بث Twitch: ${parts[0]}`,
          channel: 'Twitch',
          duration: 0,
          syncSupport: 'limited',
        };
      }
    }

    if (p.endsWith('.m3u8') || parsed.search.toLowerCase().includes('.m3u8')) {
      return {
        kind: 'hls',
        url: parsed.href,
        thumbnail: '',
        title: deriveFileTitle(parsed),
        channel: host,
        duration: 0,
        syncSupport: 'full',
      };
    }

    return {
      kind: 'direct',
      url: parsed.href,
      thumbnail: '',
      title: deriveFileTitle(parsed),
      channel: host,
      duration: 0,
      syncSupport: 'full',
    };
  }

  function detectUrlType(raw) {
    const parsed = parseMediaUrl(raw);
    if (!parsed) return null;
    if (parsed.kind === 'youtube') return { kind: 'youtube', label: 'YouTube — مزامنة كاملة' };
    if (parsed.kind === 'vimeo') return { kind: 'vimeo', label: 'Vimeo — مزامنة كاملة' };
    if (parsed.kind === 'dailymotion') return { kind: 'dailymotion', label: 'Dailymotion — مزامنة الفتح' };
    if (parsed.kind === 'twitch') return { kind: 'twitch', label: 'Twitch — مزامنة الفتح' };
    if (parsed.kind === 'hls') return { kind: 'hls', label: 'بث HLS (M3U8) — مزامنة كاملة' };
    return { kind: 'direct', label: 'فيديو مباشر — مزامنة كاملة' };
  }

  async function enrichMetadata(media) {
    if (media.kind === 'youtube' || media.kind === 'vimeo') {
      try {
        const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(media.url)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.title) media.title = String(data.title).slice(0, 140);
          if (data.author_name) media.channel = String(data.author_name).slice(0, 80);
          if (data.thumbnail_url && !media.thumbnail) media.thumbnail = String(data.thumbnail_url);
        }
      } catch {}
    }
    return media;
  }

  async function searchYouTube(query) {
    const q = String(query || '').trim();
    if (!q) throw new Error('اكتب كلمة بحث أو الصق رابط يوتيوب');

    for (const base of PIPED_INSTANCES) {
      try {
        const res = await fetch(`${base}/search?q=${encodeURIComponent(q)}&filter=videos`, {
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const items = (data.items || [])
          .filter((it) => it.type === 'stream' && typeof it.url === 'string')
          .map((it) => {
            const m = it.url.match(/v=([a-zA-Z0-9_-]{11})/);
            if (!m) return null;
            const videoId = m[1];
            const duration = Number(it.duration) > 0 ? Number(it.duration) : 0;
            return {
              videoId,
              title: it.title || 'فيديو يوتيوب',
              channel: it.uploaderName || 'YouTube',
              thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              duration,
              durationText: duration > 0 ? formatTime(duration) : 'مباشر',
              url: `https://www.youtube.com/watch?v=${videoId}`,
              ago: it.uploadedDate || '',
              isLive: duration === 0,
            };
          })
          .filter(Boolean)
          .slice(0, 16);
        return items;
      } catch {}
    }
    throw new Error('تعذر جلب نتائج البحث حالياً، تگدر تلصق رابط فيديو يوتيوب مباشرة وسيعمل فوراً.');
  }

  // ---- Serverless MQTT Sync Engine ----
  function publishPresence() {
    if (!mqttClient || !mqttClient.connected) return;
    const payload = {
      clientId,
      joinedAt: identity.joinedAt,
      aliveAt: Date.now(),
    };
    peers.set(clientId, payload);
    mqttClient.publish(TOPIC_MY_PRESENCE, JSON.stringify(payload), { retain: true, qos: 0 });
    renderPermissionsUi();
  }

  function publishState() {
    if (!mqttClient || !mqttClient.connected) return;
    mqttClient.publish(TOPIC_STATE, JSON.stringify(roomState), { retain: true, qos: 1 });
  }

  function publishCmd(payload) {
    if (!mqttClient || !mqttClient.connected) return false;
    mqttClient.publish(TOPIC_CMD, JSON.stringify({ ...payload, from: clientId, sentAt: Date.now() }), { qos: 0 });
    return true;
  }

  function reconcileHost(announceIfChanged = true) {
    const active = activePeersList();
    if (!active.length) return;
    const currentHostAlive = roomState.hostClientId && active.some((p) => p.clientId === roomState.hostClientId);
    if (!currentHostAlive) {
      const winner = active[0].clientId;
      const prevHost = roomState.hostClientId;
      roomState.hostClientId = winner;
      if (winner === clientId && announceIfChanged) {
        roomState.version = (roomState.version || 0) + 1;
        publishState();
        if (prevHost && prevHost !== winner) {
          showToast('أصبحت أنت المضيف المتحكم الآن');
        }
      }
    }
    renderPermissionsUi();
  }

  function connectMqtt() {
    if (!window.mqtt || !window.mqtt.connect) {
      setTimeout(connectMqtt, 150);
      return;
    }

    setConnectionUi('connecting');
    const brokerUrl = BROKERS[brokerIndex % BROKERS.length];
    let openedOnce = false;

    const client = window.mqtt.connect(brokerUrl, {
      clientId: `sawa_${clientId}_${randomToken(4)}`,
      clean: true,
      keepalive: 30,
      connectTimeout: 8000,
      reconnectPeriod: 3000,
      will: {
        topic: TOPIC_MY_PRESENCE,
        payload: '',
        qos: 0,
        retain: true,
      },
    });
    mqttClient = client;

    client.on('connect', () => {
      openedOnce = true;
      setConnectionUi('online');
      client.subscribe([`${TOPIC_PRESENCE_PREFIX}+`, TOPIC_STATE, TOPIC_CMD], { qos: 0 }, () => {
        if (joinTimer) clearTimeout(joinTimer);
        // Brief window to collect retained presence + room state before claiming host
        joinTimer = setTimeout(() => {
          joined = true;
          peers.set(clientId, { clientId, joinedAt: identity.joinedAt, aliveAt: Date.now() });
          publishPresence();
          const active = activePeersList();
          if (!hasReceivedRetainedState || !roomState.hostClientId || !active.some((p) => p.clientId === roomState.hostClientId)) {
            roomState.hostClientId = active[0].clientId;
            if (roomState.hostClientId === clientId) {
              roomState.version = (roomState.version || 0) + 1;
              publishState();
            }
          }
          renderPermissionsUi();
          if (roomState.media) {
            applyRoomState(roomState, true);
          }
        }, 850);
      });

      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(() => {
        if (joined) {
          publishPresence();
          reconcileHost(true);
        }
      }, HEARTBEAT_MS);

      if (syncTickTimer) clearInterval(syncTickTimer);
      syncTickTimer = setInterval(() => {
        if (joined && isHost() && roomState.media && roomState.isPlaying) {
          publishCmd({
            type: 'sync_tick',
            effectiveTime: expectedTime(),
            isPlaying: roomState.isPlaying,
            version: roomState.version,
          });
        }
      }, SYNC_TICK_MS);

      if (peerPruneTimer) clearInterval(peerPruneTimer);
      peerPruneTimer = setInterval(() => {
        if (joined) reconcileHost(true);
      }, 6000);
    });

    client.on('message', (topic, messageBuf) => {
      const raw = messageBuf.toString();

      if (topic.startsWith(TOPIC_PRESENCE_PREFIX)) {
        const peerId = topic.slice(TOPIC_PRESENCE_PREFIX.length);
        if (!raw) {
          peers.delete(peerId);
          if (joined) reconcileHost(true);
          else renderPermissionsUi();
          return;
        }
        try {
          const info = JSON.parse(raw);
          if (info && info.clientId) {
            if (Date.now() - (Number(info.aliveAt) || 0) <= PRESENCE_STALE_MS || info.clientId === clientId) {
              peers.set(info.clientId, info);
            } else {
              peers.delete(info.clientId);
            }
            if (joined) reconcileHost(true);
            else renderPermissionsUi();
          }
        } catch {}
        return;
      }

      if (topic === TOPIC_STATE) {
        if (!raw) return;
        try {
          const incoming = JSON.parse(raw);
          if (!incoming || typeof incoming !== 'object') return;
          hasReceivedRetainedState = true;
          const prevAllow = roomState.allowAllControl;
          const prevHost = roomState.hostClientId;
          const isNewer = (Number(incoming.version) || 0) >= (Number(roomState.version) || 0);
          if (isNewer || !joined) {
            roomState = { ...roomState, ...incoming };
            renderPermissionsUi();
            if (joined && prevAllow !== roomState.allowAllControl) {
              showToast(roomState.allowAllControl ? 'تم منح التحكم للاثنين' : 'أصبح التحكم بيد المضيف فقط');
            } else if (joined && prevHost && prevHost !== roomState.hostClientId && isHost()) {
              showToast('أصبحت أنت المضيف المتحكم الآن');
            }
            applyRoomState(roomState, !joined);
          }
        } catch {}
        return;
      }

      if (topic === TOPIC_CMD) {
        if (!raw) return;
        try {
          const msg = JSON.parse(raw);
          if (!msg || typeof msg.type !== 'string') return;
          if (msg.type === 'sync_tick' && msg.from === roomState.hostClientId && msg.from !== clientId) {
            if (msg.version === roomState.version && roomState.media) {
              syncDriftTo(Number(msg.effectiveTime) || 0, Boolean(msg.isPlaying), false);
            }
          }
        } catch {}
      }
    });

    client.on('offline', () => setConnectionUi('offline'));
    client.on('close', () => {
      setConnectionUi('offline');
      if (!openedOnce) {
        brokerIndex += 1;
        client.end(true);
        setTimeout(connectMqtt, 400);
      }
    });
    client.on('error', () => {
      if (!openedOnce) {
        brokerIndex += 1;
        client.end(true);
        setTimeout(connectMqtt, 400);
      }
    });
  }

  window.addEventListener('beforeunload', () => {
    try {
      if (mqttClient && mqttClient.connected) {
        mqttClient.publish(TOPIC_MY_PRESENCE, '', { retain: true, qos: 0 });
      }
    } catch {}
  });

  // ---- Commit Synced Mutations ----
  function commitStateUpdate(patch, requireHostOnly = false) {
    if (requireHostOnly && !isHost()) {
      showToast('فقط المضيف الأول يمكنه تغيير صلاحية التحكم.');
      return false;
    }
    if (!requireHostOnly && !hasControl()) {
      showToast('التحكم حالياً بيد المضيف فقط');
      return false;
    }
    const prevAllow = roomState.allowAllControl;
    roomState = {
      ...roomState,
      ...patch,
      version: (Number(roomState.version) || 0) + 1,
    };
    renderPermissionsUi();
    if (prevAllow !== roomState.allowAllControl) {
      showToast(roomState.allowAllControl ? 'تم منح التحكم للاثنين' : 'أصبح التحكم بيد المضيف فقط');
    }
    applyRoomState(roomState, false);
    publishState();
    return true;
  }

  // ---- Permissions & Header UI ----
  function renderPermissionsUi() {
    const amHost = isHost();
    const canCtrl = hasControl();
    const count = Math.max(1, activePeersList().length);
    el.viewerCount.textContent = String(count);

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
    el.playUrlBtn.disabled = !canCtrl;

    if (!canCtrl && nativeControlsOpen) {
      nativeControlsOpen = false;
      el.playerStage.classList.remove('native-open');
      el.nativeControlsToggleBtn.classList.remove('active');
    }
    el.nativeControlsToggleBtn.hidden = !(roomState.media && roomState.media.kind === 'youtube' && canCtrl);
  }

  function applyRoomState(state) {
    const media = state.media;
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

    if (nextKey !== activeMediaKey) {
      activeMediaKey = nextKey;
      hideErrorOverlay();
      hideUnlockOverlay();
      loadMediaIntoPlayer(media, expectedTime(), state.isPlaying);
    } else if (isFullSync) {
      syncDriftTo(expectedTime(), state.isPlaying, true);
    }

    updatePlayButtonUi(state.isPlaying);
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
    } else if (media.kind === 'direct' || media.kind === 'hls') {
      el.htmlVideo.hidden = false;
      loadHtmlVideo(media, startAt, shouldPlay);
    } else if (media.kind === 'vimeo') {
      el.vimeoFrame.hidden = false;
      loadVimeoVideo(media.videoId, startAt, shouldPlay);
    } else if (media.kind === 'dailymotion') {
      el.embedFrame.hidden = false;
      el.embedFrame.src = `https://www.dailymotion.com/embed/video/${encodeURIComponent(media.videoId)}?autoplay=1&mute=0`;
    } else if (media.kind === 'twitch') {
      el.embedFrame.hidden = false;
      const parent = window.location.hostname || 'localhost';
      el.embedFrame.src = media.twitchVideo
        ? `https://player.twitch.tv/?video=${encodeURIComponent(media.twitchVideo)}&parent=${encodeURIComponent(parent)}&autoplay=true`
        : `https://player.twitch.tv/?channel=${encodeURIComponent(media.twitchChannel)}&parent=${encodeURIComponent(parent)}&autoplay=true`;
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
        if (shouldPlay) ytPlayer.loadVideoById({ videoId, startSeconds: startAt });
        else ytPlayer.cueVideoById({ videoId, startSeconds: startAt });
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
          if (isApplyingRemote || Date.now() - lastRemoteApplyAt < 900) return;
          if (!hasControl()) {
            if (ev.data === YTState.PAUSED && roomState.isPlaying) {
              isApplyingRemote = true;
              lastRemoteApplyAt = Date.now();
              try { ytPlayer.playVideo(); } catch {}
              setTimeout(() => { isApplyingRemote = false; }, 500);
            }
            return;
          }
          if (ev.data === YTState.PLAYING && !roomState.isPlaying) {
            commitStateUpdate({ isPlaying: true, currentTime: getCurrentPlayerTime(), updatedAt: Date.now() });
          } else if (ev.data === YTState.PAUSED && roomState.isPlaying) {
            commitStateUpdate({ isPlaying: false, currentTime: getCurrentPlayerTime(), updatedAt: Date.now() });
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
    if (shouldPlay) tryPlayHtmlVideo();
  }

  function tryPlayHtmlVideo() {
    const p = el.htmlVideo.play();
    if (p && typeof p.catch === 'function') {
      p.then(() => hideUnlockOverlay()).catch(() => {
        if (!userHasInteracted) showUnlockOverlay();
      });
    }
  }

  el.htmlVideo.addEventListener('error', () => {
    if (roomState.media && (roomState.media.kind === 'direct' || roomState.media.kind === 'hls')) {
      showErrorOverlay('تعذر تشغيل هذا الرابط. قد يكون الموقع يمنع التشغيل الخارجي أو أن الرابط ليس ملف فيديو مباشر (مثل MP4 أو M3U8).');
    }
  });

  el.htmlVideo.addEventListener('durationchange', () => maybeReportDuration(el.htmlVideo.duration));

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
      if (hasControl()) publishState();
    }
  }

  // ---- Local Volume ----
  function applyLocalVolume() {
    const vol = localMuted ? 0 : localVolume;
    el.htmlVideo.muted = localMuted || vol === 0;
    el.htmlVideo.volume = Math.max(0, Math.min(1, vol / 100));

    if (ytPlayer && ytPlayerReady) {
      try {
        if (localMuted || vol === 0) ytPlayer.mute();
        else { ytPlayer.unMute(); ytPlayer.setVolume(vol); }
      } catch {}
    }
    if (vimeoPlayer) {
      try { vimeoPlayer.setVolume(Math.max(0, Math.min(1, vol / 100))); } catch {}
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
        if (Math.abs(cur - targetTime) > threshold) ytPlayer.seekTo(targetTime, true);
        const st = ytPlayer.getPlayerState();
        const YTState = window.YT.PlayerState;
        if (shouldPlay && st !== YTState.PLAYING && st !== YTState.BUFFERING) {
          ytPlayer.playVideo();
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
      if (shouldPlay && el.htmlVideo.paused) tryPlayHtmlVideo();
      else if (!shouldPlay && !el.htmlVideo.paused) el.htmlVideo.pause();
    } else if (kind === 'vimeo' && vimeoPlayer) {
      vimeoPlayer.getCurrentTime().then((cur) => {
        if (Math.abs(cur - targetTime) > threshold) return vimeoPlayer.setCurrentTime(targetTime);
      }).catch(() => {});
      if (shouldPlay) vimeoPlayer.play().catch(() => { if (!userHasInteracted) showUnlockOverlay(); });
      else vimeoPlayer.pause().catch(() => {});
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
    if (!roomState.media || !requireControlOrToast()) return;
    const nowPlaying = !roomState.isPlaying;
    flashCenter(nowPlaying);
    commitStateUpdate({ isPlaying: nowPlaying, currentTime: getCurrentPlayerTime(), updatedAt: Date.now() });
    scheduleHudAutoHide();
  }

  function seekBy(deltaSec) {
    userHasInteracted = true;
    if (!roomState.media || !requireControlOrToast()) return;
    const dur = getKnownDuration();
    let target = Math.max(0, getCurrentPlayerTime() + deltaSec);
    if (dur > 0) target = Math.min(dur, target);
    commitStateUpdate({ currentTime: target, updatedAt: Date.now() });
  }

  function loadMediaPayload(media) {
    userHasInteracted = true;
    if (!requireControlOrToast()) return false;
    return commitStateUpdate({
      media,
      isPlaying: true,
      currentTime: 0,
      updatedAt: Date.now(),
    });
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
      else if (el.htmlVideo.webkitEnterFullscreen && !el.htmlVideo.hidden) {
        el.htmlVideo.webkitEnterFullscreen();
      }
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
    if (isHost()) commitStateUpdate({ allowAllControl: false }, true);
  });

  el.modeBothBtn.addEventListener('click', () => {
    if (isHost()) commitStateUpdate({ allowAllControl: true }, true);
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
    showToast('تم نسخ رابط الغرفة — أرسله لصديقك للمشاهدة سَوا');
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
    if (hasControl()) togglePlayPause();
    else {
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

  el.seekSlider.addEventListener('input', () => {
    if (!hasControl()) return;
    isSeekingUi = true;
    const pct = Number(el.seekSlider.value) / 10;
    el.progressFill.style.width = `${pct}%`;
    const dur = getKnownDuration();
    if (dur > 0) el.currentTimeText.textContent = formatTime((pct / 100) * dur);
  });

  el.seekSlider.addEventListener('change', () => {
    if (!hasControl()) { isSeekingUi = false; return; }
    const dur = getKnownDuration();
    const target = dur > 0 ? (Number(el.seekSlider.value) / 1000) * dur : 0;
    isSeekingUi = false;
    commitStateUpdate({ currentTime: target, updatedAt: Date.now() });
  });

  el.progressWrap.addEventListener('mousemove', (e) => {
    const dur = getKnownDuration();
    if (dur <= 0) { el.seekTooltip.hidden = true; return; }
    const rect = el.progressWrap.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.seekTooltip.textContent = formatTime(ratio * dur);
    el.seekTooltip.style.left = `${ratio * 100}%`;
    el.seekTooltip.hidden = false;
  });

  el.progressWrap.addEventListener('mouseleave', () => { el.seekTooltip.hidden = true; });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || !roomState.media) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlayPause(); }
    else if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); }
    else if (e.key.toLowerCase() === 'm') { e.preventDefault(); localMuted = !localMuted; applyLocalVolume(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); seekBy(5); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); seekBy(-5); }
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
      .map(() => `<div class="skeleton-card"><div class="skeleton-thumb"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`)
      .join('');
  }

  function highlightActiveYtCard(videoId) {
    el.ytGrid.querySelectorAll('.yt-card').forEach((c) => {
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
          url: item.url,
          title: item.title,
          channel: item.channel || 'YouTube',
          thumbnail: item.thumbnail,
          duration: item.duration || 0,
          syncSupport: 'full',
        });
        if (loaded) showToast(`تم تشغيل: ${item.title}`);
      });

      el.ytGrid.appendChild(btn);
    }
  }

  el.ytSearchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = el.ytSearchInput.value.trim();
    if (!q) return;

    const ytId = extractYouTubeId(q);
    if (ytId && (q.includes('http') || q.includes('youtu') || /^[a-zA-Z0-9_-]{11}$/.test(q))) {
      if (!requireControlOrToast()) return;
      el.ytSearchBtn.disabled = true;
      try {
        const media = await enrichMetadata(parseMediaUrl(q));
        if (media) {
          loadMediaPayload(media);
          showToast('تم فتح فيديو يوتيوب متزامناً');
          return;
        }
      } finally {
        el.ytSearchBtn.disabled = false;
      }
    }

    el.ytSearchBtn.disabled = true;
    renderYtSkeleton();
    try {
      const results = await searchYouTube(q);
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
      showToast('اضغط لصق داخل الخانة');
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
      const parsed = parseMediaUrl(rawUrl);
      if (!parsed) {
        showToast('الرابط غير صالح. تأكد من كتابة رابط كامل.');
        return;
      }
      const media = await enrichMetadata(parsed);
      loadMediaPayload(media);
    } finally {
      el.playUrlBtn.disabled = !hasControl();
      el.playUrlBtn.querySelector('span').textContent = 'تشغيل متزامن';
    }
  });

  // ---- Init ----
  renderPermissionsUi();
  applyLocalVolume();
  connectMqtt();
})();
