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

    // ---------- W3: How will it run? ----------

    static string Read(string outDir, string rel) => File.ReadAllText(Path.Combine(outDir, rel.Replace('/', Path.DirectorySeparatorChar)));

    [Fact]
    public void FrontMatter_ScriptKeyIsParsed()
    {
        var p = SiteBuilder.ParsePage("---\ntitle: T\npath: /t/\nscript: /js/a.js, /js/b.js\n---\nbody", "t.md");
        Assert.Equal("/js/a.js, /js/b.js", p.Scripts);
        Assert.Equal("", SiteBuilder.ParsePage("---\ntitle: T\npath: /t/\n---\nbody", "t.md").Scripts);
    }

    [Fact]
    public void HowWillItRun_IsBuilt_InNavAfterHardware_AndInSitemap()
    {
        var o = BuildTo(false);
        var html = Read(o, "how-will-it-run/index.html");
        Assert.Contains("<h1>How will it run?</h1>", html);
        Assert.Contains("id=\"dropzone\"", html);
        Assert.Contains("accept=\".txt,text/plain\"", html);
        Assert.Contains("aria-live=\"polite\"", html);
        Assert.Contains("<noscript>", html);
        Assert.Contains("Your file stays in your browser and is never sent.", html);
        Assert.DoesNotContain("level1-result", html);
        Assert.Contains("Microsoft&#39;s help page", html.Replace("Microsoft's help page", "Microsoft&#39;s help page"));
        Assert.Contains("https://couchbox.app/how-will-it-run/", Read(o, "sitemap.xml"));
        var home = Read(o, "index.html");
        var nav = home[home.IndexOf("<nav aria-label=\"Main\">", StringComparison.Ordinal)..];
        nav = nav[..nav.IndexOf("</nav>", StringComparison.Ordinal)];
        var order = new[] { "/features/", "/hardware/", "/how-will-it-run/", "/download/", "/changelog/" }
            .Select(p => nav.IndexOf("href=\"" + p + "\"", StringComparison.Ordinal)).ToArray();
        Assert.All(order, i => Assert.True(i >= 0));
        Assert.Equal(order.OrderBy(i => i).ToArray(), order);
    }

    [Fact]
    public void ScriptTags_OnlyOnPagesThatAskForThem_InOrder()
    {
        var o = BuildTo(false);
        var html = Read(o, "how-will-it-run/index.html");
        var a = html.IndexOf("<script src=\"/js/hwcheck.js\" defer></script>", StringComparison.Ordinal);
        var b = html.IndexOf("<script src=\"/js/how-will-it-run.js\" defer></script>", StringComparison.Ordinal);
        Assert.True(a > 0 && b > a, "hwcheck.js must come first");
        Assert.True(a > html.IndexOf("</footer>", StringComparison.Ordinal), "scripts go at the end of the body");
        foreach (var f in Directory.GetFiles(o, "*.html", SearchOption.AllDirectories).Where(f => !f.Contains("how-will-it-run")))
            Assert.DoesNotContain("<script", File.ReadAllText(f));
        // no inline scripts and no inline styles anywhere
        foreach (var f in Directory.GetFiles(o, "*.html", SearchOption.AllDirectories))
        {
            var t = File.ReadAllText(f);
            Assert.DoesNotMatch(new Regex("<script(?![^>]*\\ssrc=)"), t);
            Assert.DoesNotContain(" style=\"", t);
            Assert.DoesNotMatch(new Regex("\\son[a-z]+=\""), t);
        }
    }

    [Fact]
    public void Headers_AllowOnlyOwnScripts_AndCacheJsAndData()
    {
        var h = Read(BuildTo(false), "_headers");
        Assert.Contains("script-src 'self'", h);
        Assert.Contains("connect-src 'self'", h);
        Assert.DoesNotContain("unsafe-inline", h);
        Assert.DoesNotContain("unsafe-eval", h);
        Assert.Contains("default-src 'none'", h);
        Assert.Matches(new Regex("/js/\\*\\s+Cache-Control: public, max-age=3600"), h);
        Assert.Matches(new Regex("/data/\\*\\s+Cache-Control: public, max-age=3600"), h);
    }

    [Fact]
    public void Ratings_AreCopied_AreValidJson_WithConsistentIds()
    {
        var o = BuildTo(false);
        using var doc = System.Text.Json.JsonDocument.Parse(Read(o, "data/hardware-ratings.json"));
        var root = doc.RootElement;
        var ids = root.GetProperty("systems").EnumerateArray().Select(s => s.GetProperty("id").GetString()!).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
        foreach (var cls in root.GetProperty("gamesByClass").EnumerateObject())
            foreach (var group in new[] { "well", "might", "heavy" })
                foreach (var id in cls.Value.GetProperty(group).EnumerateArray())
                    Assert.Contains(id.GetString(), ids);
        Assert.True(File.Exists(Path.Combine(o, "js", "hwcheck.js")));
        Assert.True(File.Exists(Path.Combine(o, "js", "how-will-it-run.js")));
    }

    [Fact]
    public void Features_CheckYourPc_MovedToToday_OtherLaterCardsUntouched()
    {
        var f = File.ReadAllText(Path.Combine(Root(), "content", "features.md"));
        var later = f[f.IndexOf("<section class=\"later\"", StringComparison.Ordinal)..];
        Assert.DoesNotContain("How will it run on my PC?", later);
        foreach (var t in new[] { "MAME arcade games", "Steam games", "A Media tile", "A controller map" })
            Assert.Contains("<h3>" + t + "</h3>", later);
        var laterCards = Regex.Matches(later, "card card-later").Count;
        Assert.Equal(4, laterCards);
        var today = f[..f.IndexOf("<h2>A look at the screens</h2>", StringComparison.Ordinal)];
        Assert.Contains("<h3>Check your PC</h3>", today);
        Assert.Contains("Tested on real hardware", today);
    }

    [Fact]
    public void Privacy_PageExists_AndIsLinkedFromEveryFooter()
    {
        var o = BuildTo(false);
        var p = Read(o, "privacy/index.html");
        Assert.Contains("No cookies", p);
        Assert.Contains("Cloudflare", p);
        Assert.Contains("opt-in", p);
        Assert.Contains("https://couchbox.app/privacy/", Read(o, "sitemap.xml"));
        foreach (var file in Directory.GetFiles(o, "*.html", SearchOption.AllDirectories))
            Assert.Contains("<a href=\"/privacy/\">Privacy</a>", File.ReadAllText(file));
        // privacy is not in the main navigation
        var home = Read(o, "index.html");
        var nav = home[home.IndexOf("<nav aria-label=\"Main\">", StringComparison.Ordinal)..];
        Assert.DoesNotContain("/privacy/", nav[..nav.IndexOf("</nav>", StringComparison.Ordinal)]);
    }

    [Fact]
    public void Home_HasHowWillItRunButtonAndTile()
    {
        var home = Read(BuildTo(false), "index.html");
        Assert.Contains("<a class=\"button button-quiet\" href=\"/how-will-it-run/\">How will it run?</a>", home);
        Assert.Contains("<span class=\"navtile-title\">How will it run?</span><span>Check your PC in a minute.</span>", home);
        Assert.Contains("href=\"/how-will-it-run/\"", Read(BuildTo(false), "hardware/index.html"));
    }

    [Fact]
    public void BrowserScripts_HaveNoStorageNoSendingNoInnerHtml()
    {
        var js = Path.Combine(Root(), "wwwroot", "js");
        foreach (var file in Directory.GetFiles(js, "*.js"))
        {
            var t = File.ReadAllText(file);
            foreach (var bad in new[] { "innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "localStorage", "sessionStorage", "indexedDB", "document.cookie", "sendBeacon", "XMLHttpRequest", "WebSocket", "eval(", "new Function", "import(" })
                Assert.False(t.Contains(bad), Path.GetFileName(file) + " uses " + bad);
        }
        var page = File.ReadAllText(Path.Combine(js, "how-will-it-run.js"));
        Assert.Single(Regex.Matches(page, "fetch\\("));
        Assert.Contains("fetch('/data/hardware-ratings.json'", page);
        Assert.DoesNotContain("fetch(", File.ReadAllText(Path.Combine(js, "hwcheck.js")));
    }

    [Fact]
    public void Repo_HasNoPrivateDetails()
    {
        // The strings are built from pieces so this file does not contain them.
        var forbidden = new[]
        {
            "DESKTOP-8" + "PF" + "M6G0", "AS" + "Rock", "Z790" + "M", "192" + ".168.", "lv" + "426", "ts" + ".net", "Unraid" + "Hive",
        };
        var root = Root();
        var self = Path.GetFullPath(Path.Combine(root, "tests", "Couchbox.Site.Tests", "SiteTests.cs"));
        var skipDirs = new[] { "bin", "obj", "dist", ".git", "TestResults" };
        var binary = new[] { ".png", ".webp", ".jpg", ".jpeg", ".gif", ".ico", ".xz", ".zip", ".woff", ".woff2" };
        var hits = new List<string>();
        foreach (var file in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
        {
            var rel = Path.GetRelativePath(root, file);
            if (rel.Split(Path.DirectorySeparatorChar).Any(part => skipDirs.Contains(part))) continue;
            if (Path.GetFullPath(file) == self || binary.Contains(Path.GetExtension(file).ToLowerInvariant())) continue;
            var bytes = File.ReadAllBytes(file);
            if (Array.IndexOf(bytes, (byte)0) >= 0) continue;
            var text = System.Text.Encoding.UTF8.GetString(bytes);
            foreach (var f in forbidden)
                if (text.Contains(f, StringComparison.OrdinalIgnoreCase)) hits.Add(rel + " contains a private detail (" + f.Length + " characters)");
        }
        Assert.True(hits.Count == 0, string.Join("\n", hits));
    }
}
