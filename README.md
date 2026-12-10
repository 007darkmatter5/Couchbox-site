# Couchbox website

The public website for [Couchbox](https://github.com/007darkmatter5/Couchbox), a free, open-source TV appliance OS.

This repo holds a small static site generator (.NET) and the site's content. It turns Markdown pages into plain HTML. The pages are plain HTML. The only JavaScript is the "How will it run?" check, which runs in the visitor's browser and sends nothing anywhere. The site uses no external fonts and no trackers.

## Build it

You need the .NET 10 SDK. The commands are the same on Windows and Linux.

```
dotnet run --project src/Couchbox.Site -- --out dist --noindex
```

Options:

- `--out <dir>`: where to write the site (default `dist`).
- `--base-url <url>`: used for canonical links, Open Graph tags and the sitemap (default `https://couchbox.app`).
- `--noindex`: adds a noindex meta tag to every page, writes `Disallow: /` in `robots.txt` and leaves out `sitemap.xml`. Use it for previews.

- `--offline`: do not use the network. The changelog is built from the saved copy of the Update list and no release files are fetched.
- `--snapshot <file>`: the saved copy of the Update list (default `data/updates.snapshot.json`). Used when the live list can't be fetched, and always with `--offline`.
- `--shots <dir>`: pictures kept in this repo (default `release-shots`).
- `--updates-url`, `--updates-file`, `--api-url`: where to read the Update list and release files from (defaults: the public Couchbox releases).

Run the tests with `dotnet test`. They never use the network.

## Changelog, downloads and screenshots (built from the Couchbox releases)

Every build reads the public Update list (`updates.json`, published by the Couchbox repo as the `update-list` release) and the release files from the GitHub API. From them it writes:

- the **Changelog** page: every version, newest first, with its date, a pre-release label, the short "What's new" notes and the download links;
- the **Download** page's "Latest version" block (the newest version and, if there is one, the newest stable version).

Only the disk images (`couchbox-<version>-pc|pi4|pi5.img.xz`) and `SHA256SUMS.txt` are listed as downloads, and only links that point at the Couchbox releases are used. Notes are plain text and are escaped.

**Screenshots.** For each release the build uses, in this order:

1. files attached to the GitHub release whose names start with `screenshot-`, `shot-` or `walkthrough-` and end in `.png`, `.jpg` or `.webp` (up to 6 per release, 4 MB each). They are downloaded at build time and served from this site. The words after the prefix become the caption, so `screenshot-02-controller-map.png` shows "Controller map";
2. otherwise the pictures in `release-shots/<version>/` in this repo (for example `release-shots/0.6.32/01-NES-controller-map.webp`), sorted by file name.

A release with neither shows no pictures. Check each picture for anything private before attaching or committing it.

If GitHub can't be reached, the build falls back to the saved copy of the Update list (`data/updates.snapshot.json`) and prints a warning. To refresh the saved copy:

```
curl -L -o data/updates.snapshot.json https://github.com/007darkmatter5/Couchbox/releases/download/update-list/updates.json
```

## Automatic publishing

`.github/workflows/deploy.yml` builds the site and publishes it to the Cloudflare Pages project `couchbox-site`. It runs on a push to `main`, on a manual run, once a day (about 4 AM US Central) and on a `repository_dispatch` event of type `couchbox-release`. The `build` workflow only checks pull requests; it never deploys and never sees secrets. Nothing here uses `pull_request_target`.

To turn publishing on, add two repository secrets (Settings > Secrets and variables > Actions):

- `CLOUDFLARE_API_TOKEN`: a custom API token with the single permission Account > Cloudflare Pages > Edit, limited to your account.
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.

Until both exist, the workflow still builds and tests, then skips the deploy step with a notice.

Optional repository variables: since go-live (Dec 10, 2026) the deploy allows search engines by default; set `SITE_INDEXABLE=false` to turn indexing off again. `SITE_BASE_URL` sets the canonical address (default `https://couchbox.app`). The `pages.dev` addresses always send an `X-Robots-Tag: noindex` header (set in `_headers`).

To publish right after a Couchbox release, send the event with a token that can write to this repo's contents: `gh api repos/007darkmatter5/Couchbox-site/dispatches -f event_type=couchbox-release`. Without it, the daily run picks the release up. GitHub pauses scheduled runs on a repo with no activity for 60 days, so a push or a manual run wakes it again.

## Preview

Serve `dist/` with any static file server, for example `python3 -m http.server --directory dist 8080`, then open `http://localhost:8080/`. Links start with `/`, so serve the folder at the root.

## Folder layout

- `content/`: one Markdown file per page, with a small `---` front matter (`title`, `description`, `path`, `nav`, optional `nav_label` and `layout`).
- `wwwroot/`: copied as is into the output (`css/`, `img/`, `favicon.svg`).
- `src/Couchbox.Site/`: the generator.
- `tests/Couchbox.Site.Tests/`: tests.
- `data/`: the saved copy of the Update list.
- `release-shots/`: pictures for releases that have none attached.
- `.github/workflows/build.yml`: checks pull requests (tests and a build).
- `.github/workflows/deploy.yml`: tests, builds and publishes to Cloudflare Pages.

The generator also writes `404.html`, `robots.txt`, `sitemap.xml` and a `_headers` file (security headers and cache rules for Cloudflare Pages).

## Rule: no secrets or home details here

This repo is public. Do not add secrets, tokens, passwords, email addresses, IP addresses, host names, network share names or anything else about a home network. Keep the text at product level.

## Licence

MIT. See `LICENSE`.
