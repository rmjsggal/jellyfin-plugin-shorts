# Install Jellyfin Shorts

## Requirements

- Jellyfin Server 12.2 or a later 12.x release with its server-hosted Jellyfin Web client.
- File Transformation compatible with Jellyfin 12.2.
- Plugin Pages compatible with Jellyfin 12.2.

Plugin Pages and File Transformation are available from their maintainer's catalog:

```text
https://www.iamparadox.dev/jellyfin/plugins/manifest.json
```

Use the builds targeting `12.2.0.0`. This release uses Plugin Pages' registration interface and its user-facing navigation page. Other clients, separately hosted web builds, custom themes, and other server versions need their own compatibility testing.

## Install through the catalog

1. In Jellyfin Dashboard, open Plugins and add the dependency repository above.
2. Install compatible File Transformation and Plugin Pages builds.
3. Add the Shorts repository:

   ```text
   https://raw.githubusercontent.com/rmjsggal/jellyfin-plugin-shorts/main/manifest.json
   ```

4. Install Shorts from the catalog and restart Jellyfin.
5. Refresh Jellyfin Web and select Shorts from the navigation menu's plugin entries.
6. Open Dashboard → Plugins → Shorts to choose a library, an optional folder and preview preferences. Turn on **Play whole videos (no preview moments)** to play each video from start to finish. Shorts also appears in the dashboard’s Plugins section. A Shorts icon in the Jellyfin header opens the feed.
7. To restrict who can use Shorts, open **Who can use Shorts** on the same settings page, turn off **All users can use Shorts**, select the allowed users and click **Save access**. Users who are not allowed do not see the header button or Plugin Pages entry, and `/Shorts/Page` returns 403. Refresh Jellyfin Web after changing access.
8. Each user row also has a library selector and an optional folder picker. Leave it on **User's own choice** to use that user's browser-local selection, or assign a library/folder stored on the server. The admin must also allow the chosen library for that user in Jellyfin's user library access settings.
9. Allowed users can also choose their own library/folder and preview options from the **Settings** button inside the Shorts feed. Saving stores the choice for that user on the server (and in the browser), and the user needs Jellyfin access to the chosen library. Admins can still preset or override a user's source from the plugin settings page.
10. In the feed, use **Playlist** to view the current queue, sort it by name, date added, duration or series in either direction, or shuffle it. Double-tap the right half of the video to seek forward 5 seconds and the left half to seek backward 5 seconds.
11. Inside the Playlist panel, use **Save** to store the current queue as a named playlist for your user, or choose a saved playlist from **Open saved playlist…** to load it. An active playlist is remembered and resumes at the stored video when you reopen Shorts; use **Save changes** to persist a new order, **Delete** to remove it, or **Use library instead** to leave playlist mode. Saved playlists are stored per user in the plugin data directory.

The Shorts catalog is empty until the first release workflow publishes its ZIP successfully. Releases are previews pending real-server testing.

## Manual install

Download the ZIP and its `.sha256` file from the GitHub release. Verify the SHA-256 checksum, then extract `Jellyfin.Plugin.Shorts.dll` into a dedicated `Shorts` folder under your Jellyfin plugin directory. Keep the required dependency plugins installed. Restart Jellyfin.

- A Docker installation commonly exposes its configuration directory at `/config`; its plugin directory is under that configuration directory.
- For a native installation, use the plugin directory reported by your Jellyfin installation. Avoid mixing assemblies from different Jellyfin versions.

Do not put the ZIP itself into the plugin directory. The release ZIP includes the plugin icon and its `meta.json` image metadata. Keep those files beside the DLL when installing manually. The release DLL includes all of Shorts' frontend assets; no Node.js process or separate web server is required.

## Troubleshooting

- **Missing menu entry:** confirm all three plugins loaded, run the “Register Shorts page” scheduled task, refresh Jellyfin Web, and inspect the server log for the registration message.
- **Page does not load:** verify that Plugin Pages and File Transformation target your server's ABI. Browser caches may require a refresh after upgrades.
- **Empty feed for a home-video or nested library:** if a library shares its folder with another library, Jellyfin can report no items for the nested library. The plugin falls back to walking the folder tree when the recursive query is empty. If the feed is still empty, choose the parent library and select the folder from the folder picker.
- **Missing library in Settings:** administrators see all server libraries; other users see the libraries their policy allows. If an administrator still sees a shorter list, confirm the account has the Administrator role and refresh Jellyfin Web.
- **Playback cannot start:** check the user's playback/transcoding permissions and the server's supported encoding configuration. Test the original item through normal Jellyfin playback.
- **Repeated moments or incorrect seek position:** report the source format, playback method and browser version. Do not attach access tokens, stream URLs containing credentials, private server addresses, or unredacted logs.
- **Leaving Shorts:** “Back to Jellyfin” returns to the home page; it does not sign you out of Jellyfin.

## Upgrade and removal

Use the plugin catalog to update after a compatible release is available. Restart Jellyfin after installation or removal. If you remove Shorts, its existing Plugin Pages entry can also be removed from that plugin's configuration if it remains after restart. Browser-local preview preferences may remain until site data is cleared.

## Current validation scope

Automated tests cover preview planning, seek mapping, session handling, the plugin host adapter, authenticated page access, and bundled asset serving. A test host checks the built HTTP endpoints. The complete Plugin Pages menu flow and real media playback still require testing in an actual Jellyfin 12.2 installation.
