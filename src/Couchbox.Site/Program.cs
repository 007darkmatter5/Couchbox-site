using Couchbox.Site;

var options = SiteBuilder.ParseArgs(args, out var error);
if (options is null)
{
    Console.Error.WriteLine(error);
    Console.Error.WriteLine("Usage: Couchbox.Site [--out dist] [--base-url https://couchbox.app] [--noindex] [--content content] [--wwwroot wwwroot] [--offline] [--snapshot data/updates.snapshot.json] [--shots release-shots]");
    return 2;
}

try
{
    var count = SiteBuilder.Build(options);
    Console.WriteLine($"Built {count} pages into {Path.GetFullPath(options.OutDir)}");
    return 0;
}
catch (Exception ex) when (ex is IOException or InvalidDataException)
{
    Console.Error.WriteLine(ex.Message);
    return 1;
}
