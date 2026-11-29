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
      close: async () => { try { if (dbp) (await dbp).close(); } catch { /* not open */ } dbp = null; mem.clear(); },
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

  const TYPE_LABEL = { front: 'Front cover', back: 'Back cover', notes: 'Liner notes', tray: 'Tray card', disc: 'Disc', other: 'Other' };
  const ORDER = ['front', 'back', 'notes', 'tray', 'disc', 'other'];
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
    $('#albumLinks').replaceChildren(...[
      album.mbid && h('a', { href: `https://musicbrainz.org/release/${album.mbid}`, target: '_blank', rel: 'noopener' }, 'This edition on MusicBrainz'),
      album.spotifyAlbumId && h('a', { href: `https://open.spotify.com/album/${album.spotifyAlbumId}`, target: '_blank', rel: 'noopener' }, 'Open in Spotify'),
    ].filter(Boolean));
    document.title = `${album.title} · Liner Notes`;
    $('[data-mode="all"]').innerHTML = `All scans<span class="n">${album.images.length}</span>`;
    $('[data-mode="sleeve"]').textContent = album.format === 'vinyl' ? 'Sleeve & record' : 'Case & disc';
    setMode(m);
    window.scrollTo(0, 0);
  }

  $$('.modes button').forEach(b => b.onclick = () => {
    location.hash = `#/album/${encodeURIComponent(current.id)}/${b.dataset.mode}`;
  });

  function setMode(m) {
    const discOut = m === 'record';   // old links to the record view open the object with the disc out
    const read = m === 'notes';       // and links to the liner notes open them in the reader
    mode = m === 'all' ? 'all' : 'sleeve';
    $$('.modes button').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === mode));
    const stage = $('#stage');
    stage.replaceChildren();
    stage._keys = null;
    stage._setSpin = null;
    $('#hint').textContent = '';
    if (mode === 'sleeve') renderObject(stage, current, { discOut, read });
    else renderAll(stage, current);
  }

  const missing = (title, text) => h('div', { class: 'missing' }, h('div', {}, h('b', {}, title), text));

  /* The record itself, in 3D: a jewel case for CDs and tapes, a sleeve with an inner sleeve for vinyl.
     Built from the album's own scans, and drawn where a scan is missing. */
  function renderObject(stage, album, opts = {}) {
    const isVinyl = album.format === 'vinyl';
    const front = byType(album, 'front')[0], back = byType(album, 'back')[0];
    const notes = byType(album, 'notes'), discs = byType(album, 'disc'), tray = byType(album, 'tray')[0];
    const spineText = [album.artist, album.title].filter(Boolean).join(' · ').toUpperCase();

    // Base geometry (in "units") is scaled to the screen with k
    const W = isVinyl ? 360 : 400, H = isVinyl ? 360 : 352;
    const width = Math.min(stage.clientWidth || window.innerWidth, 1180);
    const k = Math.min(isVinyl ? 1.15 : 1.05, (width - 32) / W * (window.innerWidth < 640 ? 0.8 : 0.42),
      Math.max(0.6, (window.innerHeight - 400) / (H + 40)));   // leave room for the buttons below
    const u = n => `${(n * k).toFixed(2)}px`;
    const st = { rx: -12, ry: -18, side: 0, open: false, discOut: false, sleeveOut: false, bookletOut: false, flip: false, spin: false, disc: 0, drag: false };

    const el = (cls, css, ...kids) => { const d = h('div', { class: cls }, ...kids); d.style.cssText = css; return d; };
    const img = (im, css = '') => { const i = h('img', { src: srcOf(im), alt: '', draggable: 'false' }); i.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;' + css; return i; };
    const face = (cls, w, h2, x, y, kids, extra = '') => el('o-face ' + cls, `width:${u(w)};height:${u(h2)};left:${u(x)};top:${u(y)};${extra}`, ...kids);
    const art = (im, label) => im ? img(im) : missing(`No ${label} scan`, 'Try Other editions, or add one with Edit scans.');

    const obj = el('o-obj', `width:${u(W)};height:${u(H)};margin-left:${u(-W / 2)};margin-top:${u(-H / 2)}`);
    const scene = el('o-scene', `height:${u(H + 90)}`, obj);
    const parts = {};
    const hideTimer = {};

    // The disc: a scan of it if there is one, otherwise a drawn vinyl or CD with the cover as its label
    const discFace = el('o-disc-face', '');
    const drawDisc = () => {
      const real = discs[st.disc];
      discFace.replaceChildren(real ? img(real, 'border-radius:50%')
        : el(isVinyl ? 'vinyl' : 'cdface', 'position:absolute;inset:0;border-radius:50%'),
        real ? null : el('o-label' + (isVinyl ? '' : ' cd'), '', front ? img(front) : null),
        el('o-hole' + (isVinyl ? '' : ' cd') + (real ? ' real' : ''), ''));
    };
    drawDisc();

    if (isVinyl) {
      // Layers sit well apart in depth (back -6, record 1, inner sleeve 3, front 8) so the browser never draws them out of order
      parts.back = face('o-cover', W, W, 0, 0, [art(back, 'back cover')], `transform:translateZ(${u(-6)}) rotateY(180deg)`);
      // Edges stop just short of the covers: panels that touch them make the browser draw part of a cover behind
      for (const [cls, w, h2, x, y, t] of [['o-edge', W, 13, 0, -6.5, 'rotateX(90deg)'], ['o-edge', W, 13, 0, W - 6.5, 'rotateX(-90deg)'], ['o-edge', 13, W, W - 6.5, 0, 'rotateY(90deg)']]) {
        obj.append(face(cls, w, h2, x, y, [], `transform:translateZ(${u(1)}) ${t}`));
      }
      const spine = face('o-edge o-spine', 13, W, -6.5, 0, [h('span', {}, spineText)], `transform:translateZ(${u(1)}) rotateY(-90deg)`);
      parts.disc = el('o-disc', `width:${u(340)};height:${u(340)};left:${u(10)};top:${u(10)}`, discFace);
      const paper = (im, side) => im ? img(im, 'object-fit:contain;background:#f3ead6')
        : el('o-paper', '', el('o-paper-hole', ''), h('span', {}, side));
      parts.sleeve = el('o-sleeve', `width:${u(352)};height:${u(352)};left:${u(4)};top:${u(4)}`,
        face('o-paperface', 352, 352, 0, 0, [paper(notes[0], 'Inner sleeve')]),
        face('o-paperface', 352, 352, 0, 0, [paper(notes[1], 'Inner sleeve')], 'transform:rotateY(180deg)'));
      parts.front = face('o-cover', W, W, 0, 0, [art(front, 'front cover'), el('o-sheen', '')], `transform:translateZ(${u(8)})`);
      obj.append(parts.back, spine, parts.disc, parts.sleeve, parts.front);
    } else {
      parts.back = face('o-inlay', W, H, 0, 0, [art(back, 'back cover'), el('o-plastic', '')], `transform:translateZ(${u(-12)}) rotateY(180deg)`);
      const spineFace = (x, t) => face('o-cdspine', 12, H, x, 0, [h('span', {}, spineText)], `transform:translateZ(${u(-6)}) ${t}`);
      obj.append(parts.back, spineFace(-6, 'rotateY(-90deg)'), spineFace(W - 6, 'rotateY(90deg)'),
        face('o-cdedge', W, 12, 0, -6, [], `transform:translateZ(${u(-6)}) rotateX(90deg)`),
        face('o-cdedge', W, 12, 0, H - 6, [], `transform:translateZ(${u(-6)}) rotateX(-90deg)`));
      obj.append(face('o-tray', W, H, 0, 0, [tray ? img(tray) : null, el('o-hub', `width:${u(80)};height:${u(80)};left:${u(160)};top:${u(136)}`)], `transform:translateZ(${u(-2)})`));
      parts.disc = el('o-disc', `width:${u(320)};height:${u(320)};left:${u(40)};top:${u(16)}`, discFace);
      const booklet = notes.length ? notes[notes.length - 1] : null;
      parts.lid = el('o-lid', `width:${u(W)};height:${u(H)}`,
        face('o-lidface', W, H, 0, 0, [front ? el('o-cover-in', `left:${u(22)}`, img(front)) : null, el('o-hinge', `width:${u(22)}`), el('o-plastic', '')], `transform:translateZ(${u(2)})`),
        face('o-lidface', W, H, 0, 0, [booklet ? el('o-cover-in', `left:0;right:${u(22)}`, img(booklet)) : null, el('o-hinge r', `width:${u(22)}`), el('o-plastic', '')], `transform:translateZ(${u(-2)}) rotateY(180deg)`));
      obj.append(parts.disc, parts.lid);
      if (notes.length) {
        // The booklet, closed, with a few pages' thickness. It rests in the lid until taken out.
        parts.booklet = el('o-booklet', `width:${u(330)};height:${u(330)};left:0;top:${u(11)}`, img(notes[0], 'object-fit:contain;background:var(--paper)'), el('o-sheen', ''));
        obj.append(parts.booklet);
      }
    }

    // Controls
    const btn = (label, fn, cls = 'btn') => h('button', { class: cls, onclick: fn }, label);
    const b = {};
    if (isVinyl) {
      b.sleeve = btn('Pull out the inner sleeve', () => { st.sleeveOut = !st.sleeveOut; if (!st.sleeveOut) { st.discOut = false; st.flip = false; st.spin = false; } face0(); apply(); }, 'btn primary');
      b.flip = btn('Turn the sleeve over', () => { st.flip = !st.flip; apply(); });
      b.disc = btn('Take the record out', () => { st.discOut = !st.discOut; st.sleeveOut = true; st.flip = false; if (!st.discOut) st.spin = false; face0(); apply(); });
    } else {
      b.open = btn('Open the case', () => { st.open = !st.open; if (!st.open) { st.discOut = false; st.spin = false; } face0(); apply(); }, 'btn primary');
      b.disc = btn('Take the disc out', () => { st.discOut = !st.discOut; st.open = true; st.bookletOut = false; if (!st.discOut) st.spin = false; face0(); apply(); });
    }
    b.spin = btn('Spin', () => { st.spin = !st.spin; apply(); });
    b.side = discs.length > 1 ? btn('Next side', () => { st.disc = (st.disc + 1) % discs.length; drawDisc(); apply(); }, 'btn ghost') : null;
    b.turn = btn('Turn over', () => { st.side = 1 - st.side; st.open = false; st.discOut = false; st.sleeveOut = false; st.bookletOut = false; st.flip = false; st.spin = false; st.ry = -18 + 180 * st.side; st.rx = -12; apply(); });
    if (!isVinyl && notes.length) {
      b.booklet = btn('Take the booklet out', () => { st.bookletOut = !st.bookletOut; if (st.bookletOut) { st.discOut = false; st.spin = false; } face0(); apply(); });
    }
    const read = () => {
      if (!notes.length) return;
      if (isVinyl) {
        if (!st.sleeveOut) { st.sleeveOut = true; st.discOut = false; face0(); apply(); setTimeout(() => openReader(album, notes, parts.sleeve, 0), 900); }
        else openReader(album, notes, parts.sleeve, st.flip ? 1 : 0);
      } else if (!st.bookletOut) { st.bookletOut = true; st.discOut = false; face0(); apply(); setTimeout(() => openReader(album, notes, parts.booklet, 0), 950); }
      else openReader(album, notes, parts.booklet, 0);
    };
    b.read = notes.length ? btn(isVinyl ? 'Read the liner notes' : 'Read it', read, 'btn ghost') : null;
    b.zoom = btn('Zoom in', () => openLightbox(album, st.discOut ? (discs[st.disc] || front) : st.flip ? (notes[1] || notes[0]) : st.sleeveOut ? (notes[0] || front) : st.side ? back : front), 'btn ghost');
    const face0 = () => { if (st.side) { st.side = 0; } st.ry = -6; st.rx = -10; };

    function apply() {
      // How far the parts reach out, so the whole arrangement can be centred and scaled to fit
      let min = 0, max = W;
      if (isVinyl) {
        if (st.sleeveOut) max = Math.max(max, 4 + 340 + 352);
        if (st.discOut) max = Math.max(max, 10 + 340 + 230 + 340);
      } else {
        if (st.open) min = -W;
        if (st.discOut) max = Math.max(max, 40 + 340 + 320);
        if (st.bookletOut) max = Math.max(max, W + 40 + 330);
      }
      const s = Math.min(1, (width - 24) / ((max - min) * k));
      const tx = s * (W / 2 - (min + max) / 2) * k * Math.cos(st.ry * Math.PI / 180);
      obj.style.transition = st.drag ? 'none' : '';
      obj.style.transform = `translateX(${tx}px) scale(${s}) rotateX(${st.rx}deg) rotateY(${st.ry}deg)`;
      if (isVinyl) {
        const sx = st.sleeveOut ? 340 : 0;
        parts.sleeve.style.transform = `translate3d(${u(sx)},0,${u(st.flip ? 50 : 3)}) rotateY(${st.flip ? 180 : 0}deg)`;
        // While they're inside, the inner sleeve and record are hidden: you can't see them anyway, and some
        // browsers draw slivers of them through the cover. They reappear the moment they're pulled out.
        const showWhile = (node, out, key) => {
          clearTimeout(hideTimer[key]);
          if (out) node.style.visibility = '';
          else hideTimer[key] = setTimeout(() => { node.style.visibility = 'hidden'; }, 1150);
        };
        showWhile(parts.sleeve, st.sleeveOut, 'sleeve');
        showWhile(parts.disc, st.discOut, 'disc');
        parts.disc.style.transform = `translate3d(${u(sx + (st.discOut ? 230 : 0))},0,${u(1)})`;
        b.sleeve.textContent = st.sleeveOut ? 'Put it back' : 'Pull out the inner sleeve';
        b.flip.disabled = !st.sleeveOut;
        b.flip.textContent = st.flip ? 'Turn it back' : 'Turn the sleeve over';
        b.disc.textContent = st.discOut ? 'Slide the record back' : 'Take the record out';
      } else {
        parts.lid.style.transform = `translateZ(${u(2)}) rotateY(${st.open ? -165 : 0}deg)`;
        parts.disc.style.transform = st.discOut ? `translate3d(${u(340)},0,${u(70)})` : `translate3d(0,0,${u(1)})`;
        if (parts.booklet) {
          parts.booklet.style.transform = st.bookletOut ? `translate3d(${u(W + 40)},0,${u(14)})` : `translate3d(${u(36)},0,${u(5)})`;
          parts.booklet.classList.toggle('out', st.bookletOut);
          parts.lid.classList.toggle('empty', st.bookletOut);   // the lid is clear plastic once the booklet is out
          b.booklet.textContent = st.bookletOut ? 'Put the booklet back' : 'Take the booklet out';
          b.read.hidden = !st.bookletOut;
        }
        b.open.textContent = st.open ? 'Close the case' : 'Open the case';
        b.disc.textContent = st.discOut ? 'Put the disc back' : 'Take the disc out';
      }
      discFace.classList.toggle('spinning', st.spin && st.discOut);
      b.spin.disabled = !st.discOut;
      b.spin.textContent = st.spin ? 'Stop' : 'Spin';
      const what = isVinyl ? 'record' : 'disc';
      $('#hint').textContent =
        st.discOut ? (st.spin ? 'Spinning.' : discs.length ? `The ${what}${discs.length > 1 ? `, side ${st.disc + 1} of ${discs.length}` : ''}.` : `No scan of the ${what} yet, so it's drawn with the cover art.`)
        : st.bookletOut ? 'The booklet. Tap it to pick it up and read it.'
        : st.flip ? (notes[1] ? 'The other side of the inner sleeve. Tap it to read it.' : 'The other side of the inner sleeve: no scan of it yet.')
        : st.sleeveOut ? (notes[0] ? 'The inner sleeve. Tap it to pick it up and read it.' : 'The inner sleeve: no scan of it yet.')
        : st.open ? (notes.length ? 'Open. The booklet is in the lid and the disc is on the tray.' : 'Open. The disc sits on the tray.')
        : st.side ? `The back${back ? '' : ': no scan of it yet'}. Drag to tilt it.`
        : `The front. Drag to tilt it, or use the buttons to ${isVinyl ? 'take things out' : 'open it'}.`;
    }

    // Drag to tilt and turn
    let d = null;
    scene.addEventListener('pointerdown', e => { d = { x: e.clientX, y: e.clientY, rx: st.rx, ry: st.ry, target: e.target, moved: false }; scene.setPointerCapture(e.pointerId); st.drag = true; });
    scene.addEventListener('pointermove', e => {
      if (!d) return;
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 6) d.moved = true;
      if (!d.moved) return;
      st.ry = d.ry + (e.clientX - d.x) * 0.45;
      st.rx = Math.max(-45, Math.min(45, d.rx - (e.clientY - d.y) * 0.3));
      st.side = (((Math.round((st.ry + 18) / 180) % 2) + 2) % 2);
      apply();
    });
    const end = () => {
      if (!d) return;
      const tapped = !d.moved && d.target;
      d = null; st.drag = false; apply();
      if (!tapped || !notes.length) return;
      if (parts.booklet && st.bookletOut && tapped.closest('.o-booklet')) openReader(album, notes, parts.booklet, 0);
      else if (isVinyl && st.sleeveOut && tapped.closest('.o-sleeve')) openReader(album, notes, parts.sleeve, st.flip ? 1 : 0);
    };
    scene.addEventListener('pointerup', end);
    scene.addEventListener('pointercancel', end);

    stage.append(el('o-wrap', '', scene, h('div', { class: 'pager', style: 'margin:0' },
      ...(isVinyl ? [b.sleeve, b.flip, b.disc] : [b.open, b.booklet, b.disc]), b.spin, b.side, b.turn, b.read, b.zoom)));
    apply();
    if (opts.read && notes.length) setTimeout(() => { if (current === album && mode === 'sleeve') read(); }, 400);

    // Spin while Spotify plays this album
    stage._setSpin = on => {
      if (on && !st.discOut) { st.discOut = true; if (isVinyl) st.sleeveOut = true; else st.open = true; face0(); }
      st.spin = on && st.discOut;
      apply();
    };
    const playingThis = () => !!(np && np.playing && np.recordId === album.id);
    if (opts.discOut || playingThis()) {
      setTimeout(() => {
        if (current !== album || mode !== 'sleeve') return;
        st.discOut = true; if (isVinyl) st.sleeveOut = true; else st.open = true;
        face0(); st.spin = playingThis(); apply();
      }, 450);
    }
  }

  /* Reading the liner notes: the booklet (or inner sleeve) is lifted up from where it lies and fills the
     screen. Swipe or tap the edges to turn pages, pinch or double-tap to zoom, tap outside to put it down. */
  function openReader(album, pages, fromEl, start = 0) {
    if (!pages.length || $('.reader')) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const probe = new Image();
    probe.src = srcOf(pages[0]);
    const ratio = probe.naturalWidth ? probe.naturalHeight / probe.naturalWidth : 1;
    // Two pages side by side on wide screens, one at a time on phones, and one at a time for scans of whole spreads
    const spread = vw >= 760 && ratio >= 0.8 && pages.length > 1;
    const r = Math.max(0.6, Math.min(1.6, ratio));
    const P = Math.floor(Math.min(spread ? (vw - 64) / 2 : vw - 32, (vh - 96) / r, spread ? 620 : 760));
    const PH = Math.round(P * r);

    // Leaves: in a spread each leaf carries two pages (front and back); one at a time, one page per leaf
    const per = spread ? 2 : 1;
    const L = Math.ceil(pages.length / per);
    let turned = spread ? (start === 0 ? 0 : Math.min(L, Math.floor((start + 1) / 2))) : Math.min(start, L - 1);

    const pageImg = (im, alt) => {
      const i = h('img', { src: srcOf(im), alt, draggable: 'false' });
      const full = fullOf(im);
      if (full !== i.src) { const pre = new Image(); pre.onload = () => { i.src = full; }; pre.src = full; }   // sharpen once loaded
      return i;
    };
    const leaves = [];
    for (let i = 0; i < L; i++) {
      const f = pages[i * per], bk = spread ? pages[i * per + 1] : null;
      leaves.push(h('div', { class: 'r-leaf' + (spread ? '' : ' single') },
        h('div', { class: 'r-page f' }, pageImg(f, `Liner notes page ${i * per + 1}`)),
        h('div', { class: 'r-page b' + (bk ? '' : ' blank') }, bk ? pageImg(bk, `Liner notes page ${i * per + 2}`) : null)));
    }
    const book = h('div', { class: 'r-book' }, ...leaves);
    const holder = h('div', { class: 'r-holder' + (spread ? ' spread' : '') }, book);
    holder.style.cssText = `width:${spread ? 2 * P : P}px;height:${PH}px`;
    book.style.cssText = `width:${2 * P}px;height:${PH}px;left:${spread ? 0 : -P}px`;
    leaves.forEach(l => { l.style.width = P + 'px'; l.style.left = P + 'px'; });
    const zoomer = h('div', { class: 'r-zoom' }, holder);
    const count = h('span', { class: 'r-count' });
    const close = h('button', { class: 'icon-btn r-close', 'aria-label': 'Put the liner notes down' }, '✕');
    const hint = h('p', { class: 'r-hint' }, 'Swipe or tap the edges to turn · pinch or double-tap to zoom · swipe down to put it back');
    const reader = h('div', { class: 'reader', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Liner notes for ${album.title}` },
      h('div', { class: 'r-bg' }), zoomer, h('div', { class: 'r-top' }, count, close), hint);
    document.body.append(reader);
    document.body.style.overflow = 'hidden';

    const z = { s: 1, x: 0, y: 0 };
    const applyZoom = (anim) => {
      zoomer.style.transition = anim ? 'transform .35s cubic-bezier(.2,.7,.2,1)' : 'none';
      zoomer.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    };
    const sync = (moving = -1) => {
      if (spread) holder.style.setProperty('--shift', turned === 0 ? `${-P / 2}px` : turned === L ? `${P / 2}px` : '0px');
      leaves.forEach((leaf, i) => {
        const t = i < turned;
        leaf.classList.toggle('turned', t);
        leaf.style.zIndex = i === moving ? L + 1 : t ? i + 1 : L - i;
      });
      if (moving >= 0) setTimeout(() => sync(), 700);
      if (spread) {
        const a = turned * 2, b2 = Math.min(a + 1, pages.length);
        count.textContent = turned === 0 ? `Cover · ${plural(pages.length, 'page')}` : turned === L ? `Back page · ${pages.length} of ${pages.length}` : a === b2 ? `Page ${a} of ${pages.length}` : `Pages ${a}–${b2} of ${pages.length}`;
      } else count.textContent = `Page ${turned + 1} of ${pages.length}`;
    };
    const step = d => {
      const max = spread ? L : L - 1;
      const n = turned + d;
      if (n < 0 || n > max) { holder.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-d * 12}px)` }, { transform: 'translateX(0)' }], { duration: 260 }); return; }
      const moving = d > 0 ? turned : turned - 1;
      turned = n;
      if (z.s > 1) { z.s = 1; z.x = z.y = 0; applyZoom(true); }
      sync(moving);
    };

    // Lift it up from where it lay
    const from = fromEl && fromEl.getBoundingClientRect();
    sync();
    if (from && from.width) {
      const to = holder.getBoundingClientRect();
      z.s = Math.max(0.15, from.height / PH);
      z.x = from.left + from.width / 2 - (to.left + to.width / 2);
      z.y = from.top + from.height / 2 - (to.top + to.height / 2);
      applyZoom(false);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      reader.classList.add('open');
      z.s = 1; z.x = z.y = 0;
      zoomer.style.transition = 'transform .6s cubic-bezier(.2,.75,.2,1)';
      zoomer.style.transform = 'none';
    }));
    setTimeout(() => hint.classList.add('fade'), 3500);

    const putDown = () => {
      document.removeEventListener('keydown', onKey);
      const back = fromEl && fromEl.isConnected && fromEl.getBoundingClientRect();
      reader.classList.remove('open');
      if (back && back.width) {
        const to = holder.getBoundingClientRect();
        const s = Math.max(0.15, back.height / (to.height / (z.s || 1)));
        zoomer.style.transition = 'transform .45s cubic-bezier(.4,0,.6,1)';
        zoomer.style.transform = `translate(${back.left + back.width / 2 - (to.left + to.width / 2) + z.x}px, ${back.top + back.height / 2 - (to.top + to.height / 2) + z.y}px) scale(${s})`;
      }
      setTimeout(() => { reader.remove(); document.body.style.overflow = ''; }, 460);
    };
    close.onclick = putDown;

    const onKey = e => {
      if (e.key === 'Escape') putDown();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === '+' || e.key === '=') zoomAt(1.5, vw / 2, vh / 2);
      else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.5, vw / 2, vh / 2);
    };
    document.addEventListener('keydown', onKey);

    // Gestures: swipe to turn, tap edges to turn, pinch and double-tap to zoom, drag to move when zoomed
    const zoomAt = (f, cx, cy) => {
      const ns = Math.max(1, Math.min(5, z.s * f));
      const ox = cx - vw / 2, oy = cy - vh / 2, k2 = ns / z.s;
      z.x = ox - (ox - z.x) * k2; z.y = oy - (oy - z.y) * k2; z.s = ns;
      if (ns === 1) { z.x = 0; z.y = 0; }
      applyZoom(true);
    };
    const pts = new Map();
    let g = null, lastTap = 0, pinch = null;
    reader.addEventListener('pointerdown', e => {
      if (e.target.closest('.r-close')) return;
      reader.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) g = { x: e.clientX, y: e.clientY, zx: z.x, zy: z.y, moved: false, onBook: !!e.target.closest('.r-holder') };
      if (pts.size === 2) { const [a, b2] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b2.x, a.y - b2.y), s: z.s }; if (g) g.moved = true; }
    });
    reader.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b2] = [...pts.values()];
        const f = (Math.hypot(a.x - b2.x, a.y - b2.y) / pinch.d) * pinch.s / z.s;
        zoomAt(f, (a.x + b2.x) / 2, (a.y + b2.y) / 2);
        zoomer.style.transition = 'none';
        return;
      }
      if (!g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) g.moved = true;
      if (z.s > 1) { z.x = g.zx + dx; z.y = g.zy + dy; applyZoom(false); }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size || !g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      const tap = !g.moved, onBook = g.onBook;
      g = null;
      if (z.s === 1 && !tap && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { step(dx < 0 ? 1 : -1); return; }
      if (z.s === 1 && !tap && dy > 70 && dy > Math.abs(dx)) { putDown(); return; }   // swipe down to put it back
      if (!tap) return;
      const now = Date.now();
      if (now - lastTap < 300) { lastTap = 0; zoomAt(z.s > 1 ? 1 / z.s : 2.4, e.clientX, e.clientY); return; }
      lastTap = now;
      if (!onBook) { if (z.s === 1) putDown(); return; }
      if (z.s > 1) return;
      const rr = holder.getBoundingClientRect();
      const rel = (e.clientX - rr.left) / rr.width;
      if (rel > 0.7) step(1); else if (rel < 0.3) step(-1);
    };
    reader.addEventListener('pointerup', up);
    reader.addEventListener('pointercancel', up);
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
    if (e.key === '+' || e.key === '=') lb.zoom(1.5);
    if (e.key === '-' || e.key === '_') lb.zoom(1 / 1.5);
    if (e.key === 'f' || e.key === 'F') fitWidth();
  });
  // Fill the screen with the page's width and start at its top, for reading a booklet page
  function fitWidth() {
    const cv = $('#lbCanvas').getBoundingClientRect(), im = $('#lbImg');
    if (!im.offsetWidth) return;
    lb.s = Math.max(1, (cv.width * 0.98) / im.offsetWidth);
    lb.x = 0;
    lb.y = Math.max(0, (im.offsetHeight * lb.s - cv.height) / 2 + 8);
    applyLb();
  }
  $('#lbFit').onclick = fitWidth;
  $('#lbIn').onclick = () => lb.zoom(1.5);
  $('#lbOut').onclick = () => lb.zoom(1 / 1.5);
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
    lb.zoom = f => { const r = cv.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); };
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
      if (types.some(x => ['Booklet', 'Liner', 'Track', 'Poster'].includes(x))) { out.push({ ...base, type: 'notes' }); placed = true; }
      if (types.includes('Tray')) { out.push({ ...base, type: 'tray' }); placed = true; }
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
      out.partial = info.count > out.length;   // there are more scans, but which ones are liner notes is unknown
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
        row._partial = !!mapped.partial;
        const c = t => mapped.filter(m => m.type === t).length;
        const nNotes = c('notes');
        row._score = mapped.length ? richness(mapped) : -1;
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
              source: 'Cover Art Archive · edition chosen by hand', edited: true, editionsChecked: 3,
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
    const withNotes = rows.filter(r => r._score >= 50).length, rich = rows.filter(r => r._score >= 10).length;
    status.textContent = withNotes
      ? `${plural(rows.length, 'pressing')} checked. ${withNotes} ${withNotes === 1 ? 'has' : 'have'} liner notes, shown first.`
      : rows.some(r => r._partial)
      ? `${plural(rows.length, 'pressing')} checked. ${rich} ${rich === 1 ? 'has' : 'have'} a back cover. The archive didn't send the full list of scans, so any liner notes can't be shown right now. Try again in a moment.`
      : rich
      ? `${plural(rows.length, 'pressing')} checked. ${rich} ${rich === 1 ? 'has' : 'have'} a back cover, but none has liner notes scanned yet.`
      : `${plural(rows.length, 'pressing')} checked. None have a back cover or liner notes yet, so try another title spelling or upload your own scans.`;
  }
  $('#searchBtn').onclick = () => search();
  [$('#qAlbum'), $('#qArtist')].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }));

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

  // How good an edition's scans are. Liner notes (a booklet or inner sleeve) come first, then a back cover.
  function richness(mapped) {
    const c = t => mapped.filter(m => m.type === t).length;
    return (c('notes') ? 50 : 0) + (c('back') ? 10 : 0) + Math.min(c('notes'), 20) + (c('disc') ? 2 : 0) + (c('tray') ? 1 : 0) + (c('front') ? 1 : 0);
  }
  function hasNotes(mapped) { return mapped.some(m => m.type === 'notes'); }

  async function checkRelease(rel) {
    const mapped = await scansFor(rel);
    return { rel, mapped, s: mapped.length ? richness(mapped) : -1 };
  }
  // Look through every edition of an album for the best-scanned one, most promising first
  async function richestEdition(rgid, skip) {
    const rels = (await editionsOf(rgid))
      .filter(r => !skip.has(r.id) && caaCount(r) !== 0)
      .sort((a, b) => ((b['cover-art-archive'] || {}).back - (a['cover-art-archive'] || {}).back) || (caaCount(b) - caaCount(a)))
      .slice(0, 12);
    let best = null;
    for (let i = 0; i < rels.length; i += 3) {
      for (const c of await Promise.all(rels.slice(i, i + 3).map(checkRelease))) {
        if (c.s >= 0 && (!best || c.s > best.s)) best = c;
      }
      if (best && best.s >= 60) break;   // liner notes and a back cover: good enough
    }
    return best;
  }

  // Find (or build and save) the shelf record for a Spotify album
  async function recordForSpotify(spAlbum) {
    const existing = (await store.all()).find(a => a.spotifyAlbumId === spAlbum.id);
    // Records saved before other editions were checked get one more look, unless their scans were edited by hand
    if (existing && ((existing.editionsChecked || 0) >= 3 || existing.edited || hasNotes(existing.images))) return existing;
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
    if ((!best || !hasNotes(best.mapped)) && rgid) {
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
      added: existing ? existing.added : Date.now(), images, editionsChecked: 3,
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
    $('#spOpen').hidden = !np;
    if (np) $('#spOpen').href = `https://open.spotify.com/album/${np.albumId}`;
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

  /* ---------- About & privacy ---------- */
  $('#aboutBtn').onclick = () => $('#aboutDialog').showModal();
  $('#clearData').onclick = async () => {
    if (!confirm('Remove your shelf, any scans you uploaded and your Spotify sign-in from this browser? This can’t be undone.')) return;
    clearTimeout(pollTimer);
    try {
      Object.keys(localStorage).filter(k => k.startsWith('ln-sp-') || k === 'liner-notes-seeded').forEach(k => localStorage.removeItem(k));
    } catch { /* storage blocked */ }
    await store.close();
    await new Promise(res => {
      try { const r = indexedDB.deleteDatabase('liner-notes'); r.onsuccess = r.onerror = r.onblocked = () => res(); }
      catch { res(); }
    });
    location.replace(location.pathname);
  };

  /* ---------- Install as an app ---------- */
  // Browsers that can install it (Chrome, Edge) offer it here; Safari users follow the steps in About & privacy
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('#installBtn').hidden = false; });
  window.addEventListener('appinstalled', () => { installPrompt = null; $('#installBtn').hidden = true; });
  $('#installBtn').onclick = async () => {
    if (!installPrompt) { $('#aboutDialog').showModal(); return; }
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch { /* dismissed */ }
    installPrompt = null; $('#installBtn').hidden = true;
  };
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* works without it, just not offline */ });
  }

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
