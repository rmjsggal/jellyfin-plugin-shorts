using System.Reflection;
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

[ApiController]
[Route("Shorts")]
public sealed class ShortsController(IUserManager userManager) : ControllerBase
{
    private const string UserIdClaim = "Jellyfin-UserId";
    private const string ApiKeyClaim = "Jellyfin-IsApiKey";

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

    private string? CurrentUserId() => User.FindFirst(UserIdClaim)?.Value;

    private bool IsApiKey() => string.Equals(User.FindFirst(ApiKeyClaim)?.Value, "True", StringComparison.OrdinalIgnoreCase);

    private bool IsCurrentUserAllowed() => IsApiKey() || AccessRules.IsAllowed(CurrentConfiguration(), CurrentUserId());

    private bool IsCurrentUserAdmin()
    {
        if (IsApiKey()) return true;
        if (!Guid.TryParse(CurrentUserId(), out var userId)) return false;
        var user = userManager.GetUserById(userId);
        if (user is null) return false;
        var dto = userManager.GetUserDto(user, HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty);
        return dto?.Policy?.IsAdministrator == true;
    }

    private IActionResult Resource(string name, string contentType)
    {
        var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream($"Jellyfin.Plugin.Shorts.{name}");
        return stream is null ? NotFound() : File(stream, contentType);
    }
}
