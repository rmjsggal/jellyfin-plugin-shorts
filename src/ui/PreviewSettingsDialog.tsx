import { useEffect, useRef, useState } from 'react';
import type { Folder, FolderPage, FolderQuery, Library } from '../host/types';
import { defaultPreviewSettings, normalizePreviewSettings, type PreviewSettings } from '../core/preview';
import { QualitySettings } from './QualityOptions';
const bands = [
  {title:'Quick clips',range:'Up to 30 seconds'},
  {title:'Short videos',range:'Over 30 seconds to 3 minutes'},
  {title:'Medium videos',range:'Over 3 to 10 minutes'},
  {title:'Long videos',range:'Over 10 to under 40 minutes'},
  {title:'Movies & more',range:'40 minutes and above'}
];
export function PreviewSettingsDialog({settings,libraries,library,folder,folders,onSave,onClose,inline=false}:{inline?:boolean;settings:PreviewSettings;libraries:Library[];library:string;folder?:Folder;folders?(parentId:string,query:FolderQuery,signal:AbortSignal):Promise<FolderPage>;onSave(settings:PreviewSettings,library:string,folder?:Folder):void;onClose():void}) {
  const [draftLibrary,setDraftLibrary] = useState(library);
  const [browse,setBrowse] = useState<Folder[]>(() => folder ? [folder] : []);
  useEffect(() => { if (!draftLibrary && library) setDraftLibrary(library); }, [library, draftLibrary]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState(() => normalizePreviewSettings(settings));
  useEffect(() => { if (!inline) dialog.current?.showModal(); }, [inline]);
  const [search,setSearch] = useState('');
  const [term,setTerm] = useState('');
  const [folderItems,setFolderItems] = useState<Folder[]>([]);
  const [folderTotal,setFolderTotal] = useState(0);
  const [folderLoading,setFolderLoading] = useState(false);
  const [folderError,setFolderError] = useState('');
  const folderRequest = useRef<AbortController | null>(null);
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const parentId = browse.length ? browse[browse.length - 1].id : draftLibrary;
  useEffect(() => {
    if (!folders || !parentId) { setFolderItems([]); setFolderTotal(0); setFolderError(''); setFolderLoading(false); return; }
    const controller = new AbortController();
    folderRequest.current?.abort();
    folderRequest.current = controller;
    setFolderItems([]); setFolderTotal(0); setFolderError(''); setFolderLoading(true);
    folders(parentId, { startIndex: 0, limit: 50, search: term }, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setFolderItems(result.items); setFolderTotal(result.total); setFolderLoading(false); })
      .catch(error => { if (controller.signal.aborted) return; setFolderItems([]); setFolderTotal(0); setFolderError(error instanceof Error ? error.message : 'Unable to load folders.'); setFolderLoading(false); });
    return () => controller.abort();
  }, [folders, parentId, term]);
  useEffect(() => () => folderRequest.current?.abort(), []);
  const draftFolder = browse.length ? browse[browse.length - 1] : undefined;
  const changeLibrary = (value: string) => { setDraftLibrary(value); setBrowse([]); setSearch(''); setTerm(''); };
  const goToRoot = () => { setBrowse([]); setSearch(''); setTerm(''); };
  const goToFolder = (index: number) => { setBrowse(previous => previous.slice(0, index + 1)); setSearch(''); setTerm(''); };
  const openFolder = (next: Folder) => { setBrowse(previous => [...previous, next]); setSearch(''); setTerm(''); };
  const loadMoreFolders = () => {
    if (!folders || !parentId || folderLoading || folderItems.length >= folderTotal) return;
    const controller = new AbortController();
    folderRequest.current?.abort();
    folderRequest.current = controller;
    setFolderLoading(true);
    folders(parentId, { startIndex: folderItems.length, limit: 50, search: term }, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setFolderItems(previous => [...previous, ...result.items]); setFolderTotal(result.total); setFolderLoading(false); })
      .catch(error => { if (controller.signal.aborted) return; setFolderError(error instanceof Error ? error.message : 'Unable to load folders.'); setFolderLoading(false); });
  };
  const update = (key:'maxDurations'|'excerptDurations', index:number, value:number) => {
    setDraft(previous => {const values = [...previous[key]] as PreviewSettings[typeof key]; values[index]=value; return {...previous,[key]:values};});
  };
  const Container = inline ? 'div' : 'dialog';
  return <Container ref={dialog as never} className={`shorts-settings-dialog ${inline ? 'shorts-settings-inline' : ''}`} id="preview-settings" aria-labelledby="settings-title" aria-describedby="settings-description" onCancel={onClose} onClose={onClose} onClick={e => {if(e.target === e.currentTarget) {const r=e.currentTarget.getBoundingClientRect(); if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) onClose();}}}>
    <div className="shorts-settings-heading"><div><p className="shorts-eyebrow">MAKE IT YOURS</p><h2 id="settings-title">Your preview rhythm</h2><p id="settings-description">Choose how much to see, and how often to jump to a new moment.</p></div><button className="shorts-settings-close" aria-label="Close settings" onClick={onClose}>×</button></div>
    <div className="shorts-settings-scroll"><section className="shorts-library-setting">
      <label htmlFor="settings-library">Your library</label>
      <p>Choose which collection to explore.</p>
      <select id="settings-library" value={draftLibrary} onChange={e=>changeLibrary(e.target.value)} disabled={!libraries.length}>{!libraries.length && <option value="">No libraries available</option>}{libraries.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
      {draftLibrary && folders && <div className="shorts-folder-picker">
        <p className="shorts-folder-label"><strong>Folder (optional)</strong></p>
        <p>Use the whole library, or open a folder to use only its videos. Nested folders work too.</p>
        <nav className="shorts-folder-breadcrumb" aria-label="Folder path">
          <button type="button" aria-current={!draftFolder ? 'location' : undefined} onClick={goToRoot}>{libraries.find(l=>l.id===draftLibrary)?.name || 'Library root'}</button>
          {browse.map((part,index)=><span key={part.id}><span aria-hidden="true"> / </span><button type="button" aria-current={index===browse.length-1 ? 'location' : undefined} onClick={()=>goToFolder(index)}>{part.name}</button></span>)}
        </nav>
        <p className="shorts-folder-selection">{draftFolder ? `Selected folder: ${draftFolder.name}` : 'Selected source: the whole library.'}</p>
        <input type="search" aria-label="Search folders" placeholder="Search folders in this location" value={search} onChange={e=>setSearch(e.target.value)}/>
        {folderError && <p role="alert" className="shorts-error">{folderError}</p>}
        <div className="shorts-folder-list" aria-busy={folderLoading}>
          {folderLoading && !folderItems.length && <p role="status">Loading folders…</p>}
          {!folderLoading && !folderError && !folderItems.length && <p>{browse.length ? 'No subfolders here. Videos in this folder are included.' : 'No subfolders here. Videos in the library root are included.'}</p>}
          {folderItems.map(item=><button type="button" className="shorts-folder-item" key={item.id} onClick={()=>openFolder(item)}><span aria-hidden="true">▸</span> {item.name}</button>)}
          {folderItems.length < folderTotal && <button type="button" className="shorts-folder-more" onClick={loadMoreFolders} disabled={folderLoading}>{folderLoading ? 'Loading…' : `Show more folders (${folderItems.length} of ${folderTotal})`}</button>}
        </div>
      </div>}
    </section><section className="shorts-library-setting"><label htmlFor="settings-aspect">Player shape</label><p>Fit your screen, or choose a vertical or horizontal frame. Videos keep their original proportions.</p><select id="settings-aspect" value={draft.aspectRatio} onChange={e=>setDraft({...draft,aspectRatio:e.target.value})}>{[["auto","Fit screen"],["9:16","Vertical · 9:16"],["4:5","Portrait · 4:5"],["1:1","Square · 1:1"],["4:3","Classic · 4:3"],["16:9","Horizontal · 16:9"],["21:9","Cinema · 21:9"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></section>
      <QualitySettings value={draft} onChange={change => setDraft({...draft, ...change})}/>
      <section className="shorts-library-setting"><label htmlFor="settings-sound">Default sound</label><select id="settings-sound" value={draft.startMuted !== false ? "muted" : "sound"} onChange={e=>setDraft({...draft,startMuted:e.target.value === "muted"})}><option value="muted">Start muted</option><option value="sound">Start with sound</option></select><p>Your browser may require a tap before playing with sound.</p></section><section className="shorts-library-setting"><label><input type="checkbox" checked={draft.wholeVideos === true} onChange={e=>setDraft({...draft,wholeVideos:e.target.checked})}/> Play whole videos (no preview moments)</label><p>{draft.wholeVideos ? 'Moment previews are off. Each video starts from the beginning and plays to the end; preview and moment lengths are ignored.' : 'Each video starts with sampled preview moments. Turn this on to play every video in full instead.'}</p></section><section className="shorts-library-setting"><label><input type="checkbox" disabled={draft.quality === 'autoSaver'} checked={draft.quality !== 'autoSaver' && draft.preloadNext !== false} onChange={e=>setDraft({...draft,preloadNext:e.target.checked})}/> Preload next moment</label><p>{draft.quality === 'autoSaver' ? 'Auto Data Saver turns off preloading.' : 'Smoother transitions use extra bandwidth and may briefly run two server transcodes.'}</p></section><div className="shorts-settings-explainer"><span aria-hidden="true">◷</span><p><strong>Preview length</strong> is the total time per video.<br/><strong>Moment length</strong> controls each excerpt before jumping ahead.</p></div>
    <div className={`shorts-duration-cards${draft.wholeVideos ? ' shorts-moments-off' : ''}`} aria-disabled={draft.wholeVideos || undefined}>{bands.map((band,i) => {
      const total=draft.maxDurations[i]; const count=Math.ceil(total/draft.excerptDurations[i]); const actual=total/count;
      const seconds=Number(actual.toFixed(1));
      return <section className="shorts-duration-card" key={band.title} aria-labelledby={`band-${i}`}><div className="shorts-duration-title"><h3 id={`band-${i}`}>{band.title}</h3><span>{band.range}</span></div><div className="shorts-duration-inputs"><label>Preview length<select aria-label={`${band.title} preview length`} value={total} onChange={e=>update('maxDurations',i,Number(e.target.value))}>{Array.from(new Set([5,10,15,20,30,40,45,60,90,120,total])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label><label>Moment length<select aria-label={`${band.title} moment length`} value={draft.excerptDurations[i]} onChange={e=>update('excerptDurations',i,Number(e.target.value))}>{Array.from(new Set([2,3,5,10,15,20,30,draft.excerptDurations[i]])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>Up to {n} seconds</option>)}</select></label></div><div className="shorts-duration-summary"><div className="shorts-moment-strip" aria-hidden="true">{Array.from({length:Math.min(count,24)},(_,j)=><span key={j}/>)}</div><p>{total}-second preview · {count === 1 ? '1 moment' : `${count} moments`} of {seconds} seconds</p></div></section>;
    })}</div><p className="shorts-settings-note">{draft.wholeVideos ? 'Whole videos are on. Preview and moment lengths are ignored; each video plays from start to finish.' : 'Shorter than the preview? The whole video plays in one go. Longer videos sample moments from across their timeline.'}</p></div>
    <footer className="shorts-settings-footer"><button className="shorts-reset" onClick={()=>setDraft(normalizePreviewSettings(defaultPreviewSettings))}>Reset defaults</button><div><button onClick={onClose}>Cancel</button><button className="shorts-save" onClick={()=>onSave(normalizePreviewSettings(draft),draftLibrary,draftFolder)}>Save changes</button></div><small>Layout changes keep your current clip. Preview lengths apply to newly selected videos. Your choices are remembered on this browser.</small></footer>
  </Container>;
}
