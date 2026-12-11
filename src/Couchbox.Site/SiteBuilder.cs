using System.Net;
using System.Text;
using Markdig;

namespace Couchbox.Site;

public sealed class BuildOptions
{
    public string OutDir { get; set; } = "dist";
    public string ContentDir { get; set; } = "content";
    public string WwwRoot { get; set; } = "wwwroot";
    public string BaseUrl { get; set; } = "https://couchbox.app";
    public bool NoIndex { get; set; }
    /// <summary>Do not use the network: read the saved Update list and skip release files and screenshots.</summary>
    public bool Offline { get; set; }
    public string UpdatesUrl { get; set; } = Releases.DefaultUpdatesUrl;
    /// <summary>Read the Update list from this file instead of the network (for tests).</summary>
    public string? UpdatesFile { get; set; }
    /// <summary>Release file links must start with this (not a command-line option; tests change it).</summary>
    public string DownloadPrefix { get; set; } = Releases.DefaultDownloadPrefix;
    public string ApiUrl { get; set; } = Releases.DefaultApiUrl;
    /// <summary>Saved copy of the Update list, used when it cannot be fetched.</summary>
    public string SnapshotFile { get; set; } = "data/updates.snapshot.json";
    /// <summary>Pictures kept in this repo (release-shots/&lt;version&gt;/), used when a release has none attached.</summary>
    public string ShotsDir { get; set; } = "release-shots";
}

public sealed record Page(string Title, string Description, string Path, int Nav, string NavLabel, string Layout, string BodyMarkdown, string Scripts = "");

public static class SiteBuilder
{
    const string GitHubRepo = "https://github.com/007darkmatter5/Couchbox";
    const string SiteRepo = "https://github.com/007darkmatter5/Couchbox-site";

    public static BuildOptions? ParseArgs(string[] args, out string? error)
    {
        var o = new BuildOptions();
        error = null;
        for (var i = 0; i < args.Length; i++)
        {
            if (args[i] == "--noindex") { o.NoIndex = true; continue; }
            if (args[i] == "--offline") { o.Offline = true; continue; }
            if (args[i] is not ("--out" or "--base-url" or "--content" or "--wwwroot" or "--updates-url" or "--updates-file" or "--api-url" or "--snapshot" or "--shots"))
            {
                error = "Unknown option " + args[i];
                return null;
            }
            if (i + 1 >= args.Length) { error = "Missing value for " + args[i]; return null; }
            var value = args[i + 1];
            switch (args[i])
            {
                case "--out": o.OutDir = value; break;
                case "--base-url": o.BaseUrl = value; break;
                case "--content": o.ContentDir = value; break;
                case "--wwwroot": o.WwwRoot = value; break;
                case "--updates-url": o.UpdatesUrl = value; break;
                case "--updates-file": o.UpdatesFile = value; break;
                case "--api-url": o.ApiUrl = value; break;
                case "--snapshot": o.SnapshotFile = value; break;
                case "--shots": o.ShotsDir = value; break;
            }
            i++;
        }
        o.BaseUrl = o.BaseUrl.TrimEnd('/');
        return o;
    }

    public static Page ParsePage(string text, string fileName)
    {
        text = text.Replace("\r\n", "\n");
        var meta = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var body = text;
        if (text.StartsWith("---\n"))
        {
            var end = text.IndexOf("\n---", 3, StringComparison.Ordinal);
            if (end < 0) throw new InvalidDataException(fileName + ": front matter is not closed with ---");
            foreach (var line in text[4..end].Split('\n'))
            {
                var t = line.Trim();
                if (t.Length == 0 || t.StartsWith('#')) continue;
                var c = t.IndexOf(':');
                if (c <= 0) throw new InvalidDataException(fileName + ": bad front matter line '" + t + "'");
                var v = t[(c + 1)..].Trim();
                if (v.Length >= 2 && ((v[0] == '"' && v[^1] == '"') || (v[0] == '\'' && v[^1] == '\''))) v = v[1..^1];
                meta[t[..c].Trim()] = v;
            }
            var after = text.IndexOf('\n', end + 1);
            body = after < 0 ? "" : text[(after + 1)..];
        }
        if (!meta.TryGetValue("title", out var title)) throw new InvalidDataException(fileName + ": missing title");
        if (!meta.TryGetValue("path", out var path)) throw new InvalidDataException(fileName + ": missing path");
        meta.TryGetValue("description", out var desc);
        var nav = meta.TryGetValue("nav", out var n) && int.TryParse(n, out var ni) ? ni : 0;
        meta.TryGetValue("nav_label", out var label);
        meta.TryGetValue("layout", out var layout);
        meta.TryGetValue("script", out var script);
        return new Page(title, desc ?? "", path, nav, label ?? title, layout ?? "page", body, script ?? "");
    }

    static string OutFile(string outDir, string path)
    {
        var rel = path.TrimStart('/');
        if (rel.Length == 0 || rel.EndsWith('/')) rel += "index.html";
        return Path.Combine(outDir, rel.Replace('/', Path.DirectorySeparatorChar));
    }

    static void Write(string outDir, string path, string content)
    {
        var f = OutFile(outDir, path);
        Directory.CreateDirectory(Path.GetDirectoryName(f)!);
        File.WriteAllText(f, content, new UTF8Encoding(false));
    }

    public static int Build(BuildOptions o)
    {
        if (!Directory.Exists(o.ContentDir)) throw new DirectoryNotFoundException("Content folder not found: " + o.ContentDir);
        var pages = Directory.GetFiles(o.ContentDir, "*.md")
            .OrderBy(f => f, StringComparer.Ordinal)
            .Select(f => ParsePage(File.ReadAllText(f), Path.GetFileName(f)))
            .ToList();
        var nav = pages.Where(p => p.Nav > 0).OrderBy(p => p.Nav).ToList();
        var md = new MarkdownPipelineBuilder().UseAdvancedExtensions().Build();

        if (Directory.Exists(o.OutDir)) Directory.Delete(o.OutDir, true);
        Directory.CreateDirectory(o.OutDir);
        SetAssetRoot(o.WwwRoot);
        if (Directory.Exists(o.WwwRoot)) CopyDir(o.WwwRoot, o.OutDir);

        var releases = Releases.Load(o);
        Releases.CollectScreenshots(o, releases);
        foreach (var w in releases.Warnings)
        {
            Console.Error.WriteLine("warning: " + w);
            if (Environment.GetEnvironmentVariable("GITHUB_ACTIONS") == "true")
                Console.WriteLine("::warning title=Couchbox site::" + w.Replace("\r", " ").Replace("\n", " "));
        }

        foreach (var p in pages)
        {
            var html = Markdown.ToHtml(p.BodyMarkdown, md)
                .Replace("<!--releases:changelog-->", Releases.RenderChangelog(releases))
                .Replace("<!--releases:latest-->", Releases.RenderLatest(releases));
            Write(o.OutDir, p.Path, Layout(o, nav, p, html, true));
        }

        var notFound = new Page("Page not found", "That page does not exist.", "/404.html", 0, "", "page", "");
        var nfBody = "<div class=\"wrap\">\n<h1>Page not found</h1>\n<p>We could not find that page. Try the <a href=\"/\">Home page</a>.</p>\n</div>\n";
        Write(o.OutDir, "/404.html", Layout(o, nav, notFound, nfBody, false));

        Write(o.OutDir, "/robots.txt", o.NoIndex
            ? "User-agent: *\nDisallow: /\n"
            : "User-agent: *\nAllow: /\n\nSitemap: " + o.BaseUrl + "/sitemap.xml\n");
        if (!o.NoIndex)
        {
            var sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
            foreach (var p in pages.OrderBy(p => p.Path, StringComparer.Ordinal))
                sb.Append("  <url><loc>").Append(WebUtility.HtmlEncode(o.BaseUrl + p.Path)).Append("</loc></url>\n");
            sb.Append("</urlset>\n");
            Write(o.OutDir, "/sitemap.xml", sb.ToString());
        }
        Write(o.OutDir, "/_headers", Headers);
        return pages.Count;
    }

    const string Headers = """
/*
  Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()
  X-Frame-Options: DENY

/img/*
  Cache-Control: public, max-age=3600

/css/*
  Cache-Control: public, max-age=3600

/js/*
  Cache-Control: public, max-age=3600

/data/*
  Cache-Control: public, max-age=3600

https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex

""";

    static void CopyDir(string src, string dst)
    {
        foreach (var d in Directory.GetDirectories(src, "*", SearchOption.AllDirectories))
            Directory.CreateDirectory(Path.Combine(dst, Path.GetRelativePath(src, d)));
        foreach (var f in Directory.GetFiles(src, "*", SearchOption.AllDirectories))
            File.Copy(f, Path.Combine(dst, Path.GetRelativePath(src, f)), true);
    }

    // Adds ?v=<content hash> to CSS/JS links, so a changed file gets a new address.
    // Cloudflare caches /css and /js for hours (its Browser Cache TTL), and without this
    // a new page could be paired with an old script.
    static readonly Dictionary<string, string> AssetVersions = new();
    static string AssetRoot = "wwwroot";
    public static void SetAssetRoot(string root) { AssetRoot = root; AssetVersions.Clear(); }

    static string Asset(string url)
    {
        if (!url.StartsWith('/')) return url;
        var path = url.Split('?')[0];
        if (!AssetVersions.TryGetValue(path, out var v))
        {
            var f = Path.Combine(AssetRoot, path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
            v = File.Exists(f)
                ? Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(f)))[..10].ToLowerInvariant()
                : "";
            AssetVersions[path] = v;
        }
        return v.Length == 0 ? url : path + "?v=" + v;
    }

    static string E(string s) => WebUtility.HtmlEncode(s);

    const string Logo = "<svg class=\"logo\" viewBox=\"0 0 36 12\" width=\"36\" height=\"12\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"1\" y=\"1\" width=\"9\" height=\"10\" rx=\"2.5\" fill=\"#171c27\" stroke=\"#6f7b90\"/><rect x=\"13.5\" y=\"1\" width=\"9\" height=\"10\" rx=\"2.5\" fill=\"#222a3b\" stroke=\"#8eb6ff\" stroke-width=\"2\"/><rect x=\"26\" y=\"1\" width=\"9\" height=\"10\" rx=\"2.5\" fill=\"#171c27\" stroke=\"#6f7b90\"/></svg>";

    static string Layout(BuildOptions o, List<Page> nav, Page p, string body, bool canonical)
    {
        var url = o.BaseUrl + p.Path;
        var img = o.BaseUrl + "/img/home.png";
        var full = p.Path == "/" ? "Couchbox" : p.Title + " - Couchbox";
        var sb = new StringBuilder();
        sb.Append("<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n");
        sb.Append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n");
        sb.Append("<title>").Append(E(full)).Append("</title>\n<meta name=\"description\" content=\"").Append(E(p.Description)).Append("\">\n");
        if (o.NoIndex) sb.Append("<meta name=\"robots\" content=\"noindex\">\n");
        if (canonical) sb.Append("<link rel=\"canonical\" href=\"").Append(E(url)).Append("\">\n");
        sb.Append("<meta name=\"theme-color\" content=\"#07080c\">\n");
        sb.Append("<link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\">\n<link rel=\"stylesheet\" href=\"").Append(Asset("/css/site.css")).Append("\">\n");
        sb.Append("<meta property=\"og:type\" content=\"website\">\n<meta property=\"og:site_name\" content=\"Couchbox\">\n");
        sb.Append("<meta property=\"og:title\" content=\"").Append(E(full)).Append("\">\n");
        sb.Append("<meta property=\"og:description\" content=\"").Append(E(p.Description)).Append("\">\n");
        if (canonical) sb.Append("<meta property=\"og:url\" content=\"").Append(E(url)).Append("\">\n");
        sb.Append("<meta property=\"og:image\" content=\"").Append(E(img)).Append("\">\n<meta property=\"og:image:width\" content=\"1280\">\n<meta property=\"og:image:height\" content=\"800\">\n");
        sb.Append("<meta name=\"twitter:card\" content=\"summary_large_image\">\n");
        sb.Append("<meta name=\"twitter:title\" content=\"").Append(E(full)).Append("\">\n");
        sb.Append("<meta name=\"twitter:description\" content=\"").Append(E(p.Description)).Append("\">\n");
        sb.Append("<meta name=\"twitter:image\" content=\"").Append(E(img)).Append("\">\n");
        sb.Append("</head>\n<body class=\"layout-").Append(E(p.Layout)).Append("\">\n<a class=\"skip\" href=\"#main\">Skip to content</a>\n");
        sb.Append("<header class=\"site-header\">\n<a class=\"wordmark\" href=\"/\">").Append(Logo).Append("<span>Couchbox</span></a>\n");
        sb.Append("<nav aria-label=\"Main\">\n<ul>\n");
        foreach (var n in nav)
        {
            var cur = n.Path == p.Path ? " aria-current=\"page\"" : "";
            sb.Append("<li><a href=\"").Append(E(n.Path)).Append('"').Append(cur).Append('>').Append(E(n.NavLabel)).Append("</a></li>\n");
        }
        sb.Append("</ul>\n</nav>\n</header>\n");
        sb.Append("<main id=\"main\">\n").Append(body).Append("</main>\n");
        sb.Append("<footer class=\"site-footer\">\n<p><strong>Couchbox is early software.</strong></p>\n");
        sb.Append("<p><a href=\"").Append(GitHubRepo).Append("\">Couchbox on GitHub</a> · MIT licence · <a href=\"").Append(SiteRepo).Append("\">This website on GitHub</a> · <a href=\"/devices/\">Known compatible devices</a> · <a href=\"/privacy/\">Privacy</a></p>\n</footer>\n");
        foreach (var src in p.Scripts.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            sb.Append("<script src=\"").Append(E(Asset(src))).Append("\" defer></script>\n");
        sb.Append("</body>\n</html>\n");
        return sb.ToString();
    }
}
