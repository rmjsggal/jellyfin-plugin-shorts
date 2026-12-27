using System.Collections.Concurrent;
using System.Text.Json;
using MediaBrowser.Common.Configuration;

namespace Jellyfin.Plugin.Shorts;

public sealed class ShortsPlaylistVideo
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Series { get; set; }
    public double Duration { get; set; }
    public string? DateCreated { get; set; }
}

public sealed class ShortsPlaylist
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string UpdatedAt { get; set; } = string.Empty;
    public string? CurrentVideoId { get; set; }
    public List<ShortsPlaylistVideo> Videos { get; set; } = new();
}

public sealed class ShortsPlaylistStoreData
{
    public string? ActivePlaylistId { get; set; }
    public List<ShortsPlaylist> Playlists { get; set; } = new();
}

public sealed class ShortsPlaylistStore
{
    public const int MaxPlaylists = 50;
    public const int MaxNameLength = 80;
    public const int MaxVideos = 200_000;
    private static readonly ConcurrentDictionary<string, object> Locks = new(StringComparer.Ordinal);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = false };
    private readonly string _directory;

    public ShortsPlaylistStore(IApplicationPaths paths)
    {
        _directory = Path.Combine(paths.DataPath, "shorts-playlists");
    }

    public T Read<T>(string userId, Func<ShortsPlaylistStoreData, T> action)
    {
        var path = PathFor(userId);
        lock (LockFor(path)) return action(ReadUnlocked(path));
    }

    public T Update<T>(string userId, Func<ShortsPlaylistStoreData, T> action)
    {
        var path = PathFor(userId);
        lock (LockFor(path))
        {
            var data = ReadUnlocked(path);
            var result = action(data);
            WriteUnlocked(path, data);
            return result;
        }
    }

    private string PathFor(string userId) => Path.Combine(_directory, userId + ".json");

    private static object LockFor(string path) => Locks.GetOrAdd(path, _ => new object());

    private static ShortsPlaylistStoreData ReadUnlocked(string path)
    {
        try
        {
            if (!File.Exists(path)) return new ShortsPlaylistStoreData();
            var text = File.ReadAllText(path);
            if (string.IsNullOrWhiteSpace(text)) return new ShortsPlaylistStoreData();
            var data = JsonSerializer.Deserialize<ShortsPlaylistStoreData>(text, JsonOptions) ?? new ShortsPlaylistStoreData();
            data.Playlists ??= new List<ShortsPlaylist>();
            data.Playlists.RemoveAll(playlist => playlist is null);
            foreach (var playlist in data.Playlists)
            {
                playlist.Videos ??= new List<ShortsPlaylistVideo>();
                playlist.Videos.RemoveAll(video => video is null);
            }
            if (data.ActivePlaylistId is not null && data.Playlists.All(playlist => playlist.Id != data.ActivePlaylistId))
            {
                data.ActivePlaylistId = null;
            }
            return data;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or NotSupportedException)
        {
            return new ShortsPlaylistStoreData();
        }
    }

    private void WriteUnlocked(string path, ShortsPlaylistStoreData data)
    {
        Directory.CreateDirectory(_directory);
        var temp = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllText(temp, JsonSerializer.Serialize(data, JsonOptions));
            File.Move(temp, path, true);
        }
        finally
        {
            if (File.Exists(temp))
            {
                try { File.Delete(temp); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
        }
    }
}
