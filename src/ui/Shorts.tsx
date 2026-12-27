import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ShortsHost, Library, Folder, SavedPlaylist, SavedPlaylistSummary } from '../host/types';
import { createPreview, locatePreviewTime, normalizePreviewSettings, type Preview, type Video } from '../core/preview';
import { applyPlaylistOrder, findVideoIndex, formatDateAdded, formatDuration, PLAYLIST_PAGE_SIZE, type PlaylistOrder, type SortDirection } from '../core/playlist';
import { SwipeStage, type SwipeHandle } from './SwipeStage';
import { PreviewSettingsDialog } from './PreviewSettingsDialog';
import { SeekBar } from './SeekBar';
import { Player, type PlayerHandle } from './Player';
import { Cast, useVideoDetails } from './VideoDetails';
import { FullscreenControl } from './FullscreenControl';
import { VolumeControl } from './VolumeControl';
import { SessionQuality, type Quality } from '../core/quality';
import { QualityPicker, type QualityStatus } from './QualityOptions';
import './styles.css';
export function Shorts({ host }: { host: ShortsHost }) {
  const savedPlaylistsEnabled = !!(host.playlists && host.getPlaylist);
  const [settings, setSettings] = useState(() => normalizePreviewSettings(host.previewSettings));
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  useEffect(() => { if (!saveNotice) return; const timer = setTimeout(() => setSaveNotice(''), 2500); return () => clearTimeout(timer); }, [saveNotice]);
  const [seekFeedback, setSeekFeedback] = useState('');
  useEffect(() => { if (!seekFeedback) return; const timer = setTimeout(() => setSeekFeedback(''), 500); return () => clearTimeout(timer); }, [seekFeedback]);
  const [feedback, setFeedback] = useState(false);
  useEffect(() => { if (!feedback) return; const timer = setTimeout(() => setFeedback(false), 650); return () => clearTimeout(timer); }, [feedback]);
  const togglePlayback = () => { setPaused(p => !p); setFeedback(true); };
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [library, setLibrary] = useState('');
  const [folder, setFolder] = useState<Folder | undefined>(() => host.folderId ? { id: host.folderId, name: host.folderName || 'Selected folder' } : undefined);
  const [sourceReady, setSourceReady] = useState(!host.userSource);
  const source = folder?.id || library;
  const [videos, setVideos] = useState<Video[]>([]);
  const [queue, setQueue] = useState<Video[]>([]);
  const [position, setPosition] = useState(0);
  const [current, setCurrent] = useState<Preview | undefined>(undefined);
  const [order, setOrder] = useState<PlaylistOrder>('shuffle');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [playlistLimit, setPlaylistLimit] = useState(PLAYLIST_PAGE_SIZE);
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylistSummary[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<SavedPlaylist | null>(null);
  const [playlistReady, setPlaylistReady] = useState(!savedPlaylistsEnabled);
  const [playlistNotice, setPlaylistNotice] = useState('');
  const [saveNameOpen, setSaveNameOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const activePlaylistId = activePlaylist?.id ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(() => settings.startMuted !== false);
  const [fill, setFill] = useState(false);
  const [sessionQuality, setSessionQuality] = useState<Quality>();
  const [qualityInfo, setQualityInfo] = useState<QualityStatus>({});
  const [estimate] = useState(() => new SessionQuality());
  const quality = sessionQuality ?? settings.quality ?? 'auto';
  const [volume, setVolume] = useState(1);
  const [segments, setSegments] = useState(() => !settings.wholeVideos);
  const [paused, setPaused] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(progress); progressRef.current = progress;
  const [replay, setReplay] = useState(0);
  const player = useRef<PlayerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<SwipeHandle>(null);
  const applyPlaylistRecord = (record: SavedPlaylist) => {
    const items = record.videos ?? [];
    setVideos(items); setQueue(items); setOrder('shuffle'); setSortDirection('asc'); setPlaylistLimit(PLAYLIST_PAGE_SIZE);
    const resumeIndex = findVideoIndex(items, record.currentVideoId ?? undefined);
    const nextPosition = resumeIndex >= 0 ? resumeIndex : 0;
    const video = items[nextPosition];
    setPosition(nextPosition);
    setCurrent(video ? createPreview(video, Math.random, settingsRef.current) : undefined);
    setProgress(0); progressRef.current = 0; setPaused(false); setSegments(!settingsRef.current.wholeVideos);
    setError(''); setLoading(false);
  };
  useLayoutEffect(() => {
    if (!host.settingsPage || !root.current) return;
    const viewer = root.current;
    // Use the host's actual content position instead of assuming a header height.
    const fitViewport = () => {
      const top = Math.max(0, viewer.getBoundingClientRect().top);
      const height = `calc(100dvh - ${top}px)`;
      if (viewer.style.getPropertyValue('--shorts-available-height') !== height) {
        viewer.style.setProperty('--shorts-available-height', height);
      }
    };
    fitViewport();
    const observer = new ResizeObserver(fitViewport);
    if (viewer.parentElement) observer.observe(viewer.parentElement);
    const header = document.querySelector('.skinHeader');
    if (header) observer.observe(header);
    window.addEventListener('resize', fitViewport);
    return () => { observer.disconnect(); window.removeEventListener('resize', fitViewport); };
  }, [host]);
  useEffect(() => {
    const c = new AbortController();
    const assigned = host.userSource ? host.userSource(c.signal).catch(() => null) : Promise.resolve(null);
    Promise.all([host.libraries(c.signal), assigned]).then(([x, serverSource]) => {
      if (c.signal.aborted) return;
      setLibraries(x);
      if (serverSource) {
        setLibrary(serverSource.libraryId);
        setFolder(serverSource.folderId ? { id: serverSource.folderId, name: serverSource.folderName || 'Selected folder' } : undefined);
      } else {
        const savedLibrary = x.find(l => l.id === host.libraryId)?.id;
        setLibrary(savedLibrary ?? x[0]?.id ?? '');
        if (!savedLibrary) setFolder(undefined);
      }
      setSourceReady(true);
      if (!x.length) setLoading(false);
    }).catch(e => { if (!c.signal.aborted) { setError(e.message); setLoading(false); setSourceReady(true); } });
    return () => c.abort();
  }, [host]);
  useEffect(() => {
    if (!savedPlaylistsEnabled) { setPlaylistReady(true); return; }
    const c = new AbortController();
    (async () => {
      try {
        const info = await host.playlists!(c.signal);
        if (c.signal.aborted) return;
        setSavedPlaylists(info.playlists);
        if (info.activePlaylistId) {
          try {
            const record = await host.getPlaylist!(info.activePlaylistId, c.signal);
            if (c.signal.aborted) return;
            if (record?.id) {
              applyPlaylistRecord(record);
              setActivePlaylist(record);
            }
          } catch { /* Fall back to library loading when the active playlist is unavailable. */ }
        }
      } catch { /* Playlist storage unavailable; keep the library queue. */ }
      finally { if (!c.signal.aborted) setPlaylistReady(true); }
    })();
    return () => c.abort();
  }, [host]);
  useEffect(() => {
    if (!playlistReady || activePlaylistId || !sourceReady || !source) return;
    const c = new AbortController(); setLoading(true); setError(''); setQueue([]); setVideos([]); setCurrent(undefined); setPosition(0); setPlaylistOpen(false);
    host.videos(source, c.signal).then(items => {
      if (c.signal.aborted) return;
      const shuffled = applyPlaylistOrder(items, 'shuffle', 'asc');
      setVideos(items); setQueue(shuffled); setOrder('shuffle'); setSortDirection('asc'); setPlaylistLimit(PLAYLIST_PAGE_SIZE);
      setPosition(0); setProgress(0); progressRef.current = 0; setPaused(false); setSegments(!settingsRef.current.wholeVideos);
      setCurrent(shuffled[0] ? createPreview(shuffled[0], Math.random, settingsRef.current) : undefined); setLoading(false);
    }).catch(e => { if (!c.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => c.abort();
  }, [source, sourceReady, host, playlistReady, activePlaylistId]);
  useEffect(() => {
    if (!activePlaylistId || !current || !host.savePlaylistProgress) return;
    const videoId = current.video.id;
    const controller = new AbortController();
    const timer = setTimeout(() => { void host.savePlaylistProgress!(activePlaylistId, videoId, controller.signal).catch(() => {}); }, 1000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [activePlaylistId, current?.video.id, host]);
  useEffect(() => {
    if (!activePlaylistId || !current || !host.savePlaylistProgress) return;
    const videoId = current.video.id;
    const flush = () => { void host.savePlaylistProgress!(activePlaylistId, videoId, new AbortController().signal).catch(() => {}); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVisibility); };
  }, [activePlaylistId, current?.video.id, host]);
  const goToPosition = (target: number) => {
    if (!queue.length) return;
    const nextPosition = ((target % queue.length) + queue.length) % queue.length;
    const video = queue[nextPosition];
    setPosition(nextPosition);
    setCurrent(createPreview(video, Math.random, settingsRef.current));
    setProgress(0); progressRef.current = 0; setPaused(false); setSegments(!settingsRef.current.wholeVideos);
  };
  const commitNext = () => {
    if (settingsOpen || loading || !queue.length) return;
    goToPosition(position + 1);
  };
  const commitPrevious = () => {
    if (settingsOpen || loading || !queue.length) return;
    goToPosition(position - 1);
  };
  const reorderQueue = (nextOrder: PlaylistOrder, nextDirection: SortDirection) => {
    setOrder(nextOrder); setSortDirection(nextDirection);
    if (!videos.length) return;
    const nextQueue = applyPlaylistOrder(videos, nextOrder, nextDirection);
    const nextPosition = findVideoIndex(nextQueue, current?.video.id);
    setQueue(nextQueue);
    setPosition(nextPosition >= 0 ? nextPosition : 0);
  };
  const shuffleQueue = () => { reorderQueue('shuffle', sortDirection); setPlaylistLimit(PLAYLIST_PAGE_SIZE); };
  const changeOrder = (value: PlaylistOrder) => { reorderQueue(value, sortDirection); setPlaylistLimit(PLAYLIST_PAGE_SIZE); };
  const toggleDirection = () => {
    const nextDirection: SortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    reorderQueue(order === 'shuffle' ? 'name' : order, nextDirection);
    setPlaylistLimit(PLAYLIST_PAGE_SIZE);
  };
  const jumpToVideo = (video: Video) => {
    const nextPosition = queue.findIndex(item => item.id === video.id);
    if (nextPosition < 0) return;
    setPosition(nextPosition);
    setCurrent(createPreview(video, Math.random, settingsRef.current));
    setProgress(0); progressRef.current = 0; setPaused(false); setSegments(!settingsRef.current.wholeVideos);
    setPlaylistOpen(false);
  };
  const upsertSummary = (record: SavedPlaylist) => {
    setSavedPlaylists(previous => {
      const summary: SavedPlaylistSummary = { id: record.id, name: record.name, count: record.videos.length, currentVideoId: record.currentVideoId, updatedAt: record.updatedAt };
      return previous.some(item => item.id === record.id)
        ? previous.map(item => item.id === record.id ? summary : item)
        : [...previous, summary];
    });
  };
  const loadSavedPlaylist = async (id: string) => {
    if (!host.getPlaylist) return;
    setPlaylistNotice('');
    try {
      const record = await host.getPlaylist(id, new AbortController().signal);
      if (!record?.id) throw new Error('Playlist not found');
      applyPlaylistRecord(record);
      setActivePlaylist(record);
      setPlaylistReady(true);
      await host.setActivePlaylist?.(record.id, new AbortController().signal).catch(() => null);
    } catch {
      setPlaylistNotice('Unable to load that playlist.');
    }
  };
  const useLibraryInstead = async () => {
    if (activePlaylist && host.setActivePlaylist) {
      try { await host.setActivePlaylist(null, new AbortController().signal); } catch { /* Local state still leaves playlist mode. */ }
    }
    setActivePlaylist(null);
    setPlaylistNotice('');
    setConfirmDelete(false);
    setSaveNameOpen(false);
    setPlaylistReady(true);
  };
  const saveNewPlaylist = async () => {
    if (!host.savePlaylist || !current || !queue.length) return;
    const name = newPlaylistName.trim();
    if (!name) { setPlaylistNotice('Enter a playlist name.'); return; }
    if (name.length > 80) { setPlaylistNotice('Playlist name must be 80 characters or fewer.'); return; }
    setPlaylistNotice('');
    try {
      const saved = await host.savePlaylist({ name, videos: queue, currentVideoId: current.video.id }, new AbortController().signal);
      if (!saved?.id) throw new Error('Playlist save failed');
      upsertSummary(saved);
      setActivePlaylist(saved);
      setSaveNameOpen(false);
      setNewPlaylistName('');
      setPlaylistNotice('Playlist saved.');
      await host.setActivePlaylist?.(saved.id, new AbortController().signal).catch(() => null);
    } catch {
      setPlaylistNotice('Unable to save the playlist.');
    }
  };
  const saveActivePlaylist = async () => {
    if (!activePlaylist || !host.savePlaylist || !current) return;
    setPlaylistNotice('');
    try {
      const saved = await host.savePlaylist({ id: activePlaylist.id, name: activePlaylist.name, videos: queue, currentVideoId: current.video.id }, new AbortController().signal);
      if (!saved?.id) throw new Error('Playlist update failed');
      setActivePlaylist(saved);
      upsertSummary(saved);
      setPlaylistNotice('Playlist saved.');
    } catch {
      setPlaylistNotice('Unable to save the playlist.');
    }
  };
  const deleteActivePlaylist = async () => {
    if (!activePlaylist || !host.deletePlaylist) return;
    const id = activePlaylist.id;
    setPlaylistNotice('');
    try {
      await host.deletePlaylist(id, new AbortController().signal);
      setSavedPlaylists(previous => previous.filter(item => item.id !== id));
      setActivePlaylist(null);
      setConfirmDelete(false);
      setPlaylistReady(true);
      setPlaylistNotice('Playlist deleted.');
    } catch {
      setPlaylistNotice('Unable to delete the playlist.');
    }
  };
  const next = () => swipe.current?.navigate(1);
  const previous = () => swipe.current?.navigate(-1);
  const previewDuration = current?.excerpts.reduce((sum, excerpt) => sum + excerpt.duration, 0) ?? 0;
  const timelineDuration = current ? (segments ? previewDuration : current.video.duration) : 0;
  const seekTo = (seconds: number) => {
    if (!current || !Number.isFinite(timelineDuration) || timelineDuration <= 0) return;
    const clamped = Math.max(0, Math.min(timelineDuration, Number.isFinite(seconds) ? seconds : 0));
    const nextProgress = clamped / timelineDuration;
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    player.current?.seek(clamped);
  };
  const seekBy = (delta: number) => {
    if (!current || !Number.isFinite(timelineDuration) || timelineDuration <= 0) return;
    seekTo(progressRef.current * timelineDuration + delta);
    setSeekFeedback(delta > 0 ? '+5s' : '−5s');
  };
  const moment = current ? locatePreviewTime(current, progress * previewDuration).segment + 1 : 0;
  const metadata=useVideoDetails(host,loading?undefined:current?.video.id);
  return <div className="shorts shorts-viewer" data-aspect={settings.aspectRatio} data-fill={fill} ref={root} tabIndex={0} onKeyDown={e => {
    if ((e.target as HTMLElement).matches('input,select,button,a')) return;
    if (['ArrowDown','ArrowUp',' '].includes(e.key)) e.preventDefault();
    if (e.key === 'ArrowDown') next(); if (e.key === 'ArrowUp') previous(); if (e.key === ' ') togglePlayback();
  }}>
    {!host.settingsPage && <header className="shorts-header"><div className="shorts-brand"><span className="shorts-mark">▥</span> Shorts</div><div className="shorts-header-actions">{!host.settingsPage && <button onClick={() => setSettingsOpen(v => !v)} aria-expanded={settingsOpen} aria-controls="preview-settings">Settings</button>}<button onClick={host.exit}>{host.exitLabel || 'Sign out'}</button></div></header>}
    {saveNotice && <p className="shorts-save-notice" role="status">{saveNotice}</p>}
    {settingsOpen && <PreviewSettingsDialog settings={settings} libraries={libraries} library={library} folder={folder} folders={host.folders} onClose={() => setSettingsOpen(false)} onSave={(updated, selectedLibrary, selectedFolder) => {
      const selection = { libraryId: selectedLibrary, folderId: selectedFolder?.id, folderName: selectedFolder?.name };
      setLibrary(selectedLibrary); setFolder(selectedFolder); if (updated.startMuted !== settings.startMuted) setMuted(updated.startMuted !== false); if (updated.quality !== settings.quality) setSessionQuality(undefined); if (updated.wholeVideos !== settings.wholeVideos) setSegments(!updated.wholeVideos); setSettings(updated);
      host.savePreviewSettings?.(updated, selection);
      setSettingsOpen(false);
      if (host.settingsPage && host.saveUserSource) {
        host.saveUserSource(selection, new AbortController().signal)
          .then(() => setSaveNotice('Settings saved to your account.'))
          .catch(() => setSaveNotice('Settings saved for this browser. Account save failed.'));
      } else {
        setSaveNotice('Settings saved.');
      }
    }}/>}
    <main className="shorts-layout">
    <SwipeStage ref={swipe} enabled={!!current && !loading && !settingsOpen && !playlistOpen} canPrevious={queue.length > 1} onNavigate={direction => direction === 1 ? commitNext() : commitPrevious()} onTap={togglePlayback} onDoubleTap={side => seekBy(side === 'right' ? 5 : -5)} previousTitle={queue.length ? queue[(position - 1 + queue.length) % queue.length]?.name : undefined} nextTitle={queue.length ? queue[(position + 1) % queue.length]?.name : undefined}>
      {current && !loading ? <><Player ref={player} key={`${source}-${current.video.id}-${replay}`} preview={current} host={host} quality={quality} estimate={estimate} limits={settings} onQuality={setQualityInfo} segments={segments} preloadNext={settings.preloadNext} muted={muted} volume={volume} paused={paused || settingsOpen || scrubbing} onComplete={next} onProgress={value => { progressRef.current = value; setProgress(value); }} onNeedsPlay={() => setPaused(true)}/><button className={`shorts-tap-toggle ${paused || feedback ? 'shorts-tap-visible' : ''}`} aria-label={paused ? 'Play video' : 'Pause video'} onClick={togglePlayback}><svg viewBox="0 0 24 24" aria-hidden="true">{paused ? <path d="M8 5v14l11-7z"/> : <path d="M6 5h4v14H6zm8 0h4v14h-4z"/>}</svg></button>{seekFeedback && <span className="shorts-seek-feedback" role="status">{seekFeedback}</span>}<div className="shorts-topline"><button className="shorts-segments" aria-label="Segments" aria-pressed={segments} title={segments ? "Continue without segment jumps" : "Return to segments"} onClick={() => setSegments(value => !value)}><svg className="shorts-segments-icon" viewBox="0 0 28 20" aria-hidden="true"><rect x="1" y="3" width="26" height="14" rx="7" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx={segments ? 20 : 8} cy="10" r="4"/></svg><span>{segments ? `Moment ${moment}/${current.excerpts.length} · ${previewDuration.toFixed(0)}s` : 'Segments off'}</span></button><button onClick={() => setPlaylistOpen(open => !open)} aria-expanded={playlistOpen} aria-controls="shorts-playlist">Playlist</button><button onClick={() => host.openVideo(current.video)}>Go to movie</button>{host.settingsPage && <button onClick={() => setSettingsOpen(v => !v)} aria-expanded={settingsOpen} aria-controls="preview-settings">Settings</button>}</div><div className="shorts-bottom">
        <div className="shorts-actions" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
          <QualityPicker value={quality} info={qualityInfo} onChange={setSessionQuality}/>
          {host.setFavorite && <button className="shorts-favorite" aria-label={metadata.details?.favorite?"Remove from favorites":"Add to favorites"} aria-pressed={!!metadata.details?.favorite} disabled={!metadata.details || metadata.pending} onClick={()=>void metadata.toggle()}><span aria-hidden="true">{metadata.details?.favorite?"♥":"♡"}</span></button>}
          <VolumeControl muted={muted} volume={volume} onMute={() => { if (volume === 0) { setVolume(1); setMuted(false); } else setMuted(v => !v); }} onVolume={value => { setVolume(value); setMuted(value === 0); }}/>
          <button className="shorts-fit" aria-label={fill ? 'Fit entire video' : 'Fill video'} aria-pressed={fill} onClick={() => setFill(value => !value)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/>{fill ? <path d="M5 6h14v12H5z"/> : <path d="M5 9h14v6H5z"/>}</svg>
          </button>
          <FullscreenControl/>
        </div>
        <div className="shorts-caption">{current.video.series && <p>{current.video.series}</p>}<h2 className="shorts-video-title" onPointerDown={e => e.stopPropagation()} onPointerMove={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{current.video.name}</h2></div></div><SeekBar player={player} onScrubbingChange={setScrubbing} key={`${source}-${current.video.id}`} progress={progress} duration={timelineDuration} onSeek={seekTo}/>{playlistOpen && <aside id="shorts-playlist" className="shorts-playlist" aria-label="Playlist" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
        <div className="shorts-playlist-head"><h2>{activePlaylist ? activePlaylist.name : 'Playlist'} <span>{queue.length} videos</span></h2><button type="button" className="shorts-playlist-close" aria-label="Close playlist" onClick={() => setPlaylistOpen(false)}>×</button></div>
        {savedPlaylistsEnabled && <div className="shorts-playlists-bar">
          <select aria-label="Saved playlists" value={activePlaylistId ?? ''} onChange={e => { const value = e.target.value; if (value) void loadSavedPlaylist(value); else void useLibraryInstead(); }}>
            <option value="">Open saved playlist…</option>
            {savedPlaylists.map(playlist => <option key={playlist.id} value={playlist.id}>{playlist.name} · {playlist.count} videos{playlist.id === activePlaylistId ? ' (resume)' : ''}</option>)}
          </select>
          {activePlaylist ? <>
            {host.savePlaylist && <button type="button" className="shorts-playlist-action" onClick={() => void saveActivePlaylist()}>Save changes</button>}
            {host.deletePlaylist && <button type="button" className="shorts-playlist-action" onClick={() => setConfirmDelete(true)}>Delete</button>}
            <button type="button" className="shorts-playlist-link" onClick={() => void useLibraryInstead()}>Use library instead</button>
          </> : <>
            {host.savePlaylist && (saveNameOpen ? <span className="shorts-playlist-save-form">
              <input aria-label="Playlist name" placeholder="Playlist name" maxLength={80} value={newPlaylistName} onChange={e => setNewPlaylistName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void saveNewPlaylist(); }}/>
              <button type="button" className="shorts-playlist-action" onClick={() => void saveNewPlaylist()}>Save playlist</button>
              <button type="button" className="shorts-playlist-action" onClick={() => { setSaveNameOpen(false); setNewPlaylistName(''); }}>Cancel</button>
            </span> : <button type="button" className="shorts-playlist-action" onClick={() => { setSaveNameOpen(true); setNewPlaylistName(''); }}>Save</button>)}
          </>}
          {confirmDelete && <span className="shorts-playlist-confirm"><span>Delete “{activePlaylist?.name}”?</span><button type="button" className="shorts-playlist-action" onClick={() => void deleteActivePlaylist()}>Confirm delete</button><button type="button" className="shorts-playlist-action" onClick={() => setConfirmDelete(false)}>Cancel</button></span>}
          {playlistNotice && <span role="status" className="shorts-playlist-notice">{playlistNotice}</span>}
        </div>}
        <div className="shorts-playlist-controls">
          <label>Sort <select aria-label="Sort playlist" value={order} onChange={e => changeOrder(e.target.value as PlaylistOrder)}><option value="shuffle">Random order</option><option value="name">Name</option><option value="date">Date added</option><option value="duration">Duration</option><option value="series">Series</option></select></label>
          <button type="button" className="shorts-playlist-direction" aria-label={sortDirection === 'asc' ? 'Sort descending' : 'Sort ascending'} aria-pressed={sortDirection === 'desc'} onClick={toggleDirection}>{sortDirection === 'asc' ? 'Asc' : 'Desc'}</button>
          <button type="button" className="shorts-playlist-shuffle" onClick={shuffleQueue}>Shuffle</button>
        </div>
        <div className="shorts-playlist-list">
          {queue.slice(0, playlistLimit).map(video => {
            const isCurrent = video.id === current.video.id;
            return <button type="button" key={video.id} className={`shorts-playlist-row${isCurrent ? ' shorts-playlist-current' : ''}`} aria-current={isCurrent ? 'true' : undefined} onClick={() => jumpToVideo(video)}>
              <span className="shorts-playlist-name">{video.name}{isCurrent && <span className="shorts-playlist-now"> · Now playing</span>}</span>
              <span className="shorts-playlist-meta"><span>{formatDuration(video.duration)}</span><span>{formatDateAdded(video.dateCreated)}</span></span>
            </button>;
          })}
          {queue.length > playlistLimit && <button type="button" className="shorts-playlist-more" onClick={() => setPlaylistLimit(limit => limit + PLAYLIST_PAGE_SIZE)}>Show more ({playlistLimit} of {queue.length})</button>}
        </div>
      </aside>}</> : <div className="shorts-empty" role="status"><span className="shorts-mark">▥</span><h2>{error ? 'Couldn’t load your library' : loading ? 'Finding your next moment…' : 'No videos here yet'}</h2><p>{error || (loading ? 'Reading videos from Jellyfin.' : 'Choose another library or a folder inside it in Settings. Videos need a known runtime to appear.')}</p>{error && <button onClick={host.exit}>Return to sign in</button>}{host.settingsPage && <button onClick={() => setSettingsOpen(true)} aria-expanded={settingsOpen} aria-controls="preview-settings">Settings</button>}</div>}
    </SwipeStage></main><Cast details={metadata.details} error={metadata.error}/>
  </div>;
}
