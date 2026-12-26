using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.Shorts;

public sealed class UserSourceConfig
{
    public string UserId { get; set; } = string.Empty;
    public string LibraryId { get; set; } = string.Empty;
    public string FolderId { get; set; } = string.Empty;
    public string FolderName { get; set; } = string.Empty;
}

public sealed class PluginConfiguration : BasePluginConfiguration
{
    public bool AllowAllUsers { get; set; } = true;
    public List<string> AllowedUserIds { get; set; } = new();
    public List<UserSourceConfig> UserSources { get; set; } = new();
}

public static class AccessRules
{
    public static string NormalizeUserId(string? userId) =>
        Guid.TryParse(userId, out var id) ? id.ToString("N") : string.Empty;

    public static List<string> NormalizeUserIds(IEnumerable<string>? userIds) =>
        (userIds ?? [])
            .Select(NormalizeUserId)
            .Where(id => id.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

    public static List<UserSourceConfig> NormalizeSources(IEnumerable<UserSourceConfig>? sources) =>
        (sources ?? [])
            .Where(source => source is not null)
            .Select(source => new UserSourceConfig
            {
                UserId = NormalizeUserId(source.UserId),
                LibraryId = NormalizeUserId(source.LibraryId),
                FolderId = NormalizeUserId(source.FolderId),
                FolderName = source.FolderName?.Trim() ?? string.Empty,
            })
            .Where(source => source.UserId.Length > 0 && source.LibraryId.Length > 0)
            .GroupBy(source => source.UserId, StringComparer.OrdinalIgnoreCase)
            .Select(group => group.Last())
            .ToList();

    public static UserSourceConfig? FindSource(PluginConfiguration configuration, string? userId)
    {
        var normalized = NormalizeUserId(userId);
        if (normalized.Length == 0) return null;
        return NormalizeSources(configuration.UserSources)
            .FirstOrDefault(source => string.Equals(source.UserId, normalized, StringComparison.OrdinalIgnoreCase));
    }

    public static bool IsAllowed(PluginConfiguration configuration, string? userId)
    {
        if (configuration.AllowAllUsers) return true;
        var normalized = NormalizeUserId(userId);
        if (normalized.Length == 0) return false;
        return NormalizeUserIds(configuration.AllowedUserIds).Contains(normalized, StringComparer.OrdinalIgnoreCase);
    }
}

public sealed class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public Plugin(IApplicationPaths paths, IXmlSerializer serializer) : base(paths, serializer)
    {
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }
    public const string PluginId = "c7c09a75-f1ae-42b5-afd2-6b770ab7301a";
    public override Guid Id => Guid.Parse(PluginId);
    public override string Name => "Shorts";
    public override string Description => "Discover moments from your library in a swipeable video feed.";
    public IEnumerable<PluginPageInfo> GetPages()
    {
        yield return new PluginPageInfo
        {
            Name = "Shorts", DisplayName = "Shorts",
            EnableInMainMenu = true, MenuIcon = "video_library",
            EmbeddedResourcePath = "Jellyfin.Plugin.Shorts.Configuration.config.html"
        };
    }
}
