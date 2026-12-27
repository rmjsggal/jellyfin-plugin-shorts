using Jellyfin.Data.Events;
using Jellyfin.Database.Implementations.Entities;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Configuration;
using MediaBrowser.Model.Dto;
using MediaBrowser.Model.Serialization;
using MediaBrowser.Model.Users;

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class TestPaths : IApplicationPaths
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "jellyfin-shorts-tests", Guid.NewGuid().ToString("N"));
    public string ProgramDataPath => _root;
    public string WebPath => Path.Combine(_root, "web");
    public string ProgramSystemPath => _root;
    public string DataPath => _root;
    public string ImageCachePath => Path.Combine(_root, "images");
    public string PluginsPath => Path.Combine(_root, "plugins");
    public string PluginConfigurationsPath => Path.Combine(_root, "plugins", "configurations");
    public string LogDirectoryPath => Path.Combine(_root, "logs");
    public string ConfigurationDirectoryPath => Path.Combine(_root, "config");
    public string SystemConfigurationFilePath => Path.Combine(_root, "config", "system.xml");
    public string CachePath => Path.Combine(_root, "cache");
    public string TempDirectory => Path.Combine(_root, "temp");
    public string VirtualDataPath => Path.Combine(_root, "data");
    public string TrickplayPath => Path.Combine(_root, "trickplay");
    public string BackupPath => Path.Combine(_root, "backups");
    public void MakeSanityCheckOrThrow() { }
    public void CreateAndCheckMarker(string path, string markerName, bool recursive) { }
}

public sealed class TestSerializer : IXmlSerializer
{
    public object DeserializeFromStream(Type type, Stream stream) => Activator.CreateInstance(type)!;
    public void SerializeToStream(object obj, Stream stream) { }
    public void SerializeToFile(object obj, string file) { }
    public object DeserializeFromFile(Type type, string file) => Activator.CreateInstance(type)!;
    public object DeserializeFromBytes(Type type, byte[] buffer) => Activator.CreateInstance(type)!;
}

public sealed class FakeUserManager : IUserManager
{
    private readonly Dictionary<Guid, User> _users = new();
    private readonly HashSet<Guid> _admins = new();

    public FakeUserManager(params (Guid Id, string Name, bool IsAdministrator)[] users)
    {
        foreach (var (id, name, isAdministrator) in users)
        {
            _users[id] = new User(name, "Default", "Default") { Id = id };
            if (isAdministrator) _admins.Add(id);
        }
    }

#pragma warning disable CS0067
    public event EventHandler<GenericEventArgs<User>>? OnUserUpdated;
#pragma warning restore CS0067
    public IEnumerable<User> GetUsers() => _users.Values;
    public IEnumerable<Guid> GetUsersIds() => _users.Keys;
    public Task InitializeAsync() => Task.CompletedTask;
    public User? GetUserById(Guid id) => _users.GetValueOrDefault(id);
    public User? GetFirstUser() => _users.Values.FirstOrDefault();
    public User? GetUserByName(string name) => _users.Values.FirstOrDefault(user => user.Username == name);
    public Task RenameUser(Guid userId, string oldName, string newName) => Task.CompletedTask;
    public Task UpdateUserAsync(User user) => Task.CompletedTask;
    public Task<User> CreateUserAsync(string name) => throw new NotImplementedException();
    public Task DeleteUserAsync(Guid userId) => Task.CompletedTask;
    public Task ResetPassword(Guid userId) => Task.CompletedTask;
    public Task ChangePassword(Guid userId, string newPassword) => Task.CompletedTask;
    public UserDto GetUserDto(User user, string? remoteEndPoint = null) => new()
    {
        Id = user.Id,
        Name = user.Username,
        Policy = new UserPolicy { IsAdministrator = _admins.Contains(user.Id) }
    };
    public Task<User?> AuthenticateUser(string username, string password, string remoteEndPoint, bool isUserSession) => throw new NotImplementedException();
    public Task<ForgotPasswordResult> StartForgotPasswordProcess(string enteredUsername, bool isInNetwork) => throw new NotImplementedException();
    public Task<PinRedeemResult> RedeemPasswordResetPin(string pin) => throw new NotImplementedException();
    public NameIdPair[] GetAuthenticationProviders() => [];
    public NameIdPair[] GetPasswordResetProviders() => [];
    public Task UpdateConfigurationAsync(Guid userId, UserConfiguration config) => Task.CompletedTask;
    public Task UpdatePolicyAsync(Guid userId, UserPolicy policy) => Task.CompletedTask;
    public Task ClearProfileImageAsync(User user) => Task.CompletedTask;
}
