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
vi.mock('../src/ui/PreviewSettingsDialog', async () => {
  const React = await import('react');
  return {
    PreviewSettingsDialog: (props: any) => React.createElement('div', { 'data-testid': 'settings-dialog' },
      React.createElement('button', { onClick: () => props.onSave(props.settings, 'server-lib', { id: 'server-folder', name: 'Server folder' }) }, 'Mock save'),
      React.createElement('button', { onClick: props.onClose }, 'Mock close')),
  };
});
import { Shorts } from '../src/ui/Shorts';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

function makeHost(overrides: Partial<ShortsHost> = {}): ShortsHost {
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
    userSource: vi.fn(async () => null),
    saveUserSource: vi.fn(async (selection: any) => ({ ...selection })),
    savePreviewSettings: vi.fn(),
    settingsPage: true,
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

afterEach(() => { document.body.innerHTML = ''; });

it('shows a Settings button in plugin mode and saves the chosen source to the account', async () => {
  const host = makeHost();
  const { container, root } = await renderShorts(host);
  const settingsButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings');
  expect(settingsButton).toBeTruthy();
  await act(async () => { settingsButton!.click(); });
  const saveButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Mock save');
  expect(saveButton).toBeTruthy();
  await act(async () => { saveButton!.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

  const selection = { libraryId: 'server-lib', folderId: 'server-folder', folderName: 'Server folder' };
  expect(host.saveUserSource).toHaveBeenCalledWith(selection, expect.any(AbortSignal));
  expect(host.savePreviewSettings).toHaveBeenCalledWith(expect.anything(), selection);
  expect(container.textContent).toContain('Settings saved to your account.');
  expect(container.querySelector('[data-testid="settings-dialog"]')).toBeNull();
  expect(host.videos).toHaveBeenCalledWith('server-folder', expect.any(AbortSignal));
  await cleanup(container, root);
});

it('keeps the local save when the account save fails', async () => {
  const host = makeHost({ saveUserSource: vi.fn(async () => { throw new Error('offline'); }) });
  const { container, root } = await renderShorts(host);
  const settingsButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings');
  await act(async () => { settingsButton!.click(); });
  const saveButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Mock save');
  await act(async () => { saveButton!.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.savePreviewSettings).toHaveBeenCalledWith(expect.anything(), { libraryId: 'server-lib', folderId: 'server-folder', folderName: 'Server folder' });
  expect(container.textContent).toContain('Settings saved for this browser. Account save failed.');
  await cleanup(container, root);
});

it('does not call saveUserSource in standalone mode', async () => {
  const host = makeHost({ settingsPage: undefined });
  const { container, root } = await renderShorts(host);
  const settingsButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings');
  expect(settingsButton).toBeTruthy();
  await act(async () => { settingsButton!.click(); });
  const saveButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Mock save');
  await act(async () => { saveButton!.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(host.saveUserSource).not.toHaveBeenCalled();
  expect(host.savePreviewSettings).toHaveBeenCalled();
  expect(container.textContent).toContain('Settings saved.');
  await cleanup(container, root);
});
