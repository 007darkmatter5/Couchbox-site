# Couchbox website

The public website for [Couchbox](https://github.com/007darkmatter5/Couchbox), a free, open-source TV appliance OS.

This repo holds a small static site generator (.NET) and the site's content. It turns Markdown pages into plain HTML. The site uses no JavaScript, no external fonts and no trackers.

## Build it

You need the .NET 10 SDK. The commands are the same on Windows and Linux.

```
dotnet run --project src/Couchbox.Site -- --out dist --noindex
```

Options:

- `--out <dir>`: where to write the site (default `dist`).
- `--base-url <url>`: used for canonical links, Open Graph tags and the sitemap (default `https://couchbox.app`).
- `--noindex`: adds a noindex meta tag to every page, writes `Disallow: /` in `robots.txt` and leaves out `sitemap.xml`. Use it for previews.

Run the tests with `dotnet test`.

## Preview

Serve `dist/` with any static file server, for example `python3 -m http.server --directory dist 8080`, then open `http://localhost:8080/`. Links start with `/`, so serve the folder at the root.

## Folder layout

- `content/`: one Markdown file per page, with a small `---` front matter (`title`, `description`, `path`, `nav`, optional `nav_label` and `layout`).
- `wwwroot/`: copied as is into the output (`css/`, `img/`, `favicon.svg`).
- `src/Couchbox.Site/`: the generator.
- `tests/Couchbox.Site.Tests/`: tests.
- `.github/workflows/build.yml`: runs the tests, builds the site and uploads `dist/` as an artifact.

The generator also writes `404.html`, `robots.txt`, `sitemap.xml` and a `_headers` file (security headers and cache rules for Cloudflare Pages).

## Rule: no secrets or home details here

This repo is public. Do not add secrets, tokens, passwords, email addresses, IP addresses, host names, network share names or anything else about a home network. Keep the text at product level.

## Licence

MIT. See `LICENSE`.
