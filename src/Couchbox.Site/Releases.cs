using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Couchbox.Site;

/// <summary>A downloadable file attached to a release (disk image, checksum list or screenshot).</summary>
public sealed record ReleaseAsset(string Name, string Url, long Size);

/// <summary>A screenshot that ends up on the site, already copied or downloaded into the output folder.</summary>
public sealed record Screenshot(string Path, string Caption);

public sealed class ReleaseInfo
{
    public string Version { get; init; } = "";
    public string Tag { get; init; } = "";
    public bool Prerelease { get; init; }
    public DateTimeOffset? Published { get; init; }
    public List<string> Notes { get; init; } = new();
    public List<ReleaseAsset> Assets { get; init; } = new();
    public bool AssetsKnown { get; set; }
    public List<Screenshot> Screenshots { get; } = new();

    public string PageUrl => Releases.ProductUrl + "/releases/tag/" + Uri.EscapeDataString(Tag);

    public ReleaseAsset? Image(string target) =>
        Assets.FirstOrDefault(a => a.Name.Equals($"couchbox-{Version}-{target}.img.xz", StringComparison.OrdinalIgnoreCase));

    public ReleaseAsset? Sums => Assets.FirstOrDefault(a => a.Name.Equals("SHA256SUMS.txt", StringComparison.OrdinalIgnoreCase));
}

public sealed class ReleaseData
{
    public long Serial { get; set; }
    public string Generated { get; set; } = "";
    public List<ReleaseInfo> Releases { get; } = new();
    public List<string> Warnings { get; } = new();
}

public static class Releases
{
    public const string ProductUrl = "https://github.com/007darkmatter5/Couchbox";
    public const string DefaultUpdatesUrl = ProductUrl + "/releases/download/update-list/updates.json";
    public const string DefaultApiUrl = "https://api.github.com/repos/007darkmatter5/Couchbox/releases";
    public const string DefaultDownloadPrefix = ProductUrl + "/releases/download/";
    const long MaxShotBytes = 4_000_000;
    const int MaxShotsPerRelease = 6;

    static readonly Regex VersionRx = new(@"^\d+(\.\d+){1,3}([-+][0-9A-Za-z.\-]+)?$", RegexOptions.Compiled);
    static readonly Regex ShotNameRx = new(@"^(screenshot|shot|walkthrough)[-_ ].+\.(png|jpe?g|webp)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    // ---------- loading ----------

    static HttpClient NewClient()
    {
        var c = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        c.DefaultRequestHeaders.UserAgent.ParseAdd("couchbox-site-builder/1.0");
        return c;
    }

    static async Task<byte[]> GetBytes(HttpClient c, string url, bool githubApi, string? accept, long max)
    {
        Exception? last = null;
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, url);
                if (accept != null) req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue(accept));
                var token = Environment.GetEnvironmentVariable("GITHUB_TOKEN");
                // The token only ever goes to the GitHub API (it just raises the rate limit), never to a download link.
                if (githubApi && !string.IsNullOrEmpty(token) && url.StartsWith("https://api.github.com/", StringComparison.Ordinal))
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                using var resp = await c.SendAsync(req, HttpCompletionOption.ResponseHeadersRead);
                resp.EnsureSuccessStatusCode();
                if (resp.Content.Headers.ContentLength is long len && len > max) throw new InvalidDataException($"{url} is too large ({len} bytes)");
                await using var s = await resp.Content.ReadAsStreamAsync();
                using var ms = new MemoryStream();
                var buf = new byte[81920];
                int n;
                while ((n = await s.ReadAsync(buf)) > 0)
                {
                    ms.Write(buf, 0, n);
                    if (ms.Length > max) throw new InvalidDataException($"{url} is too large");
                }
                return ms.ToArray();
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException)
            {
                last = ex;
                if (attempt < 3) await Task.Delay(TimeSpan.FromSeconds(attempt * 2));
            }
        }
        throw new IOException("Could not fetch " + url + ": " + last?.Message);
    }

    /// <summary>Reads the Update list (updates.json), and the release assets from the GitHub API, unless offline.</summary>
    public static ReleaseData Load(BuildOptions o)
    {
        var data = new ReleaseData();
        string? json = null;
        if (o.UpdatesFile != null)
        {
            json = File.ReadAllText(o.UpdatesFile);
        }
        else if (!o.Offline)
        {
            try
            {
                using var c = NewClient();
                json = Encoding.UTF8.GetString(GetBytes(c, o.UpdatesUrl, false, "application/json", 20_000_000).GetAwaiter().GetResult());
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException)
            {
                data.Warnings.Add("Could not fetch the Update list (" + ex.Message + "). Using the saved copy.");
            }
        }
        if (json == null)
        {
            if (!File.Exists(o.SnapshotFile))
            {
                data.Warnings.Add("No Update list and no saved copy at " + o.SnapshotFile + ". The changelog will be empty.");
                return data;
            }
            json = File.ReadAllText(o.SnapshotFile);
            if (o.Offline) data.Warnings.Clear();
        }
        try { ParseUpdates(json, data); }
        catch (JsonException ex) { data.Warnings.Add("The Update list is not valid JSON: " + ex.Message); data.Releases.Clear(); }

        if (!o.Offline && o.UpdatesFile == null && data.Releases.Count > 0)
            LoadAssets(o, data);
        return data;
    }

    public static void ParseUpdates(string json, ReleaseData data)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object) return;
        if (root.TryGetProperty("serial", out var ser) && ser.TryGetInt64(out var sn)) data.Serial = sn;
        if (root.TryGetProperty("generated", out var gen) && gen.ValueKind == JsonValueKind.String) data.Generated = gen.GetString() ?? "";
        if (!root.TryGetProperty("releases", out var arr) || arr.ValueKind != JsonValueKind.Array) return;
        foreach (var r in arr.EnumerateArray())
        {
            if (r.ValueKind != JsonValueKind.Object) continue;
            var version = Str(r, "version");
            var tag = Str(r, "tag");
            if (!VersionRx.IsMatch(version)) { data.Warnings.Add("Skipped a release with an odd version: " + version); continue; }
            if (tag.Length == 0) tag = "v" + version;
            if (!Regex.IsMatch(tag, @"^[0-9A-Za-z._\-]+$")) { data.Warnings.Add("Skipped a release with an odd tag: " + tag); continue; }
            DateTimeOffset? pub = DateTimeOffset.TryParse(Str(r, "published"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d) ? d : null;
            var info = new ReleaseInfo
            {
                Version = version,
                Tag = tag,
                Prerelease = r.TryGetProperty("prerelease", out var pr) && pr.ValueKind == JsonValueKind.True,
                Published = pub,
            };
            if (r.TryGetProperty("notes", out var notes) && notes.ValueKind == JsonValueKind.Array)
                foreach (var n in notes.EnumerateArray())
                    if (n.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(n.GetString())) info.Notes.Add(n.GetString()!.Trim());
            data.Releases.Add(info);
        }
        // newest first, by version number
        var sorted = data.Releases.OrderByDescending(x => VersionKey(x.Version), Comparer<long[]>.Create(CompareKeys)).ToList();
        data.Releases.Clear();
        data.Releases.AddRange(sorted);
    }

    static string Str(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";

    static long[] VersionKey(string v)
    {
        var core = Regex.Match(v, @"^\d+(\.\d+)*").Value.Split('.');
        return core.Select(p => long.TryParse(p, out var n) ? n : 0).ToArray();
    }

    static int CompareKeys(long[] a, long[] b)
    {
        for (var i = 0; i < Math.Max(a.Length, b.Length); i++)
        {
            var x = i < a.Length ? a[i] : 0;
            var y = i < b.Length ? b[i] : 0;
            if (x != y) return x.CompareTo(y);
        }
        return 0;
    }

    static void LoadAssets(BuildOptions o, ReleaseData data)
    {
        try
        {
            using var c = NewClient();
            var byTag = new Dictionary<string, List<ReleaseAsset>>(StringComparer.Ordinal);
            for (var page = 1; page <= 10; page++)
            {
                var bytes = GetBytes(c, $"{o.ApiUrl}?per_page=100&page={page}", true, "application/vnd.github+json", 20_000_000).GetAwaiter().GetResult();
                using var doc = JsonDocument.Parse(bytes);
                if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0) break;
                foreach (var rel in doc.RootElement.EnumerateArray())
                {
                    if (rel.TryGetProperty("draft", out var dr) && dr.ValueKind == JsonValueKind.True) continue;
                    var tag = Str(rel, "tag_name");
                    if (tag.Length == 0 || !rel.TryGetProperty("assets", out var assets) || assets.ValueKind != JsonValueKind.Array) continue;
                    var list = new List<ReleaseAsset>();
                    foreach (var a in assets.EnumerateArray())
                    {
                        var name = Str(a, "name");
                        var url = Str(a, "browser_download_url");
                        if (name.Length == 0 || !url.StartsWith(o.DownloadPrefix, StringComparison.Ordinal)) continue;
                        var size = a.TryGetProperty("size", out var sz) && sz.TryGetInt64(out var s) ? s : 0;
                        list.Add(new ReleaseAsset(name, url, size));
                    }
                    byTag[tag] = list;
                }
            }
            foreach (var r in data.Releases)
                if (byTag.TryGetValue(r.Tag, out var list)) { r.Assets.AddRange(list); r.AssetsKnown = true; }
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException)
        {
            data.Warnings.Add("Could not read the release files from GitHub (" + ex.Message + "). Download links and screenshots are left out.");
        }
    }

    // ---------- screenshots ----------

    public static bool IsShotAsset(string name) => ShotNameRx.IsMatch(name);

    public static string SafeFileName(string name)
    {
        var s = Regex.Replace(name.ToLowerInvariant(), @"[^a-z0-9._-]+", "-").Trim('-', '.');
        return s.Length == 0 ? "image" : s;
    }

    public static string CaptionFromFileName(string name)
    {
        var s = Path.GetFileNameWithoutExtension(name);
        s = Regex.Replace(s, @"^(screenshot|shot|walkthrough)[-_ ]*", "", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"^\d+[-_ ]*", "");
        s = Regex.Replace(s, @"[-_]+", " ").Trim();
        if (s.Length == 0) return "Screenshot";
        return char.ToUpperInvariant(s[0]) + s[1..];
    }

    /// <summary>Image type from the first bytes, or null when it is not a PNG, JPEG or WebP.</summary>
    public static string? SniffImage(byte[] b)
    {
        if (b.Length > 12 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "png";
        if (b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "jpg";
        if (b.Length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "webp";
        return null;
    }

    /// <summary>
    /// Fills <see cref="ReleaseInfo.Screenshots"/> for every release. Screenshots attached to the GitHub release
    /// (files named screenshot-*, shot-* or walkthrough-*) are downloaded; if a release has none, pictures committed
    /// in the site's release-shots/&lt;version&gt;/ folder are used. A release with neither simply shows no pictures.
    /// </summary>
    public static void CollectScreenshots(BuildOptions o, ReleaseData data)
    {
        HttpClient? client = null;
        try
        {
            foreach (var r in data.Releases)
            {
                var outDir = Path.Combine(o.OutDir, "img", "releases", SafeFileName(r.Version));
                var fromRelease = r.Assets.Where(a => IsShotAsset(a.Name)).OrderBy(a => a.Name, StringComparer.OrdinalIgnoreCase).Take(MaxShotsPerRelease).ToList();
                foreach (var a in fromRelease)
                {
                    try
                    {
                        client ??= NewClient();
                        var bytes = GetBytes(client, a.Url, false, null, MaxShotBytes).GetAwaiter().GetResult();
                        var ext = SniffImage(bytes);
                        if (ext == null) { data.Warnings.Add($"Skipped {a.Name} on {r.Tag}: not a PNG, JPEG or WebP image."); continue; }
                        Directory.CreateDirectory(outDir);
                        var file = Path.GetFileNameWithoutExtension(SafeFileName(a.Name)) + "." + ext;
                        File.WriteAllBytes(Path.Combine(outDir, file), bytes);
                        r.Screenshots.Add(new Screenshot($"/img/releases/{SafeFileName(r.Version)}/{file}", CaptionFromFileName(a.Name)));
                    }
                    catch (Exception ex) when (ex is IOException or InvalidDataException)
                    {
                        data.Warnings.Add($"Skipped screenshot {a.Name} on {r.Tag}: {ex.Message}");
                    }
                }
                if (r.Screenshots.Count > 0) continue;
                var local = Path.Combine(o.ShotsDir, r.Version);
                if (!Directory.Exists(local)) continue;
                foreach (var f in Directory.GetFiles(local).OrderBy(f => f, StringComparer.OrdinalIgnoreCase).Take(MaxShotsPerRelease))
                {
                    var bytes = File.ReadAllBytes(f);
                    var ext = SniffImage(bytes);
                    if (ext == null || bytes.Length > MaxShotBytes) { data.Warnings.Add("Skipped local screenshot " + f); continue; }
                    Directory.CreateDirectory(outDir);
                    var file = Path.GetFileNameWithoutExtension(SafeFileName(Path.GetFileName(f))) + "." + ext;
                    File.WriteAllBytes(Path.Combine(outDir, file), bytes);
                    r.Screenshots.Add(new Screenshot($"/img/releases/{SafeFileName(r.Version)}/{file}", CaptionFromFileName(Path.GetFileName(f))));
                }
            }
        }
        finally { client?.Dispose(); }
    }

    // ---------- HTML ----------

    static string E(string s) => WebUtility.HtmlEncode(s);

    public static string FormatDate(DateTimeOffset? d) => d?.UtcDateTime.ToString("MMM d, yyyy", CultureInfo.InvariantCulture) ?? "date unknown";

    public static string FormatSize(long bytes)
    {
        if (bytes <= 0) return "";
        if (bytes < 1_000_000) return Math.Max(1, (long)Math.Ceiling(bytes / 1e3)).ToString(CultureInfo.InvariantCulture) + " KB";
        return bytes >= 1_000_000_000
            ? (bytes / 1e9).ToString("0.00", CultureInfo.InvariantCulture) + " GB"
            : Math.Round(bytes / 1e6).ToString("0", CultureInfo.InvariantCulture) + " MB";
    }

    static string Meta(ReleaseInfo r, bool latest)
    {
        var sb = new StringBuilder("<p class=\"release-meta\">");
        if (latest) sb.Append("<span class=\"chip chip-good\">Latest</span> ");
        if (r.Prerelease) sb.Append("<span class=\"chip chip-warn\">Pre-release</span> ");
        var date = r.Published?.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        sb.Append(date != null ? $"<time datetime=\"{date}\">{E(FormatDate(r.Published))}</time>" : "<span>Date unknown</span>");
        sb.Append(" · <a href=\"").Append(E(r.PageUrl)).Append("\">Release page on GitHub</a></p>\n");
        return sb.ToString();
    }

    static readonly (string Key, string Label)[] Targets = { ("pc", "PC"), ("pi4", "Raspberry Pi 4"), ("pi5", "Raspberry Pi 5") };

    static string DownloadRows(ReleaseInfo r)
    {
        var sb = new StringBuilder();
        if (!r.AssetsKnown)
        {
            sb.Append("<p>Download the files from the <a href=\"").Append(E(r.PageUrl)).Append("\">release page on GitHub</a>.</p>\n");
            return sb.ToString();
        }
        var any = false;
        sb.Append("<div class=\"table-wrap\"><table class=\"files\">\n<thead><tr><th scope=\"col\">For</th><th scope=\"col\">File</th><th scope=\"col\">Size</th></tr></thead>\n<tbody>\n");
        foreach (var (key, label) in Targets)
        {
            var a = r.Image(key);
            if (a == null) continue;
            any = true;
            sb.Append("<tr><th scope=\"row\">").Append(label).Append("</th><td><a href=\"").Append(E(a.Url)).Append("\">").Append(E(a.Name)).Append("</a></td><td>").Append(E(FormatSize(a.Size))).Append("</td></tr>\n");
        }
        if (r.Sums != null)
        {
            any = true;
            sb.Append("<tr><th scope=\"row\">Checking</th><td><a href=\"").Append(E(r.Sums.Url)).Append("\">SHA256SUMS.txt</a></td><td>").Append(E(FormatSize(r.Sums.Size))).Append("</td></tr>\n");
        }
        sb.Append("</tbody>\n</table></div>\n");
        if (!any)
            return "<p>This version has no disk images. See the <a href=\"" + E(r.PageUrl) + "\">release page on GitHub</a>.</p>\n";
        return sb.ToString();
    }

    static string NotesList(ReleaseInfo r, string cls)
    {
        if (r.Notes.Count == 0) return "<p class=\"release-empty\">No release notes were written for this version.</p>\n";
        var sb = new StringBuilder("<ul class=\"" + cls + "\">\n");
        foreach (var n in r.Notes) sb.Append("<li>").Append(E(n)).Append("</li>\n");
        sb.Append("</ul>\n");
        return sb.ToString();
    }

    static string Shots(ReleaseInfo r, bool eager)
    {
        if (r.Screenshots.Count == 0) return "";
        var sb = new StringBuilder("<div class=\"shots release-shots\">\n");
        foreach (var s in r.Screenshots)
            sb.Append("<figure class=\"shot\"><img src=\"").Append(E(s.Path)).Append("\" alt=\"").Append(E(s.Caption + " (Couchbox " + r.Version + ")")).Append(eager ? "\"" : "\" loading=\"lazy\" decoding=\"async\"").Append("><figcaption>").Append(E(s.Caption)).Append("</figcaption></figure>\n");
        sb.Append("</div>\n");
        return sb.ToString();
    }

    static string Source(ReleaseData d)
    {
        if (d.Serial == 0 && d.Generated.Length == 0) return "";
        var sb = new StringBuilder("<p class=\"note\">This list is built from Couchbox's public Update list");
        if (d.Generated.Length > 0 && DateTimeOffset.TryParse(d.Generated, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var g))
            sb.Append(", as of ").Append(E(g.UtcDateTime.ToString("MMM d, yyyy HH:mm", CultureInfo.InvariantCulture))).Append(" UTC");
        sb.Append(". Dates are in UTC.</p>\n");
        return sb.ToString();
    }

    /// <summary>The whole list of versions, newest first.</summary>
    public static string RenderChangelog(ReleaseData d)
    {
        if (d.Releases.Count == 0)
            return "<p class=\"note\">The list of versions is not available right now. See the <a href=\"" + ProductUrl + "/releases\">releases on GitHub</a>.</p>\n";
        var sb = new StringBuilder(Source(d));
        for (var i = 0; i < d.Releases.Count; i++)
        {
            var r = d.Releases[i];
            sb.Append("<article class=\"release\" id=\"").Append(E(r.Tag)).Append("\">\n<h2><a class=\"anchor\" href=\"#").Append(E(r.Tag)).Append("\">Version ").Append(E(r.Version)).Append("</a></h2>\n");
            sb.Append(Meta(r, i == 0));
            sb.Append(NotesList(r, "notes"));
            sb.Append(Shots(r, i == 0));
            sb.Append("<details class=\"downloads\"").Append(i == 0 ? " open" : "").Append("><summary>Downloads for ").Append(E(r.Version)).Append("</summary>\n").Append(DownloadRows(r)).Append("</details>\n</article>\n");
        }
        return sb.ToString();
    }

    /// <summary>The "latest version" block for the Download page.</summary>
    public static string RenderLatest(ReleaseData d)
    {
        if (d.Releases.Count == 0)
            return "<p class=\"buttons\"><a class=\"button\" href=\"" + ProductUrl + "/releases\">Open the releases on GitHub</a></p>\n";
        var newest = d.Releases[0];
        var stable = d.Releases.FirstOrDefault(r => !r.Prerelease);
        var sb = new StringBuilder();
        sb.Append(Card(newest, "Latest version", true));
        if (newest.Prerelease && stable != null && stable != newest)
            sb.Append(Card(stable, "Latest stable version", false));
        sb.Append("<p class=\"buttons\"><a class=\"button button-quiet\" href=\"/changelog/\">See every version</a> <a class=\"button button-quiet\" href=\"").Append(ProductUrl).Append("/releases\">All releases on GitHub</a></p>\n");
        return sb.ToString();
    }

    static string Card(ReleaseInfo r, string heading, bool latest)
    {
        var sb = new StringBuilder("<section class=\"release latest\">\n<h2>").Append(E(heading)).Append(": ").Append(E(r.Version)).Append("</h2>\n");
        sb.Append(Meta(r, false));
        if (r.Prerelease) sb.Append("<p>This is a pre-release. All Couchbox versions so far are early software.</p>\n");
        sb.Append("<h3>What's new</h3>\n").Append(NotesList(r, "notes")).Append("<h3>Files</h3>\n").Append(DownloadRows(r)).Append("</section>\n");
        return sb.ToString();
    }
}
