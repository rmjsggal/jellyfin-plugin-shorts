import type { Video } from './preview';

export type PlaylistSortField = 'name' | 'date' | 'duration' | 'series';
export type SortDirection = 'asc' | 'desc';
export type PlaylistOrder = 'shuffle' | PlaylistSortField;
export const PLAYLIST_PAGE_SIZE = 100;

const nameCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const dateValue = (value?: string) => {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function sortVideos(videos: Video[], field: PlaylistSortField, direction: SortDirection): Video[] {
  const sign = direction === 'desc' ? -1 : 1;
  return [...videos].sort((a, b) => {
    let difference = 0;
    if (field === 'name') difference = nameCompare(a.name, b.name);
    else if (field === 'series') difference = nameCompare(a.series || '', b.series || '');
    else if (field === 'duration') difference = a.duration - b.duration;
    else difference = dateValue(a.dateCreated) - dateValue(b.dateCreated);
    return difference * sign;
  });
}

export function shuffleVideos(videos: Video[], random = Math.random): Video[] {
  const result = [...videos];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function applyPlaylistOrder(videos: Video[], order: PlaylistOrder, direction: SortDirection, random = Math.random): Video[] {
  return order === 'shuffle' ? shuffleVideos(videos, random) : sortVideos(videos, order, direction);
}

export function findVideoIndex(videos: Video[], videoId?: string): number {
  if (!videoId) return -1;
  return videos.findIndex(video => video.id === videoId);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function formatDateAdded(dateCreated?: string): string {
  if (!dateCreated) return 'Unknown date';
  const date = new Date(dateCreated);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
