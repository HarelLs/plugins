# Notes for working on this site

Plain HTML/CSS/JS, no build step. Served by GitHub Pages at <https://plugins.harellesnick.com>.
Preview: open `index.html` in a browser.

## Add a plug-in

In Claude Code, run `/add-plugin <repo folder or owner/name>`. Or run the script behind it:

    python3 ~/.claude/skills/add-plugin/scripts/add_plugin.py add <repo>

It adds the folder to `plugins.js`, gives the repo its release and page-update workflows, and builds
`previews/<id>.js` here. Edit the text in the plug-in repo's `web/site.json`, not on this side.

## Live preview: comes from the plug-in's repo

`previews/pdcfix.js` is built, not written here. It is the plug-in's real UI code (`pdc_master_ui.cpp`)
compiled to WebAssembly, plus the page text from `web/site.json`, both in `ableton-pdc-fix`.

- Publishing a release there rebuilds it and pushes it to this repo (`.github/workflows/web-preview.yml`).
- To try UI changes before a release, run in that repo: `bash web/build.sh ../plugins-site` (needs Emscripten).
- UI changes appear by themselves. New feature text or button descriptions go in `web/site.json`.
- If the UI starts calling a new Ableton bridge function, the build fails until a stand-in is added to
  `web/pdc_web_demo.cpp`; the page keeps the previous preview meanwhile.

## Downloads and MD5

The window reads the repo's latest **published** GitHub Release. A `.dmg`/`.zip`/`.pkg`/`.exe` with
`mac` in its name gets the macOS button, one with `win` gets the Windows button. With no release, the
button says "Not released yet".

MD5 codes come from lines in the release notes: `MD5 (file.dmg) = <hash>`. The release workflow writes
them; keep them when editing the notes. If you replace a file by hand, update its line too.

The "Check your download" box can check a downloaded file in the browser. MD5 catches damaged or swapped copies;
it is not protection against someone who controls the GitHub repo itself.

## Release build (in `ableton-pdc-fix`)

`.github/workflows/release.yml` runs when a `v*` tag is pushed. It builds and tests both platforms,
makes `PDCFixer-macOS.dmg` and `PDCFixer-Windows.zip`, and saves a **draft** release with their MD5s.
Nothing is public until you press "Publish release".

DMG layout: `.github/release/dmg_settings.py` (icon positions) and `dmg-background.html` (the artwork;
re-screenshot both PNG sizes after editing).

## Launch checklist

1. Decide on macOS signing. Without an Apple Developer ID and notarization, Mac users have to run
   the `sudo xattr` command in the install steps. With it, drop that step in the install notes.
2. Create the public GitHub repo `HarelLs/plugins` from this folder and enable Pages (branch `main`, root).
3. For automatic preview updates, make an SSH key pair: add the public key to `plugins` as a deploy key
   with write access, and the private key to `ableton-pdc-fix` as the secret `PLUGINS_DEPLOY_KEY`.
4. In `ableton-pdc-fix`: commit and push the release and `web/` files, then push a version tag. Download
   both files from the draft release, test an install on a Mac and on Windows, then publish. Publishing
   also updates the preview.
5. In Cloudflare DNS add `CNAME  plugins  harells.github.io`, set to "DNS only" until GitHub has
   issued the certificate (then "Enforce HTTPS" in the Pages settings).
6. Last, once the address works: commit and push the main site's menu entry and "plugins" button
   (already made locally in `Portfolio Website`).

## Coming soon
A folder stays grey and does not open until its repo has a published release (drafts do not count). Nothing needs
to be pushed here when one is published. To look the page over before that, add `?preview` to the address.

## Cache
Cloudflare and browsers keep `style.css` and `app.js` for 4 hours. After changing either, raise its `?v=` number in `index.html`.
