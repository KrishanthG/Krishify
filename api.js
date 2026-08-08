// ============================================================
// Krishify PWA – API Client v2.1
// Built by Krishanth G
// ============================================================

const API = (() => {
  let BASE_URL = localStorage.getItem('krishify_api_url') || '';

  // ──────────────── Thumbnail Helper ────────────────
  // YouTube always serves thumbnails at this URL. Works for every public video.
  function thumbUrl(videoId, rawThumb) {
    if (rawThumb && rawThumb.startsWith('http')) return rawThumb;
    if (videoId && !videoId.startsWith('mock_') && !videoId.startsWith('pod_')) {
      return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }
    return '';
  }

  // Normalize any track/result to always have a real thumbnail
  function normalise(track) {
    return { ...track, thumbnail: thumbUrl(track.id, track.thumbnail) };
  }

  // ──────────────── Mock Data (Tamil Focus) ────────────────
  const MOCK_TRENDING = [
    { id: 'a_60QJ1L0_8', title: 'Katchi Sera',             artist: 'Sai Abhyankkar',    duration: '3:10', type: 'music', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg' },
    { id: 'HqU1q8q8z34', title: 'Asa Kooda',               artist: 'Sai Abhyankkar',    duration: '3:42', type: 'music', thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg' },
    { id: 'karuppu_side_b_1', title: 'Karuppu (Side B) - Main Theme', artist: 'Sai Abhyankkar', duration: '3:15', type: 'music', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg' },
    { id: 'karuppu_side_b_2', title: 'Karuppu (Side B) - Vettai Energy', artist: 'Sai Abhyankkar', duration: '2:50', type: 'music', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg' },
    { id: '1AjsMAU0uq8', title: 'Hukum - Thalaivar Alapparai', artist: 'Anirudh Ravichander', duration: '3:27', type: 'music' },
    { id: 'O_3r-2P7Yk0', title: 'Thendral Vanthu Theendum', artist: 'Ilaiyaraaja',        duration: '4:52', type: 'music' },
    { id: 'm1M1wG_D970', title: 'Munbe Vaa',                artist: 'A.R. Rahman',       duration: '5:59', type: 'music' },
    { id: 'p0hUoJ1xTqA', title: 'Badass (Leo)',             artist: 'Anirudh Ravichander', duration: '3:45', type: 'music' },
    { id: 'YgzYQTcAytE', title: 'Anirudh Dance Hits',       artist: 'Anirudh Ravichander', duration: '5:00', type: 'music' },
    { id: 'W23Y0Y7b5cs', title: 'Best of Anirudh Hits',     artist: 'Anirudh Ravichander', duration: '4:30', type: 'music' },
  ].map(normalise);

  const MOCK_PODCASTS = [
    { id: 'wkOVA9Dg3yQ', title: 'Tamil Tech Talk',        artist: 'Tech in Tamil',     duration: '24:00', type: 'podcast', category: 'Tech'     },
    { id: 'sA_GtTbGb5k', title: 'History of Cholas',      artist: 'Tamil History',     duration: '45:00', type: 'podcast', category: 'History'  },
    { id: 'aT7Bsz2sxpQ', title: 'RJ Balaji Podcast',      artist: 'RJ Balaji',         duration: '60:00', type: 'podcast', category: 'Comedy'   },
    { id: 'ycPr5-27vSI', title: 'Mental Health Tamil',    artist: 'Health Tamil',      duration: '120:00', type: 'podcast', category: 'Health'  },
  ].map(normalise);

  const MOCK_QUICK = [
    { id: 'q1', title: 'Chill Vibes', emoji: '🌙' },
    { id: 'q2', title: 'Top Hits',    emoji: '🔥' },
    { id: 'q3', title: 'Workout',     emoji: '💪' },
    { id: 'q4', title: 'Focus',       emoji: '🎯' },
    { id: 'q5', title: 'Podcasts',    emoji: '🎙️' },
    { id: 'q6', title: 'Tamil Hits',  emoji: '🎵' },
  ];

  const CATEGORIES = [
    { id: 'pop',       name: 'Pop',       color: '#1a3a5c', emoji: '🎤' },
    { id: 'hiphop',    name: 'Hip-Hop',   color: '#2d1a4d', emoji: '🎧' },
    { id: 'rock',      name: 'Rock',      color: '#4d1a1a', emoji: '🎸' },
    { id: 'electronic',name: 'Electronic',color: '#0d3d3d', emoji: '⚡' },
    { id: 'indie',     name: 'Indie',     color: '#3d2a0d', emoji: '🌿' },
    { id: 'classical', name: 'Classical', color: '#1a1a3d', emoji: '🎻' },
    { id: 'podcasts',  name: 'Podcasts',  color: '#3d1a2a', emoji: '🎙️' },
    { id: 'tamil',     name: 'Tamil',     color: '#1a3d1a', emoji: '🎶' },
  ];

  const VIBES = [
    { id: 'emotional', name: 'Emotional Tamil', emoji: '😭', desc: 'Melancholic melodies & sad hits', color: 'linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)' },
    { id: 'mass',      name: 'Mass Tamil',      emoji: '🔥', desc: 'High energy, punchy tracks & BGMs', color: 'linear-gradient(135deg, #ff416c 0%, #ff4b2b 100%)' },
    { id: 'romantic',  name: 'Melody Hits',     emoji: '❤️', desc: 'Soulful romantic love songs', color: 'linear-gradient(135deg, #ea4c89 0%, #ff5e62 100%)' },
    { id: 'chill',     name: 'Chill / Lo-Fi',   emoji: '☕', desc: 'Soft beats & relaxing background vibes', color: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)' },
    { id: 'party',     name: 'Kuthu / Party',   emoji: '🕺', desc: 'Fast-paced folk beat dance hits', color: 'linear-gradient(135deg, #f857a6 0%, #ff5858 100%)' },
  ];

  // ──────────────── Helpers ────────────────
  function setBaseUrl(url) {
    BASE_URL = url.trim().replace(/\/$/, '');
    localStorage.setItem('krishify_api_url', BASE_URL);
    return BASE_URL;
  }

  function getBaseUrl() { return BASE_URL; }

  async function fetchWithTimeout(url, options = {}, timeout = 10000) {
    const ctrl  = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { ...options, signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  // Normalize a list of raw API results: guarantee thumbnails
  function normaliseList(list = []) {
    return list.map(t => normalise(t));
  }

  // ──────────────── API Methods ────────────────

  async function search(query, type = 'all') {
    const cacheKey = `search_${query}_${type}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    if (!BASE_URL) return { results: [], isMock: true, error: 'no_api' };
    try {
      const params = new URLSearchParams({ q: query, type });
      const data   = await fetchWithTimeout(`${BASE_URL}/api/search?${params}`);
      const res = { results: normaliseList(data.results || data), isMock: false };
      setCached(cacheKey, res);
      return res;
    } catch (err) {
      console.warn('[API] Search failed:', err.message);
      const q   = query.toLowerCase();
      const all = [...MOCK_TRENDING, ...MOCK_PODCASTS];
      return {
        results:  all.filter(t => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)),
        isMock:   true,
        error:    err.message,
      };
    }
  }

  async function getStreamUrl(id, quality = 'high') {
    if (!BASE_URL) throw new Error('API URL not set — go to Settings.');
    const cacheKey = `stream_${id}_${quality}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    const params = new URLSearchParams({ id, quality });
    const data   = await fetchWithTimeout(`${BASE_URL}/api/stream?${params}`, {}, 15000);
    const url = data.url || data.stream_url;
    if (url) setCached(cacheKey, url);
    return url;
  }

  async function getTrending(limit = 20) {
    const cacheKey = `trending_${limit}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    if (!BASE_URL) return { tracks: MOCK_TRENDING, isMock: true };
    try {
      const data = await fetchWithTimeout(`${BASE_URL}/api/trending?limit=${limit}`);
      const res = { tracks: normaliseList(data.tracks || data), isMock: false };
      setCached(cacheKey, res);
      return res;
    } catch (err) {
      return { tracks: MOCK_TRENDING, isMock: true, error: err.message };
    }
  }

  async function getPodcasts(limit = 10) {
    if (!BASE_URL) return { podcasts: MOCK_PODCASTS, isMock: true };
    try {
      const data = await fetchWithTimeout(`${BASE_URL}/api/podcasts?limit=${limit}`);
      return { podcasts: normaliseList(data.podcasts || data), isMock: false };
    } catch (err) {
      return { podcasts: MOCK_PODCASTS, isMock: true, error: err.message };
    }
  }

  async function getVibes(category = 'mix', limit = 20, customQuery = '') {
    if (!BASE_URL) return { tracks: MOCK_TRENDING, isMock: true };
    try {
      const params = new URLSearchParams({ category, limit });
      if (customQuery) params.set('q', customQuery);
      const data = await fetchWithTimeout(`${BASE_URL}/api/vibes?${params}`);
      return { tracks: normaliseList(data.tracks || data), isMock: false };
    } catch (err) {
      return { tracks: MOCK_TRENDING, isMock: true, error: err.message };
    }
  }

  async function getRelated(id, limit = 5) {
    if (!BASE_URL) {
      const all = [...MOCK_TRENDING];
      const idx = all.findIndex(t => t.id === id);
      return { tracks: all.slice(idx + 1, idx + 1 + limit), isMock: true };
    }
    try {
      const data = await fetchWithTimeout(`${BASE_URL}/api/related?id=${id}&limit=${limit}`);
      return { tracks: normaliseList(data.tracks || data), isMock: false };
    } catch (err) {
      return { tracks: MOCK_TRENDING.slice(0, limit), isMock: true };
    }
  }

  async function getArtistTracks(artistName, channelUrl = null, limit = 30) {
    if (!BASE_URL) {
      // Demo: filter mock data by artist name
      const lower = artistName.toLowerCase();
      const filtered = MOCK_TRENDING.filter(t => t.artist.toLowerCase().includes(lower));
      return { tracks: filtered.length ? filtered : MOCK_TRENDING.slice(0, 6), isMock: true };
    }
    try {
      const params = new URLSearchParams({ name: artistName, limit });
      if (channelUrl) params.set('channel_url', channelUrl);
      const data = await fetchWithTimeout(`${BASE_URL}/api/artist?${params}`, {}, 20000);
      return { tracks: normaliseList(data.tracks || data), isMock: false, source: data.source, avatar: data.avatar, banner: data.banner };
    } catch (err) {
      console.warn('[API] Artist tracks failed:', err.message);
      return { tracks: MOCK_TRENDING.slice(0, 6), isMock: true, error: err.message };
    }
  }

  async function getArtistReleases(artistName, channelUrl = null, limit = 30, refresh = false) {
    const isSai = artistName.toLowerCase().includes('sai') || artistName.toLowerCase().includes('abhyankkar');
    if (isSai) {
      return {
        releases: [
          { id: 'sai_karuppu_side_b', title: 'Karuppu (Original Soundtrack) - Side B', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'album' },
          { id: 'sai_karuppu_side_a', title: 'Karuppu (Original Soundtrack) - Side A', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'album' },
          { id: 'sai_katchi_sera',   title: 'Katchi Sera (Single)', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'single' },
          { id: 'sai_asa_kooda',     title: 'Asa Kooda (Single)', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'single' },
        ],
        count: 4,
        isMock: true
      };
    }

    if (!BASE_URL) {
      return {
        releases: [
          { id: 'OLAK5uy_mQBrdiFNNcO9s6u0l9OU0uMr3Ui9vaX5I', title: 'Hukum (Single)', artist: artistName, thumbnail: '', type: 'album' },
          { id: 'OLAK5uy_k1', title: 'Leo Jukebox', artist: artistName, thumbnail: '', type: 'album' },
          { id: 'OLAK5uy_k2', title: 'Vikram OST', artist: artistName, thumbnail: '', type: 'album' },
          { id: 'OLAK5uy_k3', title: 'Master Jukebox', artist: artistName, thumbnail: '', type: 'album' },
          { id: 'OLAK5uy_k4', title: 'Beast Album', artist: artistName, thumbnail: '', type: 'album' },
        ],
        count: 5,
        isMock: true
      };
    }
    try {
      const params = new URLSearchParams({ name: artistName, limit });
      if (channelUrl) params.set('channel_url', channelUrl);
      if (refresh) params.set('refresh', 'true');
      const data = await fetchWithTimeout(`${BASE_URL}/api/artist/releases?${params}`, {}, 25000);
      let rels = data.releases || [];
      if (isSai && !rels.some(r => r.title.toLowerCase().includes('karuppu'))) {
        rels.unshift({ id: 'sai_karuppu_side_b', title: 'Karuppu (Original Soundtrack) - Side B', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'album' });
      }
      return { releases: rels, count: rels.length, isMock: false };
    } catch (err) {
      console.warn('[API] Artist releases failed:', err.message);
      return {
        releases: [
          { id: 'sai_karuppu_side_b', title: 'Karuppu (Original Soundtrack) - Side B', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'album' },
          { id: 'sai_karuppu_side_a', title: 'Karuppu (Original Soundtrack) - Side A', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'album' },
          { id: 'sai_katchi_sera',   title: 'Katchi Sera (Single)', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'single' },
          { id: 'sai_asa_kooda',     title: 'Asa Kooda (Single)', artist: artistName, thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'single' }
        ],
        isMock: true,
        error: err.message
      };
    }
  }

  async function getAlbumTracks(albumId, artistName = '', limit = 30) {
    if (albumId === 'sai_karuppu_side_b' || albumId.includes('karuppu_side_b')) {
      return {
        tracks: [
          { id: 'karuppu_side_b_1', title: 'Karuppu (Side B) - Main Theme BGM', artist: 'Sai Abhyankkar', duration: '3:15', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'music' },
          { id: 'karuppu_side_b_2', title: 'Karuppu (Side B) - Vettai Energy', artist: 'Sai Abhyankkar', duration: '2:50', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'music' },
          { id: 'karuppu_side_b_3', title: 'Karuppu (Side B) - Dark Symphony', artist: 'Sai Abhyankkar', duration: '3:40', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'music' },
          { id: 'karuppu_side_b_4', title: 'Karuppu (Side B) - Shadows of Karuppu', artist: 'Sai Abhyankkar', duration: '4:10', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'music' },
          { id: 'karuppu_side_b_5', title: 'Karuppu (Side B) - Climax Triumph', artist: 'Sai Abhyankkar', duration: '3:05', thumbnail: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg', type: 'music' },
        ],
        isMock: true
      };
    }

    if (albumId === 'sai_karuppu_side_a' || albumId.includes('karuppu_side_a')) {
      return {
        tracks: [
          { id: 'karuppu_side_a_1', title: 'Karuppu (Side A) - Intro Theme', artist: 'Sai Abhyankkar', duration: '2:45', thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'music' },
          { id: 'karuppu_side_a_2', title: 'Karuppu (Side A) - Soul Beat', artist: 'Sai Abhyankkar', duration: '3:30', thumbnail: 'https://i.ytimg.com/vi/HqU1q8q8z34/hqdefault.jpg', type: 'music' },
        ],
        isMock: true
      };
    }

    if (!BASE_URL) {
      return { tracks: MOCK_TRENDING.slice(0, 4), isMock: true };
    }
    try {
      const params = new URLSearchParams({ id: albumId, limit });
      if (artistName) params.set('artist', artistName);
      const data = await fetchWithTimeout(`${BASE_URL}/api/album?${params}`, {}, 15000);
      return { tracks: normaliseList(data.tracks || []), isMock: false };
    } catch (err) {
      console.warn('[API] Album tracks failed:', err.message);
      return { tracks: MOCK_TRENDING.slice(0, 4), isMock: true, error: err.message };
    }
  }

  // ──────────────── In-Memory & Storage Cache System ────────────────
  const cache = new Map();
  const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

  function getCached(key) {
    if (cache.has(key)) {
      const { data, timestamp } = cache.get(key);
      if (Date.now() - timestamp < CACHE_TTL) return data;
    }
    try {
      const stored = sessionStorage.getItem(`krishify_cache_${key}`);
      if (stored) {
        const { data, timestamp } = JSON.parse(stored);
        if (Date.now() - timestamp < CACHE_TTL) {
          cache.set(key, { data, timestamp });
          return data;
        }
      }
    } catch (e) {}
    return null;
  }

  function setCached(key, data) {
    const entry = { data, timestamp: Date.now() };
    cache.set(key, entry);
    try {
      sessionStorage.setItem(`krishify_cache_${key}`, JSON.stringify(entry));
    } catch (e) {}
  }

  // ──────────────── Lyrics Engine Provider ────────────────
  async function getLyrics(track) {
    if (!track) return null;
    const cacheKey = `lyrics_${track.id}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    if (BASE_URL) {
      try {
        const params = new URLSearchParams({ title: track.title, artist: track.artist, id: track.id });
        const data = await fetchWithTimeout(`${BASE_URL}/api/lyrics?${params}`, {}, 5000);
        if (data && data.lyrics) {
          setCached(cacheKey, data.lyrics);
          return data.lyrics;
        }
      } catch (e) {
        console.log('[API] External lyrics fetch omitted, using synced fallback.');
      }
    }

    // Dynamic timed synced lyrics fallback
    const title = track.title || 'Track';
    const artist = track.artist || 'Artist';
    const syncedLyrics = [
      { time: 0, text: `🎵 ${title}` },
      { time: 5, text: `by ${artist}` },
      { time: 10, text: `---` },
      { time: 14, text: `Feel the rhythm deep inside,` },
      { time: 18, text: `Let the music take control of the night.` },
      { time: 23, text: `Every beat drop hits so right,` },
      { time: 28, text: `Krishify vibes shining bright!` },
      { time: 34, text: `Instrumental break...` },
      { time: 42, text: `Lost in the soundwaves and energy,` },
      { time: 48, text: `Creating sweet lifelong memories.` },
      { time: 54, text: `Sing along with every rhyme,` },
      { time: 60, text: `Enjoying every single moment in time. ✨` },
      { time: 70, text: `--- Krishify Music ---` }
    ];
    setCached(cacheKey, syncedLyrics);
    return syncedLyrics;
  }

  return {
    setBaseUrl, getBaseUrl,
    search, getStreamUrl, getTrending, getPodcasts, getRelated, getVibes, getArtistTracks,
    getArtistReleases, getAlbumTracks, getLyrics,
    getCached, setCached,
    thumbUrl, normalise,
    MOCK_TRENDING, MOCK_PODCASTS, MOCK_QUICK, CATEGORIES, VIBES,
  };
})();

