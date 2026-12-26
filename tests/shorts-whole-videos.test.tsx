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
vi.mock('../src/ui/PreviewSettingsDialog', () => ({ PreviewSettingsDialog: () => null }));
import { Shorts } from '../src/ui/Shorts';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function makeHost(wholeVideos: boolean): ShortsHost {
  return {
    libraries: vi.fn(async () => [{ id: 'lib', name: 'Library' }]),
    folders: vi.fn(async () => ({ items: [], total: 0 })),
    videos: vi.fn(async () => [{ id: 'v1', name: 'One', duration: 120 }, { id: 'v2', name: 'Two', duration: 120 }]),
    stream: vi.fn(),
    openVideo: vi.fn(),
    exit: vi.fn(),
    previewSettings: normalizePreviewSettings({ wholeVideos }),
    savePreviewSettings: vi.fn(),
  } as unknown as ShortsHost;
}

async function renderShorts(wholeVideos: boolean) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const host = makeHost(wholeVideos);
  await act(async () => { root.render(<Shorts host={host} />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  return { container, root, host };
}

async function cleanup(container: HTMLElement, root: ReturnType<typeof createRoot>) {
  await act(async () => { root.unmount(); });
  container.remove();
}

afterEach(() => { document.body.innerHTML = ''; });

it('starts with segments off when whole videos is enabled', async () => {
  const { container, root } = await renderShorts(true);
  const button = container.querySelector('.shorts-segments')!;
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.textContent).toContain('Segments off');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-segments')).toBe('false');
  await cleanup(container, root);
});

it('keeps preview moments on by default', async () => {
  const { container, root } = await renderShorts(false);
  const button = container.querySelector('.shorts-segments')!;
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(container.querySelector('[data-testid="player"]')?.getAttribute('data-segments')).toBe('true');
  await cleanup(container, root);
});

it('resets the per-video segments override to off on the next video when whole videos is enabled', async () => {
  const { container, root, host } = await renderShorts(true);
  const button = container.querySelector('.shorts-segments') as HTMLButtonElement;
  await act(async () => { button.click(); });
  expect(button.getAttribute('aria-pressed')).toBe('true');
  await act(async () => { container.querySelector('.shorts-viewer')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
  expect(container.querySelector('.shorts-segments')!.getAttribute('aria-pressed')).toBe('false');
  expect(container.querySelector('.shorts-segments')!.textContent).toContain('Segments off');
  expect(host.savePreviewSettings).not.toHaveBeenCalled();
  await cleanup(container, root);
});

it('resets the per-video segments override to on on the next video when whole videos is off', async () => {
  const { container, root } = await renderShorts(false);
  const button = container.querySelector('.shorts-segments') as HTMLButtonElement;
  await act(async () => { button.click(); });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  await act(async () => { container.querySelector('.shorts-viewer')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
  expect(container.querySelector('.shorts-segments')!.getAttribute('aria-pressed')).toBe('true');
  await cleanup(container, root);
});
