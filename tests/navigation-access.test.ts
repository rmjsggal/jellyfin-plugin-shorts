import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';

const navigationJs = readFileSync(new URL('../plugin/Jellyfin.Plugin.Shorts/Web/navigation.js', import.meta.url), 'utf8');

function createDom(api: Record<string, unknown>, body = '<div class="headerRight"></div>') {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://example.test/web/',
  });
  (dom.window as unknown as { ApiClient: unknown }).ApiClient = api;
  const script = dom.window.document.createElement('script');
  script.textContent = navigationJs;
  dom.window.document.head.appendChild(script);
  return dom;
}

function flush() {
  return new Promise(resolve => setTimeout(resolve, 50));
}

it('injects the header button only when access is allowed and caches the check', async () => {
  const getJSON = vi.fn(async (_url: string) => ({ allowed: true }));
  const dom = createDom({ getCurrentUserId: () => 'user-1', getUrl: (path: string) => `/jellyfin/${path}`, getJSON });
  await flush();
  expect(getJSON).toHaveBeenCalledTimes(1);
  expect(getJSON.mock.calls[0][0]).toBe('/jellyfin/Shorts/Access');
  expect(dom.window.document.querySelector('.shorts-navbar-button')).not.toBeNull();
  dom.window.document.body.appendChild(dom.window.document.createElement('div'));
  await flush();
  dom.window.document.body.appendChild(dom.window.document.createElement('div'));
  await flush();
  expect(getJSON).toHaveBeenCalledTimes(1);
  dom.window.close();
});

it('removes the header button and Plugin Pages entry when access is denied', async () => {
  const getJSON = vi.fn(async (_url: string) => ({ allowed: false }));
  const dom = createDom(
    { getCurrentUserId: () => 'user-2', getUrl: (path: string) => `/jellyfin/${path}`, getJSON },
    '<div class="headerRight"></div><a data-plugin-pages="true" href="#/userpluginsettings.html?pageUrl=/Shorts/Page">Shorts</a><hr data-plugin-pages>',
  );
  await flush();
  expect(getJSON).toHaveBeenCalledTimes(1);
  expect(dom.window.document.querySelector('.shorts-navbar-button')).toBeNull();
  expect(dom.window.document.querySelector('a[data-plugin-pages="true"][href*="/Shorts/Page"]')).toBeNull();
  expect(dom.window.document.querySelector('hr[data-plugin-pages]')).toBeNull();
  const link = dom.window.document.createElement('a');
  link.setAttribute('data-plugin-pages', 'true');
  link.setAttribute('href', '#/userpluginsettings.html?pageUrl=/Shorts/Page');
  dom.window.document.body.appendChild(link);
  await flush();
  expect(dom.window.document.querySelector('a[data-plugin-pages="true"][href*="/Shorts/Page"]')).toBeNull();
  expect(getJSON).toHaveBeenCalledTimes(1);
  dom.window.close();
});
