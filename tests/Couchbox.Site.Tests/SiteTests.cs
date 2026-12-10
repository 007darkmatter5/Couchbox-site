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
        foreach (var f in new[] { "index.html", "features/index.html", "hardware/index.html", "download/index.html", "404.html", "sitemap.xml", "robots.txt", "_headers", "favicon.svg", "css/site.css" })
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
}
