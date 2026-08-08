"""
╔══════════════════════════════════════════════════════════════╗
║          Krishify Backend API – Python (FastAPI + yt-dlp)   ║
║          Built by Krishanth G                                ║
╚══════════════════════════════════════════════════════════════╝

SETUP:
  pip install fastapi uvicorn yt-dlp python-dotenv httpx

RUN LOCALLY:
  python -c "import os,sys; os.chdir(r'PATH_TO/backend'); sys.path.insert(0,'.'); import uvicorn; uvicorn.run('main:app', host='0.0.0.0', port=8000)"

ENDPOINTS:
  GET /health
  GET /api/search?q=query&type=music|podcast|all
  GET /api/stream?id=video_id          ← returns JSON with proxy URL
  GET /api/proxy?id=video_id           ← streams audio bytes (used by <audio>)
  GET /api/trending?limit=20
  GET /api/podcasts?limit=10
  GET /api/related?id=video_id&limit=5
"""

import os
import asyncio
import httpx
from typing import Optional

import yt_dlp
from fastapi import FastAPI, Query, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

# ──────────────────────────────────────────────────────────────
# App Setup
# ──────────────────────────────────────────────────────────────
app = FastAPI(
    title="Krishify API",
    description="Music & Podcast streaming backend. Built by Krishanth G.",
    version="1.1.0",
)

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "*").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Length", "Content-Range", "Accept-Ranges"],
)

# ──────────────────────────────────────────────────────────────
# yt-dlp Options
# ──────────────────────────────────────────────────────────────
YDL_BASE_OPTS = {
    "quiet": True,
    "no_warnings": True,
    "noplaylist": True,
    "extract_flat": False,
    "age_limit": 18,
}

YDL_SEARCH_OPTS = {
    **YDL_BASE_OPTS,
    "extract_flat": True,
    "playlist_items": "1-20",
}

# Prefer opus/webm (smallest, fastest) for streaming
FORMAT_HIGH = "bestaudio[ext=webm][acodec=opus]/bestaudio[ext=m4a]/bestaudio/best"
FORMAT_LOW  = "worstaudio/worst"

# In-memory URL cache so repeated plays don't re-extract
_stream_cache: dict = {}   # id -> {"url": ..., "headers": ...}
_artist_releases_cache: dict = {}  # name -> list of albums
_album_tracks_cache: dict = {}     # playlist_id -> list of tracks


# ──────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────
def fmt_duration(seconds: Optional[int]) -> str:
    if not seconds:
        return "0:00"
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def best_thumbnail(entry: dict) -> str:
    """Always return a thumbnail URL — fall back to YouTube's predictable CDN format."""
    vid_id = entry.get("id", "")

    # yt-dlp sometimes returns a 'thumbnails' list with multiple resolutions
    thumbs = entry.get("thumbnails") or []
    if thumbs:
        # Pick highest resolution available
        best = sorted(thumbs, key=lambda t: (t.get("width") or 0) * (t.get("height") or 0), reverse=True)
        url = best[0].get("url", "")
        if url:
            return url

    # Single thumbnail field
    if entry.get("thumbnail"):
        return entry["thumbnail"]

    # Guaranteed fallback: YouTube serves hqdefault for every public video
    if vid_id:
        return f"https://i.ytimg.com/vi/{vid_id}/hqdefault.jpg"

    return ""


def _extract_channel_graphics(info: dict) -> tuple[str, str]:
    """Pull channel avatar & banner from yt-dlp channel/playlist info."""
    avatar = ""
    banner = ""
    thumbnails = info.get("thumbnails") or []

    for t in thumbnails:
        tid = t.get("id", "")
        if tid == "avatar_uncropped":
            avatar = t.get("url", "")
        elif tid == "banner_uncropped":
            banner = t.get("url", "")

    if not avatar:
        for t in thumbnails:
            w, h = t.get("width"), t.get("height")
            if w and h and w == h:
                avatar = t.get("url", "")
                break
    if not banner:
        for t in thumbnails:
            w, h = t.get("width"), t.get("height")
            if w and h and w > h * 1.8:
                banner = t.get("url", "")
                break

    # yt-dlp sometimes exposes these as top-level fields
    if not avatar:
        avatar = info.get("avatar") or info.get("channel_avatar") or ""
    if not banner:
        banner = info.get("banner") or info.get("channel_banner") or ""

    return avatar, banner


def _channel_base_url(channel_url: str) -> str:
    """Strip tab suffixes to get the channel root URL."""
    for suffix in ("/videos", "/releases", "/playlists", "/featured", "/about", "/streams"):
        if suffix in channel_url:
            return channel_url.split(suffix)[0].rstrip("/")
    return channel_url.rstrip("/")


def _is_unknown_artist(name: str) -> bool:
    if not name:
        return True
    lower = name.strip().lower()
    return lower in ("unknown artist", "unknown") or lower.startswith("various artists")


def parse_entry(entry: dict, track_type: str = "music") -> dict:
    return {
        "id":         entry.get("id", ""),
        "title":      entry.get("title", "Unknown"),
        "artist":     entry.get("uploader") or entry.get("channel") or "Unknown Artist",
        "album":      entry.get("album", ""),
        "thumbnail":  best_thumbnail(entry),      # ← always has a value
        "duration":   fmt_duration(entry.get("duration")),
        "duration_s": entry.get("duration", 0),
        "type":       track_type,
        "views":      entry.get("view_count", 0),
    }


def extract_stream_info(video_id: str, quality: str = "high") -> dict:
    """Extract direct CDN URL from YouTube via yt-dlp (blocking, run in executor)."""
    video_url = f"https://www.youtube.com/watch?v={video_id}"
    fmt = FORMAT_HIGH if quality == "high" else FORMAT_LOW

    ydl_opts = {**YDL_BASE_OPTS, "format": fmt}

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(video_url, download=False)

        # Get CDN URL
        if "url" in info:
            cdn_url = info["url"]
        elif "formats" in info:
            audio_fmts = [
                f for f in info["formats"]
                if f.get("acodec") not in (None, "none")
                and f.get("vcodec") in (None, "none", "")
            ]
            if not audio_fmts:
                audio_fmts = info["formats"]
            audio_fmts.sort(key=lambda f: f.get("abr") or 0, reverse=(quality == "high"))
            cdn_url = audio_fmts[0]["url"]
        else:
            raise ValueError("No stream URL found in yt-dlp response")

        # HTTP headers yt-dlp needs to fetch the URL
        http_headers = info.get("http_headers", {}) or {}

        return {
            "cdn_url":    cdn_url,
            "headers":    http_headers,
            "title":      info.get("title", ""),
            "artist":     info.get("uploader") or info.get("channel", ""),
            "thumbnail":  info.get("thumbnail", ""),
            "duration":   fmt_duration(info.get("duration")),
            "duration_s": info.get("duration", 0),
            "ext":        info.get("ext", "webm"),
        }


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Health
# ──────────────────────────────────────────────────────────────
@app.get("/health", tags=["Meta"])
async def health():
    return {"status": "ok", "service": "Krishify API v1.1", "built_by": "Krishanth G"}


# ──────────────────────────────────────────────────────────────
# ENDPOINT: /api/stream  →  returns proxy URL in JSON
# GET /api/stream?id=VIDEO_ID&quality=high|low
# ──────────────────────────────────────────────────────────────
@app.get("/api/stream", tags=["Music"])
async def get_stream(
    request: Request,
    id:      str = Query(..., description="YouTube video ID"),
    quality: str = Query("high", pattern="^(high|low)$"),
):
    loop = asyncio.get_event_loop()
    try:
        info = await loop.run_in_executor(None, extract_stream_info, id, quality)
    except yt_dlp.utils.DownloadError as e:
        msg = str(e).lower()
        if "sign in" in msg or "age" in msg:
            raise HTTPException(403, "Age-restricted or sign-in required")
        if "unavailable" in msg or "private" in msg:
            raise HTTPException(404, "Video unavailable or private")
        raise HTTPException(500, f"yt-dlp error: {e}")
    except Exception as e:
        raise HTTPException(500, f"Extraction failed: {e}")

    # Cache for proxy use
    _stream_cache[id] = {"url": info["cdn_url"], "headers": info["headers"]}

    # Build the proxy URL that the <audio> tag will use
    base = str(request.base_url).rstrip("/")
    proxy_url = f"{base}/api/proxy?id={id}"

    return {
        "url":        proxy_url,   # ← frontend uses this
        "stream_url": proxy_url,   # alias
        "title":      info["title"],
        "artist":     info["artist"],
        "thumbnail":  info["thumbnail"],
        "duration":   info["duration"],
        "duration_s": info["duration_s"],
        "ext":        info["ext"],
        "expires":    3600,
    }


# ──────────────────────────────────────────────────────────────
# ENDPOINT: /api/proxy  →  pipes audio bytes to browser
# GET /api/proxy?id=VIDEO_ID
# This is what the <audio> tag actually streams.
# ──────────────────────────────────────────────────────────────
@app.get("/api/proxy", tags=["Music"])
async def proxy_audio(
    request: Request,
    id:      str = Query(..., description="YouTube video ID"),
    quality: str = Query("high", pattern="^(high|low)$"),
):
    loop = asyncio.get_event_loop()

    # Re-extract if not in cache
    if id not in _stream_cache:
        try:
            info = await loop.run_in_executor(None, extract_stream_info, id, quality)
            _stream_cache[id] = {"url": info["cdn_url"], "headers": info["headers"]}
        except Exception as e:
            raise HTTPException(500, f"Could not get stream: {e}")

    cached = _stream_cache[id]
    cdn_url = cached["url"]
    upstream_headers = {
        k: v for k, v in cached.get("headers", {}).items()
        if k.lower() in ("user-agent", "referer", "origin")
    }

    # Forward Range header for seek support
    range_header = request.headers.get("range")
    if range_header:
        upstream_headers["Range"] = range_header

    # Stream the CDN response byte-by-byte through our server
    async def stream_bytes():
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            async with client.stream("GET", cdn_url, headers=upstream_headers) as resp:
                async for chunk in resp.aiter_bytes(chunk_size=64 * 1024):
                    yield chunk

    # Peek at response headers for Content-Type / Content-Range
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
            head = await client.head(cdn_url, headers=upstream_headers)
            content_type   = head.headers.get("content-type", "audio/webm")
            content_length = head.headers.get("content-length")
            content_range  = head.headers.get("content-range")
    except Exception:
        content_type   = "audio/webm"
        content_length = None
        content_range  = None

    status = 206 if range_header else 200
    response_headers = {
        "Content-Type":    content_type,
        "Accept-Ranges":   "bytes",
        "Cache-Control":   "no-store",
        "Access-Control-Allow-Origin": "*",
    }
    if content_length:
        response_headers["Content-Length"] = content_length
    if content_range:
        response_headers["Content-Range"] = content_range

    return StreamingResponse(
        stream_bytes(),
        status_code=status,
        headers=response_headers,
        media_type=content_type,
    )


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Search
# GET /api/search?q=query&type=all|music|podcast|album&limit=20
# ──────────────────────────────────────────────────────────────
@app.get("/api/search", tags=["Music"])
async def search(
    q:     str = Query(..., min_length=1),
    type:  str = Query("all", pattern="^(music|podcast|album|all)$"),
    limit: int = Query(20, ge=1, le=50),
):
    loop = asyncio.get_event_loop()

    if type == "album":
        search_query = f"https://www.youtube.com/results?search_query={q}+albums&sp=EgIQAw%3D%3D"
        ydl_opts = {**YDL_SEARCH_OPTS, "playlist_items": f"1-{limit}"}

        def _search_playlists():
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(search_query, download=False)
                entries = info.get("entries", []) or []
                results = []
                for e in entries:
                    if not e:
                        continue
                    thumb = ""
                    thumbs = e.get("thumbnails")
                    if thumbs and len(thumbs) > 0:
                        thumb = thumbs[0].get("url", "")
                    elif e.get("thumbnail"):
                        thumb = e.get("thumbnail", "")

                    results.append({
                        "id":         e.get("id", ""),
                        "title":      e.get("title", "Unknown Album"),
                        "artist":     e.get("uploader") or e.get("channel") or "Unknown Artist",
                        "thumbnail":  thumb,
                        "url":        e.get("url") or f"https://www.youtube.com/playlist?list={e.get('id')}",
                        "type":       "album",
                    })
                return results

        try:
            results = await loop.run_in_executor(None, _search_playlists)
            return {"results": results, "count": len(results), "query": q}
        except Exception as e:
            raise HTTPException(500, f"Playlist search failed: {e}")

    type_suffix = {"podcast": "podcast", "music": "audio", "all": ""}.get(type, "")
    search_query = f"ytsearch{limit}:{q} {type_suffix}".strip()
    ydl_opts = {**YDL_SEARCH_OPTS, "playlistend": limit}

    def _search():
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(search_query, download=False)
            entries = info.get("entries", [])
            results = []
            for e in entries:
                if not e:
                    continue
                detected = "podcast" if any(
                    kw in (e.get("title") or "").lower()
                    for kw in ["podcast", "episode", "ep.", "interview", "show"]
                ) else "music"
                if type != "all":
                    detected = type
                results.append(parse_entry(e, detected))
            return results

    try:
        results = await loop.run_in_executor(None, _search)
        return {"results": results, "count": len(results), "query": q}
    except Exception as e:
        raise HTTPException(500, f"Search failed: {e}")


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Trending Music
# GET /api/trending?limit=20
# ──────────────────────────────────────────────────────────────
@app.get("/api/trending", tags=["Music"])
async def trending(limit: int = Query(20, ge=1, le=50)):
    # Search for trending music via YouTube Music charts (Tamil Focus)
    search_query = f"ytsearch{limit}:trending tamil songs 2025 hits anirudh rahman"
    ydl_opts = {**YDL_SEARCH_OPTS, "playlistend": limit}
    loop = asyncio.get_event_loop()

    def _fetch():
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(search_query, download=False)
            return [parse_entry(e, "music") for e in info.get("entries", []) if e]

    try:
        tracks = await loop.run_in_executor(None, _fetch)
        return {"tracks": tracks, "count": len(tracks)}
    except Exception as e:
        raise HTTPException(500, f"Trending failed: {e}")


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Podcasts
# GET /api/podcasts?limit=10
# ──────────────────────────────────────────────────────────────
@app.get("/api/podcasts", tags=["Podcasts"])
async def podcasts(limit: int = Query(10, ge=1, le=30)):
    search_query = f"ytsearch{limit}:popular tamil podcast 2025"
    ydl_opts = {**YDL_SEARCH_OPTS, "playlistend": limit}
    loop = asyncio.get_event_loop()

    def _fetch():
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(search_query, download=False)
            return [parse_entry(e, "podcast") for e in info.get("entries", []) if e]

    try:
        pods = await loop.run_in_executor(None, _fetch)
        return {"podcasts": pods, "count": len(pods)}
    except Exception as e:
        raise HTTPException(500, f"Podcasts failed: {e}")

# ──────────────────────────────────────────────────────────────
# ENDPOINT: Vibes (Mixed Categories) + Discovery
# GET /api/vibes?category=...&limit=20&q=custom_query
# ──────────────────────────────────────────────────────────────
@app.get("/api/vibes", tags=["Music"])
async def vibes(
    category: str = Query("mix"),
    limit: int = Query(20, ge=1, le=50),
    q: Optional[str] = Query(None),
):
    queries = {
        "emotional": "tamil sad emotional album melody songs",
        "mass": "tamil mass high energy bgm mass songs",
        "romantic": "tamil romantic love melody songs",
        "chill": "tamil lofi chill soft melody songs",
        "party": "tamil kuthu dance fast beat party songs",
        "mix": "tamil anirudh ar rahman ilaiyaraaja mass emotional songs mix",
    }
    # If a custom query is directly provided, use it (Discovery features)
    if q:
        q_str = q
    elif category == "custom":
        q_str = "trending hits popular songs"
    else:
        q_str = queries.get(category, queries["mix"])

    search_query = f"ytsearch{limit}:{q_str}"
    ydl_opts = {**YDL_SEARCH_OPTS, "playlistend": limit}
    loop = asyncio.get_event_loop()

    def _fetch():
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(search_query, download=False)
            return [parse_entry(e, "music") for e in info.get("entries", []) if e]

    try:
        tracks = await loop.run_in_executor(None, _fetch)
        return {"tracks": tracks, "count": len(tracks), "category": category, "query": q_str}
    except Exception as e:
        raise HTTPException(500, f"Vibes fetch failed: {e}")


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Artist Profile Songs
# GET /api/artist?name=Anirudh&channel_url=https://...&limit=30
# Fetches songs from the artist's YouTube channel or via search.
# ──────────────────────────────────────────────────────────────
@app.get("/api/artist", tags=["Music"])
async def artist_tracks(
    name:        str = Query(..., description="Artist name"),
    channel_url: Optional[str] = Query(None, description="YouTube channel /videos URL"),
    limit:       int = Query(30, ge=1, le=50),
):
    loop = asyncio.get_event_loop()

    def _fetch_from_channel(url: str) -> dict:
        """Use yt-dlp to extract a flat list of videos and channel graphics."""
        ydl_opts = {
            **YDL_SEARCH_OPTS,
            "playlistend": limit,
            "extract_flat": True,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            entries = info.get("entries", [])
            tracks = []
            for e in entries:
                if not e or not e.get("id"):
                    continue
                tracks.append({
                    "id":        e.get("id", ""),
                    "title":     e.get("title", "Unknown"),
                    "artist":    name,
                    "album":     "",
                    "thumbnail": f"https://i.ytimg.com/vi/{e.get('id', '')}/hqdefault.jpg",
                    "duration":  fmt_duration(e.get("duration")),
                    "duration_s": e.get("duration", 0),
                    "type":      "music",
                    "views":     e.get("view_count", 0),
                })
            
            avatar, banner = _extract_channel_graphics(info)

            # Channel root often has higher-res avatar/banner than /videos tab
            if not avatar or not banner:
                try:
                    base_url = _channel_base_url(url)
                    if base_url != url.rstrip("/"):
                        ch_info = ydl.extract_info(base_url, download=False)
                        ch_avatar, ch_banner = _extract_channel_graphics(ch_info)
                        avatar = avatar or ch_avatar
                        banner = banner or ch_banner
                except Exception:
                    pass

            return {"tracks": tracks, "avatar": avatar, "banner": banner}

    def _fetch_by_search(artist_name: str) -> list:
        """Search for artist's songs via ytsearch."""
        query = f"ytsearch{limit}:{artist_name} songs official"
        ydl_opts = {**YDL_SEARCH_OPTS, "playlistend": limit}
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(query, download=False)
            return [parse_entry(e, "music") for e in info.get("entries", []) if e]

    source = "channel" if channel_url else "search"
    avatar = ""
    banner = ""
    try:
        if channel_url:
            res = await loop.run_in_executor(None, _fetch_from_channel, channel_url)
            tracks = res.get("tracks", [])
            avatar = res.get("avatar", "")
            banner = res.get("banner", "")
            if not tracks:
                # Fallback to search if channel fetch returns nothing
                tracks = await loop.run_in_executor(None, _fetch_by_search, name)
                source = "search"
        else:
            tracks = await loop.run_in_executor(None, _fetch_by_search, name)

        return {
            "tracks": tracks,
            "count": len(tracks),
            "artist": name,
            "source": source,
            "avatar": avatar,
            "banner": banner
        }
    except Exception as e:
        raise HTTPException(500, f"Artist tracks failed: {e}")


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Artist Releases (Albums & Singles)
# GET /api/artist/releases?name=Anirudh&channel_url=https://...&limit=12
# ──────────────────────────────────────────────────────────────
@app.get("/api/artist/releases", tags=["Music"])
async def artist_releases(
    name:        str = Query(..., description="Artist name"),
    channel_url: Optional[str] = Query(None, description="YouTube channel URL"),
    limit:       int = Query(30, ge=1, le=100),
    refresh:     bool = Query(False, description="Bypass cache"),
):
    cache_key = name.lower().strip()
    if not refresh and cache_key in _artist_releases_cache:
        cached = _artist_releases_cache[cache_key]
        if len(cached) >= 3:
            return {"releases": cached[:limit], "count": len(cached), "source": "cache"}

    loop = asyncio.get_event_loop()
    fetch_limit = 100

    def _fetch_from_url(url: str) -> list:
        ydl_opts = {
            **YDL_SEARCH_OPTS,
            "playlist_items": f"1-{fetch_limit}",
            "extract_flat": True,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return [e for e in (info.get("entries", []) or []) if e]

    def _fetch_releases():
        entries = []
        seen_ids = set()

        def _add_batch(batch):
            for e in batch:
                eid = e.get("id") or e.get("url", "")
                if eid and eid not in seen_ids:
                    seen_ids.add(eid)
                    entries.append(e)

        if channel_url:
            base = _channel_base_url(channel_url)
            sources = [
                base + "/releases",
                base + "/playlists",
                channel_url.replace("/videos", "/releases") if "/videos" in channel_url else base + "/releases",
            ]
            for src in sources:
                try:
                    _add_batch(_fetch_from_url(src))
                    if len(entries) >= fetch_limit:
                        break
                except Exception:
                    continue

        if len(entries) < 5:
            search_url = f"https://www.youtube.com/results?search_query={name}+album+official&sp=EgIQAw%3D%3D"
            try:
                _add_batch(_fetch_from_url(search_url))
            except Exception:
                pass

        return entries[:fetch_limit]

    try:
        entries = await loop.run_in_executor(None, _fetch_releases)
    except Exception as e:
        raise HTTPException(500, f"Failed to fetch releases: {e}")

    sliced = [e for e in entries if e][:fetch_limit]

    _shared_ydl = yt_dlp.YoutubeDL({**YDL_SEARCH_OPTS, "extract_flat": True})
    def _fetch_thumb(playlist_url):
        try:
            info = _shared_ydl.extract_info(playlist_url, download=False)
            thumbs = info.get("thumbnails") or []
            if thumbs:
                return thumbs[0]["url"]
        except Exception:
            pass
        return ""

    async def _get_thumb(playlist_url):
        if not playlist_url:
            return ""
        return await loop.run_in_executor(None, _fetch_thumb, playlist_url)

    async def process_entry(entry):
        playlist_url = entry.get("url") or f"https://www.youtube.com/playlist?list={entry.get('id')}"
        
        thumbs = entry.get("thumbnails")
        if thumbs and len(thumbs) > 0:
            thumb_url = thumbs[0].get("url")
        elif entry.get("thumbnail"):
            thumb_url = entry.get("thumbnail")
        else:
            thumb_url = await _get_thumb(playlist_url)

        return {
            "id":        entry.get("id", ""),
            "title":     entry.get("title", "Unknown Album"),
            "artist":    name,
            "url":       playlist_url,
            "thumbnail": thumb_url,
            "type":      "album",
        }

    releases = await asyncio.gather(*(process_entry(e) for e in sliced))
    if len(releases) >= 3:
        _artist_releases_cache[cache_key] = releases

    return {"releases": releases[:limit], "count": len(releases), "source": "network"}


# ──────────────────────────────────────────────────────────────
# ENDPOINT: Album / Playlist Tracks
# GET /api/album?id=PLAYLIST_ID&artist=ArtistName
# ──────────────────────────────────────────────────────────────
@app.get("/api/album", tags=["Music"])
async def album_tracks(
    id:     str = Query(..., description="Playlist / Album ID"),
    artist: Optional[str] = Query(None, description="Fallback artist name"),
    limit:  int = Query(30, ge=1, le=100),
):
    if id in _album_tracks_cache:
        cached_tracks = _album_tracks_cache[id]
        if artist:
            for t in cached_tracks:
                if _is_unknown_artist(t.get("artist", "")):
                    t["artist"] = artist
        return {"tracks": cached_tracks, "source": "cache"}

    loop = asyncio.get_event_loop()
    playlist_url = f"https://www.youtube.com/playlist?list={id}"

    def _fetch_tracks():
        ydl_opts = {
            **YDL_SEARCH_OPTS,
            "playlist_items": f"1-{limit}",
            "extract_flat": True,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(playlist_url, download=False)
            entries = info.get("entries", []) or []
            tracks = []
            for i, e in enumerate(entries):
                if not e or not e.get("id"):
                    continue
                thumb = best_thumbnail(e)
                duration_s = e.get("duration") or 0
                
                uploader = (
                    e.get("uploader") or e.get("channel")
                    or info.get("uploader") or info.get("channel") or info.get("channel_id") or ""
                )
                if artist:
                    track_artist = artist
                elif _is_unknown_artist(uploader):
                    track_artist = "Unknown Artist"
                else:
                    track_artist = uploader

                tracks.append({
                    "id":         e.get("id", ""),
                    "title":      e.get("title", "Unknown Track"),
                    "artist":     track_artist,
                    "album":      info.get("title", ""),
                    "thumbnail":  thumb,
                    "duration":   fmt_duration(duration_s),
                    "duration_s": duration_s,
                    "type":       "music",
                })
            return tracks

    try:
        tracks = await loop.run_in_executor(None, _fetch_tracks)
        _album_tracks_cache[id] = tracks
        return {"tracks": tracks, "count": len(tracks), "source": "network"}
    except Exception as e:
        raise HTTPException(500, f"Failed to fetch album tracks: {e}")



# ──────────────────────────────────────────────────────────────
# ENDPOINT: Related
# GET /api/related?id=VIDEO_ID&limit=5
# ──────────────────────────────────────────────────────────────
@app.get("/api/related", tags=["Music"])
async def related(
    id:    str = Query(...),
    limit: int = Query(5, ge=1, le=20),
):
    loop = asyncio.get_event_loop()

    def _fetch():
        video_url = f"https://www.youtube.com/watch?v={id}"
        with yt_dlp.YoutubeDL({**YDL_BASE_OPTS, "extract_flat": True}) as ydl:
            try:
                orig = ydl.extract_info(video_url, download=False)
                q = f"{orig.get('title', 'music')} {orig.get('uploader', '')}"
            except Exception:
                q = "popular music"

        with yt_dlp.YoutubeDL({**YDL_SEARCH_OPTS, "playlistend": limit}) as ydl:
            info = ydl.extract_info(f"ytsearch{limit}:{q}", download=False)
            return [
                parse_entry(e, "music")
                for e in info.get("entries", [])
                if e and e.get("id") != id
            ]

    try:
        tracks = await loop.run_in_executor(None, _fetch)
        return {"tracks": tracks[:limit], "count": len(tracks)}
    except Exception as e:
        raise HTTPException(500, f"Related failed: {e}")


# ──────────────────────────────────────────────────────────────
# Entry Point
# ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
