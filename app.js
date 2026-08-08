// ============================================================
// Krishify PWA – Main App Controller v2.0
// Features: Real thumbnails, Search history, Context menus,
//           Genre-based browsing, Live card updates,
//           Algorithmic Discovery (Discover Weekly, Release Radar, Daily Mixes)
// Built by Krishanth G
// ============================================================

(async () => {
  'use strict';

  // ──────────────── Play Tracking & Artist Follow ────────────────

  const PLAY_COUNTS_KEY = 'krishify_play_counts';   // { artistName: count }
  const FOLLOWED_KEY    = 'krishify_followed';        // [ artistName, ... ]

  function getPlayCounts() {
    return JSON.parse(localStorage.getItem(PLAY_COUNTS_KEY) || '{}');
  }
  function savePlayCounts(counts) {
    localStorage.setItem(PLAY_COUNTS_KEY, JSON.stringify(counts));
  }
  function recordArtistPlay(artist) {
    if (!artist) return;
    const counts = getPlayCounts();
    counts[artist] = (counts[artist] || 0) + 1;
    savePlayCounts(counts);
  }

  function getFollowedArtists() {
    return JSON.parse(localStorage.getItem(FOLLOWED_KEY) || '[]');
  }
  function toggleFollowArtist(artist) {
    if (!artist) return false;
    const followed = getFollowedArtists();
    const idx = followed.indexOf(artist);
    if (idx === -1) { followed.push(artist); localStorage.setItem(FOLLOWED_KEY, JSON.stringify(followed)); return true; }
    else { followed.splice(idx, 1); localStorage.setItem(FOLLOWED_KEY, JSON.stringify(followed)); return false; }
  }
  function isFollowingArtist(artist) {
    return getFollowedArtists().includes(artist);
  }

  // ──────────────── Greeting ────────────────
  function getGreeting() {
    const h = new Date().getHours();
    if (h < 5)  return 'Up Late? 🌙';
    if (h < 12) return 'Good Morning ☀️';
    if (h < 17) return 'Good Afternoon 🌤️';
    if (h < 21) return 'Good Evening 🌙';
    return 'Good Night 🌙';
  }

  // ──────────────── Asset Helpers ────────────────
  const MUSIC_EMOJIS = ['🎵','🎶','🎸','🎹','🥁','🎺','🎷','🎻','🎤','🎧'];
  const POD_EMOJIS   = ['🎙️','📻','💬','🧠','🔬','🌍','💡','🔊'];
  const COLORS = [
    'linear-gradient(135deg,#1a1a4e,#0d3d3d)',
    'linear-gradient(135deg,#4e1a1a,#2d0f3d)',
    'linear-gradient(135deg,#1a4e2a,#0f3d3d)',
    'linear-gradient(135deg,#3d2a0d,#4e1a1a)',
    'linear-gradient(135deg,#0d1a4e,#1a0d3d)',
    'linear-gradient(135deg,#2a4e1a,#1a3d0d)',
    'linear-gradient(135deg,#3d1a3d,#1a0d4e)',
    'linear-gradient(135deg,#4e3d1a,#0f4e2a)',
  ];

  function pickColor(i) { return COLORS[i % COLORS.length]; }
  function pickEmoji(arr, seed) {
    let s = 0; for (const c of seed) s += c.charCodeAt(0);
    return arr[s % arr.length];
  }

  function isUnknownArtist(name) {
    if (!name) return true;
    const lower = name.trim().toLowerCase();
    return lower === 'unknown artist' || lower === 'unknown' || lower.startsWith('various artists');
  }

  function resolveArtistName(name, fallback) {
    if (!isUnknownArtist(name)) return name;
    return fallback || name || 'Unknown Artist';
  }

  function enrichTracksWithArtist(tracks, fallbackArtist) {
    if (!fallbackArtist || !tracks?.length) return tracks;
    return tracks.map(t => ({
      ...t,
      artist: resolveArtistName(t.artist, fallbackArtist),
    }));
  }

  function resolveTrackArtist(track) {
    if (!track) return '';
    const fallback = currentAlbumArtist || currentArtistData?.name || '';
    return resolveArtistName(track.artist, fallback);
  }

  // ──────────────── Card / Item Builders ────────────────
  function buildMusicCard(track, i, queue, context) {
    const emoji = pickEmoji(MUSIC_EMOJIS, track.title || '');
    const grad  = pickColor(i);
    const id    = `mc-${track.id}`;
    return `
      <div class="music-card" id="${id}" data-track-id="${track.id}"
           data-queue-idx="${i}" tabindex="0" role="button" aria-label="Play ${track.title}">
        <div class="music-card-art" style="background:${grad}">
          ${track.thumbnail
            ? `<img src="${track.thumbnail}" alt="${track.title}" loading="lazy"
                   onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
               /><span class="art-emoji" style="display:none">${emoji}</span>`
            : `<span class="art-emoji">${emoji}</span>`}
          <div class="music-card-play">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#000"><polygon points="5,3 19,12 5,21"/></svg>
          </div>
          <div class="music-card-type-badge">${track.type === 'podcast' ? '🎙️' : '♪'}</div>
        </div>
        <p class="music-card-title">${track.title}</p>
        <p class="music-card-sub">${track.artist}</p>
      </div>`;
  }

  function buildPodcastCard(pod, i) {
    const emoji = pickEmoji(POD_EMOJIS, pod.title || '');
    const grad  = pickColor(i + 3);
    return `
      <div class="podcast-card" data-track-id="${pod.id}" tabindex="0" role="button" aria-label="Play ${pod.title}">
        <div class="podcast-card-art" style="background:${grad}">
          ${pod.thumbnail
            ? `<img src="${pod.thumbnail}" alt="${pod.title}" loading="lazy"
                   style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"
                   onerror="this.style.display='none';this.parentElement.innerHTML+='<span style=\\'font-size:2.8rem\\'>${emoji}</span>'"
               />`
            : emoji}
        </div>
        <p class="podcast-card-title">${pod.title}</p>
        <p class="podcast-card-sub">${pod.category || pod.artist}</p>
      </div>`;
  }

  function buildAlbumCard(album, i) {
    const defaultGrad = pickColor(i);
    const artistName = album.artist || currentArtistData?.name || 'Unknown Artist';
    const safeTitle = (album.title || '').replace(/"/g, '&quot;');
    const safeArtist = artistName.replace(/"/g, '&quot;');
    const id = `ac-${album.id}`;
    return `
      <div class="music-card album-card" id="${id}" data-album-id="${album.id}"
           data-album-title="${safeTitle}" data-artist-name="${safeArtist}"
           tabindex="0" role="button" aria-label="Open Album ${safeTitle}">
        <div class="music-card-art album-card-art" style="background:${defaultGrad}">
          ${album.thumbnail
            ? `<img src="${album.thumbnail}" alt="${album.title}" loading="lazy"
                    onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
               /><span class="art-emoji" style="display:none">💿</span>`
            : `<span class="art-emoji">💿</span>`}
          <div class="album-vinyl-disc"></div>
          <div class="music-card-play">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#000"><polygon points="5,3 19,12 5,21"/></svg>
          </div>
        </div>
        <p class="music-card-title">${album.title}</p>
        <p class="music-card-sub">${artistName}</p>
      </div>`;
  }

  function buildTrackItem(track, i, showBadge = false, fallbackArtist = null) {
    const displayArtist = resolveArtistName(track.artist, fallbackArtist);
    const emoji = track.type === 'podcast'
      ? pickEmoji(POD_EMOJIS, track.title || '')
      : pickEmoji(MUSIC_EMOJIS, track.title || '');
    const grad  = pickColor(i);
    const badge = showBadge && track.type
      ? `<span class="track-badge">${track.type === 'podcast' ? '🎙️ Pod' : '♪ Music'}</span>` : '';

    return `
      <div class="track-item" data-track-id="${track.id}" tabindex="0" role="button" aria-label="Play ${track.title}">
        <div class="track-art" style="background:${grad}">
          ${track.thumbnail
            ? `<img src="${track.thumbnail}" alt="${track.title}" loading="lazy"
                   onerror="this.style.display='none'"
               />`
            : `<span>${emoji}</span>`}
          <div class="track-art-overlay">
            <div class="visualizer-bars">
              <div class="visualizer-bar"></div><div class="visualizer-bar"></div>
              <div class="visualizer-bar"></div><div class="visualizer-bar"></div>
            </div>
          </div>
        </div>
        <div class="track-info">
          <p class="track-title">${track.title}</p>
          <div class="track-meta">
            <span class="track-artist-link" data-artist="${displayArtist}">${displayArtist}</span>${badge}
            ${track.duration ? `<span class="track-duration-inline">${track.duration}</span>` : ''}
          </div>
        </div>
        <button class="track-menu-btn" data-track-id="${track.id}" aria-label="Options">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="5" r="1" fill="currentColor"/>
            <circle cx="12" cy="12" r="1" fill="currentColor"/>
            <circle cx="12" cy="19" r="1" fill="currentColor"/>
          </svg>
        </button>
      </div>`;
  }

  function buildSkeletons(count, type = 'card') {
    if (type === 'card') return Array.from({ length: count }, () => `
      <div class="skeleton-card">
        <div class="skeleton skeleton-art"></div>
        <div class="skeleton skeleton-line" style="width:90%;height:12px;margin-bottom:6px;border-radius:6px;"></div>
        <div class="skeleton skeleton-line" style="width:65%;height:10px;border-radius:5px;"></div>
      </div>`).join('');

    return Array.from({ length: count }, () => `
      <div class="track-item" style="pointer-events:none">
        <div class="skeleton" style="width:52px;height:52px;border-radius:8px;flex-shrink:0;"></div>
        <div style="flex:1;padding-left:12px;">
          <div class="skeleton skeleton-line" style="width:80%;height:12px;margin-bottom:8px;border-radius:6px;"></div>
          <div class="skeleton skeleton-line" style="width:50%;height:10px;border-radius:5px;"></div>
        </div>
      </div>`).join('');
  }

  // ──────────────── Context Menu ────────────────
  let activeContextMenu = null;

  function showContextMenu(track, anchorEl, allTracks, trackIdx, playlistIdx = null) {
    // Remove existing
    if (activeContextMenu) { activeContextMenu.remove(); activeContextMenu = null; }

    const menu = document.createElement('div');
    menu.className = 'context-menu';
    
    const playlistOption = (playlistIdx !== null && playlistIdx !== undefined)
      ? `<button class="ctx-item" data-action="remove-playlist" style="color:#ff4444;">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg> Remove from Playlist
         </button>`
      : '';

    menu.innerHTML = `
      <div class="ctx-track-header">
        <div class="ctx-art" style="background:${pickColor(trackIdx)}">
          ${track.thumbnail
            ? `<img src="${track.thumbnail}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;" onerror="this.style.display='none'" />`
            : pickEmoji(MUSIC_EMOJIS, track.title)}
        </div>
        <div>
          <div class="ctx-title">${track.title}</div>
          <div class="ctx-artist">${resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist)}</div>
        </div>
      </div>
      <div class="ctx-divider"></div>
      <button class="ctx-item" data-action="play">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg> Play Now
      </button>
      <button class="ctx-item" data-action="queue">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/>
          <line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/>
          <line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
        </svg> Add to Queue
      </button>
      <button class="ctx-item" data-action="like">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg> Like
      </button>
      <button class="ctx-item" data-action="view-artist">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
        </svg> View Artist Profile
      </button>
      <button class="ctx-item ${isFollowingArtist(resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist)) ? 'following' : ''}" data-action="follow" style="color:${isFollowingArtist(resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist)) ? 'var(--accent)' : ''}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          ${isFollowingArtist(resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist))
            ? '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>'
            : '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="23" y1="11" x2="17" y2="11"/><line x1="20" y1="8" x2="20" y2="14"/>'}
        </svg> ${isFollowingArtist(resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist)) ? 'Following' : 'Follow'} Artist
      </button>
      <button class="ctx-item" data-action="share">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
        </svg> Share
      </button>
      <button class="ctx-item" data-action="playlist">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg> Add to Playlist
      </button>
      ${playlistOption}
    `;

    document.body.appendChild(menu);
    activeContextMenu = menu;

    // Position near anchor
    const rect = anchorEl.getBoundingClientRect();
    const mH   = playlistOption ? 360 : 320;
    const top   = rect.bottom + mH > window.innerHeight ? rect.top - mH : rect.bottom;
    menu.style.cssText = `top:${top}px;right:${window.innerWidth - rect.right}px;`;

    // Animate in
    requestAnimationFrame(() => menu.classList.add('open'));

    menu.addEventListener('click', e => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (!action) return;
      e.stopPropagation();
      const resolvedArtist = resolveArtistName(track.artist, currentArtistData?.name || currentAlbumArtist);
      const menuTrack = { ...track, artist: resolvedArtist };
      switch (action) {
        case 'play':             Player.setQueue(allTracks.map(t => ({ ...t, artist: resolveArtistName(t.artist, resolvedArtist) })), trackIdx, 'Search Results'); break;
        case 'queue':            Player.addToQueue(menuTrack); break;
        case 'like':             Player.likeTrack(menuTrack); break;
        case 'share':            Player.shareTrack(menuTrack); break;
        case 'playlist':         openAddToPlaylistModal(menuTrack); break;
        case 'view-artist':
          if (!isUnknownArtist(resolvedArtist)) {
            Player.closeModal();
            showArtistProfile(resolvedArtist);
          } else {
            Player.showToast('Artist not available');
          }
          break;
        case 'follow': {
          if (isUnknownArtist(resolvedArtist)) {
            Player.showToast('Artist not available');
            break;
          }
          const nowFollowing = toggleFollowArtist(resolvedArtist);
          Player.showToast(nowFollowing ? `✅ Following ${resolvedArtist}` : `Unfollowed ${resolvedArtist}`);
          break;
        }
        case 'remove-playlist': {
          if (playlistIdx !== null && playlistIdx !== undefined) {
            playlists[playlistIdx].tracks.splice(trackIdx, 1);
            savePlaylists();
            showPlaylistDetail(playlistIdx);
            Player.showToast('Removed from playlist');
          }
          break;
        }
      }
      menu.remove(); activeContextMenu = null;
    });

    // Close on outside tap
    setTimeout(() => {
      document.addEventListener('click', function closeCM(e) {
        if (!menu.contains(e.target)) { menu.remove(); activeContextMenu = null; document.removeEventListener('click', closeCM); }
      });
    }, 10);
  }

  // ──────────────── Search History ────────────────
  let searchHistory = JSON.parse(localStorage.getItem('krishify_search_history') || '[]');

  function addToSearchHistory(query) {
    if (!query.trim()) return;
    searchHistory = [query, ...searchHistory.filter(q => q !== query)].slice(0, 10);
    localStorage.setItem('krishify_search_history', JSON.stringify(searchHistory));
  }

  function renderSearchHistory() {
    const browse = document.getElementById('browse-categories');
    let histEl = document.getElementById('search-history-section');

    if (!searchHistory.length) { histEl?.remove(); return; }

    if (!histEl) {
      histEl = document.createElement('div');
      histEl.id = 'search-history-section';
      histEl.className = 'search-history-section';
      browse.before(histEl);
    }

    histEl.innerHTML = `
      <div class="section-header" style="padding:0 16px;margin-bottom:8px;">
        <span class="section-title" style="font-size:0.95rem;">Recent Searches</span>
        <button class="see-all-btn" id="clear-history-btn">Clear</button>
      </div>
      <div class="history-chips">
        ${searchHistory.map(q => `
          <button class="history-chip" data-query="${q}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            ${q}
          </button>`).join('')}
      </div>
    `;

    histEl.querySelectorAll('.history-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const input = document.getElementById('search-input');
        input.value = chip.dataset.query;
        handleSearch(chip.dataset.query);
      });
    });

    document.getElementById('clear-history-btn')?.addEventListener('click', () => {
      searchHistory = [];
      localStorage.removeItem('krishify_search_history');
      histEl.remove();
    });
  }

  // ──────────────── Algorithmic Discovery ────────────────

  // Card definitions for Made For You
  const DISCOVERY_CARDS = [
    {
      id: 'discover-weekly',
      type: 'discover-weekly',
      icon: '🌀',
      tag: 'Made For You',
      title: 'Discover Weekly',
      desc: 'Fresh picks based on your taste',
      gradient: 'linear-gradient(145deg, #0a0a2e 0%, #1a0a3e 40%, #0d2d4e 100%)',
      query: () => getPersonalizedQuery()
    },
    {
      id: 'release-radar',
      type: 'release-radar',
      icon: '📡',
      tag: 'New Releases',
      title: 'Release Radar',
      desc: 'Latest from artists you follow',
      gradient: 'linear-gradient(145deg, #1a0a0a 0%, #3d0d1a 40%, #0d1a3d 100%)',
      query: () => getReleaseRadarQuery()
    },
    {
      id: 'daily-mix-1',
      type: 'daily-mix',
      icon: '🎵',
      tag: 'Daily Mix 1',
      title: 'Tamil Hits Mix',
      desc: 'Your top Tamil songs',
      gradient: 'linear-gradient(145deg, #0f2a0f 0%, #1a3d0d 40%, #0a1a0f 100%)',
      query: () => 'tamil hits 2024'
    },
    {
      id: 'daily-mix-2',
      type: 'daily-mix',
      icon: '🔥',
      tag: 'Daily Mix 2',
      title: 'Mass Beats Mix',
      desc: 'High energy mass numbers',
      gradient: 'linear-gradient(145deg, #2a0f0f 0%, #3d1a0d 40%, #1a0a0f 100%)',
      query: () => 'mass beats bgm'
    },
    {
      id: 'daily-mix-3',
      type: 'daily-mix',
      icon: '💫',
      tag: 'Daily Mix 3',
      title: 'Melody Feels',
      desc: 'Soft, emotional melodies',
      gradient: 'linear-gradient(145deg, #0f0f2a 0%, #1a0d3d 40%, #0a0f1a 100%)',
      query: () => 'tamil melody emotional'
    },
    {
      id: 'daily-mix-4',
      type: 'daily-mix',
      icon: '🌙',
      tag: 'Daily Mix 4',
      title: 'Night Vibes',
      desc: 'Lo-fi & chill for late nights',
      gradient: 'linear-gradient(145deg, #0a0a1a 0%, #1a1a3d 40%, #0a0f2a 100%)',
      query: () => 'lofi chill night'
    },
    {
      id: 'daily-mix-5',
      type: 'daily-mix',
      icon: '🎤',
      tag: 'Daily Mix 5',
      title: 'Vocal Legends',
      desc: 'Iconic voices, timeless tracks',
      gradient: 'linear-gradient(145deg, #1a0f0a 0%, #2a1a0d 40%, #0f0a1a 100%)',
      query: () => 'classic hits arjit singh'
    },
    {
      id: 'daily-mix-6',
      type: 'daily-mix',
      icon: '⚡',
      tag: 'Daily Mix 6',
      title: 'Energy Rush',
      desc: 'High-tempo workout anthems',
      gradient: 'linear-gradient(145deg, #1a1a0a 0%, #2a2a0d 40%, #0f1a0a 100%)',
      query: () => 'workout motivation songs'
    },
  ];

  function getTopArtists(n = 5) {
    const counts = getPlayCounts();
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([artist]) => artist);
  }

  function getPersonalizedQuery() {
    const topArtists = getTopArtists(3);
    if (topArtists.length) return topArtists[Math.floor(Math.random() * topArtists.length)] + ' songs';
    return 'trending hits 2024';
  }

  function getReleaseRadarQuery() {
    const followed = getFollowedArtists();
    if (followed.length) return followed[Math.floor(Math.random() * followed.length)] + ' new songs';
    const top = getTopArtists(3);
    if (top.length) return top[Math.floor(Math.random() * top.length)] + ' latest';
    return 'new releases 2024';
  }

  function buildDiscoveryCard(card) {
    return `
      <div class="discovery-card ${card.type}" data-discovery-id="${card.id}" style="background:${card.gradient}" role="button" tabindex="0" aria-label="Open ${card.title}">
        <div class="discovery-card-shimmer"></div>
        <div class="discovery-card-icon">${card.icon}</div>
        <div class="discovery-card-glow"></div>
        <div class="discovery-card-tag">${card.tag}</div>
        <div class="discovery-card-title">${card.title}</div>
        <div class="discovery-card-desc">${card.desc}</div>
      </div>
    `;
  }

  function loadMadeForYou() {
    const el = document.getElementById('made-for-you-list');
    if (!el) return;
    el.innerHTML = DISCOVERY_CARDS.map(c => buildDiscoveryCard(c)).join('');
    el.querySelectorAll('.discovery-card').forEach(el => {
      const id = el.dataset.discoveryId;
      const card = DISCOVERY_CARDS.find(c => c.id === id);
      const handler = () => card && showDiscoveryDetail(card);
      el.addEventListener('click', handler);
      el.addEventListener('keydown', e => { if (e.key === 'Enter') handler(); });
    });
  }

  let currentDiscoveryTracks = [];
  let currentDiscoveryCard   = null;

  async function showDiscoveryDetail(card) {
    if (!card) return;
    currentDiscoveryCard = card;

    switchTab('discovery-detail');

    const iconEl  = document.getElementById('discovery-detail-icon');
    const tagEl   = document.getElementById('discovery-detail-tag');
    const titleEl = document.getElementById('discovery-detail-title');
    const descEl  = document.getElementById('discovery-detail-desc');
    const listEl  = document.getElementById('discovery-tracks-list');
    const bannerEl= document.getElementById('discovery-detail-banner');

    iconEl.textContent  = card.icon;
    tagEl.textContent   = card.tag.toUpperCase();
    titleEl.textContent = card.title;
    descEl.textContent  = card.desc;
    bannerEl.style.background = card.gradient;

    listEl.innerHTML = buildSkeletons(8, 'list');

    try {
      const query = card.query();
      const { tracks } = await API.getVibes('custom', 20, query);

      if (!tracks || !tracks.length) {
        listEl.innerHTML = `
          <div class="empty-state" style="padding:40px 16px;">
            <div class="empty-icon">${card.icon}</div>
            <p>No tracks found yet</p>
            <p class="empty-sub">${
              card.id === 'discover-weekly' ? 'Play more music to get personalized picks!' :
              card.id === 'release-radar'   ? 'Follow artists to see their new releases here!' :
              'More music coming soon'
            }</p>
          </div>`;
        currentDiscoveryTracks = [];
        return;
      }

      // Shuffle for freshness
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      currentDiscoveryTracks = shuffled;
      listEl.innerHTML = shuffled.map((t, i) => buildTrackItem(t, i)).join('');
      bindTrackList(listEl, shuffled, card.title);

      // Wire Play All
      const playBtn = document.getElementById('discovery-play-btn');
      const newPlay = playBtn.cloneNode(true);
      playBtn.parentNode.replaceChild(newPlay, playBtn);
      newPlay.addEventListener('click', () => {
        if (!shuffled.length) return Player.showToast('No tracks to play!');
        Player.setQueue(shuffled, 0, card.title);
      });

      // Wire Save
      const saveBtn = document.getElementById('discovery-save-btn');
      const newSave = saveBtn.cloneNode(true);
      saveBtn.parentNode.replaceChild(newSave, saveBtn);
      newSave.addEventListener('click', () => {
        const name = `${card.icon} ${card.title}`;
        if (playlists.find(p => p.name === name)) {
          Player.showToast(`"${card.title}" already saved!`); return;
        }
        playlists.push({ id: Date.now().toString(), name, tracks: [...shuffled] });
        savePlaylists();
        Player.showToast(`✅ Saved "${card.title}" to library!`);
      });

    } catch(err) {
      listEl.innerHTML = `<p style="padding:16px;color:red;font-size:0.85rem;">Failed to load: ${err.message}</p>`;
    }
  }

  function initDiscoveryDetailPage() {
    document.getElementById('discovery-detail-back')?.addEventListener('click', () => {
      switchTab('home');
    });
  }

  // ──────────────── Featured Artists ────────────────

  // Known Tamil artists with their YouTube channel handles (for channel-based fetching)
  const FEATURED_ARTISTS = [
    {
      name: 'Sai Abhyankkar',
      shortName: 'Sai Abhyankkar',
      avatar: 'https://i.ytimg.com/vi/a_60QJ1L0_8/hqdefault.jpg',
      emoji: '🔥',
      genre: 'Composer & Singer',
      color: 'linear-gradient(145deg, #3d0d1a, #5e142a)',
      channel: '@SaiAbhyankkar',
      channelUrl: 'https://www.youtube.com/@SaiAbhyankkar/videos'
    },
    {
      name: 'Anirudh Ravichander',
      shortName: 'Anirudh',
      avatar: 'https://i.ytimg.com/vi/1AjsMAU0uq8/hqdefault.jpg',
      emoji: '🎵',
      genre: 'Film Composer',
      color: 'linear-gradient(145deg, #0a1a2e, #0d2d4e)',
      channel: '@anirudhofficial',
      channelUrl: 'https://www.youtube.com/@anirudhofficial/videos'
    },
    {
      name: 'A.R. Rahman',
      shortName: 'A.R. Rahman',
      avatar: 'https://i.ytimg.com/vi/m1M1wG_D970/hqdefault.jpg',
      emoji: '🎹',
      genre: 'Composer & Legend',
      color: 'linear-gradient(145deg, #1a0a2e, #2d0d4e)',
      channel: '@ARRahman',
      channelUrl: 'https://www.youtube.com/@ARRahman/videos'
    },
    {
      name: 'Ilaiyaraaja',
      shortName: 'Ilaiyaraaja',
      avatar: 'https://i.ytimg.com/vi/O_3r-2P7Yk0/hqdefault.jpg',
      emoji: '🎻',
      genre: 'Maestro',
      color: 'linear-gradient(145deg, #2e1a0a, #4e2d0d)',
      channel: '@ilaiyaraaja',
      channelUrl: 'https://www.youtube.com/@ilaiyaraaja/videos'
    },
    {
      name: 'Yuvan Shankar Raja',
      shortName: 'Yuvan',
      avatar: 'https://i.ytimg.com/vi/YgzYQTcAytE/hqdefault.jpg',
      emoji: '🎸',
      genre: 'Film Composer',
      color: 'linear-gradient(145deg, #0a2e1a, #0d4e2d)',
      channel: '@YuvanShankarRaja',
      channelUrl: 'https://www.youtube.com/@YuvanShankarRaja/videos'
    },
    {
      name: 'D. Imman',
      shortName: 'D. Imman',
      avatar: 'https://i.ytimg.com/vi/W23Y0Y7b5cs/hqdefault.jpg',
      emoji: '🥁',
      genre: 'Film Composer',
      color: 'linear-gradient(145deg, #2e0a0a, #4e0d1a)',
      channel: '@DImman',
      channelUrl: 'https://www.youtube.com/@DImman/videos'
    },
    {
      name: 'Harris Jayaraj',
      shortName: 'Harris',
      avatar: 'https://i.ytimg.com/vi/p0hUoJ1xTqA/hqdefault.jpg',
      emoji: '🎺',
      genre: 'Film Composer',
      color: 'linear-gradient(145deg, #0a2e2e, #0d4e4e)',
      channel: '@HarrisJayarajOfficial',
      channelUrl: 'https://www.youtube.com/@HarrisJayarajOfficial/videos'
    },
    {
      name: 'Sid Sriram',
      shortName: 'Sid Sriram',
      avatar: 'https://i.ytimg.com/vi/wkOVA9Dg3yQ/hqdefault.jpg',
      emoji: '🎤',
      genre: 'Singer & Composer',
      color: 'linear-gradient(145deg, #2e2e0a, #3d3d0d)',
      channel: '@SidSriram',
      channelUrl: 'https://www.youtube.com/@SidSriram/videos'
    },
    {
      name: 'Shreya Ghoshal',
      shortName: 'Shreya',
      avatar: 'https://i.ytimg.com/vi/sA_GtTbGb5k/hqdefault.jpg',
      emoji: '🌸',
      genre: 'Playback Singer',
      color: 'linear-gradient(145deg, #2e0a2e, #4e0d4e)',
      channel: '@ShreyaGhoshalOfficial',
      channelUrl: 'https://www.youtube.com/@ShreyaGhoshalOfficial/videos'
    },
    {
      name: 'S.P. Balasubrahmanyam',
      shortName: 'SPB',
      avatar: 'https://i.ytimg.com/vi/aT7Bsz2sxpQ/hqdefault.jpg',
      emoji: '🎙️',
      genre: 'Legendary Singer',
      color: 'linear-gradient(145deg, #1a1a0a, #2d2d0d)',
      channel: 'SPB',
      channelUrl: null
    },
    {
      name: 'Karthik',
      shortName: 'Karthik',
      avatar: 'https://i.ytimg.com/vi/ycPr5-27vSI/hqdefault.jpg',
      emoji: '🎧',
      genre: 'Playback Singer',
      color: 'linear-gradient(145deg, #0a1a1a, #0d2d2d)',
      channel: '@KarthikSinger',
      channelUrl: 'https://www.youtube.com/@KarthikSinger/videos'
    },
  ];

  // Find a FEATURED_ARTIST by any artist name string (case-insensitive partial match)
  function findFeaturedArtist(name) {
    if (!name) return null;
    const lower = name.toLowerCase();
    return FEATURED_ARTISTS.find(a =>
      a.name.toLowerCase().includes(lower) || lower.includes(a.name.toLowerCase()) ||
      a.shortName.toLowerCase() === lower
    ) || null;
  }

  function buildArtistCard(artist) {
    const isFollowing = isFollowingArtist(artist.name);
    const avatarContent = artist.avatar
      ? `<img src="${artist.avatar}" alt="${artist.shortName}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" /><span style="display:none">${artist.emoji}</span>`
      : `<span>${artist.emoji}</span>`;
    return `
      <div class="artist-card ${isFollowing ? 'following' : ''}" data-artist-name="${artist.name}"
           role="button" tabindex="0" aria-label="Open ${artist.name} profile">
        <div class="artist-card-follow-dot"></div>
        <div class="artist-card-avatar" style="background:${artist.color}">
          ${avatarContent}
        </div>
        <div class="artist-card-name">${artist.shortName}</div>
        <div class="artist-card-genre">${artist.genre}</div>
      </div>
    `;
  }

  function loadFeaturedArtists() {
    const el = document.getElementById('featured-artists-list');
    if (!el) return;
    el.innerHTML = FEATURED_ARTISTS.map(a => buildArtistCard(a)).join('');
    el.querySelectorAll('.artist-card').forEach(card => {
      const name = card.dataset.artistName;
      const handler = () => { const a = FEATURED_ARTISTS.find(x => x.name === name); if (a) showArtistProfile(a.name); };
      card.addEventListener('click', handler);
      card.addEventListener('keydown', e => { if (e.key === 'Enter') handler(); });
    });
  }

  // ──────────────── Artist Profile Page ────────────────

  let currentArtistData = null;
  let currentArtistTracks = [];
  let currentArtistReleases = [];
  let currentAlbumArtist = null;
  let lastViewBeforeAlbum = 'artist-profile';

  async function showArtistProfile(artistNameOrObj) {
    // Resolve to a featured artist object or create a minimal one
    let artist;
    if (typeof artistNameOrObj === 'string') {
      artist = findFeaturedArtist(artistNameOrObj) || {
        name: artistNameOrObj, shortName: artistNameOrObj,
        emoji: '🎤', genre: 'Artist',
        color: 'linear-gradient(145deg, #0a0a2e, #1a0a3e)',
        channel: null, channelUrl: null
      };
    } else {
      artist = artistNameOrObj;
    }
    currentArtistData = artist;

    switchTab('artist-profile');

    // Populate hero — emoji/color fallback until YouTube channel art loads
    document.getElementById('artist-avatar').innerHTML = `<span>${artist.emoji}</span>`;
    document.getElementById('artist-hero-bg').style.background = artist.color;
    document.getElementById('artist-hero-name').textContent = artist.name;
    document.getElementById('artist-hero-genre').textContent = artist.genre;

    const albumsCountEl = document.getElementById('artist-albums-count');
    if (albumsCountEl) albumsCountEl.textContent = '';

    // Play stats
    const counts = getPlayCounts();
    document.getElementById('artist-stat-plays').textContent = counts[artist.name] || 0;
    document.getElementById('artist-stat-follow').textContent = isFollowingArtist(artist.name) ? '✓' : '–';

    // Follow button state
    updateArtistFollowBtn(artist.name);

    // Song source label
    const sourceEl = document.getElementById('artist-songs-source');
    sourceEl.textContent = artist.channelUrl ? '📺 YouTube Channel' : '🔍 Search';

    // Load tracks
    const listEl = document.getElementById('artist-tracks-list');
    const albumsListEl = document.getElementById('artist-albums-list');
    
    listEl.innerHTML = buildSkeletons(10, 'list');
    if (albumsListEl) {
      albumsListEl.innerHTML = buildSkeletons(4, 'card');
    }

    try {
      // Fetch tracks and releases concurrently to keep it fast
      const [tracksRes, releasesRes] = await Promise.all([
        API.getArtistTracks(artist.name, artist.channelUrl, 30),
        API.getArtistReleases(artist.name, artist.channelUrl, 30)
      ]);

      const tracks = tracksRes.tracks || [];
      const releases = releasesRes.releases || [];
      currentArtistReleases = releases;

      // YouTube channel profile pic & banner (fallback to emoji/color on error)
      if (tracksRes.avatar) {
        artist.avatar = tracksRes.avatar;
        document.getElementById('artist-avatar').innerHTML =
          `<img src="${tracksRes.avatar}" alt="${artist.name}"
               style="width:100%;height:100%;object-fit:cover;border-radius:50%;"
               onerror="this.parentElement.innerHTML='<span>${artist.emoji}</span>'" />`;
      }
      if (tracksRes.banner) {
        artist.banner = tracksRes.banner;
        const heroBg = document.getElementById('artist-hero-bg');
        const img = new Image();
        img.onload = () => {
          heroBg.style.background = `linear-gradient(180deg,rgba(18,18,18,0.15) 0%,rgba(18,18,18,0.85) 100%), url('${tracksRes.banner}') no-repeat center/cover`;
        };
        img.onerror = () => {
          heroBg.style.background = artist.color;
        };
        img.src = tracksRes.banner;
      }

      currentArtistTracks = tracks;
      document.getElementById('artist-stat-tracks').textContent = tracks.length;

      if (!tracks.length) {
        listEl.innerHTML = `
          <div class="empty-state" style="padding:40px 16px;">
            <div class="empty-icon">${artist.emoji}</div>
            <p>No songs found</p>
          </div>`;
      } else {
        listEl.innerHTML = tracks.map((t, i) => buildTrackItem(t, i, false, artist.name)).join('');
        bindTrackList(listEl, tracks, `${artist.name}`);
      }

      // Render albums (all fetched — scroll horizontally)
      if (albumsListEl) {
        if (!releases.length) {
          albumsListEl.innerHTML = `<p style="padding:16px;color:var(--text-muted);font-size:0.85rem;">No albums found</p>`;
        } else {
          albumsListEl.innerHTML = releases.map((a, i) => buildAlbumCard({ ...a, artist: a.artist || artist.name }, i)).join('');
          albumsListEl.querySelectorAll('.album-card').forEach(card => {
            const albumId = card.dataset.albumId;
            const albumTitle = card.dataset.albumTitle;
            const artistName = card.dataset.artistName || artist.name;
            const handler = () => showAlbumDetail(albumId, albumTitle, artistName);
            card.addEventListener('click', handler);
            card.addEventListener('keydown', e => { if (e.key === 'Enter') handler(); });
          });
        }
      }

      if (albumsCountEl) {
        albumsCountEl.textContent = releases.length ? `${releases.length} release${releases.length !== 1 ? 's' : ''}` : '';
      }

      const seeAllBtn = document.getElementById('artist-albums-see-all');
      if (seeAllBtn) {
        seeAllBtn.style.display = releases.length ? '' : 'none';
        seeAllBtn.onclick = () => showArtistAllAlbums(artist.name, artist.channelUrl);
      }

      // Play All
      const playBtn = document.getElementById('artist-play-btn');
      const newPlay = playBtn.cloneNode(true);
      playBtn.parentNode.replaceChild(newPlay, playBtn);
      newPlay.addEventListener('click', () => {
        if (!tracks.length) return Player.showToast('No tracks to play');
        Player.setQueue(enrichTracksWithArtist(tracks, artist.name), 0, artist.name);
      });

      // Shuffle
      const shuffleBtn = document.getElementById('artist-shuffle-btn');
      const newShuffle = shuffleBtn.cloneNode(true);
      shuffleBtn.parentNode.replaceChild(newShuffle, shuffleBtn);
      newShuffle.addEventListener('click', () => {
        if (!tracks.length) return Player.showToast('No tracks to shuffle');
        const shuffled = [...enrichTracksWithArtist(tracks, artist.name)].sort(() => Math.random() - 0.5);
        Player.setQueue(shuffled, 0, `${artist.name} (Shuffle)`);
      });

    } catch(err) {
      listEl.innerHTML = `<p style="padding:16px;color:#ff6b6b;font-size:0.85rem;">Failed to load songs: ${err.message}</p>`;
      if (albumsListEl) {
        albumsListEl.innerHTML = `<p style="padding:16px;color:#ff6b6b;font-size:0.85rem;">Failed to load albums: ${err.message}</p>`;
      }
    }
  }

  function updateArtistFollowBtn(artistName) {
    const btn = document.getElementById('artist-follow-btn');
    const label = document.getElementById('artist-follow-label');
    const svg = btn?.querySelector('svg');
    if (!btn) return;
    const following = isFollowingArtist(artistName);
    btn.classList.toggle('following', following);
    label.textContent = following ? 'Following' : 'Follow';
    if (svg) {
      svg.innerHTML = following
        ? '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>'
        : '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="23" y1="11" x2="17" y2="11"/><line x1="20" y1="8" x2="20" y2="14"/>';
    }
  }

  function initArtistProfilePage() {
    document.getElementById('artist-profile-back')?.addEventListener('click', () => {
      switchTab('home');
    });

    document.getElementById('artist-follow-btn')?.addEventListener('click', () => {
      if (!currentArtistData) return;
      const now = toggleFollowArtist(currentArtistData.name);
      updateArtistFollowBtn(currentArtistData.name);
      Player.showToast(now ? `✅ Following ${currentArtistData.name}` : `Unfollowed ${currentArtistData.name}`);
      // Refresh featured artists row to update follow dots
      loadFeaturedArtists();
    });
  }

  // ──────────────── Discovery Detail Page ────────────────
  async function loadHomePage() {
    document.getElementById('page-title').textContent = getGreeting();

    // Quick grid
    const qGrid = document.getElementById('quick-grid');
    qGrid.innerHTML = API.MOCK_QUICK.map(q => `
      <div class="quick-item" data-category="${q.id}" tabindex="0" role="button">
        <div class="quick-item-art">${q.emoji}</div>
        <span class="quick-item-name">${q.title}</span>
      </div>`).join('');

    qGrid.querySelectorAll('.quick-item').forEach(el => {
      el.addEventListener('click', () => {
        const name = el.querySelector('.quick-item-name').textContent;
        switchTab('search');
        const input = document.getElementById('search-input');
        input.value = name;
        handleSearch(name);
      });
    });

    // Made For You
    loadMadeForYou();

    // Featured Artists
    loadFeaturedArtists();

    // Vibes Hub
    const vibesHubEl = document.getElementById('vibes-hub-list');
    if (vibesHubEl) {
      vibesHubEl.innerHTML = API.VIBES.map(v => buildVibeCard(v)).join('');
      vibesHubEl.querySelectorAll('.vibe-card').forEach(el => {
        el.addEventListener('click', () => {
          const vibeId = el.dataset.vibeId;
          const vibe = API.VIBES.find(v => v.id === vibeId);
          showVibeDetail(vibe);
        });
      });
    }

    // Trending
    const trendingEl = document.getElementById('trending-music');
    if (trendingEl) {
      trendingEl.innerHTML = buildSkeletons(6);
      try {
        const res = await API.getTrending();
        const trending = res?.tracks || API.MOCK_TRENDING;
        trendingEl.innerHTML = trending.map((t, i) => buildMusicCard(t, i, trending, 'Trending Music')).join('');
        trendingEl.querySelectorAll('.music-card').forEach((el, i) => {
          el.addEventListener('click', () => Player.setQueue(trending, i, 'Trending Music'));
          el.addEventListener('keydown', e => { if (e.key === 'Enter') Player.setQueue(trending, i, 'Trending Music'); });
        });
      } catch (e) {
        trendingEl.innerHTML = API.MOCK_TRENDING.map((t, i) => buildMusicCard(t, i, API.MOCK_TRENDING, 'Trending Music')).join('');
      }
    }

    // Podcasts
    const podcastsEl = document.getElementById('top-podcasts');
    if (podcastsEl) {
      podcastsEl.innerHTML = buildSkeletons(4);
      try {
        const res = await API.getPodcasts();
        const podcasts = res?.podcasts || API.MOCK_PODCASTS;
        podcastsEl.innerHTML = podcasts.map((p, i) => buildPodcastCard(p, i)).join('');
        podcastsEl.querySelectorAll('.podcast-card').forEach((el, i) => {
          el.addEventListener('click', () => Player.setQueue(podcasts, i, 'Top Podcasts'));
          el.addEventListener('keydown', e => { if (e.key === 'Enter') Player.setQueue(podcasts, i, 'Top Podcasts'); });
        });
      } catch (e) {
        podcastsEl.innerHTML = API.MOCK_PODCASTS.map((p, i) => buildPodcastCard(p, i)).join('');
      }
    }

    loadRecentlyPlayed();
  }

  function loadRecentlyPlayed() {
    const el = document.getElementById('recent-list');
    if (!el) return;
    const recent = JSON.parse(localStorage.getItem('krishify_recent') || '[]').reverse();
    // Record artist plays from recent history
    recent.forEach(t => recordArtistPlay(t.artist));
    if (!recent.length) {
      el.innerHTML = `<p style="padding:16px;color:var(--text-muted);font-size:0.85rem;">Play something to see it here!</p>`;
      return;
    }
    el.innerHTML = recent.slice(0, 10).map((t, i) => buildTrackItem(t, i)).join('');
    bindTrackList(el, recent, 'Recently Played');
  }

  // ──────────────── Search ────────────────
  let searchTimeout = null;
  let activeFilter  = 'all';
  let lastResults   = [];

  async function handleSearch(query) {
    const q          = query.trim();
    const resultsEl  = document.getElementById('search-results');
    const browseEl   = document.getElementById('browse-categories');
    const histEl     = document.getElementById('search-history-section');
    const resultsList= document.getElementById('results-list');
    const countEl    = document.getElementById('results-count');
    const clearBtn   = document.getElementById('clear-search-btn');

    clearBtn.classList.toggle('hidden', !q);

    if (!q) {
      resultsEl.classList.add('hidden');
      browseEl.style.display = '';
      histEl && (histEl.style.display = '');
      renderSearchHistory();
      return;
    }

    resultsEl.classList.remove('hidden');
    browseEl.style.display = 'none';
    histEl && (histEl.style.display = 'none');
    resultsList.innerHTML = buildSkeletons(5, 'list');

    const { results, isMock, error } = await API.search(q, activeFilter);

    if (error === 'no_api') {
      resultsList.innerHTML = `
        <div class="empty-state" style="padding:40px 16px;">
          <div class="empty-icon">🔌</div>
          <p>API not connected</p>
          <p class="empty-sub">Go to Settings → Backend API URL</p>
        </div>`;
      countEl.textContent = '0 results'; return;
    }

    lastResults = results;
    countEl.textContent = `${results.length} result${results.length !== 1 ? 's' : ''}${isMock ? ' (demo)' : ''}`;
    resultsList.innerHTML = results.map((t, i) => {
      if (t.type === 'album') {
        const defaultGrad = pickColor(i);
        return `
          <div class="search-album-item" data-album-id="${t.id}" data-album-title="${t.title}" data-artist-name="${t.artist}" tabindex="0" role="button" aria-label="Open Album ${t.title}">
            <div class="album-item-art" style="background:${defaultGrad}">
              ${t.thumbnail
                ? `<img src="${t.thumbnail}" alt="${t.title}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />`
                : ''}
              <span style="display:none;font-size:1.5rem;">💿</span>
            </div>
            <div class="album-item-info">
              <p class="album-item-title">${t.title}</p>
              <div class="album-item-meta">
                <span class="album-item-artist-link" data-artist="${t.artist}">${t.artist}</span>
                <span class="track-badge album-badge">💿 Album</span>
              </div>
            </div>
          </div>
        `;
      }
      return buildTrackItem(t, i, true);
    }).join('');

    bindTrackList(resultsList, results.filter(t => t.type !== 'album'), `Search: "${q}"`);

    resultsList.querySelectorAll('.search-album-item').forEach(el => {
      const id = el.dataset.albumId;
      const title = el.dataset.albumTitle;
      const artist = el.dataset.artistName;
      const handler = () => showAlbumDetail(id, title, artist);
      el.addEventListener('click', e => {
        if (e.target.closest('.album-item-artist-link')) return;
        handler();
      });
      el.addEventListener('keydown', e => { if (e.key === 'Enter') handler(); });
      
      el.querySelector('.album-item-artist-link')?.addEventListener('click', e => {
        e.stopPropagation();
        showArtistProfile(artist);
      });
    });

    addToSearchHistory(q);
    applyFilter();
  }

  function applyFilter() {
    const trackItems = document.querySelectorAll('#results-list .track-item');
    trackItems.forEach(el => {
      const t = lastResults.find(r => r.id === el.dataset.trackId);
      el.style.display = (!t || activeFilter === 'all' || t.type === activeFilter) ? '' : 'none';
    });

    const albumItems = document.querySelectorAll('#results-list .search-album-item');
    albumItems.forEach(el => {
      const t = lastResults.find(r => r.id === el.dataset.albumId);
      el.style.display = (!t || activeFilter === 'all' || t.type === activeFilter) ? '' : 'none';
    });
  }

  // ──────────────── Bind track list items + context menus ────────────────
  function bindTrackList(container, tracks, context, playlistIdx = null) {
    const fallback = currentAlbumArtist || currentArtistData?.name || null;
    const enriched = enrichTracksWithArtist(tracks, fallback);

    container.querySelectorAll('.track-item').forEach((el, i) => {
      el.addEventListener('click', e => {
        if (e.target.closest('.track-menu-btn')) return;
        if (e.target.closest('.track-artist-link')) return;
        Player.setQueue(enriched, i, context);
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.target.closest('.track-menu-btn')) Player.setQueue(enriched, i, context);
      });

      el.querySelector('.track-artist-link')?.addEventListener('click', e => {
        e.stopPropagation();
        const artistName = e.currentTarget.dataset.artist;
        if (artistName && !isUnknownArtist(artistName)) showArtistProfile(artistName);
      });

      el.querySelector('.track-menu-btn')?.addEventListener('click', e => {
        e.stopPropagation();
        showContextMenu(enriched[i], e.currentTarget, enriched, i, playlistIdx);
      });
    });
  }

  // ──────────────── Search Page Init ────────────────
  function initSearchPage() {
    const input = document.getElementById('search-input');
    const clearBtn = document.getElementById('clear-search-btn');
    const grid  = document.getElementById('categories-grid');

    // Categories
    grid.innerHTML = API.CATEGORIES.map(cat => `
      <div class="category-card" data-category="${cat.id}"
           style="background:${cat.color};" tabindex="0" role="button">
        <span class="cat-emoji">${cat.emoji}</span>
        <span class="category-name">${cat.name}</span>
      </div>`).join('');

    grid.querySelectorAll('.category-card').forEach(el => {
      el.addEventListener('click', () => {
        input.value = el.querySelector('.category-name').textContent;
        handleSearch(input.value);
        input.focus();
      });
    });

    input.addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => handleSearch(input.value), 350);
    });

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { clearTimeout(searchTimeout); handleSearch(input.value); input.blur(); }
    });

    input.addEventListener('focus', () => {
      if (!input.value) renderSearchHistory();
    });

    clearBtn.addEventListener('click', () => {
      input.value = ''; handleSearch(''); input.focus();
    });

    document.querySelectorAll('.filter-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.dataset.filter;
        applyFilter();
      });
    });

    renderSearchHistory();
  }

  // ──────────────── Library Page ────────────────
  function initLibraryPage() {
    document.querySelectorAll('.lib-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.lib-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.lib-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(`lib-${tab.dataset.lib}`)?.classList.add('active');
        if (tab.dataset.lib === 'liked') loadLikedSongs();
      });
    });
  }

  function loadLikedSongs() {
    const liked = Player.getLikedSongs().reverse();
    const list  = document.getElementById('liked-list');
    const empty = document.getElementById('liked-empty');

    if (!liked.length) {
      list.innerHTML = '';
      empty?.classList.remove('hidden');
      return;
    }
    empty?.classList.add('hidden');
    list.innerHTML = liked.map((t, i) => buildTrackItem(t, i)).join('');
    bindTrackList(list, liked, 'Liked Songs');
  }

  // ──────────────── Playlists ────────────────
  let playlists = JSON.parse(localStorage.getItem('krishify_playlists') || '[]');

  function savePlaylists() {
    localStorage.setItem('krishify_playlists', JSON.stringify(playlists));
    renderPlaylists();
  }

  function renderPlaylists() {
    const list = document.getElementById('playlists-list');
    const empty = document.getElementById('playlists-empty');
    if (!list) return;

    if (!playlists.length) {
      list.innerHTML = '';
      empty?.classList.remove('hidden');
      return;
    }
    empty?.classList.add('hidden');
    list.innerHTML = playlists.map((p, i) => `
      <div class="playlist-card" data-idx="${i}">
        <div class="playlist-card-art">${p.tracks.length > 0 ? '🎵' : '📁'}</div>
        <div class="playlist-card-info">
          <h4>${p.name}</h4>
          <p>${p.tracks.length} track${p.tracks.length !== 1 ? 's' : ''}</p>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('.playlist-card').forEach((el, i) => {
      el.addEventListener('click', () => {
        showPlaylistDetail(i);
      });
    });
  }

  function showPlaylistDetail(idx) {
    const p = playlists[idx];
    if (!p) return;

    const mainView = document.getElementById('playlists-main-view');
    const detailView = document.getElementById('playlist-detail');
    const titleEl = document.getElementById('playlist-detail-title');
    const countEl = document.getElementById('playlist-detail-count');
    const listEl = document.getElementById('playlist-tracks-list');

    mainView.classList.add('hidden');
    detailView.classList.remove('hidden');

    titleEl.textContent = p.name;
    countEl.textContent = `${p.tracks.length} track${p.tracks.length !== 1 ? 's' : ''}`;

    if (!p.tracks.length) {
      listEl.innerHTML = `
        <div class="empty-state" style="padding:40px 16px;">
          <div class="empty-icon">🎵</div>
          <p>This playlist has no songs yet</p>
        </div>`;
    } else {
      listEl.innerHTML = p.tracks.map((t, i) => buildTrackItem(t, i)).join('');
      bindTrackList(listEl, p.tracks, `Playlist: ${p.name}`, idx);
    }

    // Play All button
    const playBtn = document.getElementById('playlist-play-btn');
    const newPlayBtn = playBtn.cloneNode(true);
    playBtn.parentNode.replaceChild(newPlayBtn, playBtn);
    newPlayBtn.addEventListener('click', () => {
      if (!p.tracks.length) return Player.showToast('Playlist is empty!');
      Player.setQueue(p.tracks, 0, `Playlist: ${p.name}`);
    });

    // Delete Playlist button
    const deleteBtn = document.getElementById('playlist-delete-btn');
    const newDeleteBtn = deleteBtn.cloneNode(true);
    deleteBtn.parentNode.replaceChild(newDeleteBtn, deleteBtn);
    newDeleteBtn.addEventListener('click', () => {
      const confirmModal = document.getElementById('delete-confirm-modal');
      const nameEl = document.getElementById('delete-playlist-name');
      const cancelBtn = document.getElementById('cancel-delete-btn');
      const confirmBtn = document.getElementById('confirm-delete-btn');

      nameEl.textContent = p.name;
      confirmModal.classList.remove('hidden');

      // Setup actions
      const newCancel = cancelBtn.cloneNode(true);
      cancelBtn.parentNode.replaceChild(newCancel, cancelBtn);
      newCancel.addEventListener('click', () => confirmModal.classList.add('hidden'));

      const newConfirm = confirmBtn.cloneNode(true);
      confirmBtn.parentNode.replaceChild(newConfirm, confirmBtn);
      newConfirm.addEventListener('click', () => {
        playlists.splice(idx, 1);
        savePlaylists();
        confirmModal.classList.add('hidden');
        mainView.classList.remove('hidden');
        detailView.classList.add('hidden');
        Player.showToast('Playlist deleted');
      });
    });

    // Back button
    const backBtn = document.getElementById('playlist-detail-back');
    const newBackBtn = backBtn.cloneNode(true);
    backBtn.parentNode.replaceChild(newBackBtn, backBtn);
    newBackBtn.addEventListener('click', () => {
      mainView.classList.remove('hidden');
      detailView.classList.add('hidden');
      renderPlaylists();
    });
  }

  function buildVibeCard(vibe) {
    return `
      <div class="vibe-card" data-vibe-id="${vibe.id}" style="background:${vibe.color}">
        <span class="vibe-card-emoji">${vibe.emoji}</span>
        <div class="vibe-card-content">
          <h4 class="vibe-card-name">${vibe.name}</h4>
          <p class="vibe-card-desc">${vibe.desc}</p>
        </div>
      </div>
    `;
  }

  async function showVibeDetail(vibe) {
    if (!vibe) return;

    switchTab('vibe-detail');

    const emojiEl = document.getElementById('vibe-detail-emoji');
    const titleEl = document.getElementById('vibe-detail-title');
    const descEl = document.getElementById('vibe-detail-desc');
    const listEl = document.getElementById('vibe-tracks-list');
    const bannerEl = document.getElementById('vibe-detail-banner');

    emojiEl.textContent = vibe.emoji;
    titleEl.textContent = vibe.name;
    descEl.textContent = vibe.desc;
    bannerEl.style.background = vibe.color;

    listEl.innerHTML = buildSkeletons(6, 'list');

    try {
      const { tracks } = await API.getVibes(vibe.id, 20);

      if (!tracks || !tracks.length) {
        listEl.innerHTML = `
          <div class="empty-state" style="padding:40px 16px;">
            <div class="empty-icon">🎵</div>
            <p>No tracks found for this vibe</p>
          </div>`;
        return;
      }

      listEl.innerHTML = tracks.map((t, i) => buildTrackItem(t, i)).join('');
      bindTrackList(listEl, tracks, `Vibe: ${vibe.name}`);

      // Play Mix button
      const playBtn = document.getElementById('vibe-play-btn');
      const newPlayBtn = playBtn.cloneNode(true);
      playBtn.parentNode.replaceChild(newPlayBtn, playBtn);
      newPlayBtn.addEventListener('click', () => {
        Player.setQueue(tracks, 0, `Vibe: ${vibe.name}`);
      });

      // Save to Library button
      const saveBtn = document.getElementById('vibe-save-btn');
      const newSaveBtn = saveBtn.cloneNode(true);
      saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
      newSaveBtn.addEventListener('click', () => {
        const playlistName = `${vibe.emoji} ${vibe.name} Mix`;
        const existing = playlists.find(p => p.name === playlistName);
        if (existing) {
          Player.showToast(`"${vibe.name} Mix" already in library!`);
          return;
        }
        playlists.push({
          id: Date.now().toString(),
          name: playlistName,
          tracks: [...tracks]
        });
        savePlaylists();
        Player.showToast(`Saved "${vibe.name} Mix" to library!`);
      });

    } catch (err) {
      listEl.innerHTML = `<p style="padding:16px;color:red;font-size:0.85rem;">Failed to load vibe tracks: ${err.message}</p>`;
    }
  }

  function initVibeDetailPage() {
    document.getElementById('vibe-detail-back')?.addEventListener('click', () => {
      switchTab('home');
    });
  }

  let currentAlbumTracks = [];
  let currentAlbumId = null;

  async function showAlbumDetail(albumId, albumTitle, artistName) {
    if (!albumId) return;
    const activePage = document.querySelector('.page.active')?.id;
    if (activePage === 'page-artist-albums') lastViewBeforeAlbum = 'artist-albums';
    else if (activePage === 'page-artist-profile') lastViewBeforeAlbum = 'artist-profile';
    else lastViewBeforeAlbum = 'search';

    currentAlbumId = albumId;
    currentAlbumArtist = artistName || currentArtistData?.name || null;

    switchTab('album-detail');

    const resolvedArtist = resolveArtistName(artistName, currentArtistData?.name);

    const titleEl = document.getElementById('album-detail-title');
    const artistEl = document.getElementById('album-detail-artist');
    const metaEl = document.getElementById('album-detail-meta');
    const listEl = document.getElementById('album-tracks-list');
    const artEl = document.getElementById('album-detail-art');
    const bannerEl = document.getElementById('album-detail-banner');

    titleEl.textContent = albumTitle;
    artistEl.innerHTML = `<span class="track-artist-link" data-artist="${resolvedArtist}">${resolvedArtist}</span>`;
    metaEl.textContent = 'Loading tracks...';
    listEl.innerHTML = buildSkeletons(6, 'list');
    artEl.innerHTML = '<span style="font-size: 2.8rem;">💿</span>';

    artistEl.querySelector('.track-artist-link')?.addEventListener('click', e => {
      e.stopPropagation();
      showArtistProfile(resolvedArtist);
    });

    try {
      const { tracks: rawTracks } = await API.getAlbumTracks(albumId, resolvedArtist);
      const tracks = enrichTracksWithArtist(rawTracks, resolvedArtist);
      currentAlbumTracks = tracks;

      metaEl.textContent = `${tracks.length} track${tracks.length !== 1 ? 's' : ''}`;

      if (!tracks || !tracks.length) {
        listEl.innerHTML = `
          <div class="empty-state" style="padding:40px 16px;">
            <div class="empty-icon">💿</div>
            <p>No tracks found in this album</p>
          </div>`;
        return;
      }

      if (tracks[0] && tracks[0].thumbnail) {
        artEl.innerHTML = `<img src="${tracks[0].thumbnail}" alt="${albumTitle}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" onerror="this.style.display='none';this.parentElement.innerHTML='<span style=\\'font-size:2.8rem\\'>💿</span>';" />`;
      }

      listEl.innerHTML = tracks.map((t, i) => buildTrackItem(t, i, false, resolvedArtist)).join('');
      bindTrackList(listEl, tracks, `Album: ${albumTitle}`);

      // Play Album
      const playBtn = document.getElementById('album-play-btn');
      const newPlayBtn = playBtn.cloneNode(true);
      playBtn.parentNode.replaceChild(newPlayBtn, playBtn);
      newPlayBtn.addEventListener('click', () => {
        Player.setQueue(tracks, 0, `Album: ${albumTitle}`);
      });

      // Save to Library
      const saveBtn = document.getElementById('album-save-btn');
      const newSaveBtn = saveBtn.cloneNode(true);
      saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
      newSaveBtn.addEventListener('click', () => {
        const playlistName = `💿 ${albumTitle}`;
        const existing = playlists.find(p => p.name === playlistName);
        if (existing) {
          Player.showToast(`"${albumTitle}" already in library!`);
          return;
        }
        playlists.push({
          id: Date.now().toString(),
          name: playlistName,
          tracks: [...tracks]
        });
        savePlaylists();
        Player.showToast(`Saved "${albumTitle}" to library!`);
      });

    } catch (err) {
      listEl.innerHTML = `<p style="padding:16px;color:#ff6b6b;font-size:0.85rem;">Failed to load album tracks: ${err.message}</p>`;
    }
  }

  function initAlbumDetailPage() {
    document.getElementById('album-detail-back')?.addEventListener('click', () => {
      switchTab(lastViewBeforeAlbum);
    });
  }

  async function showArtistAllAlbums(artistName, channelUrl = null) {
    switchTab('artist-albums');

    const titleEl = document.getElementById('artist-albums-page-title');
    titleEl.textContent = `All Albums — ${artistName}`;

    const gridEl = document.getElementById('artist-all-albums-grid');
    gridEl.innerHTML = buildSkeletons(12, 'card');

    try {
      const { releases, count } = await API.getArtistReleases(artistName, channelUrl, 100, true);
      currentArtistReleases = releases || [];

      if (!releases || !releases.length) {
        gridEl.innerHTML = `<p style="padding:16px;color:var(--text-muted);font-size:0.85rem;">No albums found</p>`;
        return;
      }

      titleEl.textContent = `All Albums — ${artistName} (${count || releases.length})`;

      gridEl.innerHTML = releases.map((a, i) => buildAlbumCard({ ...a, artist: a.artist || artistName }, i)).join('');
      
      gridEl.querySelectorAll('.album-card').forEach(card => {
        const albumId = card.dataset.albumId;
        const albumTitle = card.dataset.albumTitle;
        const handler = () => showAlbumDetail(albumId, albumTitle, artistName);
        card.addEventListener('click', handler);
        card.addEventListener('keydown', e => { if (e.key === 'Enter') handler(); });
      });

    } catch (err) {
      gridEl.innerHTML = `<p style="padding:16px;color:#ff6b6b;font-size:0.85rem;">Failed to load releases: ${err.message}</p>`;
    }
  }

  function initArtistAllAlbumsPage() {
    document.getElementById('artist-albums-back')?.addEventListener('click', () => {
      switchTab('artist-profile');
    });
  }

  function setupPlayerIntegrations() {
    const optionsBtn = document.getElementById('npm-options-btn');
    optionsBtn?.addEventListener('mousedown', e => e.stopPropagation());
    optionsBtn?.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      const track = Player.currentTrack;
      if (!track) {
        Player.showToast('No track playing');
        return;
      }
      const resolved = { ...track, artist: resolveTrackArtist(track) };
      const queue = (Player.state.queue || []).map(t => ({ ...t, artist: resolveTrackArtist(t) }));
      const idx   = Player.state.queueIndex || 0;
      showContextMenu(resolved, e.currentTarget, queue, idx);
    });

    const npmArtist = document.getElementById('npm-artist');
    if (npmArtist) {
      npmArtist.style.cursor = 'pointer';
      npmArtist.addEventListener('click', e => {
        e.stopPropagation();
        const artist = resolveTrackArtist(Player.currentTrack);
        if (artist && !isUnknownArtist(artist)) {
          Player.closeModal();
          showArtistProfile(artist);
        }
      });
    }

    const npbArtist = document.getElementById('npb-artist');
    if (npbArtist) {
      npbArtist.style.cursor = 'pointer';
      npbArtist.addEventListener('click', e => {
        e.stopPropagation();
        const artist = resolveTrackArtist(Player.currentTrack);
        if (artist && !isUnknownArtist(artist)) {
          showArtistProfile(artist);
        }
      });
    }

    // Queue Clear
    const queueClearBtn = document.getElementById('queue-clear-btn');
    queueClearBtn?.addEventListener('click', e => {
      e.stopPropagation();
      Player.clearQueue();
    });
  }

  // ──────────────── EQ & Lyrics Modules ────────────────
  function initEqualizerAndLyrics() {
    const eqModal = document.getElementById('eq-modal');
    const closeEqBtn = document.getElementById('close-eq-btn');
    const lyricsContainer = document.getElementById('npm-lyrics-container');
    const lyricsCloseBtn = document.getElementById('lyrics-close-btn');

    document.querySelectorAll('.eq-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.eq-preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Player.setEqPreset(btn.dataset.preset);
      });
    });

    closeEqBtn?.addEventListener('click', () => eqModal?.classList.add('hidden'));
    lyricsCloseBtn?.addEventListener('click', () => lyricsContainer?.classList.add('hidden'));

    // Audio timeupdate -> scroll synced lyrics
    document.getElementById('audio-engine')?.addEventListener('timeupdate', () => {
      if (!lyricsContainer || lyricsContainer.classList.contains('hidden')) return;
      const curTime = document.getElementById('audio-engine').currentTime;
      document.querySelectorAll('.lyric-line').forEach(line => {
        const time = parseFloat(line.dataset.time || 0);
        if (curTime >= time) {
          document.querySelectorAll('.lyric-line').forEach(l => l.classList.remove('active'));
          line.classList.add('active');
        }
      });
    });
  }

  async function openLyricsDrawer() {
    const container = document.getElementById('npm-lyrics-container');
    const content = document.getElementById('lyrics-content');
    if (!container || !content) return;
    container.classList.remove('hidden');
    const track = Player.currentTrack;
    if (!track) {
      content.innerHTML = '<p class="lyrics-loading">No track playing</p>';
      return;
    }
    content.innerHTML = '<p class="lyrics-loading">Fetching synced lyrics...</p>';
    const lyrics = await API.getLyrics(track);
    if (Array.isArray(lyrics)) {
      content.innerHTML = lyrics.map(l => `<div class="lyric-line" data-time="${l.time}">${l.text}</div>`).join('');
    } else {
      content.innerHTML = `<p class="lyric-line active">${lyrics || 'No lyrics available'}</p>`;
    }
  }

  function openEqualizerModal() {
    document.getElementById('eq-modal')?.classList.remove('hidden');
  }

  function openAudioSettingsModal() {
    document.getElementById('audio-settings-modal')?.classList.remove('hidden');
  }

  function initAudioSettingsModal() {
    const modal = document.getElementById('audio-settings-modal');
    const closeBtn = document.getElementById('close-audio-opts-btn');

    // Quality options
    document.querySelectorAll('#audio-quality-opts .audio-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#audio-quality-opts .audio-chip-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Player.showToast(`🎧 Quality set to ${btn.textContent}`);
      });
    });

    // Speed options
    document.querySelectorAll('#audio-speed-opts .audio-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#audio-speed-opts .audio-chip-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const speed = parseFloat(btn.dataset.speed || 1.0);
        const audio = document.getElementById('audio-engine');
        if (audio) audio.playbackRate = speed;
        Player.showToast(`⚡ Speed: ${speed}x`);
      });
    });

    // Crossfade options
    document.querySelectorAll('#audio-crossfade-opts .audio-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#audio-crossfade-opts .audio-chip-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Player.setCrossfade(btn.dataset.crossfade);
      });
    });

    // Enhancers & 3D Spatial
    document.getElementById('enhancer-spatial')?.addEventListener('change', e => {
      Player.toggleSpatialAudio(e.target.checked);
    });
    document.getElementById('enhancer-bass')?.addEventListener('change', e => {
      Player.setEqPreset(e.target.checked ? 'bass' : 'flat');
    });
    document.getElementById('enhancer-vocal')?.addEventListener('change', e => {
      Player.setEqPreset(e.target.checked ? 'vocal' : 'flat');
    });
    document.getElementById('enhancer-treble')?.addEventListener('change', e => {
      Player.setEqPreset(e.target.checked ? 'rock' : 'flat');
    });

    closeBtn?.addEventListener('click', () => modal?.classList.add('hidden'));
  }

  // ──────────────── Category Filter Pills ────────────────
  function initCategoryPills() {
    const pills = document.querySelectorAll('.cat-pill');
    pills.forEach(pill => {
      pill.addEventListener('click', async () => {
        pills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');

        const filter = pill.dataset.filter;
        Player.showToast(`🔍 Filter: ${pill.textContent}`);

        const trendingEl = document.getElementById('trending-music');
        if (!trendingEl) return;

        if (filter === 'all') {
          await loadHomePage();
        } else if (filter === 'podcasts') {
          switchTab('search');
          renderSearchResults({ results: API.MOCK_PODCASTS, isMock: true }, 'podcasts');
        } else {
          trendingEl.innerHTML = buildSkeletons(6, 'card');
          const res = await API.getVibes(filter, 12);
          trendingEl.innerHTML = (res.tracks || API.MOCK_TRENDING).map((t, i) => buildMusicCard(t, i, res.tracks || API.MOCK_TRENDING, 'Category Hits')).join('');
          bindTrackCards(trendingEl, res.tracks || API.MOCK_TRENDING, 'Category Hits');
        }
      });
    });
  }

  // ──────────────── Fullscreen Visualizer ────────────────
  function openFullscreenVisualizer() {
    const modal = document.getElementById('fullscreen-viz-modal');
    const closeBtn = document.getElementById('fs-viz-close-btn');
    const titleEl = document.getElementById('fs-viz-title');
    const artistEl = document.getElementById('fs-viz-artist');

    if (!modal) return;
    modal.classList.remove('hidden');

    const cur = Player.currentTrack;
    if (cur) {
      if (titleEl) titleEl.textContent = cur.title;
      if (artistEl) artistEl.textContent = cur.artist;
    }

    closeBtn?.addEventListener('click', () => modal.classList.add('hidden'));
  }

  window.openLyricsDrawer = openLyricsDrawer;
  window.openEqualizerModal = openEqualizerModal;
  window.openAudioSettingsModal = openAudioSettingsModal;
  window.openFullscreenVisualizer = openFullscreenVisualizer;

  function initPWABanner() {
    const banner = document.getElementById('pwa-install-banner');
    const installBtn = document.getElementById('pwa-install-btn');
    const dismissBtn = document.getElementById('pwa-dismiss-btn');

    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      if (!localStorage.getItem('krishify_pwa_dismissed')) {
        banner?.classList.remove('hidden');
      }
    });

    installBtn?.addEventListener('click', async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') Player.showToast('🚀 Krishify installed!');
        deferredPrompt = null;
      }
      banner?.classList.add('hidden');
    });

    dismissBtn?.addEventListener('click', () => {
      banner?.classList.add('hidden');
      localStorage.setItem('krishify_pwa_dismissed', 'true');
    });
  }

  function initPlaylistModals() {
    const modal = document.getElementById('playlist-modal');
    const input = document.getElementById('playlist-name-input');
    const addModal = document.getElementById('add-to-playlist-modal');

    // Create Modal
    document.getElementById('create-playlist-btn')?.addEventListener('click', () => {
      input.value = ''; modal.classList.remove('hidden'); input.focus();
    });
    document.getElementById('create-first-playlist')?.addEventListener('click', () => {
      input.value = ''; modal.classList.remove('hidden'); input.focus();
    });
    document.getElementById('cancel-playlist-btn')?.addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('confirm-playlist-btn')?.addEventListener('click', () => {
      const name = input.value.trim();
      if (!name) return Player.showToast('Please enter a name');
      playlists.push({ id: Date.now().toString(), name, tracks: [] });
      savePlaylists();
      modal.classList.add('hidden');
      Player.showToast(`Created "${name}"`);
    });

    // Add To Playlist Modal
    document.getElementById('close-add-playlist-btn')?.addEventListener('click', () => addModal.classList.add('hidden'));
  }

  let pendingTrackToAdd = null;
  window.openAddToPlaylistModal = function(track) {
    if (!playlists.length) return Player.showToast('Create a playlist first!');
    pendingTrackToAdd = track;
    const list = document.getElementById('add-to-playlist-list');
    const addModal = document.getElementById('add-to-playlist-modal');
    list.innerHTML = playlists.map((p, i) => `
      <div class="playlist-list-item" data-idx="${i}">${p.name} (${p.tracks.length} tracks)</div>
    `).join('');

    list.querySelectorAll('.playlist-list-item').forEach((el, i) => {
      el.addEventListener('click', () => {
        const p = playlists[i];
        if (!p.tracks.find(t => t.id === track.id)) {
          p.tracks.push(track);
          savePlaylists();
          Player.showToast(`Added to ${p.name}`);
        } else {
          Player.showToast(`Already in ${p.name}`);
        }
        addModal.classList.add('hidden');
      });
    });
    addModal.classList.remove('hidden');
  };

  // ──────────────── Settings Page ────────────────
  function initSettingsPage() {
    const settingApi     = document.getElementById('setting-api');
    const apiInputWrapper= document.getElementById('api-input-wrapper');
    const apiUrlInput    = document.getElementById('api-url-input');
    const apiUrlDisplay  = document.getElementById('api-url-display');
    const saveApiBtn     = document.getElementById('save-api-btn');

    const saved = API.getBaseUrl();
    if (saved) { apiUrlDisplay.textContent = saved.replace(/https?:\/\//, ''); apiUrlInput.value = saved; }

    settingApi.addEventListener('click', () => {
      apiInputWrapper.classList.toggle('hidden');
      if (!apiInputWrapper.classList.contains('hidden')) apiUrlInput.focus();
    });

    saveApiBtn.addEventListener('click', () => {
      const url = apiUrlInput.value.trim();
      if (!url) { Player.showToast('Please enter a URL'); return; }
      if (!url.startsWith('http')) { Player.showToast('URL must start with http://'); return; }
      API.setBaseUrl(url);
      apiUrlDisplay.textContent = url.replace(/https?:\/\//, '');
      apiInputWrapper.classList.add('hidden');
      Player.showToast('✅ API saved! Refreshing...');
      setTimeout(loadHomePage, 500);
    });

    document.getElementById('clear-cache-btn-setting')?.addEventListener('click', async () => {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
        Player.showToast('🗑️ Cache cleared!');
      }
    });

    document.getElementById('setting-quality')?.addEventListener('click', () => {
      const el = document.getElementById('quality-value');
      const opts = ['Low', 'Medium', 'High'];
      el.textContent = opts[(opts.indexOf(el.textContent) + 1) % opts.length];
      Player.showToast(`Audio quality: ${el.textContent}`);
    });

    document.getElementById('notification-btn')?.addEventListener('click', async () => {
      if ('Notification' in window) {
        const p = await Notification.requestPermission();
        Player.showToast(p === 'granted' ? '🔔 Notifications on' : '🔕 Notifications blocked');
      }
    });
  }

  // ──────────────── Navigation ────────────────
  function switchTab(name) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(`page-${name}`)?.classList.add('active');

    const titles = {
      home: getGreeting(),
      search: 'Search',
      library: 'Your Library',
      settings: 'Settings',
      'vibe-detail': 'Vibes',
      'discovery-detail': '',
      'artist-profile': '',
      'album-detail': '',
      'artist-albums': ''
    };
    document.getElementById('page-title').textContent = titles[name] || 'Krishify';

    if (name === 'library') {
      document.getElementById('playlists-main-view')?.classList.remove('hidden');
      document.getElementById('playlist-detail')?.classList.add('hidden');
      loadLikedSongs();
      renderPlaylists();
    }
    if (name === 'home')    loadRecentlyPlayed();
    if (name === 'search')  renderSearchHistory();
  }

  function initNav() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  // ──────────────── PWA Install ────────────────
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredInstall = e;
    setTimeout(() => deferredInstall && Player.showToast('📲 Install Krishify as an app!', 5000), 5000);
  });

  // ──────────────── Handle URL Params ────────────────
  function handleUrlParams() {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (['home','search','library','settings'].includes(tab)) switchTab(tab);
  }

  // ──────────────── Service Worker ────────────────
  async function registerSW() {
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.register('sw.js');
        console.log('[SW] Registered:', reg.scope);
      } catch (e) { console.warn('[SW] Skipped or failed:', e.message); }
    }
  }

  // ──────────────── Splash ────────────────
  function hideSplash() {
    const splash = document.getElementById('splash-screen');
    const app    = document.getElementById('app');
    if (!splash || splash.style.display === 'none') return;
    splash.classList.add('fade-out');
    setTimeout(() => { splash.style.display = 'none'; app?.classList.remove('hidden'); }, 300);
  }

  // ──────────────── Boot ────────────────
  async function boot() {
    // Guaranteed instant splash dismiss after max 500ms fallback
    setTimeout(hideSplash, 500);

    Player.init();
    initNav();
    initSearchPage();
    initLibraryPage();
    initPlaylistModals();
    initVibeDetailPage();
    initDiscoveryDetailPage();
    initArtistProfilePage();
    initAlbumDetailPage();
    initArtistAllAlbumsPage();
    setupPlayerIntegrations();
    initEqualizerAndLyrics();
    initAudioSettingsModal();
    initCategoryPills();
    initPWABanner();
    renderPlaylists();
    initSettingsPage();
    handleUrlParams();
    registerSW();
    
    // Fast boot: load homepage and immediately reveal app
    loadHomePage().then(() => hideSplash()).catch(() => hideSplash());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
