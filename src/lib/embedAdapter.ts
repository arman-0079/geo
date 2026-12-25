export interface EmbedResolution {
  kind: 'embed' | 'youtube-browse' | 'direct';
  platformName?: string;
  embedUrl?: string;
  videoId?: string;
  searchQuery?: string;
  note?: string;
}

const YT_ID_REGEX = /^[a-zA-Z0-9_-]{6,15}$/;
const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,48}$/;

export function resolveOfficialEmbed(rawUrl: string): EmbedResolution {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { kind: 'direct' };
  }

  if (parsed.protocol !== 'https:') {
    return { kind: 'direct' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const path = parsed.pathname;

  // 1. YouTube & youtu.be
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    if (host === 'youtu.be') {
      const id = path.replace(/^\/+/, '').split('/')[0];
      if (id && YT_ID_REGEX.test(id)) {
        return {
          kind: 'embed',
          platformName: 'YouTube',
          videoId: id,
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
          note: 'Playing via official YouTube privacy-enhanced embed player.',
        };
      }
      return { kind: 'youtube-browse', platformName: 'YouTube' };
    }

    if (path === '/watch') {
      const v = parsed.searchParams.get('v');
      if (v && YT_ID_REGEX.test(v)) {
        return {
          kind: 'embed',
          platformName: 'YouTube',
          videoId: v,
          embedUrl: `https://www.youtube-nocookie.com/embed/${v}?rel=0`,
          note: 'Playing via official YouTube privacy-enhanced embed player.',
        };
      }
    }

    const ytMatch = path.match(/^\/(embed|shorts|live)\/([a-zA-Z0-9_-]{6,15})/);
    if (ytMatch && YT_ID_REGEX.test(ytMatch[2])) {
      const id = ytMatch[2];
      return {
        kind: 'embed',
        platformName: 'YouTube',
        videoId: id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
        note: 'Playing via official YouTube privacy-enhanced embed player.',
      };
    }

    if (path === '/playlist') {
      const list = parsed.searchParams.get('list');
      if (list && PLAYLIST_ID_REGEX.test(list)) {
        return {
          kind: 'embed',
          platformName: 'YouTube Playlist',
          embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}&rel=0`,
          note: 'Playing playlist via official YouTube embed player.',
        };
      }
    }

    const searchQuery = parsed.searchParams.get('search_query') || '';
    if (path === '/results' && searchQuery) {
      return {
        kind: 'youtube-browse',
        platformName: 'YouTube',
        searchQuery,
      };
    }

    return {
      kind: 'youtube-browse',
      platformName: 'YouTube',
      searchQuery: '',
    };
  }

  // 2. Vimeo
  if (host === 'vimeo.com') {
    const m = path.match(/^\/(\d{5,15})/);
    if (m) {
      return {
        kind: 'embed',
        platformName: 'Vimeo',
        embedUrl: `https://player.vimeo.com/video/${m[1]}`,
        note: 'Playing via official Vimeo embed player.',
      };
    }
  }

  // 3. Spotify
  if (host === 'open.spotify.com') {
    const m = path.match(/^\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]{10,32})/);
    if (m) {
      return {
        kind: 'embed',
        platformName: 'Spotify',
        embedUrl: `https://open.spotify.com/embed/${m[1]}/${m[2]}`,
        note: 'Playing via official Spotify embed player.',
      };
    }
  }

  // 4. Dailymotion
  if (host === 'dailymotion.com') {
    const m = path.match(/^\/video\/([a-zA-Z0-9]{4,16})/);
    if (m) {
      return {
        kind: 'embed',
        platformName: 'Dailymotion',
        embedUrl: `https://www.dailymotion.com/embed/video/${m[1]}`,
        note: 'Playing via official Dailymotion embed player.',
      };
    }
  }

  // 5. Loom
  if (host === 'loom.com') {
    const m = path.match(/^\/share\/([a-zA-Z0-9]{16,48})/);
    if (m) {
      return {
        kind: 'embed',
        platformName: 'Loom',
        embedUrl: `https://www.loom.com/embed/${m[1]}`,
        note: 'Playing via official Loom embed player.',
      };
    }
  }

  // 6. CodePen
  if (host === 'codepen.io') {
    const m = path.match(/^\/([^/]+)\/pen\/([a-zA-Z0-9]{4,16})/);
    if (m) {
      return {
        kind: 'embed',
        platformName: 'CodePen',
        embedUrl: `https://codepen.io/${encodeURIComponent(m[1])}/embed/${encodeURIComponent(m[2])}?default-tab=result`,
        note: 'Loaded via official CodePen embed.',
      };
    }
  }

  // 7. StackBlitz
  if (host === 'stackblitz.com' && path.startsWith('/edit/')) {
    const embed = new URL(parsed.toString());
    embed.searchParams.set('embed', '1');
    return {
      kind: 'embed',
      platformName: 'StackBlitz',
      embedUrl: embed.toString(),
      note: 'Loaded via official StackBlitz embed.',
    };
  }

  // 8. Figma
  if (host === 'figma.com' && (path.startsWith('/file/') || path.startsWith('/design/') || path.startsWith('/proto/'))) {
    return {
      kind: 'embed',
      platformName: 'Figma',
      embedUrl: `https://www.figma.com/embed?embed_host=geospace&url=${encodeURIComponent(parsed.toString())}`,
      note: 'Loaded via official Figma embed.',
    };
  }

  // 9. SoundCloud
  if (host === 'soundcloud.com' && path.split('/').filter(Boolean).length >= 2) {
    return {
      kind: 'embed',
      platformName: 'SoundCloud',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(parsed.toString())}&color=%23438BFF`,
      note: 'Playing via official SoundCloud embed player.',
    };
  }

  return { kind: 'direct' };
}

export function buildYouTubeEmbedUrl(videoId: string, autoplay = true): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0${autoplay ? '&autoplay=1' : ''}`;
}
