# Jellyfin Shorts

A swipeable video preview feed for Jellyfin Web, with a standalone browser app built from the same React components.

Choose a library, discover random moments across your videos, and open anything you like in Jellyfin. Tap to pause, swipe up or down to change videos, and drag the timeline to seek within a preview. Video titles support text selection and copying. Toggle Segments off to continue the video from the current position; toggle it on to rejoin the current or next preview moment.

## Jellyfin plugin

The plugin targets **Jellyfin Server 12.2 and later 12.x releases** and the web client served by that server. It is a preview release; native TV and mobile clients have not been certified.

The Shorts player fills the available content area beneath Jellyfin’s navigation. Cast details remain below the player.

The plugin uses your current Jellyfin login. It does not ask for a password, require an administrator API key, or store a second authentication token. All library and playback requests use the current user's permissions. Administrator accounts can see and choose every server library; other accounts keep the library list their user policy allows.

Install **Plugin Pages** and **File Transformation** builds compatible with Jellyfin 12.2, then install Shorts and restart Jellyfin. See [installation instructions](docs/INSTALL.md).

Plugin repository URL:

```text
https://raw.githubusercontent.com/rmjsggal/jellyfin-plugin-shorts/main/manifest.json
```

The catalog is populated automatically after a successful version-tag release. Downloadable packages are on the [releases page](https://github.com/rmjsggal/jellyfin-plugin-shorts/releases).

## Changes in 0.2.8

- **Saved playlists and resume:** the Playlist panel now has a saved playlists selector, an inline **Save** flow (name a playlist, or **Save changes** when a saved playlist is active), **Delete** with inline confirmation, and **Use library instead** to leave playlist mode. Saved playlists are stored per user under the plugin data directory, load at any time, and remember the current video. If a playlist is active, opening Shorts resumes it automatically at the saved position and updates progress while you navigate. Sorting and shuffling a loaded playlist updates its order when you save changes.

## Changes in 0.2.7

- **Playlist panel:** a **Playlist** button in the feed topline opens a drawer with the videos in the current order, including name, duration, date added and a **Now playing** marker. Sort by Name, Date added, Duration or Series in Asc/Desc order, or press **Shuffle** for a fresh random order. Sorting and shuffling re-order the whole queue, keep the current video playing, and the feed steps through that order (wrapping at the end). Large libraries are rendered in pages with **Show more**.
- **Double-tap seek:** double-tap the right half of the video surface to seek forward 5 seconds, or the left half to seek backward 5 seconds. The seek uses the same preview/full-video timeline as the seek bar, clamps at the ends, shows a short `+5s`/`−5s` chip, and does not trigger play/pause on double-tap. Single-tap play/pause still works after the double-tap window.
- Video fetching now requests `DateCreated` so playlists can be sorted by date added.

## Changes in 0.2.6

- **Users can choose their own library and folder:** in plugin mode the Shorts feed now has a **Settings** button that opens the same preview settings dialog used by the standalone app. Saving stores the library/folder and preview options for that user on the server via `POST /Shorts/UserSource`, with a browser-local copy as fallback. Users still need Jellyfin access to the chosen library. Admins can continue to preset or override each user's source in **Dashboard → Plugins → Shorts → Settings**.

## Changes in 0.2.5

- **Access configuration source keys:** `/Shorts/AccessConfig` now returns source entries with camelCase keys (`userId`, `libraryId`, `folderId`, `folderName`), and the client accepts both camelCase and PascalCase keys. Per-user library and folder selections now survive reloads and saves.

## Changes in 0.2.4

- **Per-user library and folder selection:** the admin **Who can use Shorts** section now shows every Jellyfin user with a library selector and an optional folder picker. Choose **User's own choice** to keep the user's browser-local selection, or assign a library and optional folder stored in the plugin configuration. The feed consults `/Shorts/Access` before loading videos and uses the assigned source when present. Administrators must also allow the chosen library for that user in Jellyfin. The feed's own Settings dialog still works as a local override.

## Changes in 0.2.3

- **Per-user access control:** Dashboard → Plugins → Shorts now includes **Who can use Shorts**. By default all users can use Shorts. Turn off **All users can use Shorts**, select the allowed Jellyfin users and save. The server enforces access on `/Shorts/Page` and reports the current user's permission through `/Shorts/Access`; the header button and Plugin Pages sidebar entry are hidden for users who are not allowed. API-key requests remain allowed.

## Changes in 0.2.2

- **Whole videos setting:** Settings now includes **Play whole videos (no preview moments)**. When enabled, every video starts from the beginning in full-video mode with segments off. The per-video Segments button still works as a temporary override for the current video and does not change the saved setting. Preview and moment lengths are ignored while whole videos is on. The default remains preview moments on.

## Changes in 0.2.1

- **Folder-walk fallback for missing ancestor indexes:** when the recursive `/Items` query returns no usable videos, the host walks the library or folder tree non-recursively with paged child queries. It collects the same video item types with a known runtime at any depth, queues folders breadth-first, skips already visited folders to avoid cycles, honors cancellation, and stops at bounded page and video limits. This covers home-video and nested libraries whose items have no ancestor index rows.

## Changes in 0.2.0

- **Dashboard settings page:** the configuration page now finds its mount element in the page DOM instead of relying on `document.currentScript`. It loads in the Jellyfin 12 dashboard and in the classic plugin page loader. A regression test covers script evaluation from a temporary `<head>` script.
- **Administrator library list:** administrator accounts list all server libraries from Jellyfin's `/Library/VirtualFolders` endpoint using each library's `ItemId`. This includes libraries hidden from `/Users/{id}/Views` by a restricted `EnabledFolders` policy. Non-administrators still use `/Users/{id}/Views`, and a failed administrator lookup falls back to it.
- **Folder picker for nested and home-video libraries:** after choosing a library, Settings shows a folder browser with breadcrumbs, folder search and paged loading. The whole library or a selected folder can be the feed source. This makes libraries that share a folder path with a parent library usable by selecting the folder inside the parent library.
- **Clearer empty state:** when a source has no videos with a known runtime, the feed suggests choosing another library or a folder inside it.

## Preview settings

Each source-length range has its own maximum preview duration and moment length:

| Source duration | Default total preview | Default moment length |
| --- | ---: | ---: |
| Up to 30 seconds | 10 seconds | 5 seconds |
| Over 30 seconds to 3 minutes | 20 seconds | 5 seconds |
| Over 3 to 10 minutes | 30 seconds | 5 seconds |
| Over 10 to under 40 minutes | 40 seconds | 5 seconds |
| 40 minutes and above | 60 seconds | 5 seconds |

Videos shorter than their preview cap play in full as one continuous excerpt. Longer videos contribute nonoverlapping moments from different timeline regions, played in chronological order. Settings explains the resulting moment count before saving. In the plugin, choose a library, an optional folder and preview preferences under Dashboard → Plugins → Shorts. The standalone app keeps its Settings button. Use the Shorts icon in the Jellyfin header to open the feed.

Turn on **Play whole videos (no preview moments)** in Settings to play each video from start to finish instead of sampling moments. The feed's Segments button still switches the current video temporarily without changing the saved preference.

The folder picker starts at the chosen library's root. Open folders to browse deeper, use the breadcrumb to return to a parent folder or the library root, search folders at the current location, and load more folders when a library has large pages. The feed queries videos recursively inside the selected library or folder, so a folder picker selection works for libraries whose files live in a parent library's tree. If that recursive query returns no videos, the plugin walks the folder tree in paged non-recursive steps to find videos at any depth. The selected library and folder are stored with the browser-local preferences for that server and user.

Settings are browser-local; the plugin scopes them to the server and user. The client does not report watched or resume progress. Verify this behavior with any additional playback-reporting plugins in your installation.

## Streaming quality

Choose a default in Settings or change the quality for the current session from the player. The player shows the selected mode, the playback method and, when available, the source or HLS rendition bitrate. A ≤ value is the requested cap. Actual data usage can vary.

| Automatic mode | Upper limit | Smooth playback before an increase |
| --- | --- | --- |
| Auto | 20 Mbps | 8 seconds |
| Auto · High Quality | Original | 5 seconds |
| Auto · Data Saver | 1.5 Mbps, with next-moment preloading off | 15 seconds |

Auto starts from browser connection hints, falling back to 1.5 Mbps. It starts playback as soon as the media is ready. It tracks buffering and, where available, HLS fragment transfer speeds across swipes. Increases apply on new stream requests. A stalled start can retry at lower limits within the 30-second startup timeout. Set optional minimum and maximum caps under **Auto quality limits**. Mode ceilings take priority.

**Original** removes the client cap. Jellyfin can still convert media for compatibility or enforce server limits. Fixed choices from **192 kbps** to **40 Mbps** set a requested maximum. Compatible lower-bitrate sources can play directly. The lowest presets trade substantial picture detail for lower data use. A saved legacy Data Saver preference keeps its fixed 3 Mbps limit.

## Standalone app

Requires Node.js 24 for the supported development and CI environment.

```sh
npm ci
npm run dev
```

Open the printed local URL and enter a Jellyfin address, username and password. Passwords are never saved. A tab-scoped token in `sessionStorage` keeps sign-in through refreshes. Sign-out clears the token and requests Jellyfin logout. The browser must be able to reach Jellyfin and its cross-origin configuration must permit the app.

## Build and test

The plugin targets .NET 10 and Jellyfin 12.2.0.

```sh
npm run check:privacy
npm test
npm run build:all
dotnet test tests/Jellyfin.Plugin.Shorts.Tests --configuration Release
python3 scripts/package_plugin.py
```

The standalone build is in `dist/`. The plugin frontend is embedded in `Jellyfin.Plugin.Shorts.dll`; the ZIP and checksums are generated under `artifacts/`.

## Automated releases

GitHub Actions checks public-source hygiene, tests both frontend and plugin HTTP behavior, and builds both app modes on pushes and pull requests. A tag such as `v0.2.8` must match the C# project's version `0.2.8.0`.

Pushing the tag builds the ZIP, publishes a GitHub release with SHA-256 verification, then updates the Jellyfin `manifest.json` catalog. The workflow uses GitHub's built-in token, with no personal access token or home-server credentials. It does not install anything on a private server. Initial releases are marked as previews until real-server integration is validated.

## Architecture and privacy

The feed planner, player, gestures, settings, and styles are shared between standalone and plugin builds. Host adapters provide session access, navigation, and preference storage. See [architecture](docs/implementation.md) and [privacy and release policy](docs/PRIVACY.md).

Licensed under [GPL-3.0](LICENSE). Jellyfin, Plugin Pages, and File Transformation are separate projects and retain their own licenses.
