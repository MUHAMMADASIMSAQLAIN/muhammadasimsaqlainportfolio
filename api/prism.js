// api/prism.js
// Cross-Device Media Extractor for Prism Video Downloader Web & Android App

const YT_VR_CLIENT = {
  clientName: 'ANDROID_VR',
  clientVersion: '1.60.19',
  osName: 'Android',
  osVersion: '14',
};

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(data));
}

function normalizeUrl(raw) {
  let u = String(raw || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}

function detectPlatform(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (/(youtube\.com|youtu\.be|youtube-nocookie\.com)/.test(h)) return { id: 'youtube', name: 'YouTube' };
    if (/(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/.test(h)) return { id: 'tiktok', name: 'TikTok' };
    if (/(facebook\.com|fb\.watch|fb\.com)/.test(h)) return { id: 'facebook', name: 'Facebook' };
    if (/(instagram\.com|instagr\.am)/.test(h)) return { id: 'instagram', name: 'Instagram' };
    return { id: 'other', name: h.replace(/^www\./, '') };
  } catch {
    return { id: 'unknown', name: 'Unknown URL' };
  }
}

function extractYouTubeId(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace(/^\//, '').split('/')[0] || '';
    }
    const v = u.searchParams.get('v');
    if (v) return v;
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/);
    return m ? m[2] : '';
  } catch {
    return '';
  }
}

function formatDuration(sec) {
  const s = Number(sec || 0);
  if (!Number.isFinite(s) || s <= 0) return '--:--';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = Math.floor(s % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatBytes(n) {
  const v = Number(n || 0);
  if (!Number.isFinite(v) || v <= 0) return '';
  if (v >= 1024 * 1024 * 1024) return (v / (1024 ** 3)).toFixed(2) + ' GB';
  if (v >= 1024 * 1024) return (v / (1024 ** 2)).toFixed(1) + ' MB';
  return Math.round(v / 1024) + ' KB';
}

async function inspectYouTube(urlStr) {
  const videoId = extractYouTubeId(urlStr);
  if (!videoId) throw new Error('Invalid YouTube video URL.');

  const playerRes = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 14)',
    },
    body: JSON.stringify({ videoId, context: { client: YT_VR_CLIENT } }),
  });

  if (!playerRes.ok) throw new Error('YouTube API returned HTTP ' + playerRes.status);
  const data = await playerRes.json();
  const status = data.playabilityStatus?.status;
  if (status && status !== 'OK') {
    throw new Error(data.playabilityStatus?.reason || 'Video is unavailable in cloud mode.');
  }

  const vd = data.videoDetails || {};
  const sd = data.streamingData || {};
  const thumbs = vd.thumbnail?.thumbnails || [];
  const thumb = (thumbs[thumbs.length - 1] && thumbs[thumbs.length - 1].url) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const options = [];
  const seen = new Set();

  // Muxed progressive MP4 streams (ready to download with audio on mobile)
  for (const f of sd.formats || []) {
    if (!f.url) continue;
    const q = f.qualityLabel || (f.height ? `${f.height}p` : 'MP4');
    const key = `mux-${q}`;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      id: key,
      label: `MP4 · ${q} (Video + Audio)`,
      badge: q,
      ext: 'mp4',
      size: formatBytes(f.contentLength),
      url: f.url,
      type: 'video',
    });
  }

  // Best Audio stream (M4A / WebM)
  const audioFormats = (sd.adaptiveFormats || [])
    .filter((f) => f.url && String(f.mimeType || '').startsWith('audio/'))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

  const m4aAudio = audioFormats.find((f) => String(f.mimeType).includes('mp4')) || audioFormats[0];
  if (m4aAudio) {
    const ext = String(m4aAudio.mimeType).includes('mp4') ? 'm4a' : 'webm';
    options.push({
      id: 'audio-best',
      label: `Audio · ${Math.round((m4aAudio.bitrate || 128000) / 1000)}kbps (${ext.toUpperCase()})`,
      badge: 'AUDIO',
      ext,
      size: formatBytes(m4aAudio.contentLength),
      url: m4aAudio.url,
      type: 'audio',
    });
  }

  // Track max adaptive height so user knows if desktop/Termux FFmpeg offers 1080p/4K/8K
  const maxAdaptiveHeight = Math.max(0, ...(sd.adaptiveFormats || []).map((f) => Number(f.height || 0)));

  return {
    ok: true,
    platform: { id: 'youtube', name: 'YouTube' },
    title: vd.title || 'YouTube Video',
    uploader: vd.author || 'YouTube Creator',
    duration_text: formatDuration(vd.lengthSeconds),
    thumbnail: thumb,
    max_height: maxAdaptiveHeight,
    note: maxAdaptiveHeight >= 1080
      ? `Mobile direct mode includes ready-to-play MP4 & Audio. Full ${maxAdaptiveHeight >= 2160 ? '4K/8K' : '1080p+'} FFmpeg merging is supported in Windows / Wi-Fi Studio.`
      : '',
    downloads: options,
  };
}

async function inspectTikTok(urlStr) {
  const r = await fetch('https://www.tikwm.com/api/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ url: urlStr, hd: '1' }),
  });
  const j = await r.json();
  if (!j || j.code !== 0 || !j.data) {
    throw new Error((j && j.msg) || 'Could not extract TikTok video.');
  }
  const d = j.data;
  const options = [];
  if (d.hdplay) {
    options.push({ id: 'tt-hd', label: 'MP4 · HD No Watermark', badge: 'HD MP4', ext: 'mp4', size: formatBytes(d.hd_size), url: d.hdplay, type: 'video' });
  }
  if (d.play) {
    options.push({ id: 'tt-sd', label: 'MP4 · Standard No Watermark', badge: 'MP4', ext: 'mp4', size: formatBytes(d.size), url: d.play, type: 'video' });
  }
  if (d.music) {
    options.push({ id: 'tt-mp3', label: 'Audio · Original Sound MP3', badge: 'MP3', ext: 'mp3', size: '', url: d.music, type: 'audio' });
  }

  return {
    ok: true,
    platform: { id: 'tiktok', name: 'TikTok' },
    title: d.title || 'TikTok Video',
    uploader: (d.author && (d.author.nickname || d.author.unique_id)) || 'TikTok Creator',
    duration_text: formatDuration(d.duration),
    thumbnail: d.cover || d.origin_cover || '',
    max_height: 1080,
    note: '',
    downloads: options,
  };
}

async function inspectGenericMeta(urlStr, platform) {
  const r = await fetch(urlStr, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${platform.name}`);
  const html = await r.text();
  const pickMeta = (prop) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
    return m ? m[1].replace(/&amp;/g, '&') : '';
  };

  const videoUrl = pickMeta('og:video:secure_url') || pickMeta('og:video') || pickMeta('twitter:player:stream');
  const title = pickMeta('og:title') || pickMeta('twitter:title') || `${platform.name} Video`;
  const thumb = pickMeta('og:image') || pickMeta('twitter:image') || '';

  if (!videoUrl) {
    throw new Error(`${platform.name} requires local yt-dlp session/cookies for this post. Open Downloaders (/downloader) for Windows/Termux full support.`);
  }

  return {
    ok: true,
    platform,
    title,
    uploader: platform.name,
    duration_text: '--:--',
    thumbnail: thumb,
    max_height: 720,
    note: '',
    downloads: [
      { id: 'direct-mp4', label: 'MP4 · Direct Media Stream', badge: 'MP4', ext: 'mp4', size: '', url: videoUrl, type: 'video' },
    ],
  };
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true });

  try {
    let rawUrl = '';
    if (req.method === 'GET') {
      const parsed = new URL(req.url, 'https://localhost');
      rawUrl = parsed.searchParams.get('url') || '';
    } else if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      rawUrl = body.url || '';
    } else {
      return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    }

    const cleanUrl = normalizeUrl(rawUrl);
    if (!cleanUrl) return sendJson(res, 400, { ok: false, error: 'Please paste a video link.' });

    const platform = detectPlatform(cleanUrl);
    if (platform.id === 'youtube') {
      return sendJson(res, 200, await inspectYouTube(cleanUrl));
    }
    if (platform.id === 'tiktok') {
      return sendJson(res, 200, await inspectTikTok(cleanUrl));
    }
    return sendJson(res, 200, await inspectGenericMeta(cleanUrl, platform));
  } catch (err) {
    return sendJson(res, 200, { ok: false, error: err.message || 'Could not extract this link.' });
  }
};
