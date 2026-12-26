import { useEffect, useRef, useState } from 'react';
import type { Folder, FolderPage, FolderQuery } from '../host/types';

export function FolderPicker({ libraryId, libraryName, folder, folders, onChange }: {
  libraryId: string;
  libraryName: string;
  folder?: Folder;
  folders?(parentId: string, query: FolderQuery, signal: AbortSignal): Promise<FolderPage>;
  onChange(folder?: Folder): void;
}) {
  const [browse, setBrowse] = useState<Folder[]>(() => folder ? [folder] : []);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [items, setItems] = useState<Folder[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const parentId = browse.length ? browse[browse.length - 1].id : libraryId;
  useEffect(() => {
    if (!folders || !parentId) { setItems([]); setTotal(0); setError(''); setLoading(false); return; }
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setItems([]); setTotal(0); setError(''); setLoading(true);
    folders(parentId, { startIndex: 0, limit: 50, search: term }, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setItems(result.items); setTotal(result.total); setLoading(false); })
      .catch(err => { if (controller.signal.aborted) return; setItems([]); setTotal(0); setError(err instanceof Error ? err.message : 'Unable to load folders.'); setLoading(false); });
    return () => controller.abort();
  }, [folders, parentId, term]);
  useEffect(() => () => request.current?.abort(), []);
  const selected = browse.length ? browse[browse.length - 1] : undefined;
  const goToRoot = () => { setBrowse([]); setSearch(''); setTerm(''); onChange(undefined); };
  const goToFolder = (index: number) => {
    const next = browse.slice(0, index + 1);
    setBrowse(next); setSearch(''); setTerm(''); onChange(next[next.length - 1]);
  };
  const openFolder = (next: Folder) => {
    setBrowse(previous => [...previous, next]); setSearch(''); setTerm(''); onChange(next);
  };
  const loadMore = () => {
    if (!folders || !parentId || loading || items.length >= total) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoading(true);
    folders(parentId, { startIndex: items.length, limit: 50, search: term }, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setItems(previous => [...previous, ...result.items]); setTotal(result.total); setLoading(false); })
      .catch(err => { if (controller.signal.aborted) return; setError(err instanceof Error ? err.message : 'Unable to load folders.'); setLoading(false); });
  };
  return <div className="shorts-folder-browser">
    <nav className="shorts-folder-breadcrumb" aria-label="Folder path">
      <button type="button" aria-current={!selected ? 'location' : undefined} onClick={goToRoot}>{libraryName || 'Library root'}</button>
      {browse.map((part, index) => <span key={part.id}><span aria-hidden="true"> / </span><button type="button" aria-current={index === browse.length - 1 ? 'location' : undefined} onClick={() => goToFolder(index)}>{part.name}</button></span>)}
    </nav>
    <p className="shorts-folder-selection">{selected ? `Selected folder: ${selected.name}` : 'Selected source: the whole library.'}</p>
    <input type="search" aria-label="Search folders" placeholder="Search folders in this location" value={search} onChange={e => setSearch(e.target.value)} />
    {error && <p role="alert" className="shorts-error">{error}</p>}
    <div className="shorts-folder-list" aria-busy={loading}>
      {loading && !items.length && <p role="status">Loading folders…</p>}
      {!loading && !error && !items.length && <p>{browse.length ? 'No subfolders here. Videos in this folder are included.' : 'No subfolders here. Videos in the library root are included.'}</p>}
      {items.map(item => <button type="button" className="shorts-folder-item" key={item.id} onClick={() => openFolder(item)}><span aria-hidden="true">▸</span> {item.name}</button>)}
      {items.length < total && <button type="button" className="shorts-folder-more" onClick={loadMore} disabled={loading}>{loading ? 'Loading…' : `Show more folders (${items.length} of ${total})`}</button>}
    </div>
  </div>;
}
