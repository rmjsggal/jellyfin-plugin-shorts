// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { normalizePreviewSettings } from '../src/core/preview';
import type { ShortsHost } from '../src/host/types';

vi.mock('../src/ui/Player', async () => {
  const React = await import('react');
  return {
    Player: React.forwardRef(function Player(props: any, ref: any) {
      React.useImperativeHandle(ref, () => ({ activeVideo: () => null, seek() {} }));
      return React.createElement('div', { 'data-testid': 'player', 'data-video-id': props.preview.video.id });
    }),
  };
});
vi.mock('../src/ui/SwipeStage', async () => {
  const React = await import('react');
  return {
    SwipeStage: React.forwardRef(function SwipeStage(props: any, ref: any) {
      React.useImperativeHandle(ref, () => ({ navigate: (direction: 1 | -1) => props.onNavigate(direction) }));
      return React.createElement('div', { className: 'shorts-stage' }, props.children);
    }),
  };
});
vi.mock('../src/ui/SeekBar', () => ({ SeekBar: () => null }));
vi.mock('../src/ui/VideoDetails', () => ({ Cast: () => null, useVideoDetails: () => ({ details: undefined, error: undefined, pending: false, toggle: async () => {} }) }));
vi.mock('../src/ui/FullscreenControl', () => ({ FullscreenControl: () => null }));
vi.mock('../src/ui/VolumeControl', () => ({ VolumeControl: () => null }));
vi.mock('../src/ui/QualityOptions', () => ({ QualityPicker: () => null, QualitySettings: () => null }));
vi.mock('../src/ui/PreviewSettingsDialog', () => ({ PreviewSettingsDialog: () => null }));
import { Shorts } from '../src/ui/Shorts';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const manyVideos = Array.from({ length: 150 }, (_, index) => ({
  id: `v${String(index + 1).padStart(3, '0')}`,
  name: `Video ${String(index + 1).padStart(3, '0')}`,
  duration: 60 + index,
  dateCreated: new Date(Date.UTC(2024, 0, (index % 28) + 1)).toISOString(),
}));

function makeHost(): ShortsHost {
  return {
    libraries: vi.fn(async () => [{ id: 'lib', name: 'Library' }]),
    folders: vi.fn(async () => ({ items: [], total: 0 })),
    videos: vi.fn(async () => manyVideos),
    stream: vi.fn(),
    openVideo: vi.fn(),
    exit: vi.fn(),
    previewSettings: normalizePreviewSettings(),
    savePreviewSettings: vi.fn(),
  } as unknown as ShortsHost;
}

async function renderShorts(host: ShortsHost) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<Shorts host={host} />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  return { container, root };
}

async function cleanup(container: HTMLElement, root: ReturnType<typeof createRoot>) {
  await act(async () => { root.unmount(); });
  container.remove();
}

afterEach(() => { document.body.innerHTML = ''; });

it('opens a windowed playlist, sorts the full queue, keeps the current video and jumps to a row', async () => {
  const host = makeHost();
  const { container, root } = await renderShorts(host);
  const initialVideoId = container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id');
  expect(initialVideoId).toBeTruthy();

  const playlistButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Playlist')!;
  await act(async () => { playlistButton.click(); });
  expect(container.querySelectorAll('.shorts-playlist-row')).toHaveLength(100);
  const showMore = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('Show more'))!;
  expect(showMore.textContent).toContain('100 of 150');
  await act(async () => { showMore.click(); });
  expect(container.querySelectorAll('.shorts-playlist-row')).toHaveLength(150);

  const sortSelect = container.querySelector('select[aria-label="Sort playlist"]') as HTMLSelectElement;
  await act(async () => {
    sortSelect.value = 'name';
    sortSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.querySelectorAll('.shorts-playlist-row')).toHaveLength(100);
  expect(container.querySelector('.shorts-playlist-row')?.textContent).toContain('Video 001');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe(initialVideoId);
  const showMoreAgain = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('Show more'));
  if (showMoreAgain) await act(async () => { showMoreAgain.click(); });
  const currentRow = container.querySelector('.shorts-playlist-row[aria-current="true"]');
  expect(currentRow?.textContent).toContain('Now playing');

  const directionButton = container.querySelector('.shorts-playlist-direction') as HTMLButtonElement;
  expect(directionButton.textContent).toBe('Asc');
  await act(async () => { directionButton.click(); });
  expect(directionButton.textContent).toBe('Desc');
  expect(container.querySelector('.shorts-playlist-row')?.textContent).toContain('Video 150');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe(initialVideoId);

  await act(async () => { (container.querySelector('.shorts-playlist-row') as HTMLButtonElement).click(); });
  expect(container.querySelector('.shorts-playlist')).toBeNull();
  expect(container.querySelector('.shorts-video-title')?.textContent).toBe('Video 150');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v150');

  const playlistButtonAgain = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Playlist')!;
  await act(async () => { playlistButtonAgain.click(); });
  expect(container.querySelector('.shorts-playlist-row[aria-current="true"]')?.textContent).toContain('Video 150');
  const shuffleButton = container.querySelector('.shorts-playlist-shuffle') as HTMLButtonElement;
  await act(async () => { shuffleButton.click(); });
  expect((container.querySelector('select[aria-label="Sort playlist"]') as HTMLSelectElement).value).toBe('shuffle');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v150');
  await cleanup(container, root);
});
