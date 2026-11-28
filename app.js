/* Liner Notes: a shelf of records you can turn over, read and pull the disc out of. */
(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  /* ---------- Storage (IndexedDB, falls back to memory) ---------- */
  const store = (() => {
    let dbp = null;
    const mem = new Map();
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      try {
        const req = indexedDB.open('liner-notes', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('albums', { keyPath: 'id' });
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      } catch (e) { rej(e); }
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('albums', mode);
        const r = fn(t.objectStore('albums'));
        t.oncomplete = () => res(r && r.result);
        t.onerror = () => rej(t.error);
      });
    };
    const safe = (fn, fallback) => async (...a) => { try { return await fn(...a); } catch { return fallback(...a); } };
    return {
      all: safe(() => tx('readonly', s => s.getAll()), () => [...mem.values()]),
      get: safe(id => tx('readonly', s => s.get(id)), id => mem.get(id)),
      put: safe(a => tx('readwrite', s => s.put(a)), a => mem.set(a.id, a)),
      del: safe(id => tx('readwrite', s => s.delete(id)), id => mem.delete(id)),
    };
  })();

  const urls = new WeakMap();
  const srcOf = img => {
    if (img.blob) {
      if (!urls.has(img.blob)) urls.set(img.blob, URL.createObjectURL(img.blob));
      return urls.get(img.blob);
    }
    return img.src;
  };
  const fullOf = img => img.full || srcOf(img);

  const TYPE_LABEL = { front: 'Front cover', back: 'Back cover', notes: 'Liner notes', disc: 'Disc', other: 'Other' };
  const ORDER = ['front', 'back', 'notes', 'disc', 'other'];
  const byType = (album, t) => album.images.filter(i => i.type === t);
  const ordered = album => ORDER.flatMap(t => byType(album, t));

  /* ---------- Routing ---------- */
  let current = null;   // album being viewed
  let mode = 'sleeve';
  let np = null;        // what Spotify is playing, once connected

  async function route() {
    const m = location.hash.match(/^#\/album\/(.+?)(?:\/(\w+))?$/);
    if (m) {
      const album = await store.get(decodeURIComponent(m[1]));
      if (album) return showAlbum(album, m[2] || 'sleeve');
    }
    showShelf();
  }
  window.addEventListener('hashchange', route);
  $('#homeBtn').onclick = () => { location.hash = ''; };

  /* ---------- Shelf ---------- */
  async function showShelf() {
    current = null;
    $('#albumView').hidden = true;
    $('#shelfView').hidden = false;
    document.title = 'Liner Notes';
    const albums = (await store.all()).sort((a, b) => (b.added || 0) - (a.added || 0));
    const shelf = $('#shelf');
    shelf.replaceChildren();
    if (!albums.length) {
      shelf.append(h('p', { class: 'empty' }, 'Your shelf is empty. Add a record to get started.'));
      return;
    }
    for (const a of albums) {
      const front = byType(a, 'front')[0];
      shelf.append(h('button', { class: 'spine-card', onclick: () => { location.hash = `#/album/${encodeURIComponent(a.id)}`; } },
        h('div', { class: 'cover' }, front ? h('img', { src: srcOf(front), alt: '', loading: 'lazy' }) : h('div', { class: 'missing' }, a.title)),
        h('div', { class: 't' }, a.title),
        h('div', { class: 'a' }, [a.artist, a.year].filter(Boolean).join(' · ')),
        badges(a)));
    }
  }

  function badges(a) {
    const n = byType(a, 'notes').length;
    return h('div', { class: 'badges' },
      h('span', { class: 'badge' + (byType(a, 'back').length ? ' on' : '') }, 'Back'),
      h('span', { class: 'badge' + (n ? ' on' : '') }, n ? plural(n, 'page') : 'No notes'),
      h('span', { class: 'badge' + (byType(a, 'disc').length ? ' on' : '') }, 'Disc'));
  }

  /* ---------- Album view ---------- */
  function showAlbum(album, m) {
    current = album;
    $('#shelfView').hidden = true;
    $('#albumView').hidden = false;
    $('#albumTitle').textContent = album.title;
    $('#albumMeta').textContent = [album.artist, album.year, album.format && album.format.toUpperCase(), album.source].filter(Boolean).join(' · ');
    document.title = `${album.title} · Liner Notes`;
    const n = byType(album, 'notes').length;
    $('[data-mode="notes"]').innerHTML = `Liner notes<span class="n">${n || ''}</span>`;
    $('[data-mode="all"]').innerHTML = `All scans<span class="n">${album.images.length}</span>`;
    setMode(m);
    window.scrollTo(0, 0);
  }

  $$('.modes button').forEach(b => b.onclick = () => {
    location.hash = `#/album/${encodeURIComponent(current.id)}/${b.dataset.mode}`;
  });

  function setMode(m) {
    mode = ['sleeve', 'notes', 'record', 'all'].includes(m) ? m : 'sleeve';
    $$('.modes button').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === mode));
    const stage = $('#stage');
    stage.replaceChildren();
    stage._keys = null;
    stage._setSpin = null;
    $('#hint').textContent = '';
    ({ sleeve: renderSleeve, notes: renderNotes, record: renderRecord, all: renderAll })[mode](stage, current);
  }

  const missing = (title, text) => h('div', { class: 'missing' }, h('div', {}, h('b', {}, title), text));

  /* Sleeve: a 3D jacket you can flip and tilt */
  function renderSleeve(stage, album) {
    const front = byType(album, 'front')[0];
    const back = byType(album, 'back')[0];
    const face = (img, cls, label) => h('div', { class: 'face ' + cls },
      img ? h('img', { src: srcOf(img), alt: `${label} of ${album.title}`, draggable: 'false' })
          : missing(`No ${label.toLowerCase()} scan`, 'Try Other editions for one that has it, or add your own with Edit scans.'));
    const sleeve = h('div', { class: 'sleeve' + (album.format === 'vinyl' ? '' : ' cd') },
      face(front, 'front', 'Front cover'), face(back, 'back', 'Back cover'),
      ...['l', 'r', 't', 'b'].map(s => h('div', { class: 'edge ' + s })));
    const wrap = h('div', { class: 'sleeve-wrap', tabindex: '0', 'aria-label': 'Album sleeve. Press Enter to turn it over.' }, sleeve);

    let ry = 0, rx = 0;
    const apply = () => { sleeve.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; };
    const showingBack = () => (((Math.round(ry / 180) % 2) + 2) % 2) === 1;
    const flip = () => { ry = Math.round(ry / 180) * 180 + 180; rx = 0; apply(); updateHint(); };
    const updateHint = () => {
      $('#hint').textContent = `${showingBack() ? 'Back' : 'Front'} · click or press Enter to turn it over, drag to tilt`;
    };

    let start = null;
    wrap.addEventListener('pointerdown', e => {
      start = { x: e.clientX, y: e.clientY, ry, moved: false };
      wrap.setPointerCapture(e.pointerId);
      sleeve.classList.add('dragging');
    });
    wrap.addEventListener('pointermove', e => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
      ry = start.ry + dx * 0.5;
      rx = Math.max(-25, Math.min(25, -dy * 0.25));
      apply();
    });
    const end = () => {
      if (!start) return;
      sleeve.classList.remove('dragging');
      if (!start.moved) flip();
      else { ry = Math.round(ry / 180) * 180; rx = 0; apply(); updateHint(); }
      start = null;
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    });

    const zoom = h('button', { class: 'btn', onclick: () => openLightbox(album, showingBack() ? back : front) }, 'Zoom in');
    const flipBtn = h('button', { class: 'btn', onclick: flip }, 'Turn over');
    stage.append(h('div', { class: 'sleeve-col' }, wrap, h('div', { class: 'stage-controls' }, flipBtn, zoom)));
    apply(); updateHint();
  }

  /* Liner notes: a booklet you page through */
  function renderNotes(stage, album) {
    const pages = byType(album, 'notes');
    if (!pages.length) {
      stage.append(h('div', { style: 'width:min(480px,90vw);aspect-ratio:1' },
        missing('No liner notes yet', 'Try Other editions for one whose booklet has been scanned, or add your own pages with Edit scans.')));
      return;
    }
    // Wide scans are usually full spreads, so show those one at a time.
    const probe = new Image();
    probe.onload = () => build(probe.naturalHeight / probe.naturalWidth || 1);
    probe.onerror = () => build(1);
    probe.src = srcOf(pages[0]);

    function build(ratio) {
      if (mode !== 'notes' || current !== album) return;
      let layout = ratio < 0.8 || pages.length === 1 || window.innerWidth < 640 ? 'single' : 'book';
      const holder = h('div', { class: 'book-wrap' });
      const toggle = h('button', { class: 'btn ghost', onclick: () => { layout = layout === 'book' ? 'single' : 'book'; draw(); } });
      const prev = h('button', { class: 'btn', 'aria-label': 'Previous page', onclick: () => step(-1) }, '‹ Prev');
      const next = h('button', { class: 'btn', 'aria-label': 'Next page', onclick: () => step(1) }, 'Next ›');
      const zoomBtn = h('button', { class: 'btn ghost', onclick: () => openLightbox(album, pages[visiblePage()]) }, 'Zoom in');
      const pager = h('div', { class: 'pager' }, prev, next, zoomBtn, toggle);
      stage.append(h('div', { style: 'width:100%' }, holder, pager));

      let turned = 0;    // book: leaves turned
      let idx = 0;       // single: page index
      const leaves = Math.ceil(pages.length / 2);
      let leafEls = [];

      const visiblePage = () => layout === 'single' ? idx : Math.min(pages.length - 1, Math.max(0, turned * 2 - (turned === leaves ? 1 : 0)));

      function draw() {
        holder.replaceChildren();
        toggle.textContent = layout === 'book' ? 'One page at a time' : 'Open as a booklet';
        toggle.hidden = pages.length === 1;
        if (layout === 'single') {
          idx = Math.min(idx, pages.length - 1);
          holder.append(h('img', { class: 'single-page', src: srcOf(pages[idx]), alt: `Liner notes page ${idx + 1}`, onclick: () => openLightbox(album, pages[idx]) }));
        } else {
          const book = h('div', { class: 'book' });
          book.style.setProperty('--ratio', Math.max(0.6, Math.min(1.6, ratio)));
          leafEls = [];
          for (let i = 0; i < leaves; i++) {
            const f = pages[2 * i], b = pages[2 * i + 1];
            const leaf = h('div', { class: 'leaf' },
              h('div', { class: 'page f' }, h('img', { src: srcOf(f), alt: `Page ${2 * i + 1}`, draggable: 'false' })),
              h('div', { class: 'page b' + (b ? '' : ' blank') }, b ? h('img', { src: srcOf(b), alt: `Page ${2 * i + 2}`, draggable: 'false' }) : null));
            leaf.onclick = () => step(i < turned ? -1 : 1);
            leafEls.push(leaf);
            book.append(leaf);
          }
          holder.append(book);
          syncBook(book);
        }
        status();
      }

      function syncBook(book, moving = -1) {
        book.classList.toggle('at-start', turned === 0);
        book.classList.toggle('at-end', turned === leaves);
        leafEls.forEach((leaf, i) => {
          leaf.classList.toggle('turned', i < turned);
          leaf.style.zIndex = i === moving ? leaves + 1 : (i < turned ? i + 1 : leaves - i);
        });
        if (moving >= 0) setTimeout(() => syncBook(book), 650);
      }

      function step(d) {
        if (layout === 'single') {
          const n = idx + d;
          if (n < 0 || n >= pages.length) return;
          idx = n; draw();
        } else {
          const n = turned + d;
          if (n < 0 || n > leaves) return;
          const moving = d > 0 ? turned : turned - 1;
          turned = n;
          syncBook($('.book', holder), moving);
          status();
        }
      }

      function status() {
        let text;
        if (layout === 'single') text = `Page ${idx + 1} of ${pages.length}`;
        else if (turned === 0) text = `Cover · ${plural(pages.length, 'page')}`;
        else if (turned === leaves && pages.length % 2 === 0) text = `Back page · ${pages.length} of ${pages.length}`;
        else { const l = turned * 2, r = Math.min(l + 1, pages.length); text = l === r ? `Page ${l} of ${pages.length}` : `Pages ${l}–${r} of ${pages.length}`; }
        $('#hint').textContent = text + ' · ← → to turn pages, click a page to turn it';
        prev.disabled = layout === 'single' ? idx === 0 : turned === 0;
        next.disabled = layout === 'single' ? idx === pages.length - 1 : turned === leaves;
      }

      stage._keys = e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
      draw();
    }
  }

  /* Record: slide the disc out of the jacket and spin it */
  function renderRecord(stage, album) {
    const front = byType(album, 'front')[0];
    const discs = byType(album, 'disc');
    const isVinyl = album.format === 'vinyl';
    let side = 0;
    const disc = h('div', { class: 'disc' + (isVinyl ? '' : ' cd') });
    const drawDisc = () => {
      disc.replaceChildren();
      const real = discs[side];
      disc.classList.toggle('real', !!real);
      if (real) {
        disc.append(h('div', { class: 'spin' }, h('img', { src: srcOf(real), alt: `Disc ${side + 1}`, draggable: 'false' })));
      } else {
        disc.append(h('div', { class: 'spin' },
          h('div', { class: isVinyl ? 'vinyl' : 'cdface' }),
          h('div', { class: 'label' }, front ? h('img', { src: srcOf(front), alt: '', draggable: 'false' }) : null)));
      }
      disc.append(h('div', { class: 'hole' }));
    };
    drawDisc();
    const rs = h('div', { class: 'record-stage' },
      h('div', { class: 'disc-holder' }, disc),
      h('div', { class: 'jacket' }, front ? h('img', { src: srcOf(front), alt: `Front cover of ${album.title}` }) : missing('No cover', '')));

    const outBtn = h('button', { class: 'btn primary', onclick: () => {
      rs.classList.toggle('out');
      const out = rs.classList.contains('out');
      outBtn.textContent = out ? 'Put it back' : `Take the ${isVinyl ? 'record' : 'disc'} out`;
      if (!out) { disc.classList.remove('spinning'); spinBtn.textContent = 'Spin'; }
      spinBtn.disabled = !out;
    } }, `Take the ${isVinyl ? 'record' : 'disc'} out`);
    const spinBtn = h('button', { class: 'btn', disabled: true, onclick: () => {
      disc.classList.toggle('spinning');
      spinBtn.textContent = disc.classList.contains('spinning') ? 'Stop' : 'Spin';
    } }, 'Spin');
    const sideBtn = discs.length > 1 ? h('button', { class: 'btn ghost', onclick: () => {
      side = (side + 1) % discs.length; drawDisc(); setHint();
    } }, 'Next side') : null;
    const zoomBtn = discs.length ? h('button', { class: 'btn ghost', onclick: () => openLightbox(album, discs[side]) }, 'Zoom in') : null;

    const setHint = () => {
      $('#hint').textContent = discs.length
        ? `Scan ${side + 1} of ${discs.length} of the ${isVinyl ? 'record' : 'disc'}`
        : `No scan of the ${isVinyl ? 'record label' : 'disc'} yet, so this one is drawn with the cover art`;
    };
    stage.append(h('div', { style: 'display:grid;gap:28px;justify-items:center' },
      rs, h('div', { class: 'pager', style: 'margin:0' }, outBtn, spinBtn, sideBtn, zoomBtn)));
    setHint();
    stage._setSpin = on => {
      if (on && !rs.classList.contains('out')) outBtn.click();
      if (on !== disc.classList.contains('spinning') && rs.classList.contains('out')) spinBtn.click();
    };
    setTimeout(() => {
      if (current !== album || mode !== 'record') return;
      if (!rs.classList.contains('out')) outBtn.click();
      if (np && np.playing && np.recordId === album.id) stage._setSpin(true);
    }, 500);
  }

  /* Every scan in a grid */
  function renderAll(stage, album) {
    const grid = h('div', { class: 'grid-scans' });
    const counts = {};
    for (const img of ordered(album)) {
      counts[img.type] = (counts[img.type] || 0) + 1;
      const n = byType(album, img.type).length > 1 ? ` ${counts[img.type]}` : '';
      grid.append(h('button', { class: 'scan', onclick: () => openLightbox(album, img) },
        h('img', { src: srcOf(img), alt: '', loading: 'lazy' }),
        h('span', {}, TYPE_LABEL[img.type] + n + (img.comment ? ` · ${img.comment}` : ''))));
    }
    if (!album.images.length) grid.append(h('p', { class: 'empty' }, 'No scans yet.'));
    stage.append(grid);
  }

  document.addEventListener('keydown', e => {
    if (!$('#lightbox').hidden || $('#addDialog').open) return;
    const stage = $('#stage');
    if (current && mode === 'notes' && stage._keys) stage._keys(e);
  });

  $('#deleteBtn').onclick = async () => {
    if (!current || !confirm(`Remove "${current.title}" from your shelf?`)) return;
    await store.del(current.id);
    location.hash = '';
  };

  /* ---------- Lightbox with zoom and pan ---------- */
  const lb = { list: [], i: 0, s: 1, x: 0, y: 0 };
  function openLightbox(album, img) {
    if (!img) return;
    lb.list = ordered(album);
    lb.i = Math.max(0, lb.list.indexOf(img));
    $('#lightbox').hidden = false;
    showLb();
  }
  function showLb() {
    const img = lb.list[lb.i];
    const el = $('#lbImg');
    el.src = srcOf(img);                 // show the cached size straight away
    const full = fullOf(img);
    if (full !== el.src) { const pre = new Image(); pre.onload = () => { if (lb.list[lb.i] === img) el.src = full; }; pre.src = full; }
    const n = byType(current, img.type);
    $('#lbCaption').textContent = `${TYPE_LABEL[img.type]}${n.length > 1 ? ` ${n.indexOf(img) + 1} of ${n.length}` : ''}${img.comment ? ' · ' + img.comment : ''}`;
    $('#lbOpen').href = full;
    $('#lbOpen').hidden = full.startsWith('data:') || full.startsWith('blob:');
    lb.s = 1; lb.x = 0; lb.y = 0; applyLb();
  }
  const applyLb = () => { $('#lbImg').style.transform = `translate(calc(-50% + ${lb.x}px), calc(-50% + ${lb.y}px)) scale(${lb.s})`; };
  const lbStep = d => { lb.i = (lb.i + d + lb.list.length) % lb.list.length; showLb(); };
  const closeLb = () => { $('#lightbox').hidden = true; };
  $('#lbClose').onclick = closeLb;
  $('#lbPrev').onclick = () => lbStep(-1);
  $('#lbNext').onclick = () => lbStep(1);
  document.addEventListener('keydown', e => {
    if ($('#lightbox').hidden) return;
    if (e.key === 'Escape') closeLb();
    if (e.key === 'ArrowRight') lbStep(1);
    if (e.key === 'ArrowLeft') lbStep(-1);
  });
  (() => {
    const cv = $('#lbCanvas');
    const pts = new Map();
    let last = null;
    const zoomAt = (factor, cx, cy) => {
      const r = cv.getBoundingClientRect();
      const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2;
      const ns = Math.max(1, Math.min(8, lb.s * factor));
      const k = ns / lb.s;
      lb.x = ox - (ox - lb.x) * k; lb.y = oy - (oy - lb.y) * k; lb.s = ns;
      if (ns === 1) { lb.x = 0; lb.y = 0; }
      applyLb();
    };
    cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    cv.addEventListener('dblclick', e => { if (lb.s > 1) { lb.s = 1; lb.x = lb.y = 0; applyLb(); } else zoomAt(2.5, e.clientX, e.clientY); });
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); last = null; });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, e);
      if (pts.size === 1) { lb.x += e.clientX - prev.clientX; lb.y += e.clientY - prev.clientY; applyLb(); }
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (last) zoomAt(d / last, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        last = d;
      }
    });
    const up = e => { pts.delete(e.pointerId); last = null; };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
  })();

  /* ---------- Add / edit dialog ---------- */
  const dlg = $('#addDialog');
  let editing = null;   // album being edited, or null for new
  let replacing = null; // album whose scans a search result will replace
  let staged = [];      // [{type, blob?|src?, full?, comment?}]

  function openDialog(album = null) {
    editing = album;
    replacing = null;
    $('#searchBtn').textContent = 'Search';
    $('#dialogTitle').textContent = album ? `Edit scans · ${album.title}` : 'Add a record';
    $('#addTabs').hidden = !!album;
    setTab(album ? 'upload' : 'search');
    staged = album ? album.images.map(i => ({ ...i })) : [];
    $('#upTitle').value = album ? album.title : '';
    $('#upArtist').value = album ? album.artist || '' : '';
    $('#upYear').value = album ? album.year || '' : '';
    $('#upFormat').value = album ? album.format || 'vinyl' : 'vinyl';
    drawStaged();
    dlg.showModal();
    (album ? $('#upTitle') : $('#qAlbum')).focus();
  }
  $('#addBtn').onclick = () => openDialog();
  $('#editBtn').onclick = () => current && openDialog(current);

  // Pick a different edition of this album and use its scans, keeping the record (and its Spotify link)
  function openEditions(album) {
    openDialog();
    replacing = album;
    $('#dialogTitle').textContent = `Other editions · ${album.title}`;
    $('#addTabs').hidden = true;
    $('#qAlbum').value = album.title.replace(/\s*[([].*?(remaster|deluxe|edition|version|anniversary).*?[)\]]/ig, '').trim();
    $('#qArtist').value = (album.artist || '').split(',')[0].trim();
    search(album.mbid);
  }
  $('#editionsBtn').onclick = () => current && openEditions(current);

  function setTab(t) {
    $$('#addTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
    $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t; });
  }
  $$('#addTabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

  // Uploads
  function addFiles(type, files) {
    const imgs = [...files].filter(f => f.type.startsWith('image/'));
    if (!imgs.length) return;
    if (type !== 'notes') {
      staged = staged.filter(s => s.type !== type || type === 'disc');
      if (type !== 'disc') imgs.length = 1;
    }
    staged.push(...imgs.map(f => ({ type, blob: f })));
    drawStaged();
  }
  $$('.drop').forEach(d => {
    const input = $('input', d);
    input.onchange = () => { addFiles(d.dataset.type, input.files); input.value = ''; };
    d.addEventListener('dragover', e => { e.preventDefault(); d.classList.add('over'); });
    d.addEventListener('dragleave', () => d.classList.remove('over'));
    d.addEventListener('drop', e => { e.preventDefault(); d.classList.remove('over'); addFiles(d.dataset.type, e.dataTransfer.files); });
  });

  function drawStaged() {
    const list = $('#upList');
    list.replaceChildren();
    const sorted = ORDER.flatMap(t => staged.filter(s => s.type === t));
    staged = sorted;
    sorted.forEach((s, i) => {
      const sel = h('select', { 'aria-label': 'What this scan shows', onchange: () => { s.type = sel.value; drawStaged(); } },
        ...ORDER.map(t => h('option', { value: t, selected: t === s.type }, TYPE_LABEL[t])));
      const same = sorted.filter(x => x.type === s.type);
      const pos = same.indexOf(s);
      const move = d => {
        const j = staged.indexOf(same[pos + d]);
        [staged[i], staged[j]] = [staged[j], staged[i]];
        drawStaged();
      };
      list.append(h('li', {},
        h('img', { src: srcOf(s), alt: '' }),
        h('div', {}, sel, same.length > 1 ? h('span', { class: 'muted small' }, `  ${pos + 1} of ${same.length}`) : null),
        h('div', { class: 'ctl' },
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Move earlier', disabled: pos === 0, onclick: () => move(-1) }, '↑'),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Move later', disabled: pos === same.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { staged.splice(i, 1); drawStaged(); } }, '✕'))));
    });
  }

  $('#saveUpload').onclick = async () => {
    const title = $('#upTitle').value.trim();
    if (!title) { $('#upTitle').focus(); $('#upTitle').reportValidity(); return; }
    const album = {
      ...(editing || { id: 'own-' + Date.now().toString(36), source: 'My scans', added: Date.now() }),
      title, artist: $('#upArtist').value.trim(), year: $('#upYear').value.trim(), format: $('#upFormat').value,
      images: staged, edited: true,
    };
    await store.put(album);
    dlg.close();
    const target = `#/album/${encodeURIComponent(album.id)}`;
    if (location.hash.startsWith(target)) showAlbum(album, mode); else location.hash = target;
  };

  // Online search: MusicBrainz for releases, Cover Art Archive for each pressing's scans
  const MB = 'https://musicbrainz.org/ws/2/release/';
  const CAA = 'https://coverartarchive.org/release/';
  const q = s => '"' + s.replace(/["\\]/g, ' ').trim() + '"';
  const https = u => (u || '').replace(/^http:/, 'https:');

  function formatOf(release) {
    const f = (release.media || []).map(m => m.format || '').join(' ');
    if (/vinyl|"/i.test(f)) return 'vinyl';
    if (/cassette/i.test(f)) return 'cassette';
    return f ? 'cd' : 'vinyl';
  }

  function mapCaa(images) {
    const out = [];
    let haveFront = false, haveBack = false;
    for (const im of images || []) {
      const types = im.types || [];
      const t = im.thumbnails || {};
      const base = { src: https(t['1200'] || t.large || t['500'] || im.image), full: https(im.image), thumb: https(t['250'] || t.small || ''), comment: im.comment || '' };
      let placed = false;
      if (types.includes('Front') && !haveFront) { out.push({ ...base, type: 'front' }); haveFront = placed = true; }
      if (types.includes('Back') && !haveBack) { out.push({ ...base, type: 'back' }); haveBack = placed = true; }
      if (types.some(x => ['Booklet', 'Liner', 'Tray', 'Track', 'Poster'].includes(x))) { out.push({ ...base, type: 'notes' }); placed = true; }
      if (types.includes('Medium')) { out.push({ ...base, type: 'disc' }); placed = true; }
      if (!placed) out.push({ ...base, type: 'other' });
    }
    return out;
  }

  async function fetchJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  }

  // MusicBrainz allows about one request a second and refuses ones that come faster, so every request
  // to it goes through this queue, spaced out, and a refused one is tried again after a pause.
  let mbChain = Promise.resolve(), mbLast = 0;
  function mbJson(url) {
    const run = async () => {
      for (let attempt = 0; ; attempt++) {
        const wait = mbLast + 1100 - Date.now();
        if (wait > 0) await sleep(wait);
        mbLast = Date.now();
        try { return await fetchJson(url); }
        catch (e) { if (attempt >= 2) throw e; await sleep(1500 * (attempt + 1)); }
      }
    };
    const p = mbChain.then(run, run);
    mbChain = p.catch(() => {});
    return p;
  }

  // Every edition of an album (a MusicBrainz release group). Unlike a title search this finds them all,
  // and each one says how many scans it has and whether there's a back cover.
  const MB_ROOT = 'https://musicbrainz.org/ws/2/';
  async function editionsOf(rgid) {
    const d = await mbJson(`${MB_ROOT}release?release-group=${rgid}&inc=media+labels+artist-credits&fmt=json&limit=100`).catch(() => null);
    return (d && d.releases) || [];
  }
  const caaCount = rel => (rel['cover-art-archive'] ? rel['cover-art-archive'].count || 0 : null);
  // A release's scans. If the archive's full listing can't be loaded, fall back to its direct
  // front and back image links, which work anywhere an image can load.
  async function scansFor(rel) {
    const info = rel['cover-art-archive'];
    if (info && !info.count) return [];
    try {
      const d = await fetchJson(CAA + rel.id);
      return mapCaa((d && d.images) || []);
    } catch {
      if (!info) return [];
      const out = [];
      for (const side of ['front', 'back']) {
        if (info[side]) out.push({ type: side, src: `${CAA}${rel.id}/${side}-1200`, full: `${CAA}${rel.id}/${side}`, thumb: `${CAA}${rel.id}/${side}-250`, comment: '' });
      }
      return out;
    }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Add every edition of the albums a search found (a title search misses spellings like "Something / Anything?"),
  // with the edition the search ranked first kept at the top.
  async function withAllEditions(found, stale, box) {
    const groups = [...new Set(found.map(r => r['release-group'] && r['release-group'].id).filter(Boolean))].slice(0, 2);
    const byId = new Map(found.map(r => [r.id, r]));
    for (const rgid of groups) {
      if (stale()) return found;
      if (box) box.replaceChildren(h('p', { class: 'status' }, 'Finding every edition…'));
      for (const rel of await editionsOf(rgid)) byId.set(rel.id, { ...byId.get(rel.id), ...rel });
    }
    return [...byId.values()].slice(0, 40);
  }

  let searchId = 0;
  async function search(knownRelease) {
    const album = $('#qAlbum').value.trim(), artist = $('#qArtist').value.trim();
    if (!album && !artist) { $('#qAlbum').focus(); return; }
    const my = ++searchId;
    const box = $('#results');
    box.replaceChildren(h('p', { class: 'status' }, 'Searching MusicBrainz…'));
    let data;
    try {
      if (typeof knownRelease === 'string') {
        // We already know an edition of this album: start from it, and its release group brings in the rest
        const rel = await mbJson(`${MB_ROOT}release/${knownRelease}?inc=release-groups+media+labels+artist-credits&fmt=json`);
        data = rel ? { releases: [rel] } : null;
      }
      if (!data) {
        const query = [album && `release:${q(album)}`, artist && `artist:${q(artist)}`].filter(Boolean).join(' AND ');
        data = await mbJson(`${MB}?query=${encodeURIComponent(query)}&fmt=json&limit=25`);
      }
    } catch { box.replaceChildren(h('p', { class: 'status' }, 'Couldn’t reach MusicBrainz. Check your connection and try again.')); return; }
    if (my !== searchId) return;
    let releases = (data && data.releases) || [];
    if (!releases.length) { box.replaceChildren(h('p', { class: 'status' }, 'No releases found. Try a shorter title or leave the artist empty.')); return; }
    releases = await withAllEditions(releases, () => my !== searchId, box);
    if (my !== searchId) return;

    const status = h('p', { class: 'status' }, `Found ${plural(releases.length, 'pressing')}. Checking which ones have scans…`);
    box.replaceChildren(status);
    const rows = releases.map(rel => {
      const artistName = (rel['artist-credit'] || []).map(c => (c.name || c.artist?.name || '') + (c.joinphrase || '')).join('');
      const label = (rel['label-info'] || []).map(l => l.label?.name).filter(Boolean)[0];
      const fmt = (rel.media || []).map(m => m.format).filter(Boolean).join(' + ');
      const meta = [rel.date, rel.country, fmt, label].filter(Boolean).join(' · ');
      const thumb = h('div', { class: 'thumb none' }, '…');
      const info = h('div', { class: 'rm' }, 'Checking scans…');
      const btn = h('button', { type: 'button', class: 'btn', disabled: true }, 'Add');
      const row = h('div', { class: 'result' }, thumb,
        h('div', {}, h('div', { class: 'rt' }, rel.title), h('div', { class: 'rm' }, [artistName, meta].filter(Boolean).join(' — ')), info),
        btn);
      row._score = -1;
      row._rel = rel;
      row._fill = mapped => {
        const c = t => mapped.filter(m => m.type === t).length;
        const nNotes = c('notes');
        row._score = mapped.length ? (c('back') ? 3 : 0) + nNotes * 2 + (c('disc') ? 1 : 0) + (c('front') ? 1 : 0) : -1;
        info.replaceChildren(mapped.length
          ? badges({ images: mapped })
          : document.createTextNode('No scans for this pressing'));
        row.classList.toggle('dim', !mapped.length);
        const front = mapped.find(m => m.type === 'front') || mapped[0];
        if (front) thumb.replaceWith(h('img', { class: 'thumb', src: front.thumb || front.src, alt: '' }));
        else thumb.textContent = 'No art';
        btn.disabled = !mapped.length;
        if (replacing) btn.textContent = 'Use these scans';
        btn.onclick = async () => {
          if (replacing) {
            const own = replacing.images.filter(i => i.blob);   // keep anything uploaded by hand
            const updated = {
              ...replacing, images: [...mapped, ...own], mbid: rel.id, format: formatOf(rel),
              source: 'Cover Art Archive · edition chosen by hand', edited: true, editionsChecked: 2,
            };
            await store.put(updated);
            dlg.close();
            showAlbum(updated, mode);
            return;
          }
          const rec = {
            id: 'mb-' + rel.id, mbid: rel.id, title: rel.title, artist: artistName,
            year: (rel.date || '').slice(0, 4), format: formatOf(rel), source: 'Cover Art Archive',
            added: Date.now(), images: mapped,
          };
          await store.put(rec);
          dlg.close();
          location.hash = `#/album/${encodeURIComponent(rec.id)}`;
        };
        if (nNotes || c('back')) btn.classList.add('primary');
      };
      return row;
    });
    box.append(...rows);

    const resort = () => {
      if (!$('#onlyNotes').checked) return;
      [...rows].sort((a, b) => b._score - a._score).forEach(r => box.append(r));
    };
    let done = 0, next = 0;
    const worker = async () => {
      while (next < rows.length) {
        const row = rows[next++];
        const mapped = await scansFor(row._rel);
        if (my !== searchId) return;
        row._fill(mapped);
        done++;
        status.textContent = done < rows.length ? `Checked ${done} of ${rows.length} pressings…` : `${plural(rows.length, 'pressing')} checked.`;
        resort();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (my !== searchId) return;
    const rich = rows.filter(r => r._score >= 3).length;
    status.textContent = rich
      ? `${plural(rows.length, 'pressing')} checked. ${rich} ${rich === 1 ? 'has' : 'have'} a back cover or liner notes.`
      : `${plural(rows.length, 'pressing')} checked. None have a back cover or liner notes yet, so try another title spelling or upload your own scans.`;
  }
  $('#searchBtn').onclick = () => search();
  [$('#qAlbum'), $('#qArtist')].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }));
  $('#onlyNotes').onchange = () => { if ($('#onlyNotes').checked) [...$$('.result')].sort((a, b) => b._score - a._score).forEach(r => $('#results').append(r)); };

  /* ---------- Spotify: open whatever album is playing ---------- */
  // Liner Notes' own Spotify app. A Client ID is public by design (PKCE sign-in has no secret).
  const SPOTIFY_CLIENT_ID = '11b6f5b6be0c491a8087260296efeb50';

  const SP = (() => {
    const get = k => { try { return localStorage.getItem('ln-sp-' + k); } catch { return null; } };
    const set = (k, v) => { try { if (v == null) localStorage.removeItem('ln-sp-' + k); else localStorage.setItem('ln-sp-' + k, v); } catch { /* storage blocked */ } };
    const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
    const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    async function login(clientId) {
      const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
      set('client', clientId); set('verifier', verifier); set('state', state); set('return', location.hash);
      const p = new URLSearchParams({
        response_type: 'code', client_id: clientId, redirect_uri: redirectUri(), state,
        scope: 'user-read-currently-playing user-read-playback-state',
        code_challenge_method: 'S256', code_challenge: challenge,
      });
      location.assign('https://accounts.spotify.com/authorize?' + p);
    }
    async function token(body) {
      const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body),
      });
      if (!r.ok) throw new Error('token ' + r.status);
      const t = await r.json();
      set('access', t.access_token);
      set('expires', String(Date.now() + ((t.expires_in || 3600) - 60) * 1000));
      if (t.refresh_token) set('refresh', t.refresh_token);
    }
    // Called on load: finishes sign-in when Spotify sends the browser back here
    async function finishLogin() {
      const q = new URLSearchParams(location.search);
      if (!q.has('code') && !q.has('error')) return null;
      const stateOk = q.get('state') && q.get('state') === get('state');
      history.replaceState(null, '', location.pathname.replace(/index\.html$/, '') + (get('return') || ''));
      try {
        if (q.has('error')) return 'denied';
        if (!stateOk) return 'failed';
        await token({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), client_id: get('client'), code_verifier: get('verifier') });
        return 'ok';
      } catch { return 'failed'; } finally { set('verifier', null); set('state', null); }
    }
    async function accessToken() {
      if (get('access') && Date.now() < Number(get('expires') || 0)) return get('access');
      if (!get('refresh')) return null;
      await token({ grant_type: 'refresh_token', refresh_token: get('refresh'), client_id: get('client') });
      return get('access');
    }
    async function api(path) {
      const t = await accessToken();
      if (!t) throw new Error('signed out');
      const r = await fetch('https://api.spotify.com/v1' + path, { headers: { Authorization: 'Bearer ' + t } });
      if (r.status === 204) return null;
      if (r.status === 401) { set('access', null); throw new Error('expired'); }
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }
    return {
      login, finishLogin, api, redirectUri,
      connected: () => !!get('refresh'),
      disconnect: () => ['access', 'refresh', 'expires'].forEach(k => set(k, null)),
      get clientId() { return get('client') || SPOTIFY_CLIENT_ID; },
      get follow() { return get('follow') !== '0'; },
      set follow(v) { set('follow', v ? '1' : '0'); },
    };
  })();

  const richness = mapped => {
    const c = t => mapped.filter(m => m.type === t).length;
    return (c('back') ? 3 : 0) + c('notes') * 2 + (c('disc') ? 1 : 0) + (c('front') ? 1 : 0);
  };

  const hasNotesOrBack = rec => rec.images.some(i => i.type === 'back' || i.type === 'notes');
  async function checkRelease(rel) {
    const mapped = await scansFor(rel);
    return { rel, mapped, s: mapped.length ? richness(mapped) : -1 };
  }
  // Look through every edition of an album for the best-scanned one, most promising first
  async function richestEdition(rgid, skip) {
    const rels = (await editionsOf(rgid))
      .filter(r => !skip.has(r.id) && caaCount(r) !== 0)
      .sort((a, b) => ((b['cover-art-archive'] || {}).back - (a['cover-art-archive'] || {}).back) || (caaCount(b) - caaCount(a)))
      .slice(0, 8);
    let best = null;
    for (let i = 0; i < rels.length; i += 3) {
      for (const c of await Promise.all(rels.slice(i, i + 3).map(checkRelease))) {
        if (c.s >= 0 && (!best || c.s > best.s)) best = c;
      }
      if (best && best.s >= 5) break;   // a back cover and liner notes: good enough
    }
    return best;
  }

  // Find (or build and save) the shelf record for a Spotify album
  async function recordForSpotify(spAlbum) {
    const existing = (await store.all()).find(a => a.spotifyAlbumId === spAlbum.id);
    // Records saved before other editions were checked get one more look, unless their scans were edited by hand
    if (existing && ((existing.editionsChecked || 0) >= 2 || existing.edited || hasNotesOrBack(existing))) return existing;
    const artist = (spAlbum.artists || []).map(a => a.name).join(', ');
    let upc = null;
    try { const full = await SP.api('/albums/' + spAlbum.id); upc = full && full.external_ids && full.external_ids.upc; } catch { /* fall back to a name search */ }

    let releases = [], byBarcode = false;
    if (upc) {
      const d = await mbJson(`${MB}?query=${encodeURIComponent('barcode:' + upc.replace(/^0+(?=\d{12})/, ''))}&fmt=json&limit=10`).catch(() => null);
      releases = (d && d.releases) || [];
      byBarcode = releases.length > 0;
    }
    if (!releases.length) {
      const query = `release:${q(spAlbum.name.replace(/\s*[([].*?(remaster|deluxe|edition|version).*?[)\]]/ig, ''))}` + (artist ? ` AND artist:${q(artist.split(',')[0])}` : '');
      const d = await mbJson(`${MB}?query=${encodeURIComponent(query)}&fmt=json&limit=10`).catch(() => null);
      releases = (d && d.releases) || [];
    }

    const checked = await Promise.all(releases.slice(0, 8).map(checkRelease));
    let best = checked.filter(c => c.s >= 0).sort((a, b) => b.s - a.s)[0] || null;
    let how = best ? (byBarcode ? 'matched by barcode' : 'matched by title') : '';

    // No back cover or notes on this edition? Another edition of the same album may have them.
    const rgid = releases.map(r => r['release-group'] && r['release-group'].id).find(Boolean);
    if ((!best || best.s < 3) && rgid) {
      const other = await richestEdition(rgid, new Set(checked.map(c => c.rel.id)));
      if (other && (!best || other.s > best.s)) { best = other; how = 'scans from another edition'; }
    }

    const images = best ? best.mapped : [];
    const cover = (spAlbum.images || [])[0];
    if (!images.some(i => i.type === 'front') && cover) images.unshift({ type: 'front', src: cover.url, full: cover.url, comment: 'From Spotify' });
    const rec = {
      id: 'sp-' + spAlbum.id, spotifyAlbumId: spAlbum.id, mbid: best ? best.rel.id : undefined,
      title: spAlbum.name, artist, year: (spAlbum.release_date || '').slice(0, 4),
      format: best ? formatOf(best.rel) : 'cd',
      source: best ? `Cover Art Archive · ${how}` : 'Spotify',
      added: existing ? existing.added : Date.now(), images, editionsChecked: 2,
    };
    await store.put(rec);
    return rec;
  }

  let pollTimer = null, navigatedFor = null, resolvingFor = null;
  async function pollSpotify() {
    clearTimeout(pollTimer);
    if (!SP.connected()) { np = null; drawNp(); return; }
    let next = 20000;
    try {
      const d = await SP.api('/me/player/currently-playing');
      const item = d && d.currently_playing_type === 'track' ? d.item : null;
      if (item && item.album) {
        const same = np && np.albumId === item.album.id;
        np = {
          albumId: item.album.id, album: item.album, track: item.name,
          artist: (item.artists || []).map(a => a.name).join(', '),
          playing: !!d.is_playing, recordId: same ? np.recordId : null,
        };
        if (!np.recordId && resolvingFor !== np.albumId) {
          const forId = resolvingFor = np.albumId;
          drawNp('Finding the scans…');
          recordForSpotify(item.album).then(rec => {
            if (np && np.albumId === forId) { np.recordId = rec.id; followNow(); }
            if (!current) showShelf();
          }).catch(() => {}).finally(() => { if (resolvingFor === forId) resolvingFor = null; drawNp(); });
        }
        next = np.playing ? 8000 : 20000;
      } else {
        np = null;
      }
      followNow();
    } catch (e) {
      if (/^token 40/.test(e.message)) SP.disconnect();   // access was revoked
    }
    drawNp();
    if (document.hidden) next = Math.max(next, 30000);
    pollTimer = setTimeout(pollSpotify, next);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && SP.connected()) pollSpotify(); });

  function followNow() {
    if (!np || !np.recordId) return;
    if (current && current.id === np.recordId && $('#stage')._setSpin) $('#stage')._setSpin(np.playing);
    if (!SP.follow || navigatedFor === np.recordId) return;
    if (dlg.open || $('#spDialog').open || !$('#lightbox').hidden) return;   // don't yank the page away mid-task
    navigatedFor = np.recordId;
    if (!(current && current.id === np.recordId)) {
      location.hash = `#/album/${encodeURIComponent(np.recordId)}/${current ? mode : 'sleeve'}`;
    }
  }

  function drawNp(status) {
    const btn = $('#npBtn');
    btn.classList.toggle('live', !!(np && np.playing));
    if (!SP.connected()) { btn.textContent = window.innerWidth < 480 ? 'Spotify' : 'Connect Spotify'; btn.title = 'Open albums as you play them on Spotify'; }
    else if (np) {
      btn.textContent = `${np.playing ? '' : '❚❚ '}${np.track} · ${np.artist}`;
      btn.title = status || (np.playing ? 'Now playing on Spotify' : 'Paused on Spotify');
    } else { btn.textContent = 'Spotify · nothing playing'; btn.title = 'Play something on Spotify and it opens here'; }
    if ($('#spDialog').open) drawSpDialog(status);
  }

  function drawSpDialog(msg) {
    const linked = SP.connected();
    $('#spSetup').hidden = linked;
    $('#spLinked').hidden = !linked;
    $('#spRedirect').textContent = SP.redirectUri();
    $('#spLocalWarn').hidden = location.hostname !== 'localhost';
    if (!$('#spClient').value) $('#spClient').value = SP.clientId;
    $('#spFollow').checked = SP.follow;
    $('#spNow').textContent = np
      ? `${np.playing ? 'Playing' : 'Paused'}: ${np.track} by ${np.artist}, from ${np.album.name}.` + (msg ? ` ${msg}` : '')
      : 'Nothing is playing right now. Start a song on any device and its album opens here.';
    $('#spGo').hidden = !(np && np.recordId);
    if (msg && !linked) $('#spMsg').textContent = msg;
  }

  $('#npBtn').onclick = () => {
    if (!SP.connected() && SP.clientId) { SP.login(SP.clientId); return; }   // straight to Spotify's approval screen
    $('#spMsg').textContent = ''; drawSpDialog(); $('#spDialog').showModal();
  };
  $('#spCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(SP.redirectUri()); $('#spCopy').textContent = 'Copied'; } catch { /* select it instead */ }
    setTimeout(() => { $('#spCopy').textContent = 'Copy'; }, 1500);
  };
  $('#spConnect').onclick = () => {
    const id = $('#spClient').value.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) { $('#spMsg').textContent = 'That doesn’t look like a Client ID. It’s 32 letters and numbers, on your app’s Settings page.'; $('#spClient').focus(); return; }
    SP.login(id);
  };
  $('#spFollow').onchange = () => { SP.follow = $('#spFollow').checked; navigatedFor = null; if (SP.follow) followNow(); };
  $('#spDisconnect').onclick = () => { SP.disconnect(); np = null; drawNp(); drawSpDialog(); };
  $('#spGo').onclick = () => { $('#spDialog').close(); if (np && np.recordId) location.hash = `#/album/${encodeURIComponent(np.recordId)}`; };

  /* ---------- Start ---------- */
  (async () => {
    let seeded = false;
    try { seeded = localStorage.getItem('liner-notes-seeded') === '1'; } catch { /* private mode */ }
    if (!seeded && window.DEMO_ALBUM) {
      await store.put({ ...window.DEMO_ALBUM, added: 1 });
      try { localStorage.setItem('liner-notes-seeded', '1'); } catch { /* ignore */ }
    }
    const signIn = await SP.finishLogin();
    route();
    drawNp();
    if (signIn === 'denied' || signIn === 'failed') {
      $('#spMsg').textContent = signIn === 'denied' ? 'Spotify wasn’t connected, because access was declined.' : 'Spotify couldn’t finish connecting. Check the Client ID and that the redirect address matches exactly, then try again.';
      drawSpDialog(); $('#spDialog').showModal();
    }
    pollSpotify();
  })();
})();
