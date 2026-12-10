using System.Text.RegularExpressions;
using Couchbox.Site;
using Xunit;

namespace Couchbox.Site.Tests;

public class SiteTests
{
    static string Root()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d != null && !Directory.Exists(Path.Combine(d.FullName, "content"))) d = d.Parent;
        return d?.FullName ?? throw new InvalidOperationException("repo root not found");
    }

    static string BuildTo(bool noindex)
    {
        var root = Root();
        var outDir = Path.Combine(Path.GetTempPath(), "couchbox-site-test-" + Guid.NewGuid().ToString("N"));
        SiteBuilder.Build(new BuildOptions
        {
            OutDir = outDir,
            ContentDir = Path.Combine(root, "content"),
            WwwRoot = Path.Combine(root, "wwwroot"),
            BaseUrl = "https://couchbox.app",
            NoIndex = noindex,
            Offline = true,
            SnapshotFile = Path.Combine(root, "data", "updates.snapshot.json"),
            ShotsDir = Path.Combine(root, "release-shots"),
        });
        return outDir;
    }

    [Fact]
    public void FrontMatter_IsParsed()
    {
        var p = SiteBuilder.ParsePage("---\ntitle: Hello\ndescription: \"A test\"\npath: /x/\nnav: 3\n---\n# Body\n", "x.md");
        Assert.Equal("Hello", p.Title);
        Assert.Equal("A test", p.Description);
        Assert.Equal("/x/", p.Path);
        Assert.Equal(3, p.Nav);
        Assert.Equal("# Body\n", p.BodyMarkdown);
    }

    [Fact]
    public void FrontMatter_MissingTitle_Throws()
    {
        Assert.Throws<InvalidDataException>(() => SiteBuilder.ParsePage("---\npath: /x/\n---\nhi", "x.md"));
    }

    [Fact]
    public void Build_ProducesAllPages()
    {
        var o = BuildTo(false);
        foreach (var f in new[] { "index.html", "features/index.html", "hardware/index.html", "download/index.html", "changelog/index.html", "404.html", "sitemap.xml", "robots.txt", "_headers", "favicon.svg", "css/site.css" })
            Assert.True(File.Exists(Path.Combine(o, f)), f);
        Assert.Contains("https://couchbox.app/features/", File.ReadAllText(Path.Combine(o, "sitemap.xml")));
    }

    [Fact]
    public void InternalLinks_Resolve()
    {
        var o = BuildTo(false);
        var rx = new Regex("(?:href|src)=\"(/[^\"]*)\"");
        foreach (var file in Directory.GetFiles(o, "*.html", SearchOption.AllDirectories))
        {
            foreach (Match m in rx.Matches(File.ReadAllText(file)))
            {
                var target = m.Groups[1].Value.Split('#')[0].Split('?')[0];
                var rel = target.TrimStart('/');
                if (rel.Length == 0 || rel.EndsWith('/')) rel += "index.html";
                Assert.True(File.Exists(Path.Combine(o, rel)), $"{Path.GetFileName(file)} links to missing {target}");
            }
        }
    }

    [Fact]
    public void NoIndex_AddsMetaAndOmitsSitemap()
    {
        var o = BuildTo(true);
        foreach (var file in Directory.GetFiles(o, "*.html", SearchOption.AllDirectories))
            Assert.Contains("<meta name=\"robots\" content=\"noindex\">", File.ReadAllText(file));
        Assert.False(File.Exists(Path.Combine(o, "sitemap.xml")));
        Assert.Contains("Disallow: /", File.ReadAllText(Path.Combine(o, "robots.txt")));
    }

    [Fact]
    public void Indexed_OutputHasNoNoindexMeta()
    {
        var o = BuildTo(false);
        Assert.DoesNotContain("noindex", File.ReadAllText(Path.Combine(o, "index.html")));
    }

    const string SampleUpdates = """
    {"format":"couchbox-updates/1","serial":42,"generated":"2026-12-10T19:17:20Z","releases":[
      {"version":"0.6.9","tag":"v0.6.9","prerelease":true,"published":"2026-12-01T10:00:00Z"},
      {"version":"0.6.10","tag":"v0.6.10","prerelease":true,"published":"2026-12-02T10:00:00Z","notes":["A <b>bold</b> & tidy note."]},
      {"version":"<script>","tag":"v1","prerelease":false,"published":"2026-12-03T10:00:00Z"},
      {"version":"1.0.0","tag":"v1.0.0","prerelease":false,"published":"2026-12-05T10:00:00Z","notes":["Stable at last."]}
    ]}
    """;

    static ReleaseData Sample()
    {
        var d = new ReleaseData();
        Releases.ParseUpdates(SampleUpdates, d);
        return d;
    }

    [Fact]
    public void Updates_AreSortedByVersionNumber_AndOddVersionsSkipped()
    {
        var d = Sample();
        Assert.Equal(new[] { "1.0.0", "0.6.10", "0.6.9" }, d.Releases.Select(r => r.Version).ToArray());
        Assert.Single(d.Warnings);
        Assert.Equal(42, d.Serial);
    }

    [Fact]
    public void Changelog_EncodesNotes_AndShowsFlags()
    {
        var d = Sample();
        var html = Releases.RenderChangelog(d);
        Assert.Contains("A &lt;b&gt;bold&lt;/b&gt; &amp; tidy note.", html);
        Assert.DoesNotContain("<b>bold</b>", html);
        Assert.Contains("id=\"v0.6.10\"", html);
        Assert.Contains("chip-warn", html);
        Assert.Contains("No release notes were written", html);
        Assert.Contains("Dec 2, 2026", html);
    }

    [Fact]
    public void Download_ShowsLatestStableAndNewest()
    {
        var d = Sample();
        d.Releases.Insert(0, new ReleaseInfo { Version = "1.1.0-rc1", Tag = "v1.1.0-rc1", Prerelease = true, Published = DateTimeOffset.UtcNow });
        var html = Releases.RenderLatest(d);
        Assert.Contains("Latest version: 1.1.0-rc1", html);
        Assert.Contains("Latest stable version: 1.0.0", html);
    }

    [Fact]
    public void Download_LinksOnlyKnownFiles()
    {
        var r = new ReleaseInfo { Version = "2.0.0", Tag = "v2.0.0", AssetsKnown = true };
        var url = Releases.ProductUrl + "/releases/download/v2.0.0/";
        r.Assets.Add(new ReleaseAsset("couchbox-2.0.0-pc.img.xz", url + "couchbox-2.0.0-pc.img.xz", 620_447_304));
        r.Assets.Add(new ReleaseAsset("couchbox-2.0.0-pc-update.ext4.xz", url + "couchbox-2.0.0-pc-update.ext4.xz", 5));
        r.Assets.Add(new ReleaseAsset("SHA256SUMS.txt", url + "SHA256SUMS.txt", 777));
        var d = new ReleaseData();
        d.Releases.Add(r);
        var html = Releases.RenderLatest(d);
        Assert.Contains("couchbox-2.0.0-pc.img.xz", html);
        Assert.Contains("620 MB", html);
        Assert.Contains("1 KB", html);
        Assert.DoesNotContain("update.ext4", html);
        Assert.DoesNotContain("Raspberry Pi 4</th>", html);
    }

    [Fact]
    public void Download_WithoutFileInfo_LinksToReleasePage()
    {
        var d = Sample();
        var html = Releases.RenderLatest(d);
        Assert.Contains("release page on GitHub", html);
        Assert.DoesNotContain(".img.xz", html);
    }

    [Theory]
    [InlineData("screenshot-01-home.png", true)]
    [InlineData("Shot_2.WEBP", true)]
    [InlineData("walkthrough-a.jpeg", true)]
    [InlineData("couchbox-1.0.0-pc.img.xz", false)]
    [InlineData("screenshot-1.svg", false)]
    [InlineData("notes.png", false)]
    public void ShotAssetNames(string name, bool expected) => Assert.Equal(expected, Releases.IsShotAsset(name));

    [Fact]
    public void Captions_AndSafeNames()
    {
        Assert.Equal("Controller map", Releases.CaptionFromFileName("screenshot-02-controller-map.png"));
        Assert.Equal("NES pad", Releases.CaptionFromFileName("01-NES-pad.webp"));
        Assert.Equal("Screenshot", Releases.CaptionFromFileName("screenshot-1.png"));
        Assert.Equal("a-b-c.png", Releases.SafeFileName("A B/../c.PNG".Replace("/../", " ")));
        Assert.DoesNotContain("/", Releases.SafeFileName("../../etc/passwd"));
    }

    [Fact]
    public void ImageSniffing_RejectsNonImages()
    {
        Assert.Equal("png", Releases.SniffImage(new byte[] { 0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 1 }));
        Assert.Null(Releases.SniffImage(System.Text.Encoding.UTF8.GetBytes("<html>not an image at all</html>")));
    }

    [Fact]
    public void Build_Offline_WritesChangelog_WithCommittedScreenshots()
    {
        var o = BuildTo(false);
        var html = File.ReadAllText(Path.Combine(o, "changelog", "index.html"));
        Assert.Contains("Version 0.6.32", html);
        Assert.Contains("/img/releases/0.6.32/", html);
        Assert.True(Directory.GetFiles(Path.Combine(o, "img", "releases", "0.6.32")).Length >= 1);
        var dl = File.ReadAllText(Path.Combine(o, "download", "index.html"));
        Assert.Contains("Latest version: 0.6.32", dl);
        Assert.DoesNotContain("<!--releases:", dl + html);
    }

    [Fact]
    public void Build_WithNoUpdateList_StillBuilds()
    {
        var root = Root();
        var outDir = Path.Combine(Path.GetTempPath(), "couchbox-site-test-" + Guid.NewGuid().ToString("N"));
        SiteBuilder.Build(new BuildOptions
        {
            OutDir = outDir,
            ContentDir = Path.Combine(root, "content"),
            WwwRoot = Path.Combine(root, "wwwroot"),
            Offline = true,
            SnapshotFile = Path.Combine(outDir, "does-not-exist.json"),
            ShotsDir = Path.Combine(outDir, "none"),
        });
        Assert.Contains("not available right now", File.ReadAllText(Path.Combine(outDir, "changelog", "index.html")));
    }

    [Fact]
    public void Build_WithUpdatesFile_NoNetwork()
    {
        var root = Root();
        var tmp = Path.Combine(Path.GetTempPath(), "couchbox-site-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tmp);
        var f = Path.Combine(tmp, "u.json");
        File.WriteAllText(f, SampleUpdates);
        SiteBuilder.Build(new BuildOptions
        {
            OutDir = Path.Combine(tmp, "out"),
            ContentDir = Path.Combine(root, "content"),
            WwwRoot = Path.Combine(root, "wwwroot"),
            UpdatesFile = f,
            ShotsDir = Path.Combine(tmp, "none"),
        });
        var html = File.ReadAllText(Path.Combine(tmp, "out", "changelog", "index.html"));
        Assert.Contains("Stable at last.", html);
    }

    [Fact]
    public void Build_DownloadsReleaseScreenshots_AndSkipsBadOnes()
    {
        var root = Root();
        var tmp = Path.Combine(Path.GetTempPath(), "couchbox-site-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tmp);
        var f = Path.Combine(tmp, "u.json");
        File.WriteAllText(f, "{\"serial\":1,\"releases\":[{\"version\":\"1.0.0\",\"tag\":\"v1.0.0\",\"published\":\"2026-12-05T10:00:00Z\"}]}");
        var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 1, 2, 3 };
        var port = System.Net.Sockets.TcpListener.Create(0);
        port.Start();
        var number = ((System.Net.IPEndPoint)port.LocalEndpoint).Port;
        port.Stop();
        var prefix = $"http://127.0.0.1:{number}/";
        using var listener = new System.Net.HttpListener();
        listener.Prefixes.Add(prefix);
        listener.Start();
        var serve = Task.Run(() =>
        {
            while (listener.IsListening)
            {
                System.Net.HttpListenerContext ctx;
                try { ctx = listener.GetContext(); } catch { return; }
                byte[] body;
                var path = ctx.Request.Url!.AbsolutePath;
                if (path.StartsWith("/api"))
                {
                    var json = $$"""
                    [{"tag_name":"v1.0.0","draft":false,"assets":[
                      {"name":"screenshot-01-home.png","size":15,"browser_download_url":"{{prefix}}dl/screenshot-01-home.png"},
                      {"name":"screenshot-02-fake.png","size":15,"browser_download_url":"{{prefix}}dl/fake.png"},
                      {"name":"screenshot-03-elsewhere.png","size":15,"browser_download_url":"https://example.com/x.png"},
                      {"name":"couchbox-1.0.0-pc.img.xz","size":620447304,"browser_download_url":"{{prefix}}dl/couchbox-1.0.0-pc.img.xz"}]}]
                    """;
                    body = System.Text.Encoding.UTF8.GetBytes(json);
                }
                else if (path == "/updates.json") body = System.Text.Encoding.UTF8.GetBytes(File.ReadAllText(f));
                else if (path.EndsWith("fake.png")) body = System.Text.Encoding.UTF8.GetBytes("<html>nope</html>");
                else body = png;
                ctx.Response.OutputStream.Write(body);
                ctx.Response.Close();
            }
        });
        var o = new BuildOptions
        {
            OutDir = Path.Combine(tmp, "out"),
            ContentDir = Path.Combine(root, "content"),
            WwwRoot = Path.Combine(root, "wwwroot"),
            UpdatesUrl = prefix + "updates.json",
            ApiUrl = prefix + "api",
            DownloadPrefix = prefix + "dl/",
            ShotsDir = Path.Combine(tmp, "none"),
            SnapshotFile = Path.Combine(tmp, "none.json"),
        };
        SiteBuilder.Build(o);
        listener.Stop();
        var html = File.ReadAllText(Path.Combine(tmp, "out", "changelog", "index.html"));
        Assert.Contains("/img/releases/1.0.0/screenshot-01-home.png", html);
        Assert.True(File.Exists(Path.Combine(tmp, "out", "img", "releases", "1.0.0", "screenshot-01-home.png")));
        Assert.DoesNotContain("fake", html);
        Assert.DoesNotContain("elsewhere", html);
        Assert.Contains("couchbox-1.0.0-pc.img.xz", html);
    }
}
