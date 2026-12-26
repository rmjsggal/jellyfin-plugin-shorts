import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizePreviewSettings } from '../core/preview';
import { FolderPicker } from '../ui/FolderPicker';
import { PreviewSettingsDialog } from '../ui/PreviewSettingsDialog';
import { normalizeServer } from '../jellyfin/client';
import { createPluginHost, type JellyfinWebApi } from './host';
import type { AccessConfig, Folder, JellyfinUser, Library, ShortsHost, UserSource } from '../host/types';

function normalizeId(id: string) {
  const compact = id.replace(/-/g, '').toLowerCase();
  return /^[0-9a-f]{32}$/.test(compact) ? compact : id;
}

function normalizeConfig(config: AccessConfig): AccessConfig {
  return {
    allowAllUsers: config.allowAllUsers,
    allowedUserIds: config.allowedUserIds.map(normalizeId),
    sources: (config.sources ?? []).map(source => ({
      userId: normalizeId(source.userId),
      libraryId: normalizeId(source.libraryId),
      folderId: source.folderId ? normalizeId(source.folderId) : '',
      folderName: source.folderName || '',
    })).filter(source => source.userId && source.libraryId),
  };
}

export function AccessSettings({ host }: { host: ShortsHost }) {
  const [config, setConfig] = useState<AccessConfig | null>(null);
  const [users, setUsers] = useState<JellyfinUser[]>([]);
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [openFolder, setOpenFolder] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    if (!host.accessConfig || !host.users) {
      setError('Unable to load access settings.');
      return;
    }
    Promise.all([host.accessConfig(controller.signal), host.users(controller.signal), host.libraries(controller.signal)])
      .then(([nextConfig, nextUsers, nextLibraries]) => {
        if (controller.signal.aborted) return;
        setConfig(normalizeConfig(nextConfig));
        setUsers(nextUsers);
        setLibraries(nextLibraries);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load access settings. Refresh to try again.'); });
    return () => controller.abort();
  }, [host]);
  const toggleAllowed = (userId: string) => {
    const id = normalizeId(userId);
    setConfig(previous => previous ? {
      ...previous,
      allowedUserIds: previous.allowedUserIds.includes(id)
        ? previous.allowedUserIds.filter(value => value !== id)
        : [...previous.allowedUserIds, id],
    } : previous);
  };
  const updateSource = (userId: string, change: Partial<UserSource>) => {
    const id = normalizeId(userId);
    setConfig(previous => {
      if (!previous) return previous;
      const sources = previous.sources ?? [];
      const existing = sources.find(source => source.userId === id);
      const next: UserSource = { userId: id, libraryId: '', folderId: '', folderName: '', ...existing, ...change };
      return { ...previous, sources: next.libraryId ? [...sources.filter(source => source.userId !== id), next] : sources.filter(source => source.userId !== id) };
    });
  };
  const changeLibrary = (userId: string, libraryId: string) => {
    setOpenFolder('');
    updateSource(userId, { libraryId: libraryId ? normalizeId(libraryId) : '', folderId: '', folderName: '' });
  };
  const changeFolder = (userId: string, folder?: Folder) => {
    updateSource(userId, { folderId: folder ? normalizeId(folder.id) : '', folderName: folder?.name || '' });
  };
  const save = async () => {
    if (!config || !host.saveAccessConfig) return;
    setSaving(true); setMessage(''); setError('');
    try {
      const saved = await host.saveAccessConfig({
        allowAllUsers: config.allowAllUsers,
        allowedUserIds: config.allowedUserIds.map(normalizeId),
        sources: (config.sources ?? []).map(source => ({
          userId: normalizeId(source.userId),
          libraryId: normalizeId(source.libraryId),
          folderId: source.folderId ? normalizeId(source.folderId) : '',
          folderName: source.folderName || '',
        })).filter(source => source.userId && source.libraryId),
      }, new AbortController().signal);
      setConfig(normalizeConfig(saved));
      setMessage('Access settings saved.');
    } catch {
      setError('Unable to save access settings. Try again.');
    } finally {
      setSaving(false);
    }
  };
  return <section className="shorts-library-setting shorts-access-setting">
    <h3>Who can use Shorts</h3>
    <p>Choose which Jellyfin users can open Shorts and optionally assign a library or folder to each user. Library choices must also be allowed for the user in Jellyfin.</p>
    {error && <p role="alert" className="shorts-error">{error}</p>}
    {!config && !error && <p role="status">Loading access settings…</p>}
    {config && <>
      <label><input type="checkbox" checked={config.allowAllUsers} onChange={e => setConfig({ ...config, allowAllUsers: e.target.checked })}/> All users can use Shorts</label>
      <div className="shorts-access-users">
        {users.length ? users.map(user => {
          const id = normalizeId(user.id);
          const source = (config.sources ?? []).find(item => item.userId === id);
          const libraryId = source?.libraryId || '';
          const libraryName = libraries.find(library => normalizeId(library.id) === libraryId)?.name || (libraryId ? 'Configured library' : '');
          const allowed = config.allowAllUsers || config.allowedUserIds.includes(id);
          return <div className="shorts-access-user" key={user.id}>
            <label className="shorts-access-user-check"><input type="checkbox" checked={allowed} disabled={config.allowAllUsers} onChange={() => toggleAllowed(user.id)}/> {user.name}{user.isAdministrator && <span className="shorts-access-admin"> (admin)</span>}</label>
            <label className="shorts-access-library">Library
              <select aria-label={`Library for ${user.name}`} value={libraryId} onChange={e => changeLibrary(user.id, e.target.value)}>
                <option value="">User's own choice</option>
                {libraryId && !libraries.some(library => normalizeId(library.id) === libraryId) && <option value={libraryId}>{libraryName}</option>}
                {libraries.map(library => <option key={library.id} value={normalizeId(library.id)}>{library.name}</option>)}
              </select>
            </label>
            {libraryId && <div className="shorts-access-folder">
              <button type="button" className="shorts-folder-more" onClick={() => setOpenFolder(openFolder === id ? '' : id)}>{source?.folderId ? `Folder: ${source.folderName || 'Selected folder'}` : 'Choose folder (optional)'}</button>
              {source?.folderId && <button type="button" className="shorts-folder-more" onClick={() => changeFolder(user.id, undefined)}>Clear folder</button>}
              {openFolder === id && <FolderPicker key={`${id}-${libraryId}`} libraryId={libraryId} libraryName={libraryName} folder={source?.folderId ? { id: source.folderId, name: source.folderName || 'Selected folder' } : undefined} folders={host.folders} onChange={folder => changeFolder(user.id, folder)} />}
            </div>}
          </div>;
        }) : <p>No Jellyfin users found.</p>}
      </div>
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
