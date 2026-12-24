'use strict';

const http = require('http');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const yts = require('yt-search');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const HOST_GRACE_MS = 10_000;
const SYNC_TICK_MS = 4_000;
const ROOM_TTL_MS = 60 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_SEARCH_CACHE = 100;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const rooms = new Map();
const searchCache = new Map();

function sanitizeRoomId(raw) {
  const cleaned = String(raw || 'main')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return cleaned.slice(0, 40) || 'main';
}

function sanitizeClientId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length >= 6 && cleaned.length <= 64) {
    return cleaned;
  }
  return crypto.randomBytes(12).toString('hex');
}

function extractYouTubeId(input) {
  const text = String(input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(text)) {
    return text;
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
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

function extractVimeoId(parsed) {
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'vimeo.com') {
    const m = parsed.pathname.match(/\/(\d{6,12})/);
    return m ? m[1] : null;
  }
  if (host === 'player.vimeo.com') {
    const m = parsed.pathname.match(/\/video\/(\d{6,12})/);
    return m ? m[1] : null;
  }
  return null;
}

function extractDailymotionId(parsed) {
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'dai.ly') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    return /^[a-zA-Z0-9]{5,12}$/.test(id || '') ? id : null;
  }
  if (host === 'dailymotion.com') {
    const m = parsed.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]{5,12})/);
    return m ? m[1] : null;
  }
  return null;
}

function extractTwitchInfo(parsed) {
  const host = parsed.hostname.replace(/^www\.|^m\./, '').toLowerCase();
  if (host !== 'twitch.tv') return null;
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts[0] === 'videos' && /^\d+$/.test(parts[1] || '')) {
    return { video: parts[1] };
  }
  if (parts.length === 1 && /^[a-zA-Z0-9_]{3,32}$/.test(parts[0])) {
    return { channel: parts[0] };
  }
  return null;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function isSafePublicUrl(urlString) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (net.isIP(parsed.hostname)) {
    return !isPrivateIp(parsed.hostname);
  }
  try {
    const addrs = await dns.lookup(parsed.hostname, { all: true });
    if (!addrs.length) return false;
    return addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

function parseMediaSync(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && !/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  const ytId = extractYouTubeId(trimmed) || extractYouTubeId(candidate);
  if (ytId) {
    return {
      kind: 'youtube',
      videoId: ytId,
      url: `https://www.youtube.com/watch?v=${ytId}`,
      thumbnail: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      title: `فيديو يوتيوب`,
      channel: 'YouTube',
      duration: 0,
      syncSupport: 'full',
    };
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const vimeoId = extractVimeoId(parsed);
  if (vimeoId) {
    return {
      kind: 'vimeo',
      videoId: vimeoId,
      url: parsed.href,
      thumbnail: '',
      title: `فيديو Vimeo`,
      channel: 'Vimeo',
      duration: 0,
      syncSupport: 'full',
    };
  }

  const dmId = extractDailymotionId(parsed);
  if (dmId) {
    return {
      kind: 'dailymotion',
      videoId: dmId,
      url: parsed.href,
      thumbnail: `https://www.dailymotion.com/thumbnail/video/${dmId}`,
      title: `فيديو Dailymotion`,
      channel: 'Dailymotion',
      duration: 0,
      syncSupport: 'limited',
    };
  }

  const twitch = extractTwitchInfo(parsed);
  if (twitch) {
    return {
      kind: 'twitch',
      twitchChannel: twitch.channel || null,
      twitchVideo: twitch.video || null,
      url: parsed.href,
      thumbnail: '',
      title: twitch.channel ? `بث Twitch: ${twitch.channel}` : `فيديو Twitch`,
      channel: 'Twitch',
      duration: 0,
      syncSupport: 'limited',
    };
  }

  const pathname = parsed.pathname.toLowerCase();
  if (pathname.endsWith('.m3u8') || parsed.search.toLowerCase().includes('.m3u8')) {
    return {
      kind: 'hls',
      url: parsed.href,
      thumbnail: '',
      title: deriveFileTitle(parsed),
      channel: parsed.hostname.replace(/^www\./, ''),
      duration: 0,
      syncSupport: 'full',
    };
  }

  if (/\.(mp4|webm|ogg|ogv|mov|m4v)$/.test(pathname)) {
    return {
      kind: 'direct',
      url: parsed.href,
      thumbnail: '',
      title: deriveFileTitle(parsed),
      channel: parsed.hostname.replace(/^www\./, ''),
      duration: 0,
      syncSupport: 'full',
    };
  }

  return {
    kind: 'unknown',
    url: parsed.href,
    thumbnail: '',
    title: deriveFileTitle(parsed),
    channel: parsed.hostname.replace(/^www\./, ''),
    duration: 0,
    syncSupport: 'full',
  };
}

function deriveFileTitle(parsed) {
  const segments = parsed.pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  if (!last) return parsed.hostname.replace(/^www\./, '');
  try {
    return decodeURIComponent(last).slice(0, 90);
  } catch {
    return last.slice(0, 90);
  }
}

function sanitizeMediaObject(input) {
  if (!input || typeof input !== 'object') return null;
  const url = String(input.url || '').trim().slice(0, 2048);
  const base = parseMediaSync(url);
  if (!base && input.kind === 'youtube' && /^[a-zA-Z0-9_-]{11}$/.test(String(input.videoId || ''))) {
    return {
      kind: 'youtube',
      videoId: String(input.videoId),
      url: `https://www.youtube.com/watch?v=${input.videoId}`,
      thumbnail: `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
      title: String(input.title || 'فيديو يوتيوب').slice(0, 140),
      channel: String(input.channel || 'YouTube').slice(0, 80),
      duration: Number.isFinite(Number(input.duration)) ? Math.max(0, Number(input.duration)) : 0,
      syncSupport: 'full',
    };
  }
  if (!base) return null;

  const allowedKinds = new Set(['youtube', 'direct', 'hls', 'vimeo', 'dailymotion', 'twitch']);
  let kind = base.kind;
  if (kind === 'unknown') {
    kind = input.kind === 'hls' ? 'hls' : 'direct';
  }
  if (!allowedKinds.has(kind)) return null;

  const safeTitle = String(input.title || base.title || 'فيديو').trim().slice(0, 140);
  const safeChannel = String(input.channel || base.channel || '').trim().slice(0, 80);
  const safeThumb = /^https:\/\//i.test(String(input.thumbnail || ''))
    ? String(input.thumbnail).slice(0, 500)
    : base.thumbnail;

  return {
    ...base,
    kind,
    title: safeTitle || base.title,
    channel: safeChannel || base.channel,
    thumbnail: safeThumb,
    duration: Number.isFinite(Number(input.duration)) ? Math.max(0, Number(input.duration)) : 0,
  };
}

function getCache(key) {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > SEARCH_CACHE_TTL_MS) {
    searchCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key, data) {
  if (searchCache.size >= MAX_SEARCH_CACHE) {
    const oldestKey = searchCache.keys().next().value;
    searchCache.delete(oldestKey);
  }
  searchCache.set(key, { at: Date.now(), data });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

async function searchYouTube(rawQuery) {
  const q = String(rawQuery || '').trim().slice(0, 160);
  if (!q) {
    return { ok: false, status: 400, error: 'اكتب كلمة بحث أو الصق رابط يوتيوب' };
  }

  const cacheKey = q.toLowerCase();
  const cached = getCache(cacheKey);
  if (cached) {
    return { ok: true, results: cached, cached: true };
  }

  try {
    const ytId = extractYouTubeId(q);
    if (ytId) {
      const video = await yts({ videoId: ytId });
      const item = {
        videoId: video.videoId,
        title: video.title,
        channel: video.author?.name || 'YouTube',
        thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
        duration: video.seconds || 0,
        durationText: video.timestamp || (video.seconds === 0 ? 'مباشر' : ''),
        url: video.url || `https://www.youtube.com/watch?v=${video.videoId}`,
        isLive: Boolean(video.live),
      };
      setCache(cacheKey, [item]);
      return { ok: true, results: [item] };
    }

    const data = await yts(q);
    const videos = (data.videos || []).slice(0, 16).map((v) => ({
      videoId: v.videoId,
      title: v.title,
      channel: v.author?.name || 'YouTube',
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      duration: v.seconds || 0,
      durationText: v.timestamp || (v.seconds === 0 ? 'مباشر' : ''),
      url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
      views: v.views || 0,
      ago: v.ago || '',
      isLive: v.timestamp === '0:00' || Boolean(v.live),
    }));

    setCache(cacheKey, videos);
    return { ok: true, results: videos };
  } catch (err) {
    console.error('YouTube search error:', err.message);
    return {
      ok: false,
      status: 502,
      error: 'تعذر جلب نتائج البحث من يوتيوب حالياً، جرّب لصق رابط الفيديو مباشرة.',
    };
  }
}

async function resolveMediaUrl(rawInput) {
  const rawUrl = String(rawInput || '').trim().slice(0, 2048);
  const parsed = parseMediaSync(rawUrl);
  if (!parsed) {
    return { ok: false, status: 400, error: 'الرابط غير صالح. تأكد من كتابة رابط كامل يبدأ بـ https://' };
  }

  if (parsed.kind === 'youtube') {
    try {
      const video = await yts({ videoId: parsed.videoId });
      parsed.title = video.title || parsed.title;
      parsed.channel = video.author?.name || 'YouTube';
      parsed.thumbnail = video.thumbnail || parsed.thumbnail;
      parsed.duration = video.seconds || 0;
    } catch {
      // Fallback to basic YouTube metadata
    }
    return { ok: true, media: parsed };
  }

  if (parsed.kind === 'vimeo') {
    try {
      const oembed = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(parsed.url)}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (oembed.ok) {
        const meta = await oembed.json();
        parsed.title = meta.title || parsed.title;
        parsed.channel = meta.author_name || 'Vimeo';
        parsed.thumbnail = meta.thumbnail_url || '';
        parsed.duration = Number(meta.duration) || 0;
      }
    } catch {
      // Ignore metadata error
    }
    return { ok: true, media: parsed };
  }

  if (parsed.kind === 'unknown') {
    const safe = await isSafePublicUrl(parsed.url);
    if (safe) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const headRes = await fetch(parsed.url, {
          method: 'HEAD',
          redirect: 'follow',
          signal: controller.signal,
        });
        clearTimeout(timeout);
        const ct = String(headRes.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('mpegurl')) {
          parsed.kind = 'hls';
        } else if (ct.startsWith('video/')) {
          parsed.kind = 'direct';
        } else {
          parsed.kind = 'direct';
          parsed.warning = 'هذا الرابط لا يظهر كملف فيديو مباشر، سيتم محاولة تشغيله وقد لا يعمل إذا كان الموقع يمنع التضمين.';
        }
      } catch {
        parsed.kind = 'direct';
        parsed.warning = 'سيتم محاولة تشغيل الرابط مباشرة. إذا لم يعمل، استخدم رابط MP4 أو M3U8 أو يوتيوب.';
      }
    } else {
      parsed.kind = 'direct';
    }
  }

  return { ok: true, media: parsed };
}

app.get('/api/youtube/search', async (req, res) => {
  const result = await searchYouTube(req.query.q);
  if (!result.ok) {
    return res.status(result.status || 500).json({ error: result.error });
  }
  return res.json({ results: result.results, cached: Boolean(result.cached) });
});

app.get('/api/resolve', async (req, res) => {
  const result = await resolveMediaUrl(req.query.url);
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  return res.json({ media: result.media });
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      hostClientId: null,
      hostDisconnectTimer: null,
      allowAllControl: false,
      media: null,
      isPlaying: false,
      currentTime: 0,
      updatedAt: Date.now(),
      version: 0,
      clients: new Map(), // ws -> { clientId, joinedAt }
      joinOrder: [],      // unique active clientIds in arrival order
      lastActiveAt: Date.now(),
    };
    rooms.set(roomId, room);
  }
  room.lastActiveAt = Date.now();
  return room;
}

function getEffectiveTime(room, now = Date.now()) {
  if (!room.media) return 0;
  let t = room.currentTime;
  if (room.isPlaying) {
    t += Math.max(0, (now - room.updatedAt) / 1000);
  }
  if (room.media.duration > 0 && t > room.media.duration) {
    t = room.media.duration;
  }
  return Math.max(0, t);
}

function countUniqueClients(room) {
  const unique = new Set();
  for (const info of room.clients.values()) {
    unique.add(info.clientId);
  }
  return unique.size;
}

function snapshotRoom(room, now = Date.now()) {
  return {
    roomId: room.id,
    hostClientId: room.hostClientId,
    allowAllControl: room.allowAllControl,
    viewerCount: countUniqueClients(room),
    media: room.media,
    isPlaying: room.isPlaying,
    currentTime: room.currentTime,
    effectiveTime: getEffectiveTime(room, now),
    updatedAt: room.updatedAt,
    version: room.version,
  };
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room, payload) {
  const serialized = JSON.stringify(payload);
  for (const ws of room.clients.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function hasActiveSocket(room, clientId) {
  for (const info of room.clients.values()) {
    if (info.clientId === clientId) return true;
  }
  return false;
}

function broadcastState(room) {
  const now = Date.now();
  broadcast(room, {
    type: 'state',
    serverTime: now,
    state: snapshotRoom(room, now),
  });
}

function canControl(room, clientId) {
  if (!clientId) return false;
  return room.allowAllControl || room.hostClientId === clientId;
}

function assignNextHostIfNeeded(room) {
  room.joinOrder = room.joinOrder.filter((id) => hasActiveSocket(room, id));
  if (room.joinOrder.length === 0) {
    room.hostClientId = null;
    room.allowAllControl = false;
    return false;
  }
  if (!room.hostClientId || !hasActiveSocket(room, room.hostClientId)) {
    room.hostClientId = room.joinOrder[0];
    return true;
  }
  return false;
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  let joinedRoom = null;
  let currentClientId = null;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      safeSend(ws, {
        type: 'pong',
        clientTime: Number(msg.clientTime) || 0,
        serverTime: Date.now(),
      });
      return;
    }

    if (msg.type === 'youtube_search') {
      const requestId = String(msg.requestId || '').slice(0, 48);
      searchYouTube(msg.q).then((result) => {
        safeSend(ws, {
          type: 'youtube_search_result',
          requestId,
          ok: result.ok,
          results: result.results || [],
          error: result.error || null,
        });
      });
      return;
    }

    if (msg.type === 'resolve_url') {
      const requestId = String(msg.requestId || '').slice(0, 48);
      resolveMediaUrl(msg.url).then((result) => {
        safeSend(ws, {
          type: 'resolve_url_result',
          requestId,
          ok: result.ok,
          media: result.media || null,
          error: result.error || null,
        });
      });
      return;
    }

    if (msg.type === 'join') {
      if (joinedRoom) {
        joinedRoom.clients.delete(ws);
      }

      const roomId = sanitizeRoomId(msg.roomId);
      const clientId = sanitizeClientId(msg.clientId);
      const room = getOrCreateRoom(roomId);
      joinedRoom = room;
      currentClientId = clientId;

      room.clients.set(ws, { clientId, joinedAt: Date.now() });
      if (!room.joinOrder.includes(clientId)) {
        room.joinOrder.push(clientId);
      }

      // If previous host reconnects inside grace period, cancel transfer timer
      if (room.hostClientId === clientId && room.hostDisconnectTimer) {
        clearTimeout(room.hostDisconnectTimer);
        room.hostDisconnectTimer = null;
      }

      // First person to enter becomes the host
      if (!room.hostClientId) {
        room.hostClientId = clientId;
      }

      const now = Date.now();
      safeSend(ws, {
        type: 'welcome',
        clientId,
        roomId,
        serverTime: now,
        state: snapshotRoom(room, now),
      });
      broadcastState(room);
      return;
    }

    if (!joinedRoom || !currentClientId) {
      safeSend(ws, { type: 'error', code: 'NOT_JOINED', message: 'لم يتم الاتصال بالغرفة بعد.' });
      return;
    }

    const room = joinedRoom;
    room.lastActiveAt = Date.now();

    if (msg.type === 'request_sync') {
      const now = Date.now();
      safeSend(ws, {
        type: 'state',
        serverTime: now,
        state: snapshotRoom(room, now),
      });
      return;
    }

    if (msg.type === 'set_control_mode') {
      if (currentClientId !== room.hostClientId) {
        safeSend(ws, {
          type: 'error',
          code: 'HOST_ONLY',
          message: 'فقط المضيف الأول يمكنه تغيير صلاحية التحكم.',
        });
        return;
      }
      room.allowAllControl = Boolean(msg.allowAllControl);
      room.version += 1;
      broadcastState(room);
      return;
    }

    if (msg.type === 'duration_update') {
      const dur = Number(msg.duration);
      if (room.media && Number.isFinite(dur) && dur > 0 && Math.abs((room.media.duration || 0) - dur) > 1) {
        room.media.duration = dur;
        broadcastState(room);
      }
      return;
    }

    if (['load_media', 'play', 'pause', 'seek'].includes(msg.type)) {
      if (!canControl(room, currentClientId)) {
        safeSend(ws, {
          type: 'error',
          code: 'NO_CONTROL',
          message: 'التحكم حالياً بيد المضيف فقط.',
        });
        return;
      }

      const now = Date.now();

      if (msg.type === 'load_media') {
        const sanitized = sanitizeMediaObject(msg.media);
        if (!sanitized) {
          safeSend(ws, { type: 'error', code: 'INVALID_MEDIA', message: 'الرابط غير مدعوم أو غير صالح.' });
          return;
        }
        room.media = sanitized;
        room.currentTime = 0;
        room.isPlaying = true;
        room.updatedAt = now;
        room.version += 1;
        broadcastState(room);
        return;
      }

      if (!room.media) return;

      const requestedTime = Number.isFinite(Number(msg.currentTime))
        ? Math.max(0, Number(msg.currentTime))
        : getEffectiveTime(room, now);

      if (msg.type === 'play') {
        room.currentTime = requestedTime;
        room.isPlaying = true;
        room.updatedAt = now;
        room.version += 1;
        broadcastState(room);
        return;
      }

      if (msg.type === 'pause') {
        room.currentTime = requestedTime;
        room.isPlaying = false;
        room.updatedAt = now;
        room.version += 1;
        broadcastState(room);
        return;
      }

      if (msg.type === 'seek') {
        room.currentTime = requestedTime;
        if (typeof msg.isPlaying === 'boolean') {
          room.isPlaying = msg.isPlaying;
        }
        room.updatedAt = now;
        room.version += 1;
        broadcastState(room);
        return;
      }
    }
  });

  ws.on('close', () => {
    if (!joinedRoom) return;
    const room = joinedRoom;
    const leavingClientId = currentClientId;
    room.clients.delete(ws);
    room.lastActiveAt = Date.now();

    if (leavingClientId && !hasActiveSocket(room, leavingClientId)) {
      room.joinOrder = room.joinOrder.filter((id) => id !== leavingClientId);

      if (room.hostClientId === leavingClientId) {
        if (room.hostDisconnectTimer) clearTimeout(room.hostDisconnectTimer);
        if (room.joinOrder.length === 0) {
          // Empty room: reset host immediately so next visitor becomes host cleanly
          room.hostClientId = null;
          room.allowAllControl = false;
          room.hostDisconnectTimer = null;
        } else {
          // Give host a brief grace period in case they just refreshed the page
          room.hostDisconnectTimer = setTimeout(() => {
            room.hostDisconnectTimer = null;
            if (!hasActiveSocket(room, leavingClientId)) {
              assignNextHostIfNeeded(room);
              broadcastState(room);
            }
          }, HOST_GRACE_MS);
        }
      }
    }

    broadcastState(room);
  });
});

// Heartbeat to keep connections healthy and clean stale sockets
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25_000);

// Periodic light sync tick for active rooms
const syncInterval = setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    if (room.clients.size === 0) {
      if (now - room.lastActiveAt > ROOM_TTL_MS) {
        if (room.hostDisconnectTimer) clearTimeout(room.hostDisconnectTimer);
        rooms.delete(roomId);
      }
      continue;
    }
    if (room.media && room.isPlaying) {
      broadcast(room, {
        type: 'sync_tick',
        serverTime: now,
        effectiveTime: getEffectiveTime(room, now),
        isPlaying: room.isPlaying,
        version: room.version,
      });
    }
  }
}, SYNC_TICK_MS);

server.on('close', () => {
  clearInterval(heartbeatInterval);
  clearInterval(syncInterval);
});

server.listen(PORT, HOST, () => {
  console.log(`Sawa Watch Party running at http://localhost:${PORT}`);
});
