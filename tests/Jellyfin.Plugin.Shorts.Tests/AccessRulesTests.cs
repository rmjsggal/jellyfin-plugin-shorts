using Jellyfin.Plugin.Shorts;
using Xunit;

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class AccessRulesTests
{
    [Fact]
    public void AllowsAnyUserWhenAllowAllUsersIsTrue()
    {
        var config = new PluginConfiguration { AllowAllUsers = true };
        Assert.True(AccessRules.IsAllowed(config, Guid.NewGuid().ToString("N")));
        Assert.True(AccessRules.IsAllowed(config, ""));
        Assert.True(AccessRules.IsAllowed(config, null));
    }

    [Fact]
    public void AllowsOnlyListedUsersWhenRestricted()
    {
        var allowed = Guid.NewGuid();
        var config = new PluginConfiguration
        {
            AllowAllUsers = false,
            AllowedUserIds = [allowed.ToString("N")]
        };
        Assert.True(AccessRules.IsAllowed(config, allowed.ToString("N")));
        Assert.False(AccessRules.IsAllowed(config, Guid.NewGuid().ToString("N")));
        Assert.False(AccessRules.IsAllowed(config, ""));
        Assert.False(AccessRules.IsAllowed(config, null));
        Assert.False(AccessRules.IsAllowed(config, "not-a-guid"));
    }

    [Fact]
    public void NormalizesGuidFormatsWhenComparing()
    {
        var allowed = Guid.NewGuid();
        var config = new PluginConfiguration
        {
            AllowAllUsers = false,
            AllowedUserIds = [allowed.ToString("B").ToUpperInvariant()]
        };
        Assert.True(AccessRules.IsAllowed(config, allowed.ToString("N")));
        Assert.True(AccessRules.IsAllowed(config, allowed.ToString("D").ToUpperInvariant()));
        Assert.Equal(allowed.ToString("N"), AccessRules.NormalizeUserId(allowed.ToString("P")));
        Assert.Equal(string.Empty, AccessRules.NormalizeUserId("not-a-guid"));
    }

    [Fact]
    public void NormalizesAllowedUserIdsAndRemovesInvalidDuplicates()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var normalized = AccessRules.NormalizeUserIds([
            first.ToString("D"),
            first.ToString("N").ToUpperInvariant(),
            "invalid",
            "",
            second.ToString("B")
        ]);
        Assert.Equal([first.ToString("N"), second.ToString("N")], normalized);
    }
}
