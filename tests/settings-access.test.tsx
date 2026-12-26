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

it('loads, edits and saves the admin access section', async () => {
  const host = {
    accessConfig: vi.fn(async () => ({ allowAllUsers: false, allowedUserIds: [aliceN] })),
    users: vi.fn(async () => [
      { id: alice, name: 'Alice', isAdministrator: false },
      { id: bob, name: 'Bob', isAdministrator: true },
    ]),
    saveAccessConfig: vi.fn(async (config: { allowAllUsers: boolean; allowedUserIds: string[] }) => config),
  } as unknown as ShortsHost;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<AccessSettings host={host} />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

  const checkboxes = () => Array.from(container.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
  expect(container.textContent).toContain('Who can use Shorts');
  expect(container.textContent).toContain('Alice');
  expect(container.textContent).toContain('Bob');
  expect(container.textContent).toContain('(admin)');
  expect(checkboxes()).toHaveLength(3);
  expect(checkboxes()[0].checked).toBe(false);
  expect(checkboxes()[1].checked).toBe(true);
  expect(checkboxes()[2].checked).toBe(false);

  await act(async () => { checkboxes()[0].click(); });
  expect(container.textContent).not.toContain('Alice');
  await act(async () => { checkboxes()[0].click(); });
  expect(container.textContent).toContain('Alice');

  await act(async () => { checkboxes()[2].click(); });
  const save = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save access') as HTMLButtonElement;
  await act(async () => { save.click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

  expect(host.saveAccessConfig).toHaveBeenCalledWith({ allowAllUsers: false, allowedUserIds: [aliceN, bobN] }, expect.any(AbortSignal));
  expect(container.textContent).toContain('Access settings saved.');

  await act(async () => { root.unmount(); });
  container.remove();
});
