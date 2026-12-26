// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { normalizePreviewSettings, type PreviewSettings } from '../src/core/preview';
import type { ShortsHost } from '../src/host/types';

const mocks = vi.hoisted(() => ({
  seek: vi.fn(),
  progress: undefined as undefined | ((value: number) => void),
}));

vi.mock('../src/ui/Player', async () => {
  const React = await import('react');
  return {
    Player: React.forwardRef(function Player(props: any, ref: any) {
      mocks.progress = props.onProgress;
      React.useImperativeHandle(ref, () => ({ activeVideo: () => null, seek: mocks.seek }));
      return React.createElement('div', { 'data-testid': 'player', 'data-video-id': props.preview.video.id });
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

function makeHost(duration: number, settings?: Partial<PreviewSettings>): ShortsHost {
  return {
    libraries: vi.fn(async () => [{ id: 'lib', name: 'Library' }]),
    folders: vi.fn(async () => ({ items: [], total: 0 })),
    videos: vi.fn(async () => [{ id: 'v1', name: 'One', duration }]),
    stream: vi.fn(),
    openVideo: vi.fn(),
    exit: vi.fn(),
    previewSettings: normalizePreviewSettings(settings),
    savePreviewSettings: vi.fn(),
  } as unknown as ShortsHost;
}

async function renderShorts(host: ShortsHost) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<Shorts host={host} />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const stage = container.querySelector('.shorts-stage') as HTMLElement;
  const click = async (clientX: number) => {
    await act(async () => {
      stage.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY: 100, detail: 0 }));
    });
  };
  const doubleClick = async (clientX: number) => { await click(clientX); await click(clientX); };
  const wait = async (ms: number) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
  return { container, root, click, doubleClick, wait };
}

async function cleanup(container: HTMLElement, root: ReturnType<typeof createRoot>) {
  await act(async () => { root.unmount(); });
  container.remove();
}

beforeEach(() => { mocks.seek.mockClear(); mocks.progress = undefined; });
afterEach(() => { document.body.innerHTML = ''; });

it('seeks forward and backward by five seconds and clamps to the timeline', async () => {
  const { container, root, doubleClick, wait } = await renderShorts(makeHost(8));
  const tapToggle = () => container.querySelector('.shorts-tap-toggle')!.getAttribute('aria-label');
  expect(tapToggle()).toBe('Pause video');

  await doubleClick(800);
  expect(mocks.seek).toHaveBeenLastCalledWith(5);
  expect(container.querySelector('.shorts-seek-feedback')?.textContent).toBe('+5s');
  expect(tapToggle()).toBe('Pause video');
  await wait(380);
  expect(tapToggle()).toBe('Pause video');

  await doubleClick(800);
  expect(mocks.seek).toHaveBeenLastCalledWith(8);
  await doubleClick(800);
  expect(mocks.seek).toHaveBeenLastCalledWith(8);

  await doubleClick(200);
  expect(mocks.seek).toHaveBeenLastCalledWith(3);
  expect(container.querySelector('.shorts-seek-feedback')?.textContent).toBe('−5s');
  await cleanup(container, root);
});

it('clamps backward seeks at the start', async () => {
  const { container, root, doubleClick } = await renderShorts(makeHost(8));
  await doubleClick(200);
  expect(mocks.seek).toHaveBeenLastCalledWith(0);
  await cleanup(container, root);
});

it('keeps single-tap play/pause working after the double-tap window', async () => {
  const { container, root, click, wait } = await renderShorts(makeHost(8));
  const tapToggle = () => container.querySelector('.shorts-tap-toggle')!.getAttribute('aria-label');
  await click(800);
  expect(tapToggle()).toBe('Pause video');
  await wait(380);
  expect(tapToggle()).toBe('Play video');
  expect(mocks.seek).not.toHaveBeenCalled();
  await cleanup(container, root);
});

it('uses the full video timeline when whole videos is enabled', async () => {
  const { container, root, doubleClick } = await renderShorts(makeHost(120, { wholeVideos: true }));
  await act(async () => { mocks.progress?.(0.5); });
  await doubleClick(800);
  expect(mocks.seek).toHaveBeenLastCalledWith(65);
  await cleanup(container, root);
});

it('handles mouse double-click events directly', async () => {
  const { container, root } = await renderShorts(makeHost(8));
  const stage = container.querySelector('.shorts-stage') as HTMLElement;
  await act(async () => {
    stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 800, clientY: 100 }));
  });
  expect(mocks.seek).toHaveBeenLastCalledWith(5);
  expect(container.querySelector('.shorts-tap-toggle')!.getAttribute('aria-label')).toBe('Pause video');
  await cleanup(container, root);
});
