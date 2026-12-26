import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizePreviewSettings } from '../core/preview';
import { PreviewSettingsDialog } from '../ui/PreviewSettingsDialog';
import { normalizeServer } from '../jellyfin/client';
import { createPluginHost, type JellyfinWebApi } from './host';
import type { Folder, Library } from '../host/types';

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
    }}/></div>;
  }
  root.render(<Settings/>);
  return () => root.unmount();
}
