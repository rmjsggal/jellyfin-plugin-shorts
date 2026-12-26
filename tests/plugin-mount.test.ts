import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, expect, it, vi } from 'vitest';

const configHtml = readFileSync(new URL('../plugin/Jellyfin.Plugin.Shorts/Configuration/config.html', import.meta.url), 'utf8');
const pageHtml = readFileSync(new URL('../plugin/Jellyfin.Plugin.Shorts/Web/page.html', import.meta.url), 'utf8');

function inlineScript(html: string) {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!match) throw new Error('Expected an inline script');
  return match[1];
}

function fragment(html: string) {
  return html.replace(/<script>[\s\S]*?<\/script>/, '');
}

function createWindow() {
  return new JSDOM('<!doctype html><html><head><script id="earlier-head-script"></script></head><body></body></html>', {
    runScripts: 'dangerously',
    url: 'https://example.test/web/',
  }).window;
}

function runFromHead(domWindow: ReturnType<typeof createWindow>, code: string) {
  const script = domWindow.document.createElement('script');
  script.textContent = code;
  domWindow.document.head.appendChild(script);
}

afterEach(() => vi.restoreAllMocks());

it('mounts the settings page when the dashboard evaluates its script from a temporary head script', () => {
  const domWindow = createWindow();
  domWindow.document.body.innerHTML = fragment(configHtml);
  const mount = domWindow.document.querySelector('[data-jellyfin-shorts-mount="settings"]')!;
  expect(mount).not.toBeNull();
  expect(mount.closest('[data-role="page"]')).not.toBeNull();
  const mountSettings = vi.fn();
  (domWindow as unknown as { ApiClient: unknown }).ApiClient = { getUrl: (path: string) => `/jellyfin/${path}` };
  (domWindow as unknown as { JellyfinShorts: unknown }).JellyfinShorts = { mountJellyfinSettings: mountSettings };

  runFromHead(domWindow, inlineScript(configHtml));

  expect(mountSettings).toHaveBeenCalledTimes(1);
  expect(mountSettings.mock.calls[0][0]).toBe(mount);
  expect(domWindow.document.head.contains(mountSettings.mock.calls[0][0])).toBe(false);
  domWindow.close();
});

it('mounts the feed page from a temporary head script and picks the newest matching page', () => {
  const domWindow = createWindow();
  domWindow.document.body.innerHTML = fragment(pageHtml);
  const older = domWindow.document.querySelector('[data-jellyfin-shorts-mount="feed"]')!;
  const newer = older.cloneNode(true) as HTMLElement;
  domWindow.document.body.appendChild(newer);
  const mountFeed = vi.fn();
  (domWindow as unknown as { ApiClient: unknown }).ApiClient = { getUrl: (path: string) => `/jellyfin/${path}` };
  (domWindow as unknown as { JellyfinShorts: unknown }).JellyfinShorts = { mountJellyfin: mountFeed };

  runFromHead(domWindow, inlineScript(pageHtml));

  expect(mountFeed).toHaveBeenCalledTimes(1);
  expect(mountFeed.mock.calls[0][0]).toBe(newer);
  expect(mountFeed.mock.calls[0][0]).not.toBe(older);
  domWindow.close();
});

it('also works when a legacy page loader runs the inline script beside the mount element', () => {
  const domWindow = createWindow();
  domWindow.document.body.innerHTML = configHtml;
  const originalScript = domWindow.document.querySelector('body script')!;
  const mount = domWindow.document.querySelector('[data-jellyfin-shorts-mount="settings"]')!;
  const mountSettings = vi.fn();
  (domWindow as unknown as { ApiClient: unknown }).ApiClient = { getUrl: (path: string) => `/jellyfin/${path}` };
  (domWindow as unknown as { JellyfinShorts: unknown }).JellyfinShorts = { mountJellyfinSettings: mountSettings };
  const replacement = domWindow.document.createElement('script');
  replacement.textContent = originalScript.textContent;
  originalScript.replaceWith(replacement);

  expect(mountSettings).toHaveBeenCalledTimes(1);
  expect(mountSettings.mock.calls[0][0]).toBe(mount);
  domWindow.close();
});
