using System.Reflection;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Shorts;

public sealed class AccessConfigRequest
{
    public bool AllowAllUsers { get; set; } = true;
    public List<string>? AllowedUserIds { get; set; }
    public List<UserSourceConfig>? Sources { get; set; }
}

public sealed class UserSourceRequest
{
    public string? LibraryId { get; set; }
    public string? FolderId { get; set; }
    public string? FolderName { get; set; }
}

public sealed class PlaylistSaveRequest
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public List<ShortsPlaylistVideo>? Videos { get; set; }
    public string? CurrentVideoId { get; set; }
}

public sealed class PlaylistProgressRequest
{
    public string? CurrentVideoId { get; set; }
}

public sealed class PlaylistActiveRequest
{
    public string? Id { get; set; }
}

[ApiController]
[Route("Shorts")]
public sealed class ShortsController : ControllerBase
{
    private const string UserIdClaim = "Jellyfin-UserId";
    private const string ApiKeyClaim = "Jellyfin-IsApiKey";
    private readonly IUserManager _userManager;
    private readonly ShortsPlaylistStore _playlistStore;

    public ShortsController(IUserManager userManager, IApplicationPaths applicationPaths)
    {
        _userManager = userManager;
        _playlistStore = new ShortsPlaylistStore(applicationPaths);
    }

    [Authorize]
    [HttpGet("Page")]
    public IActionResult Page() => IsCurrentUserAllowed() ? Resource("Web.page.html", "text/html; charset=utf-8") : StatusCode(StatusCodes.Status403Forbidden);

    [Authorize]
    [HttpGet("Access")]
    public IActionResult Access()
    {
        var config = CurrentConfiguration();
        var allowed = IsApiKey() || AccessRules.IsAllowed(config, CurrentUserId());
        var source = AccessRules.FindSource(config, CurrentUserId());
        return Ok(new
        {
            allowed,
            source = source is null ? null : new { libraryId = source.LibraryId, folderId = source.FolderId, folderName = source.FolderName }
        });
    }

    [Authorize]
    [HttpGet("AccessConfig")]
    public IActionResult GetAccessConfig()
    {
        if (!IsCurrentUserAdmin()) return StatusCode(StatusCodes.Status403Forbidden);
        var config = CurrentConfiguration();
        return Ok(new
        {
            allowAllUsers = config.AllowAllUsers,
            allowedUserIds = AccessRules.NormalizeUserIds(config.AllowedUserIds),
            sources = AccessRules.NormalizeSources(config.UserSources).Select(source => new
            {
                userId = source.UserId,
                libraryId = source.LibraryId,
                folderId = source.FolderId,
                folderName = source.FolderName
            }).ToArray()
        });
    }

    [Authorize]
    [HttpPost("AccessConfig")]
    public IActionResult SetAccessConfig([FromBody] AccessConfigRequest request)
    {
        if (!IsCurrentUserAdmin()) return StatusCode(StatusCodes.Status403Forbidden);
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(StatusCodes.Status503ServiceUnavailable);
        var config = plugin.Configuration;
        config.AllowAllUsers = request.AllowAllUsers;
        config.AllowedUserIds = AccessRules.NormalizeUserIds(request.AllowedUserIds);
        config.UserSources = AccessRules.NormalizeSources(request.Sources);
        plugin.SaveConfiguration(config);
        return Ok(new
        {
            allowAllUsers = config.AllowAllUsers,
            allowedUserIds = config.AllowedUserIds,
            sources = config.UserSources.Select(source => new
            {
                userId = source.UserId,
                libraryId = source.LibraryId,
                folderId = source.FolderId,
                folderName = source.FolderName
            }).ToArray()
        });
    }

    [Authorize]
    [HttpPost("UserSource")]
    public IActionResult SetUserSource([FromBody] UserSourceRequest request)
    {
        var config = CurrentConfiguration();
        var userId = AccessRules.NormalizeUserId(CurrentUserId());
        if (userId.Length == 0 || !AccessRules.IsAllowed(config, userId)) return StatusCode(StatusCodes.Status403Forbidden);
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(StatusCodes.Status503ServiceUnavailable);
        var libraryId = AccessRules.NormalizeUserId(request.LibraryId);
        var folderId = AccessRules.NormalizeUserId(request.FolderId);
        var folderName = request.FolderName?.Trim() ?? string.Empty;
        var sources = AccessRules.NormalizeSources(config.UserSources)
            .Where(source => !string.Equals(source.UserId, userId, StringComparison.OrdinalIgnoreCase))
            .ToList();
        UserSourceConfig? saved = null;
        if (libraryId.Length > 0)
        {
            saved = new UserSourceConfig { UserId = userId, LibraryId = libraryId, FolderId = folderId, FolderName = folderName };
            sources.Add(saved);
        }
        config.UserSources = sources;
        plugin.SaveConfiguration(config);
        return Ok(new
        {
            source = saved is null ? null : new { libraryId = saved.LibraryId, folderId = saved.FolderId, folderName = saved.FolderName }
        });
    }

    [Authorize]
    [HttpGet("Playlists")]
    public IActionResult GetPlaylists()
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        return Ok(_playlistStore.Read(userId, data => new
        {
            activePlaylistId = data.ActivePlaylistId,
            playlists = data.Playlists.Select(playlist => new
            {
                id = playlist.Id,
                name = playlist.Name,
                count = playlist.Videos.Count,
                currentVideoId = playlist.CurrentVideoId,
                updatedAt = playlist.UpdatedAt
            }).ToArray()
        }));
    }

    [Authorize]
    [HttpGet("Playlists/{id}")]
    public IActionResult GetPlaylist(string id)
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        var playlist = _playlistStore.Read(userId, data => data.Playlists.FirstOrDefault(item => item.Id == id));
        return playlist is null ? NotFound() : Ok(PlaylistResponse(playlist));
    }

    [Authorize]
    [HttpPost("Playlists")]
    public IActionResult SavePlaylist([FromBody] PlaylistSaveRequest request)
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        if (request is null) return BadRequest(new { error = "Request body is required." });
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length == 0 || name.Length > ShortsPlaylistStore.MaxNameLength)
        {
            return BadRequest(new { error = $"Playlist name must be between 1 and {ShortsPlaylistStore.MaxNameLength} characters." });
        }
        if (request.Videos is { Count: > ShortsPlaylistStore.MaxVideos })
        {
            return BadRequest(new { error = $"A playlist can contain at most {ShortsPlaylistStore.MaxVideos} videos." });
        }
        var videos = NormalizePlaylistVideos(request.Videos);
        var requestedId = request.Id?.Trim() ?? string.Empty;
        return _playlistStore.Update(userId, data =>
        {
            var playlist = requestedId.Length > 0 ? data.Playlists.FirstOrDefault(item => item.Id == requestedId) : null;
            if (playlist is null)
            {
                if (data.Playlists.Count >= ShortsPlaylistStore.MaxPlaylists)
                {
                    return (IActionResult)BadRequest(new { error = $"A user can keep at most {ShortsPlaylistStore.MaxPlaylists} playlists." });
                }
                playlist = new ShortsPlaylist
                {
                    Id = Guid.NewGuid().ToString("N"),
                    CurrentVideoId = NormalizeOptional(request.CurrentVideoId)
                };
                data.Playlists.Add(playlist);
            }
            else if (request.CurrentVideoId is not null)
            {
                playlist.CurrentVideoId = NormalizeOptional(request.CurrentVideoId);
            }
            playlist.Name = name;
            playlist.UpdatedAt = DateTime.UtcNow.ToString("O");
            playlist.Videos = videos;
            return Ok(PlaylistResponse(playlist));
        });
    }

    [Authorize]
    [HttpPost("Playlists/{id}/progress")]
    public IActionResult SavePlaylistProgress(string id, [FromBody] PlaylistProgressRequest request)
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        var videoId = NormalizeOptional(request?.CurrentVideoId);
        return _playlistStore.Update(userId, data =>
        {
            var playlist = data.Playlists.FirstOrDefault(item => item.Id == id);
            if (playlist is null) return (IActionResult)NotFound();
            playlist.CurrentVideoId = videoId;
            return Ok(new { id = playlist.Id, currentVideoId = playlist.CurrentVideoId });
        });
    }

    [Authorize]
    [HttpPost("Playlists/active")]
    public IActionResult SetActivePlaylist([FromBody] PlaylistActiveRequest request)
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        var id = request?.Id?.Trim() ?? string.Empty;
        return _playlistStore.Update(userId, data =>
        {
            if (id.Length == 0)
            {
                data.ActivePlaylistId = null;
                return (IActionResult)Ok(new { activePlaylistId = data.ActivePlaylistId });
            }
            if (data.Playlists.All(playlist => playlist.Id != id)) return (IActionResult)NotFound();
            data.ActivePlaylistId = id;
            return Ok(new { activePlaylistId = id });
        });
    }

    [Authorize]
    [HttpDelete("Playlists/{id}")]
    public IActionResult DeletePlaylist(string id)
    {
        if (CurrentPlaylistUserId() is not { } userId) return StatusCode(StatusCodes.Status403Forbidden);
        return _playlistStore.Update(userId, data =>
        {
            var playlist = data.Playlists.FirstOrDefault(item => item.Id == id);
            if (playlist is null) return (IActionResult)NotFound();
            data.Playlists.Remove(playlist);
            if (data.ActivePlaylistId == id) data.ActivePlaylistId = null;
            return NoContent();
        });
    }

    // Public code only: no configuration, session data or filesystem paths are served.
    [AllowAnonymous]
    [HttpGet("Assets/{name}")]
    public IActionResult Asset(string name) => name switch
    {
        "shorts.js" => Resource("Web.dist.shorts.js", "text/javascript; charset=utf-8"),
        "shorts.css" => Resource("Web.dist.shorts.css", "text/css; charset=utf-8"),
        _ => NotFound()
    };

    private PluginConfiguration CurrentConfiguration() => Plugin.Instance?.Configuration ?? new PluginConfiguration();

    private string? CurrentPlaylistUserId()
    {
        var userId = AccessRules.NormalizeUserId(CurrentUserId());
        return userId.Length > 0 && AccessRules.IsAllowed(CurrentConfiguration(), userId) ? userId : null;
    }

    private static object PlaylistResponse(ShortsPlaylist playlist) => new
    {
        id = playlist.Id,
        name = playlist.Name,
        updatedAt = playlist.UpdatedAt,
        currentVideoId = playlist.CurrentVideoId,
        videos = playlist.Videos.Select(video => new
        {
            id = video.Id,
            name = video.Name,
            series = video.Series,
            duration = video.Duration,
            dateCreated = video.DateCreated
        }).ToArray()
    };

    private static List<ShortsPlaylistVideo> NormalizePlaylistVideos(IEnumerable<ShortsPlaylistVideo>? videos)
    {
        var result = new List<ShortsPlaylistVideo>();
        foreach (var video in videos ?? [])
        {
            if (video is null) continue;
            var id = video.Id?.Trim() ?? string.Empty;
            if (id.Length == 0) continue;
            var name = video.Name?.Trim() ?? string.Empty;
            result.Add(new ShortsPlaylistVideo
            {
                Id = id,
                Name = name.Length > 0 ? name : id,
                Series = NormalizeOptional(video.Series),
                Duration = double.IsFinite(video.Duration) && video.Duration >= 0 ? video.Duration : 0,
                DateCreated = NormalizeOptional(video.DateCreated)
            });
        }
        return result;
    }

    private static string? NormalizeOptional(string? value)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        return trimmed.Length > 0 ? trimmed : null;
    }

    private string? CurrentUserId() => User.FindFirst(UserIdClaim)?.Value;

    private bool IsApiKey() => string.Equals(User.FindFirst(ApiKeyClaim)?.Value, "True", StringComparison.OrdinalIgnoreCase);

    private bool IsCurrentUserAllowed() => IsApiKey() || AccessRules.IsAllowed(CurrentConfiguration(), CurrentUserId());

    private bool IsCurrentUserAdmin()
    {
        if (IsApiKey()) return true;
        if (!Guid.TryParse(CurrentUserId(), out var userId)) return false;
        var user = _userManager.GetUserById(userId);
        if (user is null) return false;
        var dto = _userManager.GetUserDto(user, HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty);
        return dto?.Policy?.IsAdministrator == true;
    }

    private IActionResult Resource(string name, string contentType)
    {
        var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream($"Jellyfin.Plugin.Shorts.{name}");
        return stream is null ? NotFound() : File(stream, contentType);
    }
}
