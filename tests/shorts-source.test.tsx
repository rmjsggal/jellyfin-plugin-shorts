// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { normalizePreviewSettings } from '../src/core/preview';
import type { ShortsHost } from '../src/host/types';

vi.mock('../src/ui/Player', async () => {
  const React = await import('react');
  return {
    Player: React.forwardRef(function Player(props: any, ref: any) {
      React.useImperativeHandle(ref, () => ({ activeVideo: () => null, seek() {} }));
      return React.createElement('div', { 'data-testid': 'player', 'data-segments': String(props.segments) });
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

function makeHost(userSource: ShortsHost['userSource']): ShortsHost {
  return {
    libraries: vi.fn(async () => [{ id: 'local-lib', name: 'Local' }, { id: 'server-lib', name: 'Server' }]),
    folders: vi.fn(async () => ({ items: [], total: 0 })),
    videos: vi.fn(async () => [{ id: 'v1', name: 'One', duration: 60 }]),
    stream: vi.fn(),
    openVideo: vi.fn(),
    exit: vi.fn(),
    previewSettings: normalizePreviewSettings(),
    libraryId: 'local-lib',
    folderId: 'local-folder',
    folderName: 'Local folder',
    userSource,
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

it('uses the server-assigned folder source before loading videos', async () => {
  const userSource = vi.fn(async () => ({ libraryId: 'server-lib', folderId: 'server-folder', folderName: 'Server folder' }));
  const host = makeHost(userSource);
  const { container, root } = await renderShorts(host);
  expect(userSource).toHaveBeenCalledTimes(1);
  expect(host.videos).toHaveBeenCalledTimes(1);
  expect(host.videos).toHaveBeenCalledWith('server-folder', expect.any(AbortSignal));
  await act(async () => { root.unmount(); });
  container.remove();
});

it('keeps the local selection when no server source is assigned', async () => {
  const userSource = vi.fn(async () => null);
  const host = makeHost(userSource);
  const { container, root } = await renderShorts(host);
  expect(userSource).toHaveBeenCalledTimes(1);
  expect(host.videos).toHaveBeenCalledTimes(1);
  expect(host.videos).toHaveBeenCalledWith('local-folder', expect.any(AbortSignal));
  await act(async () => { root.unmount(); });
  container.remove();
});
