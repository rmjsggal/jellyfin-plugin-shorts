using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.Shorts;

public sealed class PluginConfiguration : BasePluginConfiguration
{
    public bool AllowAllUsers { get; set; } = true;
    public List<string> AllowedUserIds { get; set; } = new();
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
