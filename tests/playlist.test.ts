import { describe, expect, it } from 'vitest';
import { applyPlaylistOrder, findVideoIndex, formatDateAdded, formatDuration, shuffleVideos, sortVideos } from '../src/core/playlist';
import type { Video } from '../src/core/preview';

const videos: Video[] = [
  { id: 'b', name: 'beta', duration: 120, series: 'Zed', dateCreated: '2024-02-01T00:00:00Z' },
  { id: 'a', name: 'Alpha', duration: 30, series: 'Alpha Show', dateCreated: '2024-03-01T00:00:00Z' },
  { id: 'c', name: 'gamma 10', duration: 60, series: '', dateCreated: '2023-12-01T00:00:00Z' },
  { id: 'd', name: 'gamma 2', duration: 90, series: 'Mid', dateCreated: '2024-01-01T00:00:00Z' },
];

describe('playlist ordering', () => {
  it('sorts names with locale-aware natural ordering in both directions', () => {
    expect(sortVideos(videos, 'name', 'asc').map(video => video.id)).toEqual(['a', 'b', 'd', 'c']);
    expect(sortVideos(videos, 'name', 'desc').map(video => video.id)).toEqual(['c', 'd', 'b', 'a']);
    expect(videos.map(video => video.id)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('sorts durations numerically in both directions', () => {
    expect(sortVideos(videos, 'duration', 'asc').map(video => video.id)).toEqual(['a', 'c', 'd', 'b']);
    expect(sortVideos(videos, 'duration', 'desc').map(video => video.id)).toEqual(['b', 'd', 'c', 'a']);
  });

  it('sorts dates numerically in both directions', () => {
    expect(sortVideos(videos, 'date', 'asc').map(video => video.id)).toEqual(['c', 'd', 'b', 'a']);
    expect(sortVideos(videos, 'date', 'desc').map(video => video.id)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('sorts series and applies shuffle without mutating the source', () => {
    expect(sortVideos(videos, 'series', 'asc').map(video => video.id)).toEqual(['c', 'a', 'd', 'b']);
    const shuffled = shuffleVideos(videos, () => 0.5);
    expect(shuffled).not.toBe(videos);
    expect(shuffled.map(video => video.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(shuffled.map(video => video.id)).toEqual(shuffleVideos(videos, () => 0.5).map(video => video.id));
    expect(videos.map(video => video.id)).toEqual(['b', 'a', 'c', 'd']);
    expect(applyPlaylistOrder(videos, 'name', 'asc').map(video => video.id)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('finds the current video and formats durations and dates', () => {
    expect(findVideoIndex(videos, 'd')).toBe(3);
    expect(findVideoIndex(videos, 'missing')).toBe(-1);
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(formatDateAdded('2024-03-01T00:00:00Z')).toMatch(/2024/);
    expect(formatDateAdded()).toBe('Unknown date');
  });
});
