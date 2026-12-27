// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { normalizePreviewSettings } from '../src/core/preview';
import type { SavedPlaylist, ShortsHost } from '../src/host/types';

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
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const libraryVideos = [
  { id: 'l1', name: 'Library One', duration: 60 },
  { id: 'l2', name: 'Library Two', duration: 90 },
];
const roadTrip: SavedPlaylist = {
  id: 'p1',
  name: 'Road trip',
  updatedAt: '2024-01-02T00:00:00Z',
  currentVideoId: 'v2',
  videos: [
    { id: 'v1', name: 'Saved One', duration: 30 },
    { id: 'v2', name: 'Saved Two', duration: 45 },
    { id: 'v3', name: 'Saved Three', duration: 60 },
  ],
};

function makeHost(overrides: Partial<ShortsHost> = {}): ShortsHost {
  const savedList = [{ id: 'p1', name: 'Road trip', count: 3, currentVideoId: 'v2', updatedAt: '2024-01-02T00:00:00Z' }];
  return {
    libraries: vi.fn(async () => [{ id: 'lib', name: 'Library' }]),
    folders: vi.fn(async () => ({ items: [], total: 0 })),
    videos: vi.fn(async () => libraryVideos),
    stream: vi.fn(),
    openVideo: vi.fn(),
    exit: vi.fn(),
    previewSettings: normalizePreviewSettings(),
    savePreviewSettings: vi.fn(),
    settingsPage: true,
    playlists: vi.fn(async () => ({ activePlaylistId: null, playlists: savedList })),
    getPlaylist: vi.fn(async (id: string) => id === 'p1' ? roadTrip : { ...roadTrip, id }),
    savePlaylist: vi.fn(async (record: any) => ({ id: record.id ?? 'new-id', name: record.name, updatedAt: '2024-01-03T00:00:00Z', currentVideoId: record.currentVideoId ?? null, videos: record.videos })),
    savePlaylistProgress: vi.fn(async () => {}),
    setActivePlaylist: vi.fn(async (id: string | null) => id),
    deletePlaylist: vi.fn(async () => {}),
    ...overrides,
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

async function openPlaylist(container: HTMLElement) {
  const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === 'Playlist')!;
  await act(async () => { button.click(); });
}

async function wait(ms: number) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
}

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers(); });

it('auto-loads the active saved playlist at its stored position without loading the library queue', async () => {
  const host = makeHost({
    playlists: vi.fn(async () => ({ activePlaylistId: 'p1', playlists: [{ id: 'p1', name: 'Road trip', count: 3, currentVideoId: 'v2', updatedAt: '2024-01-02T00:00:00Z' }] })),
  });
  const { container, root } = await renderShorts(host);
  expect(host.videos).not.toHaveBeenCalled();
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v2');
  expect(container.querySelector('.shorts-video-title')?.textContent).toBe('Saved Two');
  await openPlaylist(container);
  expect(container.querySelector('.shorts-playlist-head h2')?.textContent).toContain('Road trip');
  const select = container.querySelector('select[aria-label="Saved playlists"]') as HTMLSelectElement;
  expect(select.value).toBe('p1');
  expect(Array.from(select.options).map(option => option.textContent)).toContain('Road trip · 3 videos (resume)');
  await cleanup(container, root);
});

it('saves the current queue as a new playlist and marks it active', async () => {
  const host = makeHost();
  const { container, root } = await renderShorts(host);
  await openPlaylist(container);
  const save = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save')!;
  await act(async () => { save.click(); });
  const nameInput = container.querySelector('input[aria-label="Playlist name"]') as HTMLInputElement;
  expect(nameInput).toBeTruthy();
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setValue.call(nameInput, 'My Faves');
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const confirm = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save playlist')!;
  await act(async () => { confirm.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.savePlaylist).toHaveBeenCalledWith(expect.objectContaining({
    name: 'My Faves',
    videos: expect.arrayContaining(libraryVideos),
    currentVideoId: expect.any(String),
  }), expect.any(AbortSignal));
  expect(host.setActivePlaylist).toHaveBeenCalledWith('new-id', expect.any(AbortSignal));
  expect(container.querySelector('.shorts-playlist-head h2')?.textContent).toContain('My Faves');
  expect(container.querySelector('select[aria-label="Saved playlists"] option[value="new-id"]')?.textContent).toContain('My Faves · 2 videos (resume)');
  await cleanup(container, root);
});

it('loads a saved playlist from the selector and resumes at its saved video', async () => {
  const host = makeHost();
  const { container, root } = await renderShorts(host);
  await openPlaylist(container);
  const select = container.querySelector('select[aria-label="Saved playlists"]') as HTMLSelectElement;
  await act(async () => {
    select.value = 'p1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.getPlaylist).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
  expect(host.setActivePlaylist).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v2');
  expect(container.querySelector('.shorts-playlist-head h2')?.textContent).toContain('Road trip');
  expect((container.querySelector('select[aria-label="Saved playlists"]') as HTMLSelectElement).value).toBe('p1');
  await cleanup(container, root);
});

it('saves progress on navigation and on pagehide, and updates the active playlist with changed order', async () => {
  const host = makeHost({
    playlists: vi.fn(async () => ({ activePlaylistId: 'p1', playlists: [{ id: 'p1', name: 'Road trip', count: 3, currentVideoId: 'v2', updatedAt: '2024-01-02T00:00:00Z' }] })),
  });
  const { container, root } = await renderShorts(host);
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v2');
  await act(async () => { container.querySelector('.shorts-viewer')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-video-id')).toBe('v3');
  await wait(1100);
  expect(host.savePlaylistProgress).toHaveBeenLastCalledWith('p1', 'v3', expect.any(AbortSignal));

  await act(async () => { window.dispatchEvent(new Event('pagehide')); });
  expect(host.savePlaylistProgress).toHaveBeenLastCalledWith('p1', 'v3', expect.any(AbortSignal));

  await openPlaylist(container);
  const sortSelect = container.querySelector('select[aria-label="Sort playlist"]') as HTMLSelectElement;
  await act(async () => {
    sortSelect.value = 'name';
    sortSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const saveChanges = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save changes')!;
  await act(async () => { saveChanges.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.savePlaylist).toHaveBeenCalledWith({
    id: 'p1',
    name: 'Road trip',
    videos: [
      { id: 'v1', name: 'Saved One', duration: 30 },
      { id: 'v3', name: 'Saved Three', duration: 60 },
      { id: 'v2', name: 'Saved Two', duration: 45 },
    ],
    currentVideoId: 'v3',
  }, expect.any(AbortSignal));
  await cleanup(container, root);
});

it('deletes the active playlist with inline confirmation and returns to the library queue', async () => {
  const host = makeHost({
    playlists: vi.fn(async () => ({ activePlaylistId: 'p1', playlists: [{ id: 'p1', name: 'Road trip', count: 3, currentVideoId: 'v2', updatedAt: '2024-01-02T00:00:00Z' }] })),
  });
  const { container, root } = await renderShorts(host);
  await openPlaylist(container);
  const deleteButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Delete')!;
  await act(async () => { deleteButton.click(); });
  const confirm = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Confirm delete')!;
  expect(confirm).toBeTruthy();
  await act(async () => { confirm.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.deletePlaylist).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
  expect(host.videos).toHaveBeenCalledWith('lib', expect.any(AbortSignal));
  await openPlaylist(container);
  expect(container.querySelector('.shorts-playlist-head h2')?.textContent).toContain('Playlist');
  expect((container.querySelector('select[aria-label="Saved playlists"]') as HTMLSelectElement).value).toBe('');
  await cleanup(container, root);
});

it('leaves playlist mode with Use library instead and clears the active playlist', async () => {
  const host = makeHost({
    playlists: vi.fn(async () => ({ activePlaylistId: 'p1', playlists: [{ id: 'p1', name: 'Road trip', count: 3, currentVideoId: 'v2', updatedAt: '2024-01-02T00:00:00Z' }] })),
  });
  const { container, root } = await renderShorts(host);
  await openPlaylist(container);
  const useLibrary = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Use library instead')!;
  await act(async () => { useLibrary.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.setActivePlaylist).toHaveBeenCalledWith(null, expect.any(AbortSignal));
  expect(host.videos).toHaveBeenCalledWith('lib', expect.any(AbortSignal));
  await openPlaylist(container);
  expect(container.querySelector('.shorts-playlist-head h2')?.textContent).toContain('Playlist');
  expect((container.querySelector('select[aria-label="Saved playlists"]') as HTMLSelectElement).value).toBe('');
  await cleanup(container, root);
});
