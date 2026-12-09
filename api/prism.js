// api/prism.js
// Cross-Device Media Extractor with Desktop Parity for Prism Video Downloader

const YT_VR_CLIENT = {
  clientName: 'ANDROID_VR',
  clientVersion: '1.60.19',
  osName: 'Android',
  osVersion: '14',
};

const RESOLUTION_HEIGHTS = {
  '8k': 4320,
  '4k': 2160,
  '2k': 1440,
  '1080p': 1080,
  '720p': 720,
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
    if (/(youtube\.com|youtu\.be|youtube-nocookie\.com)/.test(h)) return { id: 'youtube', name: 'YouTube', supported: 'true' };
    if (/(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/.test(h)) return { id: 'tiktok', name: 'TikTok', supported: 'true' };
    if (/(facebook\.com|fb\.watch|fb\.com|m\.facebook\.com)/.test(h)) return { id: 'facebook', name: 'Facebook', supported: 'true' };
    if (/(instagram\.com|instagr\.am)/.test(h)) return { id: 'instagram', name: 'Instagram', supported: 'true' };
    return { id: 'other', name: h.replace(/^www\./, ''), supported: 'true' };
  } catch {
    return { id: 'unknown', name: 'Unknown URL', supported: 'false' };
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

function buildAvailability(maxHeight, hasAudio) {
  const avail = {};
  for (const [k, h] of Object.entries(RESOLUTION_HEIGHTS)) {
    avail[k] = maxHeight > 0 ? maxHeight >= Math.floor(h * 0.9) : true;
  }
  avail.audio = Boolean(hasAudio);
  return avail;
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

  // Pick best muxed Video+Audio stream
  const muxed = (sd.formats || [])
    .filter((f) => f.url)
    .sort((a, b) => (b.height || 0) - (a.height || 0));
  const bestMuxed = muxed[0] || null;
  const muxedOption = bestMuxed ? {
    id: 'mux-' + (bestMuxed.qualityLabel || bestMuxed.height || 'mp4'),
    label: `MP4 · ${bestMuxed.qualityLabel || (bestMuxed.height + 'p')} (Ready Video+Audio)`,
    badge: bestMuxed.qualityLabel || 'MP4',
    ext: 'mp4',
    size: formatBytes(bestMuxed.contentLength),
    url: bestMuxed.url,
    type: 'video',
    muxed: true,
    height: Number(bestMuxed.height || 360),
  } : null;

  // Pick best audio stream (prefer M4A for wide mobile playback compatibility)
  const audioFormats = (sd.adaptiveFormats || [])
    .filter((f) => f.url && String(f.mimeType || '').startsWith('audio/'))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const bestAudio = audioFormats.find((f) => String(f.mimeType).includes('mp4')) || audioFormats[0] || null;
  const audioExt = bestAudio && String(bestAudio.mimeType).includes('mp4') ? 'm4a' : 'webm';
  const audioOption = bestAudio ? {
    id: 'audio-best',
    label: `Audio · ${Math.round((bestAudio.bitrate || 128000) / 1000)}kbps (${audioExt.toUpperCase()})`,
    badge: audioExt.toUpperCase(),
    ext: audioExt,
    size: formatBytes(bestAudio.contentLength),
    url: bestAudio.url,
    type: 'audio',
    muxed: true,
    height: 0,
  } : null;

  // Gather adaptive video streams (prefer MP4 over WebM per height)
  const videoStreams = (sd.adaptiveFormats || [])
    .filter((f) => f.url && String(f.mimeType || '').startsWith('video/') && f.height)
    .sort((a, b) => {
      const hDiff = (b.height || 0) - (a.height || 0);
      if (hDiff !== 0) return hDiff;
      const aMp4 = String(a.mimeType).includes('mp4') ? 1 : 0;
      const bMp4 = String(b.mimeType).includes('mp4') ? 1 : 0;
      if (bMp4 !== aMp4) return bMp4 - aMp4;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });

  const maxHeight = Math.max(
    0,
    ...(sd.formats || []).map((f) => Number(f.height || 0)),
    ...videoStreams.map((f) => Number(f.height || 0))
  );

  // Build exact desktop-matching resolution_map for 8k, 4k, 2k, 1080p, 720p, audio
  const resolution_map = {};
  for (const [resKey, targetH] of Object.entries(RESOLUTION_HEIGHTS)) {
    const cap = Math.floor(targetH * 1.05);
    const pick = videoStreams.find((f) => Number(f.height) <= cap) || videoStreams[videoStreams.length - 1] || bestMuxed;
    if (pick) {
      const isMp4 = String(pick.mimeType || '').includes('mp4');
      const actualH = Number(pick.height || 0);
      const isProgressive = muxed.some((m) => m.itag === pick.itag);
      resolution_map[resKey] = {
        id: resKey,
        badge: `${actualH}p`,
        label: `${actualH}p ${isMp4 ? 'MP4' : 'WEBM'}`,
        ext: isMp4 ? 'mp4' : 'webm',
        size: formatBytes(pick.contentLength),
        url: pick.url,
        height: actualH,
        muxed: isProgressive,
        companionAudioUrl: isProgressive ? '' : (audioOption ? audioOption.url : ''),
        companionAudioExt: isProgressive ? '' : audioExt,
      };
    }
  }
  if (audioOption) {
    resolution_map.audio = audioOption;
  }

  const available_resolutions = buildAvailability(maxHeight, Boolean(audioOption));

  const downloads = [];
  if (muxedOption) downloads.push(muxedOption);
  if (resolution_map['1080p'] && !downloads.some((d) => d.url === resolution_map['1080p'].url)) {
    downloads.push({ ...resolution_map['1080p'], label: `1080p Full HD Video Stream` });
  }
  if (audioOption) downloads.push(audioOption);

  return {
    ok: true,
    url: urlStr,
    platform: { id: 'youtube', name: 'YouTube', supported: 'true' },
    title: vd.title || 'YouTube Video',
    uploader: vd.author || 'YouTube Creator',
    duration: Number(vd.lengthSeconds || 0),
    duration_text: formatDuration(vd.lengthSeconds),
    thumbnail: thumb,
    max_height: maxHeight,
    available_resolutions,
    resolution_map,
    muxed_fallback: muxedOption,
    downloads,
    note: '',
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
  const hdOpt = d.hdplay ? {
    id: 'tt-hd', label: '1080p HD No Watermark (MP4)', badge: '1080p HD', ext: 'mp4', size: formatBytes(d.hd_size), url: d.hdplay, type: 'video', muxed: true, height: 1080,
  } : null;
  const sdOpt = d.play ? {
    id: 'tt-sd', label: '720p No Watermark (MP4)', badge: '720p MP4', ext: 'mp4', size: formatBytes(d.size), url: d.play, type: 'video', muxed: true, height: 720,
  } : null;
  const mp3Opt = d.music ? {
    id: 'tt-mp3', label: 'Audio Only (MP3)', badge: 'MP3', ext: 'mp3', size: '', url: d.music, type: 'audio', muxed: true, height: 0,
  } : null;

  const bestVid = hdOpt || sdOpt;
  const maxHeight = hdOpt ? 1080 : 720;
  const resolution_map = {};
  for (const resKey of ['8k', '4k', '2k', '1080p']) {
    if (bestVid) resolution_map[resKey] = { ...bestVid, id: resKey };
  }
  if (sdOpt || bestVid) resolution_map['720p'] = { ...(sdOpt || bestVid), id: '720p' };
  if (mp3Opt) resolution_map.audio = mp3Opt;

  return {
    ok: true,
    url: urlStr,
    platform: { id: 'tiktok', name: 'TikTok', supported: 'true' },
    title: d.title || 'TikTok Video',
    uploader: (d.author && (d.author.nickname || d.author.unique_id)) || 'TikTok Creator',
    duration: Number(d.duration || 0),
    duration_text: formatDuration(d.duration),
    thumbnail: d.cover || d.origin_cover || '',
    max_height: maxHeight,
    available_resolutions: buildAvailability(maxHeight, Boolean(mp3Opt)),
    resolution_map,
    muxed_fallback: sdOpt || hdOpt,
    downloads: [hdOpt, sdOpt, mp3Opt].filter(Boolean),
    note: '',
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
    throw new Error(`${platform.name} private/session links require desktop yt-dlp. Public posts work directly here.`);
  }

  const opt = {
    id: 'direct-mp4', label: 'MP4 · Direct Media Stream', badge: '720p MP4', ext: 'mp4', size: '', url: videoUrl, type: 'video', muxed: true, height: 720,
  };
  const resolution_map = { '8k': opt, '4k': opt, '2k': opt, '1080p': opt, '720p': opt };

  return {
    ok: true,
    url: urlStr,
    platform,
    title,
    uploader: platform.name,
    duration: 0,
    duration_text: '--:--',
    thumbnail: thumb,
    max_height: 720,
    available_resolutions: buildAvailability(720, false),
    resolution_map,
    muxed_fallback: opt,
    downloads: [opt],
    note: '',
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
