using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Jellyfin.Plugin.Shorts;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Hosting;
using Xunit;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class WebTests
{
    internal static async Task<WebApplication> Server(PluginConfiguration? config = null, FakeUserManager? users = null)
    {
        var paths = new TestPaths();
        var plugin = new Plugin(paths, new TestSerializer());
        plugin.UpdateConfiguration(config ?? new PluginConfiguration());
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddControllers().AddApplicationPart(typeof(ShortsController).Assembly);
        builder.Services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestAuth>("Test", _ => { });
        builder.Services.AddAuthorization();
        builder.Services.AddSingleton<IUserManager>(users ?? new FakeUserManager());
        builder.Services.AddSingleton<MediaBrowser.Common.Configuration.IApplicationPaths>(paths);
        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapControllers();
        await app.StartAsync();
        return app;
    }

    [Fact]
    public async Task PageRequiresAuthentication()
    {
        await using var server = await Server();
        using var client = server.GetTestClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/Shorts/Page")).StatusCode);
        client.DefaultRequestHeaders.Add("X-Test-User", "viewer");
        var page = await client.GetAsync("/Shorts/Page");
        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
        var body = await page.Content.ReadAsStringAsync();
        Assert.Contains("mountJellyfin", body);
        Assert.DoesNotContain("api_key=", body);
    }

    [Fact]
    public async Task PageDeniesUsersWhenAccessIsRestricted()
    {
        var allowed = Guid.NewGuid();
        var denied = Guid.NewGuid();
        var config = new PluginConfiguration { AllowAllUsers = false, AllowedUserIds = [allowed.ToString("N")] };
        await using var server = await Server(config);
        using var allowedClient = server.GetTestClient();
        allowedClient.DefaultRequestHeaders.Add("X-Test-User", allowed.ToString("N"));
        Assert.Equal(HttpStatusCode.OK, (await allowedClient.GetAsync("/Shorts/Page")).StatusCode);
        using var deniedClient = server.GetTestClient();
        deniedClient.DefaultRequestHeaders.Add("X-Test-User", denied.ToString("N"));
        Assert.Equal(HttpStatusCode.Forbidden, (await deniedClient.GetAsync("/Shorts/Page")).StatusCode);
    }

    [Fact]
    public async Task AccessEndpointReportsCurrentUserPermission()
    {
        var allowed = Guid.NewGuid();
        var denied = Guid.NewGuid();
        var library = Guid.NewGuid();
        var folder = Guid.NewGuid();
        var config = new PluginConfiguration
        {
            AllowAllUsers = false,
            AllowedUserIds = [allowed.ToString("D")],
            UserSources =
            [
                new UserSourceConfig
                {
                    UserId = allowed.ToString("D"),
                    LibraryId = library.ToString("B"),
                    FolderId = folder.ToString("D"),
                    FolderName = "Trips"
                }
            ]
        };
        await using var server = await Server(config);
        using var allowedClient = server.GetTestClient();
        allowedClient.DefaultRequestHeaders.Add("X-Test-User", allowed.ToString("N"));
        var allowedResponse = await allowedClient.GetAsync("/Shorts/Access");
        Assert.Equal(HttpStatusCode.OK, allowedResponse.StatusCode);
        using (var json = JsonDocument.Parse(await allowedResponse.Content.ReadAsStringAsync()))
        {
            Assert.True(json.RootElement.GetProperty("allowed").GetBoolean());
            var source = json.RootElement.GetProperty("source");
            Assert.Equal(library.ToString("N"), source.GetProperty("libraryId").GetString());
            Assert.Equal(folder.ToString("N"), source.GetProperty("folderId").GetString());
            Assert.Equal("Trips", source.GetProperty("folderName").GetString());
        }

        using var deniedClient = server.GetTestClient();
        deniedClient.DefaultRequestHeaders.Add("X-Test-User", denied.ToString("N"));
        var deniedResponse = await deniedClient.GetAsync("/Shorts/Access");
        Assert.Equal(HttpStatusCode.OK, deniedResponse.StatusCode);
        using (var json = JsonDocument.Parse(await deniedResponse.Content.ReadAsStringAsync()))
        {
            Assert.False(json.RootElement.GetProperty("allowed").GetBoolean());
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("source").ValueKind);
        }

        using var apiKeyClient = server.GetTestClient();
        apiKeyClient.DefaultRequestHeaders.Add("X-Test-Api-Key", "True");
        var apiKeyResponse = await apiKeyClient.GetAsync("/Shorts/Access");
        using (var json = JsonDocument.Parse(await apiKeyResponse.Content.ReadAsStringAsync()))
        {
            Assert.True(json.RootElement.GetProperty("allowed").GetBoolean());
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("source").ValueKind);
        }
    }

    [Fact]
    public async Task AccessConfigRequiresAdministratorAndPersistsChanges()
    {
        var admin = Guid.NewGuid();
        var viewer = Guid.NewGuid();
        var users = new FakeUserManager((admin, "Admin", true), (viewer, "Viewer", false));
        await using var server = await Server(new PluginConfiguration(), users);

        using var viewerClient = server.GetTestClient();
        viewerClient.DefaultRequestHeaders.Add("X-Test-User", viewer.ToString("N"));
        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.GetAsync("/Shorts/AccessConfig")).StatusCode);
        var deniedPost = await viewerClient.PostAsync("/Shorts/AccessConfig", new StringContent("{\"allowAllUsers\":false}", Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Forbidden, deniedPost.StatusCode);

        using var adminClient = server.GetTestClient();
        adminClient.DefaultRequestHeaders.Add("X-Test-User", admin.ToString("N"));
        var initial = await adminClient.GetAsync("/Shorts/AccessConfig");
        Assert.Equal(HttpStatusCode.OK, initial.StatusCode);
        using (var json = JsonDocument.Parse(await initial.Content.ReadAsStringAsync()))
        {
            Assert.True(json.RootElement.GetProperty("allowAllUsers").GetBoolean());
            Assert.Empty(json.RootElement.GetProperty("allowedUserIds").EnumerateArray());
            Assert.Empty(json.RootElement.GetProperty("sources").EnumerateArray());
        }

        var target = Guid.NewGuid();
        var sourceUser = Guid.NewGuid();
        var sourceLibrary = Guid.NewGuid();
        var sourceFolder = Guid.NewGuid();
        var payload = JsonSerializer.Serialize(new
        {
            allowAllUsers = false,
            allowedUserIds = new[] { target.ToString("D"), target.ToString("N").ToUpperInvariant(), "not-a-guid" },
            sources = new object[]
            {
                new { userId = sourceUser.ToString("D"), libraryId = sourceLibrary.ToString("B"), folderId = sourceFolder.ToString("D"), folderName = "  Trips  " },
                new { userId = sourceUser.ToString("N"), libraryId = sourceLibrary.ToString("N"), folderId = "", folderName = "Whole library" },
                new { userId = "not-a-guid", libraryId = sourceLibrary.ToString("N"), folderId = "", folderName = "" },
                new { userId = sourceUser.ToString("N"), libraryId = "", folderId = "", folderName = "" }
            }
        });
        var saved = await adminClient.PostAsync("/Shorts/AccessConfig", new StringContent(payload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        using (var json = JsonDocument.Parse(await saved.Content.ReadAsStringAsync()))
        {
            Assert.False(json.RootElement.GetProperty("allowAllUsers").GetBoolean());
            Assert.Equal([target.ToString("N")], json.RootElement.GetProperty("allowedUserIds").EnumerateArray().Select(item => item.GetString()!).ToArray());
            var sources = json.RootElement.GetProperty("sources").EnumerateArray().ToArray();
            Assert.Single(sources);
            Assert.Equal(["userId", "libraryId", "folderId", "folderName"], sources[0].EnumerateObject().Select(property => property.Name).ToArray());
            Assert.Equal(sourceUser.ToString("N"), sources[0].GetProperty("userId").GetString());
            Assert.Equal(sourceLibrary.ToString("N"), sources[0].GetProperty("libraryId").GetString());
            Assert.Equal(string.Empty, sources[0].GetProperty("folderId").GetString());
            Assert.Equal("Whole library", sources[0].GetProperty("folderName").GetString());
        }

        var reloaded = await adminClient.GetAsync("/Shorts/AccessConfig");
        using (var json = JsonDocument.Parse(await reloaded.Content.ReadAsStringAsync()))
        {
            Assert.False(json.RootElement.GetProperty("allowAllUsers").GetBoolean());
            Assert.Equal([target.ToString("N")], json.RootElement.GetProperty("allowedUserIds").EnumerateArray().Select(item => item.GetString()!).ToArray());
            var sources = json.RootElement.GetProperty("sources").EnumerateArray().ToArray();
            Assert.Single(sources);
            Assert.Equal(["userId", "libraryId", "folderId", "folderName"], sources[0].EnumerateObject().Select(property => property.Name).ToArray());
            Assert.Equal(sourceLibrary.ToString("N"), sources[0].GetProperty("libraryId").GetString());
        }

        var legacyPayload = JsonSerializer.Serialize(new { allowAllUsers = true, allowedUserIds = Array.Empty<string>() });
        var legacySaved = await adminClient.PostAsync("/Shorts/AccessConfig", new StringContent(legacyPayload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.OK, legacySaved.StatusCode);
        using (var json = JsonDocument.Parse(await legacySaved.Content.ReadAsStringAsync()))
        {
            Assert.True(json.RootElement.GetProperty("allowAllUsers").GetBoolean());
            Assert.Empty(json.RootElement.GetProperty("sources").EnumerateArray());
        }

        using var apiKeyClient = server.GetTestClient();
        apiKeyClient.DefaultRequestHeaders.Add("X-Test-Api-Key", "True");
        Assert.Equal(HttpStatusCode.OK, (await apiKeyClient.GetAsync("/Shorts/AccessConfig")).StatusCode);
    }

    [Fact]
    public async Task UserSourceEndpointUpsertsAndClearsForAllowedUser()
    {
        var admin = Guid.NewGuid();
        var user = Guid.NewGuid();
        var library = Guid.NewGuid();
        var folder = Guid.NewGuid();
        var users = new FakeUserManager((admin, "Admin", true), (user, "Viewer", false));
        var config = new PluginConfiguration { AllowAllUsers = false, AllowedUserIds = [user.ToString("D")] };
        await using var server = await Server(config, users);
        using var client = server.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-User", user.ToString("N"));

        var payload = JsonSerializer.Serialize(new { libraryId = library.ToString("B"), folderId = folder.ToString("D"), folderName = "  Trips  " });
        var saved = await client.PostAsync("/Shorts/UserSource", new StringContent(payload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        using (var json = JsonDocument.Parse(await saved.Content.ReadAsStringAsync()))
        {
            var source = json.RootElement.GetProperty("source");
            Assert.Equal(["libraryId", "folderId", "folderName"], source.EnumerateObject().Select(property => property.Name).ToArray());
            Assert.Equal(library.ToString("N"), source.GetProperty("libraryId").GetString());
            Assert.Equal(folder.ToString("N"), source.GetProperty("folderId").GetString());
            Assert.Equal("Trips", source.GetProperty("folderName").GetString());
        }

        var access = await client.GetAsync("/Shorts/Access");
        using (var json = JsonDocument.Parse(await access.Content.ReadAsStringAsync()))
        {
            Assert.True(json.RootElement.GetProperty("allowed").GetBoolean());
            var source = json.RootElement.GetProperty("source");
            Assert.Equal(library.ToString("N"), source.GetProperty("libraryId").GetString());
            Assert.Equal(folder.ToString("N"), source.GetProperty("folderId").GetString());
            Assert.Equal("Trips", source.GetProperty("folderName").GetString());
        }

        using var adminClient = server.GetTestClient();
        adminClient.DefaultRequestHeaders.Add("X-Test-User", admin.ToString("N"));
        var adminConfig = await adminClient.GetAsync("/Shorts/AccessConfig");
        using (var json = JsonDocument.Parse(await adminConfig.Content.ReadAsStringAsync()))
        {
            var sources = json.RootElement.GetProperty("sources").EnumerateArray().ToArray();
            Assert.Single(sources);
            Assert.Equal(user.ToString("N"), sources[0].GetProperty("userId").GetString());
            Assert.Equal(library.ToString("N"), sources[0].GetProperty("libraryId").GetString());
            Assert.Equal(folder.ToString("N"), sources[0].GetProperty("folderId").GetString());
            Assert.Equal("Trips", sources[0].GetProperty("folderName").GetString());
        }

        var clearPayload = JsonSerializer.Serialize(new { libraryId = "", folderId = folder.ToString("N"), folderName = "ignored" });
        var cleared = await client.PostAsync("/Shorts/UserSource", new StringContent(clearPayload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        using (var json = JsonDocument.Parse(await cleared.Content.ReadAsStringAsync()))
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("source").ValueKind);

        var accessAfterClear = await client.GetAsync("/Shorts/Access");
        using (var json = JsonDocument.Parse(await accessAfterClear.Content.ReadAsStringAsync()))
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("source").ValueKind);
    }

    [Fact]
    public async Task UserSourceEndpointDeniesDisallowedUser()
    {
        var allowed = Guid.NewGuid();
        var denied = Guid.NewGuid();
        var library = Guid.NewGuid();
        var config = new PluginConfiguration { AllowAllUsers = false, AllowedUserIds = [allowed.ToString("N")] };
        await using var server = await Server(config);
        using var deniedClient = server.GetTestClient();
        deniedClient.DefaultRequestHeaders.Add("X-Test-User", denied.ToString("N"));
        var payload = JsonSerializer.Serialize(new { libraryId = library.ToString("N"), folderId = "", folderName = "" });
        var response = await deniedClient.PostAsync("/Shorts/UserSource", new StringContent(payload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData("shorts.js", "javascript")]
    [InlineData("shorts.css", "css")]
    public async Task ServesOnlyBundledPublicAssets(string asset, string contentType)
    {
        await using var server = await Server();
        using var client = server.GetTestClient();
        var response = await client.GetAsync($"/Shorts/Assets/{asset}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(contentType, response.Content.Headers.ContentType!.MediaType!);
        var body = await response.Content.ReadAsStringAsync();
        Assert.NotEmpty(body);
        Assert.DoesNotContain("process.env.NODE_ENV", body);
    }

    [Theory]
    [InlineData("config.json")]
    [InlineData("appsettings.json")]
    [InlineData("ShortsController.cs")]
    public async Task DoesNotExposeOtherResources(string asset)
    {
        await using var server = await Server();
        using var client = server.GetTestClient();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/Shorts/Assets/{asset}")).StatusCode);
    }
}

public sealed class TestAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var hasUser = Request.Headers.TryGetValue("X-Test-User", out var userId);
        var hasApiKey = Request.Headers.TryGetValue("X-Test-Api-Key", out var apiKey);
        if (!hasUser && !hasApiKey) return Task.FromResult(AuthenticateResult.NoResult());
        var claims = new List<Claim>();
        if (hasUser)
        {
            claims.Add(new Claim(ClaimTypes.NameIdentifier, userId.ToString()));
            claims.Add(new Claim("Jellyfin-UserId", userId.ToString()));
        }
        if (hasApiKey) claims.Add(new Claim("Jellyfin-IsApiKey", apiKey.ToString()));
        var identity = new ClaimsIdentity(claims, Scheme.Name);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
    }
}
