import { SessionQuality } from '../core/quality';
import type { ShortsHost, Stream } from '../host/types';
import type { Video } from '../core/preview';
export interface Session { server: string; token: string; userId: string; deviceId: string }
const ticks = 10_000_000;
const videoTypes = new Set(['Movie', 'Episode', 'Video', 'MusicVideo']);
const fallbackPageSize = 200;
const maxFallbackPages = 5000;
const maxFallbackVideos = 100_000;
function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
}
export function normalizeSources(value: unknown) {
  return (Array.isArray(value) ? value : [])
    .map((x: any) => {
      if (!x) return null;
      const userId = x.userId ?? x.UserId;
      const libraryId = x.libraryId ?? x.LibraryId;
      if (typeof userId !== 'string' || typeof libraryId !== 'string') return null;
      const folderId = x.folderId ?? x.FolderId;
      const folderName = x.folderName ?? x.FolderName;
      return {
        userId,
        libraryId,
        folderId: typeof folderId === 'string' ? folderId : '',
        folderName: typeof folderName === 'string' ? folderName : '',
      };
    })
    .filter((x): x is { userId: string; libraryId: string; folderId: string; folderName: string } => x !== null);
}
export function normalizeSourceSelection(value: any) {
  if (!value || typeof value.libraryId !== 'string' || !value.libraryId) return null;
  return {
    libraryId: value.libraryId,
    folderId: typeof value.folderId === 'string' && value.folderId ? value.folderId : undefined,
    folderName: typeof value.folderName === 'string' && value.folderName ? value.folderName : undefined,
  };
}
function normalizeSavedVideo(value: any): Video | null {
  if (!value) return null;
  const id = value.id ?? value.Id;
  const name = value.name ?? value.Name;
  if (typeof id !== 'string' || !id) return null;
  const rawDuration = value.duration ?? value.Duration;
  const duration = Number(rawDuration);
  const video: Video = { id, name: typeof name === 'string' && name ? name : id, duration: Number.isFinite(duration) && duration >= 0 ? duration : 0 };
  const series = value.series ?? value.Series;
  if (typeof series === 'string' && series) video.series = series;
  const dateCreated = value.dateCreated ?? value.DateCreated;
  if (typeof dateCreated === 'string' && dateCreated) video.dateCreated = dateCreated;
  return video;
}
export function normalizeSavedPlaylist(value: any) {
  const videos = (Array.isArray(value?.videos) ? value.videos : []).map((video: any) => normalizeSavedVideo(video)).filter((video: Video | null): video is Video => video !== null);
  return {
    id: typeof value?.id === 'string' ? value.id : '',
    name: typeof value?.name === 'string' ? value.name : '',
    updatedAt: typeof value?.updatedAt === 'string' ? value.updatedAt : '',
    currentVideoId: typeof value?.currentVideoId === 'string' && value.currentVideoId ? value.currentVideoId : null,
    videos,
  };
}
function authorization(device: string, token?: string) {
  return `MediaBrowser Client="Jellyfin Shorts", Device="Browser", DeviceId="${device}", Version="0.2.8"${token ? `, Token="${token}"` : ''}`;
}
export function normalizeServer(input: string) {
  const u = new URL(input);
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error('Enter an HTTP or HTTPS server URL without credentials or query parameters.');
  return u.href.replace(/\/$/, '');
}
class SessionExpiredError extends Error {}
async function request(session: Session, path: string, signal?: AbortSignal, init: RequestInit = {}) {
  const response = await fetch(`${session.server}${path}`, { ...init, signal, headers: { 'Content-Type': 'application/json', Authorization: authorization(session.deviceId, session.token), ...init.headers } });
  if (response.status === 401) throw new SessionExpiredError('Session expired or credentials incorrect. Please sign in again.');
  if (!response.ok) throw new Error(`Jellyfin request failed (${response.status}).`);
  return response.status === 204 ? undefined : response.json();
}
export async function signIn(server: string, username: string, password: string): Promise<Session> {
  const session = { server: normalizeServer(server), deviceId: crypto.randomUUID(), token: '', userId: '' };
  const result = await request(session, '/Users/AuthenticateByName', undefined, { method: 'POST', body: JSON.stringify({ Username: username, Pw: password }) });
  return { ...session, token: result.AccessToken, userId: result.User.Id };
}
export async function signOut(session: Session) {
  await request(session, '/Sessions/Logout', undefined, {method:'POST'});
}
export function createJellyfinHost(session: Session, exit: () => void, onExpired = exit): ShortsHost {
  const api = async (path: string, signal?: AbortSignal, init?: RequestInit) => {
    try { return await request(session,path,signal,init); }
    catch (error) { if (error instanceof SessionExpiredError && !signal?.aborted) onExpired(); throw error; }
  };
  return {
    exit,
    async details(id, signal) {
      const item = await api(`/Users/${session.userId}/Items/${encodeURIComponent(id)}`, signal);
      return { favorite: !!item.UserData?.IsFavorite, cast: (item.People || []).filter((p: any) => p.Type === 'Actor').map((p: any) => ({
        id: p.Id, name: p.Name, role: p.Role,
        image: p.PrimaryImageTag ? `${session.server}/Items/${encodeURIComponent(p.Id)}/Images/Primary?${new URLSearchParams({tag:p.PrimaryImageTag,maxWidth:'160'})}` : undefined
      })) };
    },
    async setFavorite(id, favorite) {
      const data = await api(`/Users/${session.userId}/FavoriteItems/${encodeURIComponent(id)}`, undefined, {method: favorite ? 'POST' : 'DELETE'});
      return typeof data?.IsFavorite === 'boolean' ? data.IsFavorite : favorite;
    },
    async libraries(signal) {
      let user: any;
      try {
        user = await api(`/Users/${session.userId}`, signal);
      } catch (error) {
        if (signal.aborted || error instanceof SessionExpiredError) throw error;
      }
      if (user?.Policy?.IsAdministrator) {
        try {
          const folders = await api('/Library/VirtualFolders', signal);
          if (Array.isArray(folders)) {
            const libraries = folders.filter((x: any) => x?.ItemId).map((x: any) => ({ id: x.ItemId, name: x.Name }));
            if (libraries.length) return libraries;
          }
        } catch (error) {
          if (signal.aborted || error instanceof SessionExpiredError) throw error;
        }
      }
      const data = await api(`/Users/${session.userId}/Views`, signal);
      return (data?.Items ?? []).map((x: any) => ({ id: x.Id, name: x.Name }));
    },
    async folders(parentId, query, signal) {
      const q = new URLSearchParams({
        UserId: session.userId,
        ParentId: parentId,
        IncludeItemTypes: 'Folder',
        Recursive: 'false',
        SortBy: 'SortName',
        SortOrder: 'Ascending',
        StartIndex: String(query.startIndex ?? 0),
        Limit: String(query.limit ?? 50),
        EnableTotalRecordCount: 'true',
      });
      const search = query.search?.trim();
      if (search) q.set('SearchTerm', search);
      const data = await api(`/Items?${q}`, signal);
      const items = (data?.Items ?? []).filter((x: any) => x?.Id && typeof x.Name === 'string').map((x: any) => ({ id: x.Id, name: x.Name }));
      return { items, total: Number.isFinite(data?.TotalRecordCount) ? data.TotalRecordCount : items.length };
    },
    async accessConfig(signal) {
      const data = await api('/Shorts/AccessConfig', signal);
      return {
        allowAllUsers: data?.allowAllUsers !== false,
        allowedUserIds: Array.isArray(data?.allowedUserIds) ? data.allowedUserIds.filter((x: any) => typeof x === 'string') : [],
        sources: normalizeSources(data?.sources),
      };
    },
    async saveAccessConfig(config, signal) {
      const data = await api('/Shorts/AccessConfig', signal, { method: 'POST', body: JSON.stringify(config) });
      return {
        allowAllUsers: data?.allowAllUsers !== false,
        allowedUserIds: Array.isArray(data?.allowedUserIds) ? data.allowedUserIds.filter((x: any) => typeof x === 'string') : [],
        sources: normalizeSources(data?.sources),
      };
    },
    async users(signal) {
      const data = await api('/Users', signal);
      return (Array.isArray(data) ? data : []).filter((x: any) => x?.Id).map((x: any) => ({
        id: x.Id,
        name: x.Name || x.Id,
        isAdministrator: x.Policy?.IsAdministrator === true,
      }));
    },
    async userSource(signal) {
      const data = await api('/Shorts/Access', signal);
      return normalizeSourceSelection(data?.source);
    },
    async saveUserSource(selection, signal) {
      const data = await api('/Shorts/UserSource', signal, {
        method: 'POST',
        body: JSON.stringify({ libraryId: selection.libraryId, folderId: selection.folderId ?? '', folderName: selection.folderName ?? '' }),
      });
      return normalizeSourceSelection(data?.source);
    },
    async playlists(signal) {
      const data = await api('/Shorts/Playlists', signal);
      return {
        activePlaylistId: typeof data?.activePlaylistId === 'string' && data.activePlaylistId ? data.activePlaylistId : null,
        playlists: (Array.isArray(data?.playlists) ? data.playlists : [])
          .filter((item: any) => typeof item?.id === 'string' && item.id)
          .map((item: any) => ({
            id: item.id,
            name: typeof item.name === 'string' ? item.name : '',
            count: Number.isFinite(item.count) ? item.count : 0,
            currentVideoId: typeof item.currentVideoId === 'string' && item.currentVideoId ? item.currentVideoId : null,
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
          })),
      };
    },
    async getPlaylist(id, signal) {
      const data = await api(`/Shorts/Playlists/${encodeURIComponent(id)}`, signal);
      return normalizeSavedPlaylist(data);
    },
    async savePlaylist(record, signal) {
      const data = await api('/Shorts/Playlists', signal, { method: 'POST', body: JSON.stringify(record) });
      return normalizeSavedPlaylist(data);
    },
    async savePlaylistProgress(id, videoId, signal) {
      await api(`/Shorts/Playlists/${encodeURIComponent(id)}/progress`, signal, { method: 'POST', body: JSON.stringify({ currentVideoId: videoId }) });
    },
    async setActivePlaylist(id, signal) {
      const data = await api('/Shorts/Playlists/active', signal, { method: 'POST', body: JSON.stringify({ id }) });
      return typeof data?.activePlaylistId === 'string' && data.activePlaylistId ? data.activePlaylistId : null;
    },
    async deletePlaylist(id, signal) {
      await api(`/Shorts/Playlists/${encodeURIComponent(id)}`, signal, { method: 'DELETE' });
    },
    async videos(library, signal) {
      const items: Video[] = [];
      let index = 0;
      // Fetch in bounded pages so large libraries do not require one huge response.
      while (true) {
        throwIfAborted(signal);
        const q = new URLSearchParams({ UserId: session.userId, ParentId: library, Recursive: 'true', IncludeItemTypes: 'Movie,Episode,Video,MusicVideo', Fields: 'RunTimeTicks,DateCreated', StartIndex: String(index), Limit: '200', EnableTotalRecordCount: 'true' });
        const data = await api(`/Items?${q}`, signal);
        throwIfAborted(signal);
        const page = data?.Items ?? [];
        items.push(...page.filter((x: any) => x.RunTimeTicks > 0).map((x: any) => ({ id: x.Id, name: x.Name, series: x.SeriesName, dateCreated: typeof x.DateCreated === 'string' ? x.DateCreated : undefined, duration: x.RunTimeTicks / ticks })));
        index += page.length;
        if (!page.length || (Number.isFinite(data?.TotalRecordCount) && index >= data.TotalRecordCount)) break;
      }
      if (items.length) return items;
      // Some libraries have items without ancestor index rows, so recursive queries return nothing.
      // Walk the item tree non-recursively instead, with cycle protection and bounded work.
      const queue = [library];
      const visited = new Set([library]);
      let queueIndex = 0;
      let pages = 0;
      while (queueIndex < queue.length && pages < maxFallbackPages && items.length < maxFallbackVideos) {
        const parentId = queue[queueIndex++];
        let start = 0;
        while (pages < maxFallbackPages && items.length < maxFallbackVideos) {
          throwIfAborted(signal);
          const q = new URLSearchParams({ UserId: session.userId, ParentId: parentId, Recursive: 'false', IncludeItemTypes: 'Folder,Video,Movie,Episode,MusicVideo', Fields: 'RunTimeTicks,DateCreated', StartIndex: String(start), Limit: String(fallbackPageSize), EnableTotalRecordCount: 'true' });
          pages++;
          const data = await api(`/Items?${q}`, signal);
          throwIfAborted(signal);
          const page = data?.Items ?? [];
          for (const x of page) {
            if (videoTypes.has(x?.Type) && x.RunTimeTicks > 0) {
              items.push({ id: x.Id, name: x.Name, series: x.SeriesName, dateCreated: typeof x.DateCreated === 'string' ? x.DateCreated : undefined, duration: x.RunTimeTicks / ticks });
              if (items.length >= maxFallbackVideos) break;
            } else if (x?.Type === 'Folder' && x.Id && !visited.has(x.Id)) {
              visited.add(x.Id);
              queue.push(x.Id);
            }
          }
          start += page.length;
          if (!page.length || (Number.isFinite(data?.TotalRecordCount) && start >= data.TotalRecordCount)) break;
        }
      }
      return items;
    },
    async stream(video, start, signal, quality = new SessionQuality().request('auto')): Promise<Stream> {
      const data = await api(`/Items/${video.id}/PlaybackInfo`, signal, { method: 'POST', body: JSON.stringify({ UserId: session.userId, StartTimeTicks: Math.round(start * ticks), IsPlayback: true, EnableDirectPlay: true, EnableDirectStream: true, EnableTranscoding: true, MaxStreamingBitrate: quality.bitrate, DeviceProfile: { Name: 'Shorts browser', MaxStreamingBitrate: quality.bitrate, DirectPlayProfiles: [{ Container: 'mp4,m4v', Type: 'Video', VideoCodec: 'h264', AudioCodec: 'aac,mp3' }], TranscodingProfiles: [{ Container: 'ts', Type: 'Video', VideoCodec: 'h264', AudioCodec: 'aac', Protocol: 'hls', Context: 'Streaming', MaxAudioChannels: '2', MinSegments: 1, SegmentLength: 2, BreakOnNonKeyFrames: true }] } }) });
      const source = data.MediaSources?.[0];
      if (!source) throw new Error('No playable media source returned.');
      const sourceBitrate = Number.isFinite(source.Bitrate) && source.Bitrate > 0 ? source.Bitrate : undefined;
      const cleanup = async () => {
        await fetch(`${session.server}/Videos/ActiveEncodings?${new URLSearchParams({ DeviceId: session.deviceId, PlaySessionId: data.PlaySessionId })}`, { method: 'DELETE', headers: { Authorization: authorization(session.deviceId, session.token) } });
      };
      if (signal.aborted) { await cleanup(); throw new DOMException('Aborted', 'AbortError'); }
      if (source.SupportsDirectPlay) {
        const q = new URLSearchParams({ Static: 'true', MediaSourceId: source.Id, api_key: session.token });
        return { url: `${session.server}/Videos/${video.id}/stream?${q}`, hls: false, method: 'Original', sourceBitrate, offset: start, dispose: cleanup };
      }
      if (!source.TranscodingUrl) { await cleanup(); throw new Error('This source requires a playback format the server did not provide.'); }
      const url = new URL(session.server + source.TranscodingUrl);
      url.searchParams.set('EnableAdaptiveBitrateStreaming', String(quality.adaptive));
      url.searchParams.set('api_key', session.token);
      const copy = url.searchParams.get('VideoCodec')?.toLowerCase() === 'copy';
      return { url: url.href, hls: true, method: copy ? 'Direct stream' : 'Transcoding', sourceBitrate, offset: start, dispose: cleanup };
    },
    openVideo(video) { window.open(`${session.server}/web/#/details?id=${encodeURIComponent(video.id)}`, '_blank', 'noopener,noreferrer'); }
  };
}
