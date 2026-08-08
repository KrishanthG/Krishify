// ============================================================
// Krishify PWA – Core Audio Player Engine v2.0
// Features: HTML5 Audio, Media Session API, Web Audio API
//           Visualizer, Speed Control, Sleep Timer,
//           Dynamic Color Extraction, Queue Management
// Built by Krishanth G
// ============================================================

const Player = (() => {
  // ──────────────── State ────────────────
  const state = {
    currentTrack: null,
    queue: [],
    history: [],
    queueIndex: -1,
    isPlaying: false,
    isShuffle: false,
    repeatMode: 'none',    // 'none' | 'all' | 'one'
    volume: 0.8,
    currentTime: 0,
    duration: 0,
    isLoading: false,
    isLiked: false,
    playbackRate: 1.0,
    sleepTimer: null,
    sleepMinutes: 0,
    currentContext: 'Trending Music',
    dominantColor: '#1DB954',
  };

  let likedSongs = JSON.parse(localStorage.getItem('krishify_liked') || '[]');

  // ──────────────── DOM References ────────────────
  const audio = document.getElementById('audio-engine');

  // Mini bar
  const npBar            = document.getElementById('now-playing-bar');
  const npbTitle         = document.getElementById('npb-title');
  const npbArtist        = document.getElementById('npb-artist');
  const npbArtwork       = document.getElementById('npb-artwork');
  const npbPlayBtn       = document.getElementById('npb-play-btn');
  const npbPlayIcon      = document.getElementById('npb-play-icon');
  const npbNextBtn       = document.getElementById('npb-next-btn');
  const npbLikeBtn       = document.getElementById('npb-like-btn');
  const npbProgressFill  = document.getElementById('npb-progress-fill');

  // Full modal
  const modal            = document.getElementById('now-playing-modal');
  const npmCloseBtn      = document.getElementById('npm-close-btn');
  const npmTitle         = document.getElementById('npm-title');
  const npmArtist        = document.getElementById('npm-artist');
  const npmArtwork       = document.getElementById('npm-artwork');
  const npmArtImg        = document.getElementById('npm-art-img');
  const npmArtworkGlow   = document.getElementById('npm-artwork-glow');
  const npmContextSource = document.getElementById('npm-context-source');
  const npmPlayBtn       = document.getElementById('npm-play-btn');
  const npmPlayIcon      = document.getElementById('npm-play-icon');
  const npmPrevBtn       = document.getElementById('npm-prev-btn');
  const npmNextBtn       = document.getElementById('npm-next-btn');
  const npmShuffleBtn    = document.getElementById('npm-shuffle-btn');
  const npmRepeatBtn     = document.getElementById('npm-repeat-btn');
  const npmLikeBtn       = document.getElementById('npm-like-btn');
  const npmLikeIcon      = document.getElementById('npm-like-icon');
  const npmSeekbar       = document.getElementById('npm-seekbar');
  const npmCurrentTime   = document.getElementById('npm-current-time');
  const npmDuration      = document.getElementById('npm-duration');
  const npmVolume        = document.getElementById('npm-volume');
  const queueList        = document.getElementById('queue-list');
  const queueCount       = document.getElementById('queue-count');
  const vinylDisc        = document.querySelector('.vinyl-disc');

  // Extra controls (injected dynamically)
  let speedBtn, sleepBtn, lyricsBtn, visualizerCanvas;

  // ──────────────── Web Audio API Visualizer, Equalizer & Spatial ────────────────
  let audioCtx = null, analyser = null, source = null, gainNode = null, pannerNode = null;
  let eqFilters = []; // 5-band Equalizer: 60Hz, 230Hz, 910Hz, 4kHz, 14kHz
  let visualizerRAF = null, fsVisualizerRAF = null;
  let visualizerStyle = 'bars'; // 'bars' | 'wave' | 'pulse'
  let crossfadeSec = 0;
  let spatialAudioEnabled = false;
  const BAR_COUNT = 32;

  const EQ_PRESETS = {
    flat:  [0, 0, 0, 0, 0],
    bass:  [7, 5, 0, -2, -3],
    vocal: [-2, 3, 6, 3, -1],
    pop:   [-1, 2, 5, 2, -2],
    rock:  [5, 3, -1, 3, 5]
  };
  let currentEqPreset = 'flat';

  function initAudioContext() {
    if (audioCtx) return;
    try {
      audioCtx   = new (window.AudioContext || window.webkitAudioContext)();
      analyser   = audioCtx.createAnalyser();
      gainNode   = audioCtx.createGain();
      pannerNode = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;

      analyser.fftSize = BAR_COUNT * 2;
      analyser.smoothingTimeConstant = 0.8;
      
      source = audioCtx.createMediaElementSource(audio);

      // Create 5-band EQ filters
      const freqs = [60, 230, 910, 4000, 14000];
      eqFilters = freqs.map(freq => {
        const filter = audioCtx.createBiquadFilter();
        filter.type = freq <= 60 ? 'lowshelf' : (freq >= 14000 ? 'highshelf' : 'peaking');
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });

      // Connect: source -> EQ filters -> gainNode -> [pannerNode] -> analyser -> destination
      let node = source;
      eqFilters.forEach(f => {
        node.connect(f);
        node = f;
      });
      node.connect(gainNode);
      if (pannerNode) {
        gainNode.connect(pannerNode);
        pannerNode.connect(analyser);
      } else {
        gainNode.connect(analyser);
      }
      analyser.connect(audioCtx.destination);
    } catch (e) {
      console.warn('[Audio Engine] Web Audio API initialization skipped:', e.message);
    }
  }

  function setCrossfade(sec) {
    crossfadeSec = parseInt(sec, 10) || 0;
    showToast(crossfadeSec > 0 ? `🎛️ Crossfade: ${crossfadeSec}s` : `🎛️ Crossfade: Off (Gapless)`);
  }

  function toggleSpatialAudio(enable) {
    spatialAudioEnabled = enable;
    if (pannerNode && audioCtx) {
      pannerNode.pan.setTargetAtTime(enable ? 0.35 : 0, audioCtx.currentTime, 0.2);
    }
    showToast(enable ? '🎧 3D Spatial Audio Enabled' : '🎧 3D Spatial Audio Off');
  }

  function setEqPreset(presetName) {
    if (!EQ_PRESETS[presetName]) return;
    currentEqPreset = presetName;
    const gains = EQ_PRESETS[presetName];
    if (eqFilters.length === 5 && audioCtx) {
      gains.forEach((g, idx) => {
        if (eqFilters[idx]) eqFilters[idx].gain.setTargetAtTime(g, audioCtx.currentTime, 0.1);
      });
    }
    showToast(`🎛️ Equalizer: ${presetName.toUpperCase()}`);
  }

  function switchVisualizerStyle() {
    const styles = ['bars', 'wave', 'pulse'];
    const idx = (styles.indexOf(visualizerStyle) + 1) % styles.length;
    visualizerStyle = styles[idx];
    showToast(`🎨 Visualizer Mode: ${visualizerStyle.toUpperCase()}`);
  }

  function startVisualizer() {
    if (!analyser || !visualizerCanvas) return;
    const ctx    = visualizerCanvas.getContext('2d');
    const W      = visualizerCanvas.width;
    const H      = visualizerCanvas.height;
    const data   = new Uint8Array(analyser.frequencyBinCount);

    function draw() {
      visualizerRAF = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, W, H);

      const color = state.dominantColor || '#1DB954';

      if (visualizerStyle === 'wave') {
        ctx.beginPath();
        ctx.lineWidth = 3;
        ctx.strokeStyle = color;
        const sliceW = W / data.length;
        let x = 0;
        for (let i = 0; i < data.length; i++) {
          const v = data[i] / 128.0;
          const y = (v * H) / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceW;
        }
        ctx.stroke();
      } else if (visualizerStyle === 'pulse') {
        let avg = 0;
        for (let i = 0; i < data.length; i++) avg += data[i];
        avg = avg / data.length;
        const radius = (avg / 255) * (Math.min(W, H) / 3) + 20;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, radius, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(color, 0.4);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else {
        // Default Bars
        const barW = W / data.length;
        for (let i = 0; i < data.length; i++) {
          const pct  = data[i] / 255;
          const barH = pct * H;
          const alpha= 0.4 + pct * 0.6;
          ctx.fillStyle = hexToRgba(color, alpha);
          const x = i * barW;
          ctx.beginPath();
          ctx.roundRect(x + 1, H - barH, barW - 2, barH, 2);
          ctx.fill();
        }
      }
    }
    draw();
  }

  function stopVisualizer() {
    if (visualizerRAF) { cancelAnimationFrame(visualizerRAF); visualizerRAF = null; }
    if (visualizerCanvas) {
      const ctx = visualizerCanvas.getContext('2d');
      ctx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
    }
  }

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ──────────────── Dynamic Color from Thumbnail ────────────────
  function extractDominantColor(imgUrl) {
    return new Promise((resolve) => {
      if (!imgUrl) { resolve('#1DB954'); return; }
      const img    = new Image();
      img.crossOrigin = 'anonymous';
      img.onload   = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 10;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, 10, 10);
          const d = ctx.getImageData(0, 0, 10, 10).data;
          // Average color
          let r = 0, g = 0, b = 0, cnt = 0;
          for (let i = 0; i < d.length; i += 4) {
            r += d[i]; g += d[i+1]; b += d[i+2]; cnt++;
          }
          r = Math.floor(r/cnt); g = Math.floor(g/cnt); b = Math.floor(b/cnt);
          // Boost saturation: push away from grey
          const max = Math.max(r,g,b), min = Math.min(r,g,b);
          if (max - min < 20) { resolve('#1DB954'); return; }
          resolve(`rgb(${r},${g},${b})`);
        } catch { resolve('#1DB954'); }
      };
      img.onerror = () => resolve('#1DB954');
      img.src = imgUrl;
    });
  }

  function applyDynamicColor(color) {
    state.dominantColor = color;
    const modalBg = document.getElementById('npm-bg-blur');
    if (modalBg) {
      modalBg.style.background =
        `radial-gradient(ellipse at 50% 20%, ${hexOrRgbWithAlpha(color, 0.25)} 0%, transparent 65%)`;
    }
    if (npmArtworkGlow) {
      npmArtworkGlow.style.background =
        `radial-gradient(circle, ${hexOrRgbWithAlpha(color, 0.4)} 0%, transparent 70%)`;
    }
  }

  function hexOrRgbWithAlpha(color, alpha) {
    if (color.startsWith('#')) return hexToRgba(color, alpha);
    // rgb(...) → rgba(...)
    return color.replace('rgb(', 'rgba(').replace(')', `,${alpha})`);
  }

  // ──────────────── Format Time ────────────────
  function formatTime(s) {
    if (isNaN(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60);
    return `${m}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
  }

  // ──────────────── Play Track ────────────────
  async function playTrack(track, context = 'Trending Music') {
    if (!track) return;
    state.isLoading  = true;
    state.currentTrack = track;
    state.isLiked    = likedSongs.some(t => t.id === track.id);
    state.currentContext = context;

    updateAllUI(track, context);
    showBar();

    try {
      let streamUrl = track.streamUrl || '';

      if (!streamUrl && API.getBaseUrl()) {
        streamUrl = await API.getStreamUrl(track.id);
      }

      if (!streamUrl) {
        showToast('⚙️ Set API URL in Settings to stream audio');
        state.isLoading = false;
        updateMediaSession(track);
        return;
      }

      // Init Web Audio once (needs user gesture — playing is a gesture)
      initAudioContext();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();

      audio.src      = streamUrl;
      audio.volume   = state.volume;
      audio.playbackRate = state.playbackRate;

      await audio.play();
      state.isPlaying = true;
      state.isLoading = false;
      updatePlayUI(true);
      updateMediaSession(track);
      addToHistory(track);

      if (vinylDisc) vinylDisc.classList.add('spinning');
      startVisualizer();

      // Extract thumbnail color
      if (track.thumbnail) {
        const color = await extractDominantColor(track.thumbnail);
        applyDynamicColor(color);
      } else {
        applyDynamicColor('#1DB954');
      }

    } catch (err) {
      state.isPlaying = false;
      state.isLoading = false;
      updatePlayUI(false);

      if (err.name === 'NotAllowedError') {
        showToast('Tap play to start');
      } else if (err.name === 'AbortError') {
        // Intentional – do nothing
      } else {
        // Silently skip to next
        console.warn('[Player] Skipping unavailable track:', track.title, err.message);
        setTimeout(playNext, 800);
      }
    }
  }

  // ──────────────── Audio Events ────────────────
  audio.addEventListener('timeupdate', () => {
    state.currentTime = audio.currentTime;
    state.duration    = audio.duration || 0;
    const pct = state.duration > 0 ? (state.currentTime / state.duration) * 100 : 0;

    if (!seekbarDragging) {
      npmSeekbar.value = pct;
      npmSeekbar.style.background =
        `linear-gradient(to right, var(--accent) ${pct}%, #333 ${pct}%)`;
    }
    npbProgressFill.style.width = `${pct}%`;
    npmCurrentTime.textContent   = formatTime(state.currentTime);
    npmDuration.textContent      = formatTime(state.duration);

    if ('mediaSession' in navigator && state.duration > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration:     state.duration,
          playbackRate: audio.playbackRate,
          position:     state.currentTime,
        });
      } catch {}
    }

    // Sleep timer countdown
    if (state.sleepTimer && sleepBtn) {
      const remaining = Math.ceil((state.sleepTimer - Date.now()) / 60000);
      if (remaining > 0) {
        sleepBtn.title = `Sleep in ${remaining}m`;
      }
    }
  });

  audio.addEventListener('ended', handleTrackEnd);

  audio.addEventListener('waiting', () => {
    state.isLoading = true;
    // Show subtle loading in artwork
    npmArtwork?.classList.add('loading');
  });

  audio.addEventListener('canplay', () => {
    state.isLoading = false;
    npmArtwork?.classList.remove('loading');
  });

  audio.addEventListener('error', () => {
    state.isLoading = false;
    if (state.currentTrack) {
      console.warn('[Player] Audio error – auto-skipping');
      setTimeout(playNext, 600);
    }
  });

  // ──────────────── Track End ────────────────
  async function handleTrackEnd() {
    if (state.repeatMode === 'one') { audio.currentTime = 0; audio.play(); return; }

    if (state.queueIndex < state.queue.length - 1) {
      playNext();
    } else if (state.repeatMode === 'all') {
      state.queueIndex = -1; playNext();
    } else {
      // Autoplay: fetch related
      if (state.currentTrack && API.getBaseUrl()) {
        try {
          const { tracks } = await API.getRelated(state.currentTrack.id, 5);
          if (tracks?.length) { setQueue(tracks, 0, 'Auto Queue'); return; }
        } catch {}
      }
      state.isPlaying = false;
      updatePlayUI(false);
      stopVisualizer();
      if (vinylDisc) vinylDisc.classList.remove('spinning');
    }
  }

  // ──────────────── Play / Pause ────────────────
  function togglePlay() {
    if (!state.currentTrack) return;
    if (state.isPlaying) {
      audio.pause();
      state.isPlaying = false;
      stopVisualizer();
      if (vinylDisc) vinylDisc.classList.remove('spinning');
    } else {
      if (audio.src) {
        if (audioCtx?.state === 'suspended') audioCtx.resume();
        audio.play()
          .then(() => {
            state.isPlaying = true;
            if (vinylDisc) vinylDisc.classList.add('spinning');
            startVisualizer();
          })
          .catch(console.error);
      } else {
        playTrack(state.currentTrack, state.currentContext);
        return;
      }
    }
    updatePlayUI(state.isPlaying);
    updateMediaSession(state.currentTrack);
  }

  // ──────────────── Next / Prev ────────────────
  function playNext() {
    if (!state.queue.length) return;
    state.queueIndex = state.isShuffle
      ? Math.floor(Math.random() * state.queue.length)
      : Math.min(state.queueIndex + 1, state.queue.length - 1);
    if (state.queue[state.queueIndex]) {
      playTrack(state.queue[state.queueIndex], state.currentContext);
    }
  }

  function playPrev() {
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    if (state.history.length > 1) {
      state.history.pop();
      const prev = state.history[state.history.length - 1];
      if (prev) playTrack(prev, state.currentContext);
    } else {
      state.queueIndex = Math.max(0, state.queueIndex - 1);
      if (state.queue[state.queueIndex]) {
        playTrack(state.queue[state.queueIndex], state.currentContext);
      }
    }
  }

  // ──────────────── Queue ────────────────
  function setQueue(tracks, startIndex = 0, context = 'Queue') {
    state.queue        = [...tracks];
    state.queueIndex   = startIndex;
    state.currentContext = context;
    renderQueue();
    playTrack(tracks[startIndex], context);
  }

  function addToQueue(track) {
    state.queue.push(track);
    renderQueue();
    showToast(`"${track.title}" added to queue`);
  }

  function renderQueue() {
    if (!queueList) return;
    const remaining = state.queue.slice(state.queueIndex + 1);
    queueCount.textContent = `${remaining.length} track${remaining.length !== 1 ? 's' : ''}`;
    queueList.innerHTML = '';

    remaining.forEach((track, i) => {
      const el = document.createElement('div');
      el.className = 'queue-track';
      el.innerHTML = `
        <span class="queue-track-num">${i + 1}</span>
        <div class="queue-track-art">
          ${track.thumbnail
            ? `<img src="${track.thumbnail}" alt="" loading="lazy" onerror="this.style.display='none'" />`
            : `<span>${track.type === 'podcast' ? '🎙️' : '🎵'}</span>`}
        </div>
        <div style="flex:1;min-width:0;">
          <div class="queue-track-title">${track.title}</div>
          <div class="queue-track-artist">${track.artist}</div>
        </div>
        <button class="queue-remove-btn" data-idx="${state.queueIndex + 1 + i}" aria-label="Remove">✕</button>
      `;
      el.querySelector('.queue-track-title')?.addEventListener('click', () => {
        state.queueIndex = state.queueIndex + 1 + i;
        playTrack(track, state.currentContext);
      });
      el.querySelector('.queue-remove-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        state.queue.splice(state.queueIndex + 1 + i, 1);
        renderQueue();
      });
      queueList.appendChild(el);
    });
  }

  function addToHistory(track) {
    if (state.history.length && state.history[state.history.length - 1].id === track.id) return;
    state.history.push(track);
    if (state.history.length > 50) state.history.shift();
    localStorage.setItem('krishify_recent', JSON.stringify(state.history.slice(-20)));
  }

  // ──────────────── Shuffle / Repeat ────────────────
  function toggleShuffle() {
    state.isShuffle = !state.isShuffle;
    npmShuffleBtn?.classList.toggle('active', state.isShuffle);
    showToast(state.isShuffle ? '🔀 Shuffle on' : '🔀 Shuffle off');
  }

  function cycleRepeat() {
    const modes = ['none', 'all', 'one'];
    state.repeatMode = modes[(modes.indexOf(state.repeatMode) + 1) % 3];
    updateRepeatUI();
    const labels = { none: 'Repeat off', all: '🔁 Repeat all', one: '🔂 Repeat one' };
    showToast(labels[state.repeatMode]);
  }

  function updateRepeatUI() {
    if (!npmRepeatBtn) return;
    npmRepeatBtn.classList.toggle('active', state.repeatMode !== 'none');
    if (state.repeatMode === 'one') {
      npmRepeatBtn.querySelector('svg')?.setAttribute('data-repeat', 'one');
    } else {
      npmRepeatBtn.querySelector('svg')?.removeAttribute('data-repeat');
    }
  }

  // ──────────────── Playback Speed ────────────────
  const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

  function cycleSpeed() {
    const idx = SPEEDS.indexOf(state.playbackRate);
    state.playbackRate = SPEEDS[(idx + 1) % SPEEDS.length];
    audio.playbackRate = state.playbackRate;
    if (speedBtn) {
      speedBtn.textContent = state.playbackRate === 1 ? '1×' : `${state.playbackRate}×`;
      speedBtn.classList.toggle('active', state.playbackRate !== 1.0);
    }
    showToast(`Speed: ${state.playbackRate}×`);
  }

  // ──────────────── Sleep Timer ────────────────
  const SLEEP_OPTIONS = [0, 15, 30, 45, 60, 90];

  function cycleSleepTimer() {
    const minutes = SLEEP_OPTIONS[
      (SLEEP_OPTIONS.indexOf(state.sleepMinutes) + 1) % SLEEP_OPTIONS.length
    ];
    state.sleepMinutes = minutes;

    // Clear existing timer
    if (state.sleepTimerTimeout) { clearTimeout(state.sleepTimerTimeout); state.sleepTimerTimeout = null; }

    if (minutes === 0) {
      state.sleepTimer = null;
      if (sleepBtn) { sleepBtn.textContent = '😴'; sleepBtn.classList.remove('active'); }
      showToast('Sleep timer off');
    } else {
      state.sleepTimer = Date.now() + minutes * 60 * 1000;
      state.sleepTimerTimeout = setTimeout(() => {
        audio.pause(); state.isPlaying = false;
        updatePlayUI(false); stopVisualizer();
        showToast(`😴 Sleep timer ended. Good night!`, 4000);
        state.sleepTimer = null; state.sleepMinutes = 0;
        if (sleepBtn) { sleepBtn.textContent = '😴'; sleepBtn.classList.remove('active'); }
      }, minutes * 60 * 1000);

      if (sleepBtn) { sleepBtn.textContent = `${minutes}m`; sleepBtn.classList.add('active'); }
      showToast(`😴 Stopping in ${minutes} minutes`);
    }
  }

  // ──────────────── Like ────────────────
  function toggleLike() {
    if (!state.currentTrack) return;
    likeTrack(state.currentTrack);
  }

  function likeTrack(track) {
    if (!track) return;
    const idx = likedSongs.findIndex(t => t.id === track.id);
    if (idx >= 0) {
      likedSongs.splice(idx, 1);
      if (state.currentTrack?.id === track.id) state.isLiked = false;
      showToast('Removed from Liked Songs');
    } else {
      likedSongs.push({ ...track, likedAt: Date.now() });
      if (state.currentTrack?.id === track.id) state.isLiked = true;
      showToast('❤️ Added to Liked Songs');
    }
    localStorage.setItem('krishify_liked', JSON.stringify(likedSongs));
    updateLikeUI();
    if (state.currentTrack?.id === track.id) {
      npmLikeBtn?.classList.add('like-pop');
      setTimeout(() => npmLikeBtn?.classList.remove('like-pop'), 300);
    }
  }

  function getLikedSongs() { return [...likedSongs]; }

  // ──────────────── Volume ────────────────
  function setVolume(vol) {
    state.volume = vol / 100;
    audio.volume = state.volume;
  }

  // ──────────────── Seek ────────────────
  let seekbarDragging = false;

  npmSeekbar.addEventListener('touchstart', () => { seekbarDragging = true; }, { passive: true });
  npmSeekbar.addEventListener('mousedown',  () => { seekbarDragging = true; });
  npmSeekbar.addEventListener('input', () => {
    const pct = npmSeekbar.value / 100;
    npmCurrentTime.textContent = formatTime(pct * (audio.duration || 0));
    npmSeekbar.style.background = `linear-gradient(to right, var(--accent) ${npmSeekbar.value}%, #333 ${npmSeekbar.value}%)`;
  });
  npmSeekbar.addEventListener('change', () => {
    seekbarDragging = false;
    audio.currentTime = (npmSeekbar.value / 100) * (audio.duration || 0);
  });

  npmVolume?.addEventListener('input', () => {
    setVolume(parseInt(npmVolume.value));
    const pct = npmVolume.value;
    npmVolume.style.background = `linear-gradient(to right, #888 ${pct}%, #333 ${pct}%)`;
  });

  // ──────────────── Media Session API ────────────────
  function updateMediaSession(track) {
    if (!('mediaSession' in navigator) || !track) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title:   track.title  || 'Unknown Track',
      artist:  track.artist || 'Unknown Artist',
      album:   track.album  || 'Krishify',
      artwork: track.thumbnail
        ? [
            { src: track.thumbnail, sizes: '96x96',  type: 'image/jpeg' },
            { src: track.thumbnail, sizes: '512x512', type: 'image/jpeg' },
          ]
        : [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    });

    navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play',          () => { audio.play(); state.isPlaying = true; updatePlayUI(true); });
    navigator.mediaSession.setActionHandler('pause',         () => { audio.pause(); state.isPlaying = false; updatePlayUI(false); });
    navigator.mediaSession.setActionHandler('previoustrack', playPrev);
    navigator.mediaSession.setActionHandler('nexttrack',     playNext);
    navigator.mediaSession.setActionHandler('seekto',        d => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
    navigator.mediaSession.setActionHandler('seekforward',   d => { audio.currentTime = Math.min(audio.duration, audio.currentTime + (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler('seekbackward',  d => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); });
  }

  // ──────────────── UI Updaters ────────────────
  function updateAllUI(track, context) {
    if (!track) return;

    // Mini bar
    npbTitle.textContent  = track.title;
    npbArtist.textContent = track.artist;

    if (track.thumbnail) {
      npbArtwork.innerHTML = `<img src="${track.thumbnail}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:8px;" onerror="this.style.display='none'" loading="lazy"/>`;
    } else {
      npbArtwork.innerHTML = `<div class="npb-art-placeholder"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1DB954" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>`;
    }

    // Full modal
    npmTitle.textContent  = track.title;
    npmArtist.textContent = track.artist;
    npmContextSource.textContent = context || 'Krishify';

    if (track.thumbnail) {
      npmArtImg.onload  = () => npmArtImg.classList.add('loaded');
      npmArtImg.onerror = () => npmArtImg.classList.remove('loaded');
      npmArtImg.src = track.thumbnail;
    } else {
      npmArtImg.src = '';
      npmArtImg.classList.remove('loaded');
    }

    updateLikeUI();
    renderQueue();
    updateSpeedBtn();
  }

  function updatePlayUI(isPlaying) {
    const pause = `<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>`;
    const play  = `<polygon points="5,3 19,12 5,21"/>`;
    const shape = isPlaying ? pause : play;

    if (npmPlayIcon) npmPlayIcon.innerHTML = shape;
    if (npbPlayIcon) npbPlayIcon.innerHTML = shape;
    npmArtwork?.classList.toggle('playing', isPlaying);

    if (vinylDisc) {
      isPlaying ? vinylDisc.classList.add('spinning') : vinylDisc.classList.remove('spinning');
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }

    // Highlight active track items in all lists
    document.querySelectorAll('.track-item').forEach(item => {
      item.classList.toggle('active', item.dataset.trackId === state.currentTrack?.id);
    });
  }

  function updateLikeUI() {
    const liked = likedSongs.some(t => t.id === state.currentTrack?.id);
    if (npmLikeIcon) {
      npmLikeIcon.setAttribute('fill',   liked ? '#1DB954' : 'none');
      npmLikeIcon.setAttribute('stroke', liked ? '#1DB954' : 'currentColor');
    }
    npmLikeBtn?.classList.toggle('liked', liked);
    npbLikeBtn?.classList.toggle('liked', liked);
  }

  function updateSpeedBtn() {
    if (speedBtn) {
      speedBtn.textContent = state.playbackRate === 1.0 ? '1×' : `${state.playbackRate}×`;
      speedBtn.classList.toggle('active', state.playbackRate !== 1.0);
    }
  }

  // ──────────────── Inject Extra Controls ────────────────
  function injectExtraControls() {
    // Extra buttons row: Speed | EQ | Lyrics | Viz | Sleep
    const existingExtra = document.getElementById('npm-extra-controls');
    if (existingExtra) return;

    const extraRow = document.createElement('div');
    extraRow.id = 'npm-extra-controls';
    extraRow.className = 'npm-extra-controls';
    extraRow.innerHTML = `
      <button class="npm-extra-btn" id="speed-btn" title="Playback speed">1×</button>
      <button class="npm-extra-btn" id="eq-btn" title="Equalizer presets">🎛️ EQ</button>
      <button class="npm-extra-btn" id="audio-opts-btn" title="Audio Settings">⚙️ Audio</button>
      <button class="npm-extra-btn" id="lyrics-btn" title="Lyrics">🎤 Lyrics</button>
      <button class="npm-extra-btn" id="viz-btn" title="Switch Visualizer">🎨</button>
      <button class="npm-extra-btn" id="sleep-btn" title="Sleep timer">😴</button>
    `;

    // Insert before queue section
    const queueEl = modal.querySelector('.npm-queue');
    if (queueEl) queueEl.before(extraRow);
    else modal.appendChild(extraRow);

    speedBtn  = document.getElementById('speed-btn');
    lyricsBtn = document.getElementById('lyrics-btn');
    sleepBtn  = document.getElementById('sleep-btn');
    const eqBtn   = document.getElementById('eq-btn');
    const vizBtn  = document.getElementById('viz-btn');
    const optsBtn = document.getElementById('audio-opts-btn');

    speedBtn?.addEventListener('click',  cycleSpeed);
    sleepBtn?.addEventListener('click',  cycleSleepTimer);
    lyricsBtn?.addEventListener('click', () => window.openLyricsDrawer && window.openLyricsDrawer());
    eqBtn?.addEventListener('click', () => window.openEqualizerModal && window.openEqualizerModal());
    optsBtn?.addEventListener('click', () => window.openAudioSettingsModal && window.openAudioSettingsModal());
    vizBtn?.addEventListener('click', switchVisualizerStyle);

    // Visualizer canvas above the seekbar
    const seekContainer = document.getElementById('npm-seekbar-container');
    if (seekContainer && !document.getElementById('npm-visualizer')) {
      const canvasWrapper = document.createElement('div');
      canvasWrapper.className = 'npm-visualizer-wrapper';
      canvasWrapper.innerHTML = `<canvas id="npm-visualizer" class="npm-visualizer"></canvas>`;
      seekContainer.before(canvasWrapper);
      visualizerCanvas = document.getElementById('npm-visualizer');
      // Set actual pixel size after render
      requestAnimationFrame(() => {
        visualizerCanvas.width  = visualizerCanvas.offsetWidth  * devicePixelRatio;
        visualizerCanvas.height = visualizerCanvas.offsetHeight * devicePixelRatio;
        const ctx = visualizerCanvas.getContext('2d');
        ctx.scale(devicePixelRatio, devicePixelRatio);
      });
    }
  }

  // ──────────────── Lyrics Panel ────────────────
  function toggleLyrics() {
    let panel = document.getElementById('lyrics-panel');
    if (panel) {
      panel.classList.toggle('open');
      return;
    }
    // Create panel
    panel = document.createElement('div');
    panel.id = 'lyrics-panel';
    panel.className = 'lyrics-panel open';
    panel.innerHTML = `
      <div class="lyrics-header">
        <span class="lyrics-title">🎤 Lyrics</span>
        <button id="lyrics-close" class="npm-close-btn" style="width:32px;height:32px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      <div class="lyrics-body">
        <div class="lyrics-placeholder">
          <div class="lyrics-icon">🎵</div>
          <p>Lyrics aren't available yet.</p>
          <p class="lyrics-sub">Connect a lyrics API (Genius/LRC) to see them here.</p>
        </div>
      </div>
    `;
    modal.appendChild(panel);
    document.getElementById('lyrics-close').addEventListener('click', () => panel.classList.remove('open'));
  }

  // ──────────────── Modal ────────────────
  function openModal() {
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    injectExtraControls();
    updateSpeedBtn();
    // Resize canvas after open
    requestAnimationFrame(() => {
      if (visualizerCanvas) {
        visualizerCanvas.width  = visualizerCanvas.offsetWidth  * devicePixelRatio;
        visualizerCanvas.height = visualizerCanvas.offsetHeight * devicePixelRatio;
      }
    });
  }

  function closeModal() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function showBar() { npBar.classList.remove('hidden'); }

  // ──────────────── Toast ────────────────
  function showToast(msg, duration = 2500) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), duration);
  }

  // ──────────────── Share ────────────────
  async function shareTrack(track) {
    if (!track) return;
    const text = `🎵 ${track.title} by ${track.artist} — via Krishify`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Krishify', text, url: window.location.href }); }
      catch {}
    } else {
      await navigator.clipboard?.writeText(text);
      showToast('📋 Copied to clipboard!');
    }
  }

  // ──────────────── Event Binding ────────────────
  function bindEvents() {
    // Mini bar → open modal (not on buttons)
    npBar.addEventListener('click', e => {
      if (!e.target.closest('button')) openModal();
    });

    npbPlayBtn.addEventListener('click', e => { e.stopPropagation(); togglePlay(); });
    npbNextBtn.addEventListener('click', e => { e.stopPropagation(); playNext(); });
    npbLikeBtn.addEventListener('click', e => { e.stopPropagation(); toggleLike(); });

    // Modal controls
    npmCloseBtn.addEventListener('click', closeModal);
    npmPlayBtn.addEventListener('click',  togglePlay);
    npmPrevBtn.addEventListener('click',  playPrev);
    npmNextBtn.addEventListener('click',  playNext);
    npmShuffleBtn.addEventListener('click', toggleShuffle);
    npmRepeatBtn.addEventListener('click',  cycleRepeat);
    npmLikeBtn.addEventListener('click',    toggleLike);

    // Swipe down to close
    let touchStartY = 0;
    modal.addEventListener('touchstart', e => { touchStartY = e.touches[0].clientY; }, { passive: true });
    modal.addEventListener('touchend',   e => {
      if (e.changedTouches[0].clientY - touchStartY > 80) closeModal();
    }, { passive: true });
  }

  // ──────────────── Init ────────────────
  function init() {
    bindEvents();
    audio.volume = state.volume;
    if (npmVolume) {
      npmVolume.value = state.volume * 100;
      npmVolume.style.background = `linear-gradient(to right, #888 ${state.volume * 100}%, #333 ${state.volume * 100}%)`;
    }
    console.log('[Player] v2.0 Initialized ✓');
  }

  function removeFromQueue(index) {
    if (index >= 0 && index < state.queue.length) {
      const removed = state.queue.splice(index, 1);
      if (index === state.queueIndex) {
        if (state.queue.length > 0) playTrack(state.queue[Math.min(index, state.queue.length - 1)]);
        else stop();
      } else if (index < state.queueIndex) {
        state.queueIndex--;
      }
      renderQueue();
      showToast(`Removed from queue`);
    }
  }

  function clearQueue() {
    state.queue = state.currentTrack ? [state.currentTrack] : [];
    state.queueIndex = state.currentTrack ? 0 : -1;
    renderQueue();
    showToast(`Queue cleared`);
  }

  async function startRadio(seedTrack) {
    if (!seedTrack) seedTrack = state.currentTrack;
    if (!seedTrack) { showToast('Select a track to start radio'); return; }
    showToast(`📻 Starting Radio based on "${seedTrack.title}"...`);
    
    try {
      const res = await API.getRelated(seedTrack.id, 10);
      const radioTracks = res.tracks || API.MOCK_TRENDING;
      setQueue([seedTrack, ...radioTracks], 0, `Radio: ${seedTrack.title}`);
      showToast(`📻 Radio Queue Ready (10 tracks)`);
    } catch (e) {
      setQueue([seedTrack, ...API.MOCK_TRENDING], 0, `Radio: ${seedTrack.title}`);
    }
  }

  // ──────────────── Public API ────────────────
  const PlayerAPI = {
    init, playTrack, setQueue, addToQueue, removeFromQueue, clearQueue,
    togglePlay, playNext, playPrev, startRadio, setCrossfade, toggleSpatialAudio,
    toggleShuffle, cycleRepeat, toggleLike, likeTrack, getLikedSongs,
    cycleSpeed, cycleSleepTimer, shareTrack, setEqPreset, switchVisualizerStyle,
    setVolume, openModal, closeModal, showToast,
    get state()        { return state; },
    get isPlaying()    { return state.isPlaying; },
    get currentTrack() { return state.currentTrack; },
  };

  if (typeof window !== 'undefined') window.Player = PlayerAPI;
  return PlayerAPI;
})();
