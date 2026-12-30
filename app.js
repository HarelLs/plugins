(() => {
  const $ = (id) => document.getElementById(id);
  const dialog = $('info');
  const titlebar = dialog.querySelector('.xp-titlebar');
  const body = dialog.querySelector('.xp-body');
  const folderArt = $('folder-art').content.firstElementChild;

  const os = /Macintosh/.test(navigator.userAgent) ? 'mac'
    : /Windows/.test(navigator.userAgent) ? 'windows' : null;

  // Whole words, so a plug-in called "Macro" or "Wind" (or "darwin") is not taken for a platform.
  const PLATFORMS = [
    { id: 'mac', label: 'macOS', match: /(^|[^a-z])(mac(os)?|darwin|osx)([^a-z]|$)/i },
    { id: 'windows', label: 'Windows', match: /(^|[^a-z])win(dows|32|64)?([^a-z]|$)/i },
  ];
  const INSTALLABLE = /\.(dmg|zip|pkg|exe)$/i;

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  const formatSize = (bytes) => bytes >= 1e6
    ? `${(bytes / 1e6).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1e3))} KB`;

  const formatDate = (iso) => new Date(iso)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  function copyButton(text) {
    const button = el('button', { type: 'button', className: 'xp-btn', textContent: 'Copy' });
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Select it';
      }
    });
    return button;
  }

  const codeRow = (code) => el('div', { className: 'code-row' }, el('code', { textContent: code }), copyButton(code));

  /* ---------- Plug-in bundles ---------- */

  // previews/<demo>.js holds a plug-in's live preview and page text; its own repo builds and pushes it.
  const bundles = new Map();

  function loadBundle(id) {
    if (!bundles.has(id)) {
      bundles.set(id, new Promise((done) => {
        // The query makes browsers fetch a newly pushed preview within ten minutes.
        const fresh = location.protocol === 'file:' ? '' : `?t=${Math.floor(Date.now() / 6e5)}`;
        document.head.append(el('script', { src: `previews/${id}.js${fresh}`, onload: done, onerror: done }));
      }));
    }
    return bundles.get(id);
  }

  const details = (plugin) => ({
    kind: '—', tagline: '—', requires: '—', license: '—', features: [], controls: [], images: [], install: null,
    ...plugin,
    ...window.PLUGIN_CONTENT?.[plugin.demo],
  });

  /* ---------- GitHub ---------- */

  const requests = new Map();

  // Resolves to the latest published release, or null if there is none.
  function latestRelease(repo) {
    if (!requests.has(repo)) {
      const request = fetch(`https://api.github.com/repos/${repo}/releases/latest`)
        .then((res) => {
          if (res.status === 404) return null;
          if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
          return res.json();
        });
      request.catch(() => requests.delete(repo));
      requests.set(repo, request);
    }
    return requests.get(repo);
  }

  // The release notes carry lines like "MD5 (file.dmg) = 0123…", written by the release workflow.
  function checksums(notes = '') {
    const lines = notes.matchAll(/^MD5 \((.+?)\) = ([a-f0-9]{32})\s*$/gim);
    return new Map([...lines].map(([, name, hash]) => [name, hash.toLowerCase()]));
  }

  /* ---------- Window contents ---------- */

  let current = null;
  let demo = null; // the running interactive preview, if the plug-in has one
  let published = { version: '', files: [] }; // what a downloaded file is compared against

  function showGeneral(plugin, { version, size, date }) {
    const rows = [
      ['Type of file', plugin.kind],
      ['Description', plugin.tagline],
      ['Version', version],
      ['Size', size],
      ['Released', date],
      ['Requires', plugin.requires],
      ['Price', 'Free'],
      ['License', plugin.license],
      ...(plugin.privacy ? [['Privacy', plugin.privacy]] : []),
    ];
    $('info-general').replaceChildren(...rows.flatMap(([label, value]) =>
      [el('dt', { textContent: `${label}:` }), el('dd', { textContent: value })]));
  }

  function showPreview(plugin) {
    const box = $('info-preview');
    const mount = window.PREVIEWS?.[plugin.demo];
    if (mount) {
      demo = mount(box, { available: previewSpace, resized: resizeWindow });
      return;
    }
    if (!plugin.images.length) {
      box.replaceChildren(el('div', { className: 'preview-empty sunken', textContent: 'Screenshots are on the way.' }));
      return;
    }
    const alt = (i) => `${plugin.name} screenshot ${i + 1}`;
    const main = el('img', { className: 'preview-main', src: plugin.images[0], alt: alt(0) });
    const full = el('a', { href: plugin.images[0], target: '_blank', title: 'Open full size' }, main);
    const thumbs = plugin.images.map((src, i) => {
      const button = el('button', { type: 'button', ariaLabel: alt(i) }, el('img', { src, alt: '' }));
      button.setAttribute('aria-pressed', i === 0);
      button.addEventListener('click', () => {
        main.src = full.href = src;
        main.alt = alt(i);
        thumbs.forEach((t) => t.setAttribute('aria-pressed', t === button));
      });
      return button;
    });
    box.replaceChildren(full);
    if (thumbs.length > 1) box.append(el('div', { className: 'thumbs' }, ...thumbs));
  }

  function showControls(plugin) {
    const row = (tag, cells) => el('tr', {}, ...cells.map((textContent) => el(tag, { textContent })));
    $('info-controls').replaceChildren(
      el('thead', {}, row('th', ['Button', 'What it does'])),
      el('tbody', {}, ...plugin.controls.map((control) => row('td', control))));
  }

  function showInstall(plugin) {
    const stepList = (steps) => el('ol', {},
      ...steps.map(({ text, code }) => el('li', {}, text, ...(code ? [codeRow(code)] : []))));
    const group = (title, ...content) => el('fieldset', { className: 'xp-group' },
      el('legend', { textContent: title }), ...content);
    // The visitor's own system comes first.
    const perSystem = (steps) => {
      const list = [['macOS', steps?.mac], ['Windows', steps?.windows]].filter(([, s]) => s?.length);
      return os === 'windows' ? list.reverse() : list;
    };

    const groups = perSystem(plugin.install).map(([label, steps]) => group(`Install on ${label}`, stepList(steps)));
    const source = perSystem(plugin.source).flatMap(([label, steps]) =>
      [el('p', { className: 'code-label', textContent: `On ${label}:` }), stepList(steps)]);
    if (source.length) groups.push(group('Or build it from the source code', ...source));
    // The one thing to know before installing.
    if (plugin.note) groups.unshift(el('p', { className: 'install-note', textContent: plugin.note }));
    $('info-install').replaceChildren(...groups);
  }

  function showCommands(files) {
    const name = (id, fallback) => files.find((f) => f.id === id)?.name ?? fallback;
    const commands = [
      ['macOS, in Terminal:', `md5 ~/Downloads/${name('mac', `${current.name}.dmg`)}`],
      ['Windows, in Command Prompt:',
        `certutil -hashfile "%USERPROFILE%\\Downloads\\${name('windows', `${current.name}.zip`)}" MD5`],
    ];
    $('md5-commands').replaceChildren(...commands.flatMap(([label, code]) =>
      [el('p', { className: 'code-label', textContent: label }), codeRow(code)]));
  }

  function showChecksums(files, emptyText) {
    const list = $('md5-list');
    if (!files.length) {
      list.replaceChildren(el('p', { textContent: emptyText }));
    } else {
      list.replaceChildren(...files.map((f) => el('div', { className: 'md5-file' },
        el('p', { textContent: f.name }),
        f.md5 ? codeRow(f.md5) : el('p', { textContent: 'No MD5 was published for this file.' }))));
    }
    $('md5-file').disabled = !files.some((f) => f.md5);
    showCommands(files);
  }

  const linkButton = (text, href, isDefault) =>
    el('a', { className: isDefault ? 'xp-btn default' : 'xp-btn', textContent: text, href });

  const waitingButton = (text) =>
    el('button', { type: 'button', className: 'xp-btn', textContent: text, disabled: true });

  async function showRelease(plugin) {
    const show = ({ version, size = '—', date = '—', buttons, files = [], md5Text, page }) => {
      published = { version, files };
      $('info-release').hidden = !page;
      $('info-release').href = page || '';
      showGeneral(plugin, { version, size, date });
      $('info-downloads').replaceChildren(...buttons);
      showChecksums(files, md5Text);
    };

    show({ version: 'Checking…', buttons: [waitingButton('Checking GitHub…')], md5Text: 'Checking GitHub…' });

    let release;
    try {
      release = await latestRelease(plugin.repo);
    } catch {
      if (current !== plugin) return;
      const url = `https://github.com/${plugin.repo}/releases/latest`;
      show({
        version: 'Unavailable right now',
        buttons: [linkButton('Download from GitHub', url, true)],
        md5Text: 'GitHub did not answer. The MD5 codes are also on the release page.',
      });
      return;
    }
    if (current !== plugin) return; // another folder was opened meanwhile

    if (!release) {
      show({
        version: 'Not released yet',
        buttons: [waitingButton('Not released yet')],
        md5Text: 'The MD5 codes appear here with the first release.',
      });
      return;
    }

    const sums = checksums(release.body);
    const files = PLATFORMS.flatMap((p) => {
      const asset = release.assets.find((a) => INSTALLABLE.test(a.name) && p.match.test(a.name));
      if (!asset) return [];
      return [{ ...p, name: asset.name, size: asset.size, url: asset.browser_download_url, md5: sums.get(asset.name) }];
    });

    // GitHub packs the tagged source code for every release.
    const source = linkButton('Source code',
      `https://github.com/${plugin.repo}/archive/refs/tags/${encodeURIComponent(release.tag_name)}.zip`);
    const installers = files.length
      ? files.map((f) => linkButton(`Download for ${f.label}`, f.url, f.id === os || files.length === 1))
      : [linkButton('Download from GitHub', release.html_url, true)];

    show({
      version: release.tag_name,
      size: files.map((f) => `${formatSize(f.size)} (${f.label})`).join(', ') || '—',
      date: formatDate(release.published_at),
      buttons: [...installers, source],
      page: release.html_url,
      files,
      md5Text: 'This release has no download files listed here.',
    });
  }

  /* ---------- Window width follows the preview ---------- */

  const MIN_WINDOW = 400;

  // Everything in the window's width that is not preview: borders, padding and the scrollbar.
  const frameWidth = () => dialog.offsetWidth - body.clientWidth + 20;
  const previewSpace = () => innerWidth - 16 - frameWidth();

  function resizeWindow(previewWidth, anchor) {
    const before = dialog.getBoundingClientRect();
    dialog.style.width = `${Math.max(MIN_WINDOW, Math.ceil(previewWidth + frameWidth()))}px`;
    if (!anchor) return;
    if (anchor === 'centre') {
      offset.x = 0;
      dialog.style.translate = `0px ${offset.y}px`;
      return;
    }
    // While the corner is dragged the left edge stays put, unless that would push it off the screen.
    const after = dialog.getBoundingClientRect();
    const left = Math.max(8, Math.min(before.left, innerWidth - 8 - after.width));
    offset.x += left - after.left;
    dialog.style.translate = `${offset.x}px ${offset.y}px`;
  }

  addEventListener('resize', () => {
    if (!current) return;
    offset = { x: 0, y: 0 };
    dialog.style.translate = '';
    demo?.refit();
  });

  function stopDemo() {
    demo?.destroy();
    demo = null;
  }

  /* ---------- MD5 check ---------- */

  let checks = 0;

  function report(text, kind = '') {
    $('md5-result').textContent = text;
    $('md5-result').className = kind;
  }

  async function checkFile(file) {
    if (!file) return;
    const check = ++checks;
    const { version, files } = published;
    if (!files.some((f) => f.md5)) return report('There is no published MD5 to compare with yet.');

    report('Checking…');
    let hash;
    try {
      // The downloads are a few MB; anything huge is some other file.
      if (file.size > 500e6) return report('✘ No match. That file is far too large to be this download.', 'bad');
      hash = md5(new Uint8Array(await file.arrayBuffer()));
    } catch {
      return report('That file could not be read. Try choosing it again.');
    }
    if (check !== checks) return; // a newer check, or the window was reopened

    const match = files.find((f) => f.md5 === hash);
    if (match) report(`✔ Match. This file is identical to ${match.name} in ${version}.`, 'ok');
    else report(`✘ No match. Do not install it: it is not a ${version} download. Get it again from this page. Its MD5 is ${hash}.`, 'bad');
  }

  const dropZone = $('md5-check');
  $('md5-file').addEventListener('change', (e) => checkFile(e.target.files[0]));
  dropZone.addEventListener('dragover', () => dropZone.classList.add('is-over'));
  dropZone.addEventListener('dragleave', (e) => {
    if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('is-over');
  });
  dropZone.addEventListener('drop', (e) => {
    dropZone.classList.remove('is-over');
    checkFile(e.dataTransfer.files[0]);
  });
  // Without this, a file dropped on the page would be opened by the browser.
  for (const type of ['dragover', 'drop']) document.addEventListener(type, (e) => e.preventDefault());

  $('info-verify').addEventListener('click', () => {
    const top = dropZone.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollBy({ top, behavior: still ? 'auto' : 'smooth' });
  });

  /* ---------- Open, close, drag ---------- */

  let offset = { x: 0, y: 0 };
  let drag = null;

  function openInfo(plugin, folder) {
    current = plugin;
    checks++;
    offset = { x: 0, y: 0 };
    dialog.style.translate = '';
    dialog.style.width = '';
    stopDemo();
    $('info-preview').replaceChildren();

    $('info-title').textContent = `${plugin.name} Properties`;
    $('info-name').textContent = plugin.name;
    $('info-tab').textContent = plugin.name;
    $('info-icon').replaceChildren(folderArt.cloneNode(true));
    $('info-features').replaceChildren(...plugin.features.map((f) => el('li', { textContent: f })));
    $('info-features').closest('fieldset').hidden = !plugin.features.length;
    $('info-controls').closest('fieldset').hidden = !plugin.controls.length;
    Object.assign($('info-repo'), {
      href: `https://github.com/${plugin.repo}`,
      textContent: `github.com/${plugin.repo}`,
    });
    $('md5-file').value = '';
    report('');
    showControls(plugin);
    showInstall(plugin);
    showRelease(plugin);

    folder.classList.add('is-open');
    dialog.showModal();
    body.scrollTop = 0;
    showPreview(plugin); // after showModal: it measures the window

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = folder.getBoundingClientRect();
    const to = dialog.getBoundingClientRect();
    const x = from.x + from.width / 2 - (to.x + to.width / 2);
    const y = from.y + from.height / 2 - (to.y + to.height / 2);
    dialog.animate(
      [{ transform: `translate(${x}px, ${y}px) scale(.15)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    );
  }

  dialog.addEventListener('close', () => {
    current = null;
    checks++;
    stopDemo();
    document.querySelector('.plugin.is-open')?.classList.remove('is-open');
  });

  // The dialog itself is only hit when the click lands on the backdrop.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  titlebar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType !== 'mouse' || e.target.closest('button')) return;
    const box = dialog.getBoundingClientRect();
    drag = {
      startX: e.clientX - offset.x,
      startY: e.clientY - offset.y,
      minX: offset.x - box.left,
      maxX: offset.x + innerWidth - box.right,
      minY: offset.y - box.top,
      maxY: offset.y + innerHeight - box.top - titlebar.offsetHeight,
    };
    titlebar.setPointerCapture(e.pointerId);
  });
  titlebar.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
    offset = {
      x: clamp(e.clientX - drag.startX, drag.minX, drag.maxX),
      y: clamp(e.clientY - drag.startY, drag.minY, drag.maxY),
    };
    dialog.style.translate = `${offset.x}px ${offset.y}px`;
  });
  titlebar.addEventListener('lostpointercapture', () => { drag = null; });

  // Local preview: opened from disk, the home button points at the sibling folder instead.
  if (location.protocol === 'file:') $('home-link').href = '../Portfolio%20Website/index.html';

  /* ---------- Folders ---------- */

  // A plug-in with no published release is "Coming soon": greyed out, and it does not open. Publishing
  // the release on GitHub is all it takes to open it. ?preview opens it anyway, to look the page over first.
  async function awaitRelease(plugin, folder) {
    if (new URLSearchParams(location.search).has('preview')) return;
    folder.disabled = true;
    let release;
    try {
      release = await latestRelease(plugin.repo);
    } catch {
      folder.disabled = false; // GitHub did not answer: the window says so itself
      return;
    }
    if (release) folder.disabled = false;
    else folder.append(el('span', { className: 'plugin-soon', textContent: 'Coming soon' }));
  }

  $('desktop').append(...window.PLUGINS.map((plugin) => {
    const folder = el('button', { type: 'button', className: 'plugin' },
      folderArt.cloneNode(true),
      el('span', { className: 'plugin-name', textContent: plugin.name }));
    if (plugin.demo) loadBundle(plugin.demo);
    awaitRelease(plugin, folder);
    folder.addEventListener('click', async () => {
      if (plugin.demo) await loadBundle(plugin.demo);
      if (!dialog.open) openInfo(details(plugin), folder);
    });
    return folder;
  }));
})();
