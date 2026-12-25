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
    openSourceBtn: document.getElementById('openSourceBtn'),
    unlockOverlay: document.getElementById('unlockOverlay'),
    stageTopHud: document.getElementById('stageTopHud'),
    sourceBadge: document.getElementById('sourceBadge'),
    nowPlayingTitle: document.getElementById('nowPlayingTitle'),
    nativeControlsToggleBtn: document.getElementById('nativeControlsToggleBtn'),
    hudFullscreenBtn: document.getElementById('hudFullscreenBtn'),
    hudFsText: document.getElementById('hudFsText'),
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

    qualityWrap: document.getElementById('qualityWrap'),
    qualityBtn: document.getElementById('qualityBtn'),
    qualityBtnLabel: document.getElementById('qualityBtnLabel'),
    qualityMenu: document.getElementById('qualityMenu'),
    qualityOptions: document.getElementById('qualityOptions'),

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
    tabGoogle: document.getElementById('tabGoogle'),
    panelYoutube: document.getElementById('panelYoutube'),
    panelGoogle: document.getElementById('panelGoogle'),

    ytSearchForm: document.getElementById('ytSearchForm'),
    ytSearchInput: document.getElementById('ytSearchInput'),
    ytClearBtn: document.getElementById('ytClearBtn'),
    ytSearchBtn: document.getElementById('ytSearchBtn'),
    ytHint: document.getElementById('ytHint'),
    ytGrid: document.getElementById('ytGrid'),

    webSearchForm: document.getElementById('webSearchForm'),
    webSearchInput: document.getElementById('webSearchInput'),
    webClearBtn: document.getElementById('webClearBtn'),
    webSearchBtn: document.getElementById('webSearchBtn'),
    openGoogleBtn: document.getElementById('openGoogleBtn'),
    webSourceFilters: document.getElementById('webSourceFilters'),
    webHint: document.getElementById('webHint'),
    webGrid: document.getElementById('webGrid'),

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

  const YT_QUALITY_LABELS = {
    highres: '4K+',
    hd2160: '4K (2160p)',
    hd1440: '2K (1440p)',
    hd1080: '1080p HD',
    hd720: '720p HD',
    large: '480p',
    medium: '360p',
    small: '240p',
    tiny: '144p',
    auto: 'تلقائي',
  };
  const YT_QUALITY_SHORT = {
    highres: '4K+',
    hd2160: '4K',
    hd1440: '1440p',
    hd1080: '1080p',
    hd720: '720p',
    large: '480p',
    medium: '360p',
    small: '240p',
    tiny: '144p',
    auto: 'تلقائي',
  };
  const YT_DEFAULT_ORDER = ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];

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
    try { window.history.replaceState({}, '', nextUrl); } catch {}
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

  const peers = new Map();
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
  let pseudoFullscreen = false;
  let hideHudTimer = null;
  let toastTimer = null;
  let currentErrorSourceUrl = null;

  // Quality State
  let selectedQuality = 'auto'; // 'auto' | yt code | hls level index | direct url
  let availableDirectQualities = [];

  // Web Search State
  let webSourceFilter = 'all';
  let lastWebResults = [];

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

  function showErrorOverlay(message, sourceUrl = null) {
    el.errorMessage.textContent = message;
    currentErrorSourceUrl = sourceUrl && /^https?:\/\//i.test(sourceUrl) ? sourceUrl : null;
    el.openSourceBtn.hidden = !currentErrorSourceUrl;
    el.errorOverlay.hidden = false;
  }

  function hideErrorOverlay() {
    el.errorOverlay.hidden = true;
    currentErrorSourceUrl = null;
    el.openSourceBtn.hidden = true;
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

  function extractArchiveId(input) {
    try {
      const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
      if (!u.hostname.replace(/^www\./, '').toLowerCase().endsWith('archive.org')) return null;
      const m = u.pathname.match(/\/(?:details|embed)\/([^/?#]+)/);
      return m ? decodeURIComponent(m[1]) : null;
    } catch {
      return null;
    }
  }

  function looksLikeUrl(text) {
    const t = String(text || '').trim();
    return /^https?:\/\//i.test(t) || /^(www\.)?(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly|twitch\.tv|archive\.org)\//i.test(t);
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

    if (/\.(mp4|webm|ogg|ogv|mov|m4v)$/.test(p)) {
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

    // Generic website URL -> try embedding inside the platform
    return {
      kind: 'webpage',
      url: parsed.href,
      thumbnail: '',
      title: host,
      channel: host,
      duration: 0,
      syncSupport: 'limited',
    };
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

  async function resolveArchiveItem(identifier, fallbackTitle = '') {
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error('تعذر جلب ملف الفيديو من Archive.org');
    const data = await res.json();
    const mp4s = (data.files || [])
      .filter((f) => f && typeof f.name === 'string' && /\.mp4$/i.test(f.name))
      .map((f) => {
        const h = Number(f.height) || 0;
        const size = Number(f.size) || 0;
        const url = `https://archive.org/download/${encodeURIComponent(identifier)}/${f.name.split('/').map(encodeURIComponent).join('/')}`;
        const label = h > 0 ? `${h}p` : (f.format === '512Kb MPEG4' ? '360p' : 'MP4');
        return { label, height: h, size, url, name: f.name };
      });

    if (!mp4s.length) {
      return {
        kind: 'webpage',
        url: `https://archive.org/embed/${encodeURIComponent(identifier)}`,
        title: (data.metadata && data.metadata.title) || fallbackTitle || identifier,
        channel: 'Archive.org',
        thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
        duration: 0,
        syncSupport: 'limited',
      };
    }

    // Deduplicate by label keeping highest quality / best file size per resolution
    const byLabel = new Map();
    for (const q of mp4s) {
      const prev = byLabel.get(q.label);
      if (!prev || q.size > prev.size) byLabel.set(q.label, q);
    }
    const qualities = Array.from(byLabel.values()).sort((a, b) => (b.height - a.height) || (b.size - a.size));
    const best = qualities[0];
    const title = Array.isArray(data.metadata?.title)
      ? data.metadata.title[0]
      : (data.metadata?.title || fallbackTitle || identifier);

    return {
      kind: 'direct',
      url: best.url,
      archiveId: identifier,
      qualities: qualities.map((q) => ({ label: q.label, height: q.height, url: q.url })),
      title: String(title).slice(0, 140),
      channel: 'Archive.org',
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      duration: Number(data.files?.find((f) => f.name === best.name)?.length) || 0,
      syncSupport: 'full',
    };
  }

  // ---- Search APIs ----
  async function searchYouTube(query) {
    const q = String(query || '').trim();
    if (!q) throw new Error('اكتب كلمة بحث أو الصق رابط يوتيوب');

    for (const base of PIPED_INSTANCES) {
      try {
        const res = await fetch(`${base}/search?q=${encodeURIComponent(q)}&filter=videos`, {
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const data = await res.json();
        return (data.items || [])
          .filter((it) => it.type === 'stream' && typeof it.url === 'string')
          .map((it) => {
            const m = it.url.match(/v=([a-zA-Z0-9_-]{11})/);
            if (!m) return null;
            const videoId = m[1];
            const duration = Number(it.duration) > 0 ? Number(it.duration) : 0;
            return {
              source: 'youtube',
              sourceLabel: 'YouTube',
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
      } catch {}
    }
    throw new Error('تعذر جلب نتائج يوتيوب حالياً، جرّب لصق رابط الفيديو مباشرة.');
  }

  async function searchDailymotion(query) {
    const url = `https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&limit=10&fields=id,title,thumbnail_360_url,duration,owner.screenname,url`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!res.ok) throw new Error('تعذر البحث في Dailymotion');
    const data = await res.json();
    return (data.list || []).map((v) => ({
      source: 'dailymotion',
      sourceLabel: 'Dailymotion',
      videoId: v.id,
      title: v.title || 'فيديو Dailymotion',
      channel: v['owner.screenname'] || 'Dailymotion',
      thumbnail: v.thumbnail_360_url || `https://www.dailymotion.com/thumbnail/video/${v.id}`,
      duration: Number(v.duration) || 0,
      durationText: Number(v.duration) > 0 ? formatTime(Number(v.duration)) : '',
      url: v.url || `https://www.dailymotion.com/video/${v.id}`,
      ago: '',
      isLive: false,
    }));
  }

  async function searchArchive(query) {
    const safeQ = query.replace(/[()"]/g, ' ').trim();
    const url = `https://archive.org/advancedsearch.php?q=mediatype:movies+AND+format:MPEG4+AND+(${encodeURIComponent(safeQ)})&fl[]=identifier,title,creator,downloads&sort[]=downloads+desc&rows=8&output=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!res.ok) throw new Error('تعذر البحث في Archive.org');
    const data = await res.json();
    return ((data.response && data.response.docs) || []).map((doc) => ({
      source: 'archive',
      sourceLabel: 'Archive',
      archiveId: doc.identifier,
      title: Array.isArray(doc.title) ? doc.title[0] : (doc.title || doc.identifier),
      channel: Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || 'Archive.org'),
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
      duration: 0,
      durationText: 'MP4',
      url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      ago: '',
      isLive: false,
    }));
  }

  async function searchWebVideos(query) {
    const tasks = [
      searchDailymotion(query).catch(() => []),
      searchArchive(query).catch(() => []),
      searchYouTube(query).then((list) => list.slice(0, 8)).catch(() => []),
    ];
    const [dm, ar, yt] = await Promise.all(tasks);
    // Interleave cleanly so user sees diverse web sources right away
    const merged = [];
    const maxLen = Math.max(dm.length, ar.length, yt.length);
    for (let i = 0; i < maxLen; i++) {
      if (dm[i]) merged.push(dm[i]);
      if (ar[i]) merged.push(ar[i]);
      if (yt[i]) merged.push(yt[i]);
    }
    return merged;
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
          if (roomState.media) applyRoomState(roomState);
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
            applyRoomState(roomState);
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
    applyRoomState(roomState);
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
      closeQualityMenu();
      highlightActiveCards(null);
      return;
    }

    const nextKey = `${media.kind}:${media.videoId || media.archiveId || media.twitchChannel || media.twitchVideo || media.url}`;
    el.emptyState.hidden = true;
    el.stageTopHud.hidden = false;
    el.nowPlayingTitle.textContent = media.title || 'فيديو';
    el.sourceBadge.textContent = sourceLabel(media.kind, media);
    el.limitedSyncNote.hidden = media.syncSupport !== 'limited';
    highlightActiveCards(media.videoId || media.archiveId || null);

    const isFullSync = media.syncSupport !== 'limited';
    el.controlsBar.hidden = !isFullSync;
    el.stageShield.hidden = !isFullSync;

    if (nextKey !== activeMediaKey) {
      activeMediaKey = nextKey;
      selectedQuality = 'auto';
      availableDirectQualities = Array.isArray(media.qualities) ? media.qualities : [];
      hideErrorOverlay();
      hideUnlockOverlay();
      closeQualityMenu();
      loadMediaIntoPlayer(media, expectedTime(), state.isPlaying);
      renderQualityMenu();
    } else if (isFullSync) {
      syncDriftTo(expectedTime(), state.isPlaying, true);
    }

    updatePlayButtonUi(state.isPlaying);
    scheduleHudAutoHide();
  }

  function sourceLabel(kind, media) {
    if (media && media.archiveId) return 'Archive';
    switch (kind) {
      case 'youtube': return 'YouTube';
      case 'hls': return 'HLS مباشر';
      case 'vimeo': return 'Vimeo';
      case 'dailymotion': return 'Dailymotion';
      case 'twitch': return 'Twitch';
      case 'webpage': return 'صفحة ويب';
      default: return 'فيديو مباشر';
    }
  }

  // ---- Video Quality Selector ----
  function closeQualityMenu() {
    el.qualityMenu.hidden = true;
    el.qualityBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleQualityMenu(e) {
    if (e) e.stopPropagation();
    const opening = el.qualityMenu.hidden;
    if (opening) {
      renderQualityMenu();
      el.qualityMenu.hidden = false;
      el.qualityBtn.setAttribute('aria-expanded', 'true');
      scheduleHudAutoHide();
    } else {
      closeQualityMenu();
    }
  }

  function getQualityItems() {
    const media = roomState.media;
    if (!media) return [];

    if (media.kind === 'youtube') {
      let levels = [];
      if (ytPlayer && ytPlayerReady) {
        try {
          levels = (ytPlayer.getAvailableQualityLevels() || []).filter((l) => l && l !== 'auto');
        } catch {}
      }
      if (!levels.length) levels = ['hd1080', 'hd720', 'large', 'medium', 'small'];
      levels.sort((a, b) => YT_DEFAULT_ORDER.indexOf(a) - YT_DEFAULT_ORDER.indexOf(b));
      const actual = (ytPlayer && ytPlayerReady && typeof ytPlayer.getPlaybackQuality === 'function')
        ? ytPlayer.getPlaybackQuality()
        : '';
      const items = [
        {
          id: 'auto',
          label: actual && YT_QUALITY_SHORT[actual] && selectedQuality === 'auto'
            ? `تلقائي (${YT_QUALITY_SHORT[actual]})`
            : 'تلقائي',
          shortLabel: actual && YT_QUALITY_SHORT[actual] && selectedQuality === 'auto'
            ? YT_QUALITY_SHORT[actual]
            : 'تلقائي',
        },
        ...levels.map((code) => ({
          id: code,
          label: YT_QUALITY_LABELS[code] || code,
          shortLabel: YT_QUALITY_SHORT[code] || code,
        })),
      ];
      return items;
    }

    if (media.kind === 'hls' && hlsInstance && Array.isArray(hlsInstance.levels) && hlsInstance.levels.length > 0) {
      const seen = new Set();
      const sorted = hlsInstance.levels
        .map((lvl, index) => ({
          index,
          height: Number(lvl.height) || 0,
          bitrate: Number(lvl.bitrate) || 0,
        }))
        .sort((a, b) => (b.height - a.height) || (b.bitrate - a.bitrate));
      const items = [{ id: 'auto', label: 'تلقائي (Auto)', shortLabel: 'تلقائي' }];
      for (const lvl of sorted) {
        const key = lvl.height > 0 ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}k`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ id: `hls:${lvl.index}`, label: key, shortLabel: key });
      }
      return items;
    }

    if (media.kind === 'direct') {
      if (availableDirectQualities.length > 1) {
        return availableDirectQualities.map((q) => ({
          id: `direct:${q.url}`,
          label: q.label || (q.height ? `${q.height}p` : 'MP4'),
          shortLabel: q.height ? `${q.height}p` : (q.label || 'MP4'),
          url: q.url,
        }));
      }
      const h = el.htmlVideo.videoHeight;
      if (h > 0) {
        return [{ id: 'single', label: `${h}p (الدقة الأصلية الوحيدة)`, shortLabel: `${h}p` }];
      }
      return [{ id: 'auto', label: 'الدقة الأصلية للملف', shortLabel: 'أصلي' }];
    }

    return [];
  }

  function renderQualityMenu() {
    const items = getQualityItems();
    el.qualityOptions.innerHTML = '';

    if (!items.length) {
      el.qualityBtnLabel.textContent = 'تلقائي';
      const note = document.createElement('div');
      note.className = 'quality-empty-note';
      note.textContent = 'يمكنك تغيير الجودة من أيقونة الإعدادات داخل المشغل نفسه.';
      el.qualityOptions.appendChild(note);
      return;
    }

    let activeItem = items.find((it) => it.id === selectedQuality);
    if (!activeItem) {
      activeItem = items[0];
      if (roomState.media && roomState.media.kind === 'direct' && availableDirectQualities.length > 1) {
        activeItem = items.find((it) => it.url === roomState.media.url) || items[0];
      }
    }
    el.qualityBtnLabel.textContent = activeItem.shortLabel || 'تلقائي';

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quality-option';
      btn.setAttribute('role', 'menuitemradio');
      const isAct = item.id === activeItem.id;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-checked', String(isAct));

      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.label;
      const checkSpan = document.createElement('span');
      checkSpan.className = 'q-check';
      checkSpan.textContent = isAct ? '✓' : '';

      btn.appendChild(labelSpan);
      btn.appendChild(checkSpan);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        applyQualitySelection(item);
        closeQualityMenu();
      });
      el.qualityOptions.appendChild(btn);
    }
  }

  function applyQualitySelection(item) {
    const media = roomState.media;
    if (!media || item.id === 'single') return;

    selectedQuality = item.id;
    el.qualityBtnLabel.textContent = item.shortLabel || 'تلقائي';

    if (media.kind === 'youtube' && ytPlayer && ytPlayerReady) {
      try {
        if (item.id === 'auto') {
          if (typeof ytPlayer.setPlaybackQualityRange === 'function') {
            ytPlayer.setPlaybackQualityRange('tiny', 'highres');
          }
          ytPlayer.setPlaybackQuality('default');
          showToast('تم ضبط الجودة على تلقائي');
        } else {
          isApplyingRemote = true;
          lastRemoteApplyAt = Date.now();
          if (typeof ytPlayer.setPlaybackQualityRange === 'function') {
            ytPlayer.setPlaybackQualityRange(item.id, item.id);
          }
          ytPlayer.setPlaybackQuality(item.id);
          const cur = getCurrentPlayerTime();
          if (cur > 0) ytPlayer.seekTo(cur, true);
          setTimeout(() => { isApplyingRemote = false; }, 650);
          showToast(`تم طلب جودة العرض: ${item.shortLabel}`);
        }
      } catch {
        showToast('تعذر تغيير الجودة لهذا الفيديو حالياً');
      }
      setTimeout(renderQualityMenu, 500);
      return;
    }

    if (media.kind === 'hls' && hlsInstance) {
      if (item.id === 'auto') {
        hlsInstance.currentLevel = -1;
        showToast('تم ضبط جودة البث على تلقائي');
      } else if (item.id.startsWith('hls:')) {
        const lvl = Number(item.id.slice(4));
        if (Number.isInteger(lvl)) {
          hlsInstance.currentLevel = lvl;
          showToast(`تم تغيير جودة البث إلى ${item.shortLabel}`);
        }
      }
      renderQualityMenu();
      return;
    }

    if (media.kind === 'direct' && item.url) {
      const video = el.htmlVideo;
      const keepTime = Number(video.currentTime) || 0;
      const keepPlaying = !video.paused;
      video.src = item.url;
      video.load();
      video.addEventListener('loadedmetadata', function restore() {
        video.removeEventListener('loadedmetadata', restore);
        try { video.currentTime = keepTime; } catch {}
        if (keepPlaying) tryPlayHtmlVideo();
      });
      showToast(`تم تغيير دقة الفيديو إلى ${item.shortLabel}`);
      renderQualityMenu();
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
    } else if (media.kind === 'webpage') {
      el.embedFrame.hidden = false;
      el.embedFrame.src = media.url;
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
      setTimeout(() => { isApplyingRemote = false; renderQualityMenu(); }, 700);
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
            renderQualityMenu();
          }
        },
        onPlaybackQualityChange: () => {
          renderQualityMenu();
        },
        onStateChange: (ev) => {
          if (!roomState.media || roomState.media.kind !== 'youtube') return;
          const YTState = window.YT.PlayerState;
          if (ev.data === YTState.PLAYING) {
            hideUnlockOverlay();
            maybeReportDuration(ytPlayer.getDuration());
            renderQualityMenu();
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
          showErrorOverlay(
            'هذا الفيديو في يوتيوب لا يسمح بالتشغيل خارج موقع يوتيوب أو غير متاح حالياً.',
            roomState.media?.url || null
          );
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
      renderQualityMenu();
      video.removeEventListener('loadedmetadata', onLoaded);
    };
    video.addEventListener('loadedmetadata', onLoaded);

    if (media.kind === 'hls') {
      if (window.Hls && window.Hls.isSupported()) {
        hlsInstance = new window.Hls({ enableWorker: true });
        hlsInstance.loadSource(media.url);
        hlsInstance.attachMedia(video);
        hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
          renderQualityMenu();
          if (shouldPlay) tryPlayHtmlVideo();
        });
        hlsInstance.on(window.Hls.Events.LEVEL_SWITCHED, () => renderQualityMenu());
        hlsInstance.on(window.Hls.Events.ERROR, (_e, data) => {
          if (data && data.fatal) {
            showErrorOverlay('تعذر تشغيل رابط البث (M3U8). تأكد من صلاحية الرابط وأنه يسمح بالبث المباشر.', media.url);
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = media.url;
        if (shouldPlay) tryPlayHtmlVideo();
      } else {
        showErrorOverlay('متصفحك لا يدعم تشغيل بث M3U8 مباشرة.', media.url);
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
      showErrorOverlay(
        'تعذر تشغيل هذا الفيديو مباشرة داخل المشغل. قد يكون الموقع يمنع التشغيل الخارجي.',
        roomState.media.url
      );
    }
  });

  el.htmlVideo.addEventListener('durationchange', () => maybeReportDuration(el.htmlVideo.duration));
  el.htmlVideo.addEventListener('resize', () => renderQualityMenu());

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
      showErrorOverlay('تعذر تشغيل فيديو Vimeo. تأكد أن الفيديو عام ومسموح بتضمينه.', roomState.media?.url || null);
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
    if (kind === 'dailymotion' || kind === 'twitch' || kind === 'webpage') return;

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

  // ---- Guaranteed Fullscreen (iPhone Safari + Android + Desktop) ----
  function nativeFsElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function isFullscreen() {
    return Boolean(pseudoFullscreen || nativeFsElement());
  }

  function setPseudoFullscreen(active) {
    pseudoFullscreen = active;
    el.playerStage.classList.toggle('is-fullscreen', active);
    document.body.classList.toggle('sawa-fs-open', active);
    updateFullscreenUi();
    scheduleHudAutoHide();
  }

  const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  async function toggleFullscreen(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    closeQualityMenu();

    if (isFullscreen()) {
      if (nativeFsElement()) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          try { await exit.call(document); } catch {}
        }
      }
      setPseudoFullscreen(false);
      return;
    }

    // On iPhone/iPad Safari, non-video div fullscreen is unsupported — jump straight to CSS fullscreen
    if (isIOSDevice) {
      setPseudoFullscreen(true);
      return;
    }

    const target = el.playerStage;
    const req = target.requestFullscreen || target.webkitRequestFullscreen;
    if (req) {
      let enteredNative = false;
      try {
        const result = req.call(target);
        if (result && typeof result.then === 'function') {
          await Promise.race([
            result.then(() => { enteredNative = Boolean(nativeFsElement()); }),
            new Promise((r) => setTimeout(r, 250)),
          ]);
        } else {
          await new Promise((r) => setTimeout(r, 80));
          enteredNative = Boolean(nativeFsElement());
        }
      } catch {
        enteredNative = false;
      }
      if (enteredNative || nativeFsElement()) {
        updateFullscreenUi();
        scheduleHudAutoHide();
        return;
      }
    }
    setPseudoFullscreen(true);
  }

  function updateFullscreenUi() {
    const fs = isFullscreen();
    el.fsEnterIcon.hidden = fs;
    el.fsExitIcon.hidden = !fs;
    el.hudFsText.textContent = fs ? 'خروج من الشاشة الكاملة' : 'ملء الشاشة';
  }

  document.addEventListener('fullscreenchange', () => {
    if (!nativeFsElement() && !pseudoFullscreen) {
      document.body.classList.remove('sawa-fs-open');
    }
    updateFullscreenUi();
    scheduleHudAutoHide();
  });
  document.addEventListener('webkitfullscreenchange', () => {
    updateFullscreenUi();
    scheduleHudAutoHide();
  });

  // ---- HUD Auto Hide ----
  function scheduleHudAutoHide() {
    el.playerStage.classList.remove('controls-hidden', 'hide-cursor');
    if (hideHudTimer) clearTimeout(hideHudTimer);
    if (!roomState.media || !roomState.isPlaying || nativeControlsOpen || !el.qualityMenu.hidden) return;
    if (roomState.media.syncSupport === 'limited') return; // Keep HUD exit fullscreen accessible on embeds
    hideHudTimer = setTimeout(() => {
      if (roomState.isPlaying && !isSeekingUi && !nativeControlsOpen && el.qualityMenu.hidden) {
        el.playerStage.classList.add('controls-hidden');
        if (isFullscreen()) el.playerStage.classList.add('hide-cursor');
      }
    }, 3200);
  }

  el.playerStage.addEventListener('mousemove', scheduleHudAutoHide);
  el.playerStage.addEventListener('touchstart', scheduleHudAutoHide, { passive: true });
  el.playerStage.addEventListener('mouseleave', () => {
    if (roomState.media && roomState.isPlaying && !isFullscreen() && !nativeControlsOpen && el.qualityMenu.hidden && roomState.media.syncSupport !== 'limited') {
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
  el.hudFullscreenBtn.addEventListener('click', toggleFullscreen);
  el.qualityBtn.addEventListener('click', toggleQualityMenu);
  el.openSourceBtn.addEventListener('click', () => {
    if (currentErrorSourceUrl) window.open(currentErrorSourceUrl, '_blank', 'noopener,noreferrer');
  });

  document.addEventListener('click', (e) => {
    if (!el.qualityMenu.hidden && !el.qualityWrap.contains(e.target)) {
      closeQualityMenu();
    }
  });

  el.syncNowBtn.addEventListener('click', () => {
    userHasInteracted = true;
    syncDriftTo(expectedTime(), roomState.isPlaying, true);
    showToast('تمت إعادة المزامنة');
  });

  el.stageShield.addEventListener('click', () => {
    userHasInteracted = true;
    if (!el.qualityMenu.hidden) {
      closeQualityMenu();
      return;
    }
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
    toggleFullscreen(e);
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
    if (e.key === 'Escape' && pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    if (e.key === 'Escape' && !el.qualityMenu.hidden) {
      closeQualityMenu();
      return;
    }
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
    el.tabGoogle.classList.toggle('active', !isYt);
    el.tabGoogle.setAttribute('aria-selected', String(!isYt));
    el.panelYoutube.hidden = !isYt;
    el.panelGoogle.hidden = isYt;
  }
  el.tabYoutube.addEventListener('click', () => switchTab('youtube'));
  el.tabGoogle.addEventListener('click', () => switchTab('google'));

  // ---- Shared Card Rendering ----
  function renderSkeletonInto(gridEl, hintEl) {
    hintEl.hidden = true;
    gridEl.hidden = false;
    gridEl.className = 'yt-loading';
    gridEl.innerHTML = Array.from({ length: 4 })
      .map(() => `<div class="skeleton-card"><div class="skeleton-thumb"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`)
      .join('');
  }

  function highlightActiveCards(activeId) {
    document.querySelectorAll('.yt-card').forEach((c) => {
      c.classList.toggle('active', Boolean(activeId && (c.dataset.videoId === activeId || c.dataset.archiveId === activeId)));
    });
  }

  function renderVideoCards(items, gridEl, hintEl, showSourceTag) {
    if (!items.length) {
      gridEl.hidden = true;
      hintEl.hidden = false;
      hintEl.textContent = 'لم يتم العثور على نتائج مطابقة.';
      return;
    }

    hintEl.hidden = true;
    gridEl.hidden = false;
    gridEl.className = 'yt-grid';
    gridEl.innerHTML = '';

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yt-card';
      if (item.videoId) btn.dataset.videoId = item.videoId;
      if (item.archiveId) btn.dataset.archiveId = item.archiveId;

      if (roomState.media && ((item.videoId && roomState.media.videoId === item.videoId) || (item.archiveId && roomState.media.archiveId === item.archiveId))) {
        btn.classList.add('active');
      }

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'yt-thumb-wrap';
      if (item.thumbnail) {
        const img = document.createElement('img');
        img.src = item.thumbnail;
        img.alt = item.title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          const ph = document.createElement('div');
          ph.className = 'yt-thumb-placeholder';
          ph.textContent = item.sourceLabel || 'فيديو';
          thumbWrap.prepend(ph);
        };
        thumbWrap.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'yt-thumb-placeholder';
        ph.textContent = item.sourceLabel || 'فيديو';
        thumbWrap.appendChild(ph);
      }

      if (showSourceTag && item.source) {
        const tag = document.createElement('span');
        tag.className = `yt-source-tag ${item.source}`;
        tag.textContent = item.sourceLabel || item.source;
        thumbWrap.appendChild(tag);
      }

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
      btn.addEventListener('click', () => handleResultClick(item));
      gridEl.appendChild(btn);
    }
  }

  async function handleResultClick(item) {
    if (!requireControlOrToast()) return;

    if (item.source === 'youtube') {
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
      return;
    }

    if (item.source === 'dailymotion') {
      const loaded = loadMediaPayload({
        kind: 'dailymotion',
        videoId: item.videoId,
        url: item.url,
        title: item.title,
        channel: item.channel || 'Dailymotion',
        thumbnail: item.thumbnail,
        duration: item.duration || 0,
        syncSupport: 'limited',
      });
      if (loaded) showToast(`تم فتح فيديو Dailymotion: ${item.title}`);
      return;
    }

    if (item.source === 'archive') {
      showToast('جارٍ تجهيز الفيديو وجميع الجودات المتاحة…');
      try {
        const media = await resolveArchiveItem(item.archiveId, item.title);
        const loaded = loadMediaPayload(media);
        if (loaded) showToast(`تم تشغيل: ${media.title}`);
      } catch (err) {
        showToast((err && err.message) || 'تعذر فتح الفيديو من Archive.org');
      }
    }
  }

  // ---- Feature 1: YouTube Search ----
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
    renderSkeletonInto(el.ytGrid, el.ytHint);
    try {
      const results = await searchYouTube(q);
      renderVideoCards(results, el.ytGrid, el.ytHint, false);
    } catch (err) {
      el.ytGrid.hidden = true;
      el.ytHint.hidden = false;
      el.ytHint.textContent = (err && err.message) || 'تعذر جلب النتائج حالياً.';
    } finally {
      el.ytSearchBtn.disabled = false;
    }
  });

  // ---- Feature 2: Google / Web Video Browser ----
  el.webSearchInput.addEventListener('input', () => {
    el.webClearBtn.hidden = !el.webSearchInput.value.trim();
  });

  el.webClearBtn.addEventListener('click', () => {
    el.webSearchInput.value = '';
    el.webClearBtn.hidden = true;
    el.webGrid.hidden = true;
    el.webGrid.innerHTML = '';
    lastWebResults = [];
    el.webHint.hidden = false;
    el.webHint.textContent = 'ابحث عن أي فيديو من مواقع الويب (Dailymotion وArchive.org وYouTube) واضغط عليه ليُعرض مباشرة بالمنصة. كما يمكنك فتح بحث جوجل الكامل من زر «في جوجل ↗».';
    el.webSearchInput.focus();
  });

  el.openGoogleBtn.addEventListener('click', () => {
    const q = el.webSearchInput.value.trim();
    const url = q
      ? `https://www.google.com/search?tbm=vid&q=${encodeURIComponent(q)}`
      : 'https://www.google.com/search?tbm=vid&q=videos';
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  el.webSourceFilters.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      webSourceFilter = chip.dataset.source || 'all';
      el.webSourceFilters.querySelectorAll('.filter-chip').forEach((c) => {
        const active = c === chip;
        c.classList.toggle('active', active);
        c.setAttribute('aria-pressed', String(active));
      });
      if (lastWebResults.length) {
        const filtered = webSourceFilter === 'all'
          ? lastWebResults
          : lastWebResults.filter((r) => r.source === webSourceFilter);
        renderVideoCards(filtered, el.webGrid, el.webHint, true);
      }
    });
  });

  el.webSearchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = el.webSearchInput.value.trim();
    if (!q) {
      showToast('اكتب اسم الفيديو أو الموقع للبحث');
      return;
    }

    // If user pasted a video or website link directly from Google, open it right in the stage!
    if (looksLikeUrl(q)) {
      if (!requireControlOrToast()) return;
      el.webSearchBtn.disabled = true;
      try {
        const archId = extractArchiveId(q);
        if (archId) {
          const media = await resolveArchiveItem(archId, archId);
          loadMediaPayload(media);
          showToast('تم فتح الفيديو من Archive.org');
          return;
        }
        const parsed = parseMediaUrl(q);
        if (parsed) {
          const media = await enrichMetadata(parsed);
          loadMediaPayload(media);
          showToast('تم فتح الرابط في منصة المشاهدة');
          return;
        }
      } finally {
        el.webSearchBtn.disabled = false;
      }
    }

    el.webSearchBtn.disabled = true;
    renderSkeletonInto(el.webGrid, el.webHint);
    try {
      const results = await searchWebVideos(q);
      lastWebResults = results;
      const filtered = webSourceFilter === 'all'
        ? results
        : results.filter((r) => r.source === webSourceFilter);
      renderVideoCards(filtered, el.webGrid, el.webHint, true);
      if (!results.length) {
        el.webHint.textContent = 'ما لگينا نتائج مباشرة لهذا البحث. جرّب كلمات أبسط أو اضغط «في جوجل ↗».';
      }
    } catch {
      el.webGrid.hidden = true;
      el.webHint.hidden = false;
      el.webHint.textContent = 'تعذر البحث حالياً. جرّب الضغط على «في جوجل ↗».';
    } finally {
      el.webSearchBtn.disabled = false;
    }
  });

  // ---- Init ----
  renderPermissionsUi();
  applyLocalVolume();
  connectMqtt();
})();
