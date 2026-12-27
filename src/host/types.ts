import type { Video, PreviewSettings } from '../core/preview';
export type { Video } from '../core/preview';
export interface Library { id: string; name: string }
export interface Folder { id: string; name: string }
export interface FolderQuery { startIndex?: number; limit?: number; search?: string }
export interface FolderPage { items: Folder[]; total: number }
export interface AccessConfig { allowAllUsers: boolean; allowedUserIds: string[]; sources?: UserSource[] }
export interface UserSource { userId: string; libraryId: string; folderId: string; folderName: string }
export interface UserSourceSelection { libraryId: string; folderId?: string; folderName?: string }
export interface JellyfinUser { id: string; name: string; isAdministrator: boolean }
export interface Selection { libraryId?: string; folderId?: string; folderName?: string }
export interface StreamQuality { bitrate?: number; adaptive: boolean }
export interface PlaybackInfo {
  method?: 'Original' | 'Direct stream' | 'Transcoding';
  sourceBitrate?: number;
  renditionBitrate?: number;
}
export interface Stream extends PlaybackInfo { url: string; hls: boolean; offset: number; dispose(): Promise<void> }
export interface CastMember { id: string; name: string; role?: string; image?: string }
export interface VideoDetails { favorite: boolean; cast: CastMember[] }
export interface SavedPlaylistSummary { id: string; name: string; count: number; currentVideoId: string | null; updatedAt: string }
export interface SavedPlaylist { id: string; name: string; updatedAt: string; currentVideoId: string | null; videos: Video[] }
export interface SavedPlaylistsInfo { activePlaylistId: string | null; playlists: SavedPlaylistSummary[] }
export interface SavedPlaylistInput { id?: string; name: string; videos: Video[]; currentVideoId?: string | null }
export interface ShortsHost {
  details?(id: string, signal: AbortSignal): Promise<VideoDetails>;
  setFavorite?(id: string, favorite: boolean): Promise<boolean>;
  libraries(signal: AbortSignal): Promise<Library[]>;
  folders(parentId: string, query: FolderQuery, signal: AbortSignal): Promise<FolderPage>;
  accessConfig?(signal: AbortSignal): Promise<AccessConfig>;
  saveAccessConfig?(config: AccessConfig, signal: AbortSignal): Promise<AccessConfig>;
  users?(signal: AbortSignal): Promise<JellyfinUser[]>;
  userSource?(signal: AbortSignal): Promise<UserSourceSelection | null>;
  saveUserSource?(selection: UserSourceSelection, signal: AbortSignal): Promise<UserSourceSelection | null>;
  playlists?(signal?: AbortSignal): Promise<SavedPlaylistsInfo>;
  getPlaylist?(id: string, signal?: AbortSignal): Promise<SavedPlaylist>;
  savePlaylist?(record: SavedPlaylistInput, signal?: AbortSignal): Promise<SavedPlaylist>;
  savePlaylistProgress?(id: string, videoId: string, signal?: AbortSignal): Promise<void>;
  setActivePlaylist?(id: string | null, signal?: AbortSignal): Promise<string | null>;
  deletePlaylist?(id: string, signal?: AbortSignal): Promise<void>;
  videos(library: string, signal: AbortSignal): Promise<Video[]>;
  stream(video: Video, start: number, signal: AbortSignal, quality?: StreamQuality): Promise<Stream>;
  openVideo(video: Video): void;
  exit(): void;
  exitLabel?: string;
  previewSettings?: PreviewSettings;
  settingsPage?: boolean;
  libraryId?: string;
  folderId?: string;
  folderName?: string;
  artwork?(video: Video): string;
  savePreviewSettings?(settings: PreviewSettings, selection?: Selection): void;
}
