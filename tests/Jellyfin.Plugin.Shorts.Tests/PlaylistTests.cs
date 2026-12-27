using System.Net;
using System.Text;
using System.Text.Json;
using Jellyfin.Plugin.Shorts;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Xunit;

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class PlaylistTests
{
    private static HttpClient Client(WebApplication server, Guid userId)
    {
        var client = server.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-User", userId.ToString("N"));
        return client;
    }

    private static StringContent Json(object value) => new(JsonSerializer.Serialize(value), Encoding.UTF8, "application/json");

    [Fact]
    public async Task PlaylistsRequireAllowedUser()
    {
        var allowed = Guid.NewGuid();
        var denied = Guid.NewGuid();
        var config = new PluginConfiguration { AllowAllUsers = false, AllowedUserIds = [allowed.ToString("D")] };
        await using var server = await WebTests.Server(config);
        using var allowedClient = Client(server, allowed);
        var allowedResponse = await allowedClient.GetAsync("/Shorts/Playlists");
        Assert.Equal(HttpStatusCode.OK, allowedResponse.StatusCode);
        using (var json = JsonDocument.Parse(await allowedResponse.Content.ReadAsStringAsync()))
        {
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("activePlaylistId").ValueKind);
            Assert.Empty(json.RootElement.GetProperty("playlists").EnumerateArray());
        }

        using var deniedClient = Client(server, denied);
        Assert.Equal(HttpStatusCode.Forbidden, (await deniedClient.GetAsync("/Shorts/Playlists")).StatusCode);
        var create = await deniedClient.PostAsync("/Shorts/Playlists", Json(new { name = "Nope", videos = Array.Empty<object>() }));
        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
    }

    [Fact]
    public async Task PlaylistsCreateListGetUpdateProgressActiveDelete()
    {
        var user = Guid.NewGuid();
        await using var server = await WebTests.Server();
        using var client = Client(server, user);

        var create = await client.PostAsync("/Shorts/Playlists", Json(new
        {
            name = "  Favorites  ",
            currentVideoId = "v2",
            videos = new object[]
            {
                new { id = "v1", name = "One", series = "Show", duration = 60, dateCreated = "2024-01-01T00:00:00Z" },
                new { id = "v2", name = "Two", duration = 120 }
            }
        }));
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        string playlistId;
        using (var json = JsonDocument.Parse(await create.Content.ReadAsStringAsync()))
        {
            var root = json.RootElement;
            playlistId = root.GetProperty("id").GetString()!;
            Assert.NotEmpty(playlistId);
            Assert.Equal("Favorites", root.GetProperty("name").GetString());
            Assert.Equal("v2", root.GetProperty("currentVideoId").GetString());
            Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("updatedAt").GetString()));
            Assert.Equal(["id", "name", "updatedAt", "currentVideoId", "videos"], root.EnumerateObject().Select(property => property.Name).ToArray());
            var videos = root.GetProperty("videos").EnumerateArray().ToArray();
            Assert.Equal(2, videos.Length);
            Assert.Equal(["id", "name", "series", "duration", "dateCreated"], videos[0].EnumerateObject().Select(property => property.Name).ToArray());
            Assert.Equal("v1", videos[0].GetProperty("id").GetString());
            Assert.Equal("Show", videos[0].GetProperty("series").GetString());
            Assert.Equal(60, videos[0].GetProperty("duration").GetDouble());
            Assert.Equal("2024-01-01T00:00:00Z", videos[0].GetProperty("dateCreated").GetString());
        }

        var list = await client.GetAsync("/Shorts/Playlists");
        using (var json = JsonDocument.Parse(await list.Content.ReadAsStringAsync()))
        {
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("activePlaylistId").ValueKind);
            var summaries = json.RootElement.GetProperty("playlists").EnumerateArray().ToArray();
            Assert.Single(summaries);
            Assert.Equal(playlistId, summaries[0].GetProperty("id").GetString());
            Assert.Equal("Favorites", summaries[0].GetProperty("name").GetString());
            Assert.Equal(2, summaries[0].GetProperty("count").GetInt32());
            Assert.Equal("v2", summaries[0].GetProperty("currentVideoId").GetString());
        }

        var fetched = await client.GetAsync($"/Shorts/Playlists/{playlistId}");
        Assert.Equal(HttpStatusCode.OK, fetched.StatusCode);
        using (var json = JsonDocument.Parse(await fetched.Content.ReadAsStringAsync()))
        {
            Assert.Equal(playlistId, json.RootElement.GetProperty("id").GetString());
            Assert.Equal(2, json.RootElement.GetProperty("videos").GetArrayLength());
        }

        var update = await client.PostAsync("/Shorts/Playlists", Json(new
        {
            id = playlistId,
            name = "Renamed",
            currentVideoId = "v1",
            videos = new object[] { new { id = "v1", name = "One", duration = 60 } }
        }));
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        using (var json = JsonDocument.Parse(await update.Content.ReadAsStringAsync()))
        {
            Assert.Equal(playlistId, json.RootElement.GetProperty("id").GetString());
            Assert.Equal("Renamed", json.RootElement.GetProperty("name").GetString());
            Assert.Equal(1, json.RootElement.GetProperty("videos").GetArrayLength());
            Assert.Equal("v1", json.RootElement.GetProperty("currentVideoId").GetString());
        }

        var progress = await client.PostAsync($"/Shorts/Playlists/{playlistId}/progress", Json(new { currentVideoId = "v9" }));
        Assert.Equal(HttpStatusCode.OK, progress.StatusCode);
        var afterProgress = await client.GetAsync($"/Shorts/Playlists/{playlistId}");
        using (var json = JsonDocument.Parse(await afterProgress.Content.ReadAsStringAsync()))
            Assert.Equal("v9", json.RootElement.GetProperty("currentVideoId").GetString());

        var active = await client.PostAsync("/Shorts/Playlists/active", Json(new { id = playlistId }));
        Assert.Equal(HttpStatusCode.OK, active.StatusCode);
        var listActive = await client.GetAsync("/Shorts/Playlists");
        using (var json = JsonDocument.Parse(await listActive.Content.ReadAsStringAsync()))
            Assert.Equal(playlistId, json.RootElement.GetProperty("activePlaylistId").GetString());

        var clear = await client.PostAsync("/Shorts/Playlists/active", Json(new { id = "" }));
        Assert.Equal(HttpStatusCode.OK, clear.StatusCode);
        var listCleared = await client.GetAsync("/Shorts/Playlists");
        using (var json = JsonDocument.Parse(await listCleared.Content.ReadAsStringAsync()))
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("activePlaylistId").ValueKind);

        await client.PostAsync("/Shorts/Playlists/active", Json(new { id = playlistId }));
        var deleted = await client.DeleteAsync($"/Shorts/Playlists/{playlistId}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        var afterDelete = await client.GetAsync("/Shorts/Playlists");
        using (var json = JsonDocument.Parse(await afterDelete.Content.ReadAsStringAsync()))
        {
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("activePlaylistId").ValueKind);
            Assert.Empty(json.RootElement.GetProperty("playlists").EnumerateArray());
        }
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/Shorts/Playlists/{playlistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/Shorts/Playlists/{playlistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync($"/Shorts/Playlists/{playlistId}/progress", Json(new { currentVideoId = "v1" }))).StatusCode);
    }

    [Fact]
    public async Task PlaylistsAreIsolatedPerUser()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        await using var server = await WebTests.Server();
        using var firstClient = Client(server, first);
        using var secondClient = Client(server, second);
        var created = await firstClient.PostAsync("/Shorts/Playlists", Json(new { name = "Mine", videos = new object[] { new { id = "v1", name = "One", duration = 10 } } }));
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        string playlistId;
        using (var json = JsonDocument.Parse(await created.Content.ReadAsStringAsync())) playlistId = json.RootElement.GetProperty("id").GetString()!;
        Assert.Equal(HttpStatusCode.NotFound, (await secondClient.GetAsync($"/Shorts/Playlists/{playlistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await secondClient.DeleteAsync($"/Shorts/Playlists/{playlistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await secondClient.PostAsync($"/Shorts/Playlists/{playlistId}/progress", Json(new { currentVideoId = "v1" }))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await secondClient.PostAsync("/Shorts/Playlists/active", Json(new { id = playlistId }))).StatusCode);
        var list = await secondClient.GetAsync("/Shorts/Playlists");
        using (var json = JsonDocument.Parse(await list.Content.ReadAsStringAsync()))
            Assert.Empty(json.RootElement.GetProperty("playlists").EnumerateArray());
    }

    [Fact]
    public async Task PlaylistsValidateNamesIdsAndLimits()
    {
        var user = Guid.NewGuid();
        await using var server = await WebTests.Server();
        using var client = Client(server, user);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/Shorts/Playlists", Json(new { name = "   ", videos = Array.Empty<object>() }))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/Shorts/Playlists", Json(new { name = new string('x', 81), videos = Array.Empty<object>() }))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/Shorts/Playlists", Json(new { name = new string('x', 80), videos = Array.Empty<object>() }))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/Shorts/Playlists/missing-id")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync("/Shorts/Playlists/missing-id")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/Shorts/Playlists/active", Json(new { id = "missing-id" }))).StatusCode);

        for (var i = 0; i < 49; i++)
        {
            Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/Shorts/Playlists", Json(new { name = $"Playlist {i}", videos = Array.Empty<object>() }))).StatusCode);
        }
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/Shorts/Playlists", Json(new { name = "Over limit", videos = Array.Empty<object>() }))).StatusCode);
    }

    [Fact]
    public async Task PlaylistsRejectTooManyVideos()
    {
        var user = Guid.NewGuid();
        await using var server = await WebTests.Server();
        using var client = Client(server, user);
        var videos = Enumerable.Range(0, ShortsPlaylistStore.MaxVideos + 1).Select(index => new { id = "v" + index, name = "Video", duration = 1 }).ToArray();
        var response = await client.PostAsync("/Shorts/Playlists", Json(new { name = "Too many", videos }));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public void PlaylistStoreToleratesMissingAndCorruptFiles()
    {
        var paths = new TestPaths();
        var store = new ShortsPlaylistStore(paths);
        var userId = Guid.NewGuid().ToString("N");
        Assert.Empty(store.Read(userId, data => data.Playlists));
        Directory.CreateDirectory(Path.Combine(paths.DataPath, "shorts-playlists"));
        File.WriteAllText(Path.Combine(paths.DataPath, "shorts-playlists", userId + ".json"), "{ not valid json");
        Assert.Empty(store.Read(userId, data => data.Playlists));
    }
}
