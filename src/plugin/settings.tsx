import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizePreviewSettings } from '../core/preview';
import { PreviewSettingsDialog } from '../ui/PreviewSettingsDialog';
import { normalizeServer } from '../jellyfin/client';
import { createPluginHost, type JellyfinWebApi } from './host';
import type { AccessConfig, Folder, JellyfinUser, Library, ShortsHost } from '../host/types';

function normalizeUserId(id: string) {
  return id.replace(/-/g, '').toLowerCase();
}

export function AccessSettings({ host }: { host: ShortsHost }) {
  const [config, setConfig] = useState<AccessConfig | null>(null);
  const [users, setUsers] = useState<JellyfinUser[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    if (!host.accessConfig || !host.users) {
      setError('Unable to load access settings.');
      return;
    }
    Promise.all([host.accessConfig(controller.signal), host.users(controller.signal)])
      .then(([nextConfig, nextUsers]) => {
        if (controller.signal.aborted) return;
        setConfig({ allowAllUsers: nextConfig.allowAllUsers, allowedUserIds: nextConfig.allowedUserIds.map(normalizeUserId) });
        setUsers(nextUsers);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load access settings. Refresh to try again.'); });
    return () => controller.abort();
  }, [host]);
  const toggleUser = (id: string) => {
    const normalized = normalizeUserId(id);
    setConfig(previous => previous ? {
      ...previous,
      allowedUserIds: previous.allowedUserIds.includes(normalized)
        ? previous.allowedUserIds.filter(value => value !== normalized)
        : [...previous.allowedUserIds, normalized],
    } : previous);
  };
  const save = async () => {
    if (!config || !host.saveAccessConfig) return;
    setSaving(true); setMessage(''); setError('');
    try {
      const saved = await host.saveAccessConfig({ allowAllUsers: config.allowAllUsers, allowedUserIds: config.allowedUserIds.map(normalizeUserId) }, new AbortController().signal);
      setConfig({ allowAllUsers: saved.allowAllUsers, allowedUserIds: saved.allowedUserIds.map(normalizeUserId) });
      setMessage('Access settings saved.');
    } catch {
      setError('Unable to save access settings. Try again.');
    } finally {
      setSaving(false);
    }
  };
  return <section className="shorts-library-setting shorts-access-setting">
    <h3>Who can use Shorts</h3>
    <p>Choose which Jellyfin users can open Shorts. Administrators can always manage this setting.</p>
    {error && <p role="alert" className="shorts-error">{error}</p>}
    {!config && !error && <p role="status">Loading access settings…</p>}
    {config && <>
      <label><input type="checkbox" checked={config.allowAllUsers} onChange={e => setConfig({ ...config, allowAllUsers: e.target.checked })}/> All users can use Shorts</label>
      {!config.allowAllUsers && <div className="shorts-access-users">
        {users.length ? users.map(user => {
          const id = normalizeUserId(user.id);
          return <label key={user.id}><input type="checkbox" checked={config.allowedUserIds.includes(id)} onChange={() => toggleUser(user.id)}/> {user.name}{user.isAdministrator && <span className="shorts-access-admin"> (admin)</span>}</label>;
        }) : <p>No Jellyfin users found.</p>}
      </div>}
      <div className="shorts-access-actions"><button type="button" className="shorts-save" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save access'}</button></div>
      {message && <p role="status">{message}</p>}
    </>}
  </section>;
}

export function mountJellyfinSettings(container: HTMLElement, api: JellyfinWebApi) {
  const host = createPluginHost(api, hash => { window.location.hash = hash; }, window.localStorage);
  const root = createRoot(container);
  function Settings() {
    const [libraries, setLibraries] = useState<Library[]>([]);
    const [message, setMessage] = useState('');
    useEffect(() => {
      const controller = new AbortController();
      host.libraries(controller.signal).then(setLibraries).catch(() => { if (!controller.signal.aborted) setMessage('Unable to load libraries. Refresh to try again.'); });
      return () => controller.abort();
    }, []);
    const library = libraries.find(l => l.id === host.libraryId)?.id || libraries[0]?.id || '';
    const folder: Folder | undefined = host.folderId && host.libraryId === library ? { id: host.folderId, name: host.folderName || 'Selected folder' } : undefined;
    return <div className="shorts"><p role="status">{message}</p><PreviewSettingsDialog inline settings={normalizePreviewSettings(host.previewSettings)} libraries={libraries} library={library} folder={folder} folders={host.folders} onClose={host.exit} onSave={(settings, libraryId, selectedFolder) => {
      const key = `jellyfin-shorts:settings:${normalizeServer(api.getUrl('/'))}:${api.getCurrentUserId()}`;
      try { window.localStorage.setItem(key, JSON.stringify({...settings, libraryId, folderId: selectedFolder?.id, folderName: selectedFolder?.name})); setMessage('Settings saved for this browser and user.'); }
      catch { setMessage('Unable to save settings. Allow browser storage and try again.'); }
    }}/><AccessSettings host={host}/></div>;
  }
  root.render(<Settings/>);
  return () => root.unmount();
}
