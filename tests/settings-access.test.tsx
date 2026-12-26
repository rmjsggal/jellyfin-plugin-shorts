// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AccessSettings } from '../src/plugin/settings';
import type { ShortsHost } from '../src/host/types';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const alice = '11111111-1111-1111-1111-111111111111';
const bob = '22222222-2222-2222-2222-222222222222';
const aliceN = alice.replace(/-/g, '');
const bobN = bob.replace(/-/g, '');

function flush() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

it('shows per-user library and folder selectors and saves the access payload', async () => {
  const host = {
    accessConfig: vi.fn(async () => ({
      allowAllUsers: false,
      allowedUserIds: [aliceN],
      sources: [{ userId: aliceN, libraryId: 'lib-a', folderId: '', folderName: '' }],
    })),
    users: vi.fn(async () => [
      { id: alice, name: 'Alice', isAdministrator: false },
      { id: bob, name: 'Bob', isAdministrator: true },
    ]),
    libraries: vi.fn(async () => [
      { id: 'lib-a', name: 'Movies' },
      { id: 'lib-b', name: 'Home Videos' },
    ]),
    folders: vi.fn(async () => ({ items: [{ id: 'folder-1', name: 'Trips' }], total: 1 })),
    saveAccessConfig: vi.fn(async (config: any) => config),
  } as unknown as ShortsHost;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<AccessSettings host={host} />); });
  await act(async () => { await flush(); });

  const checkboxes = () => Array.from(container.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
  const selects = () => Array.from(container.querySelectorAll('select')) as HTMLSelectElement[];
  expect(container.textContent).toContain('Who can use Shorts');
  expect(container.textContent).toContain('Alice');
  expect(container.textContent).toContain('Bob');
  expect(container.textContent).toContain('(admin)');
  expect(checkboxes()).toHaveLength(3);
  expect(checkboxes()[0].checked).toBe(false);
  expect(checkboxes()[1].checked).toBe(true);
  expect(checkboxes()[2].checked).toBe(false);
  expect(selects()).toHaveLength(2);
  expect(selects()[0].value).toBe('lib-a');
  expect(selects()[1].value).toBe('');

  await act(async () => { checkboxes()[0].click(); });
  expect(container.textContent).toContain('Alice');
  expect(checkboxes()[1].disabled).toBe(true);
  expect(checkboxes()[1].checked).toBe(true);
  expect(checkboxes()[2].disabled).toBe(true);
  expect(checkboxes()[2].checked).toBe(true);
  expect(selects()[0].disabled).toBe(false);
  await act(async () => { checkboxes()[0].click(); });
  expect(checkboxes()[1].disabled).toBe(false);

  await act(async () => {
    const bobRow = Array.from(container.querySelectorAll('.shorts-access-user')).find(row => row.textContent?.includes('Bob'))!;
    const select = bobRow.querySelector('select') as HTMLSelectElement;
    select.value = 'lib-b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const bobRow = () => Array.from(container.querySelectorAll('.shorts-access-user')).find(row => row.textContent?.includes('Bob'))!;
  const chooseFolder = Array.from(bobRow().querySelectorAll('button')).find(button => button.textContent === 'Choose folder (optional)') as HTMLButtonElement;
  expect(chooseFolder).toBeTruthy();
  await act(async () => { chooseFolder.click(); });
  await act(async () => { await flush(); });
  const folderButton = Array.from(bobRow().querySelectorAll('button')).find(button => button.textContent?.includes('Trips')) as HTMLButtonElement;
  expect(folderButton).toBeTruthy();
  await act(async () => { folderButton.click(); });

  const save = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save access') as HTMLButtonElement;
  await act(async () => { save.click(); });
  await act(async () => { await flush(); });

  expect(host.saveAccessConfig).toHaveBeenCalledWith({
    allowAllUsers: false,
    allowedUserIds: [aliceN],
    sources: [
      { userId: aliceN, libraryId: 'lib-a', folderId: '', folderName: '' },
      { userId: bobN, libraryId: 'lib-b', folderId: 'folder-1', folderName: 'Trips' },
    ],
  }, expect.any(AbortSignal));
  expect(container.textContent).toContain('Access settings saved.');

  await act(async () => { root.unmount(); });
  container.remove();
});
