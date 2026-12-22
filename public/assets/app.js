/* PDF Tools — 100% client-side. Nothing is uploaded. */
(() => {
  'use strict';
  const { PDFDocument, degrees, StandardFonts, rgb } = PDFLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf.worker.min.js';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- helpers ---------- */
  const fmtSize = (b) => {
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
  };
  const download = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const baseName = (n) => n.replace(/\.[^.]+$/, '');
  const icon = (p) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  function parseRanges(str, total) {
    if (!str || !str.trim()) return [...Array(total).keys()];
    const out = new Set();
    str.split(',').forEach((part) => {
      part = part.trim(); if (!part) return;
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) { let a = +m[1], b = +m[2]; if (a > b) [a, b] = [b, a]; for (let i = a; i <= b; i++) if (i >= 1 && i <= total) out.add(i - 1); }
      else { const n = +part; if (n >= 1 && n <= total) out.add(n - 1); }
    });
    return [...out].sort((a, b) => a - b);
  }

  async function renderPages(file, scale, onProgress) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjsLib.getDocument({ data: buf, disableAutoFetch: true }).promise;
    const canvases = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      canvases.push(canvas);
      onProgress && onProgress(i, doc.numPages);
    }
    try { doc.destroy(); } catch (e) {}
    return canvases;
  }
  const canvasToBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));

  async function zipBlobs(items, zipName) {
    const zip = new JSZip();
    items.forEach((it) => zip.file(it.name, it.blob));
    const blob = await zip.generateAsync({ type: 'blob' });
    return { blob, name: zipName };
  }

  /* ---------- tools ---------- */
  const TOOLS = [
    {
      id: 'merge', name: 'Merge PDF', desc: 'Combine several PDFs into one, in the order you choose.',
      icon: icon('<rect x="3" y="4" width="11" height="14" rx="1.5"/><path d="M8 9h6a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1"/>'),
      accept: '.pdf,application/pdf', multiple: true, reorder: true,
      dzHint: 'Add two or more PDF files', btn: 'Merge PDFs',
      async run(files, ui) {
        const out = await PDFDocument.create();
        for (let i = 0; i < files.length; i++) {
          ui.status(`Merging ${i + 1} / ${files.length}…`);
          const src = await PDFDocument.load(await files[i].arrayBuffer(), { ignoreEncryption: true });
          const pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach((p) => out.addPage(p));
        }
        const bytes = await out.save();
        return { blob: new Blob([bytes], { type: 'application/pdf' }), name: 'merged.pdf' };
      },
    },
    {
      id: 'split', name: 'Split PDF', desc: 'Extract certain pages, or split every page into its own file.',
      icon: icon('<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M5 12V5a2 2 0 0 1 2-2h7l5 5v4"/><path d="M4 16h7m0 0-2.5-2.5M11 16l-2.5 2.5"/><path d="M20 16h-5m0 0 2.5-2.5M15 16l2.5 2.5"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><span class="opt-label">Mode</span>
            <div class="seg">
              <label><input type="radio" name="smode" value="extract" checked><span>Extract pages</span></label>
              <label><input type="radio" name="smode" value="each"><span>Split every page</span></label>
            </div>
          </div>
          <div class="opt" id="srange-wrap"><label for="srange">Pages to extract</label>
            <input type="text" id="srange" placeholder="e.g. 1-3, 5, 8">
            <span class="opt-hint">Leave empty for all pages. 1-based.</span>
          </div>
        </div>`) || (() => {
          const sync = () => { $('#srange-wrap').style.display = $('input[name=smode]:checked').value === 'extract' ? '' : 'none'; };
          $$('input[name=smode]', host).forEach((r) => r.addEventListener('change', sync)); sync();
        })(),
      btn: 'Split PDF',
      async run(files, ui) {
        const src = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const total = src.getPageCount();
        const mode = $('input[name=smode]:checked').value;
        const bn = baseName(files[0].name);
        if (mode === 'extract') {
          const idx = parseRanges($('#srange').value, total);
          if (!idx.length) throw new Error('No valid pages in that range.');
          const out = await PDFDocument.create();
          (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
          const bytes = await out.save();
          return { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${bn}-pages.pdf` };
        }
        const items = [];
        for (let i = 0; i < total; i++) {
          ui.status(`Splitting page ${i + 1} / ${total}…`);
          const out = await PDFDocument.create();
          (await out.copyPages(src, [i])).forEach((p) => out.addPage(p));
          items.push({ name: `${bn}-${String(i + 1).padStart(3, '0')}.pdf`, blob: new Blob([await out.save()], { type: 'application/pdf' }) });
        }
        ui.status('Zipping…');
        return zipBlobs(items, `${bn}-pages.zip`);
      },
    },
    {
      id: 'compress', name: 'Compress PDF', desc: 'Shrink heavy or scanned PDFs by re-encoding each page.',
      icon: icon('<path d="M9 4v4m0 0L6.5 5.5M9 8l2.5-2.5"/><path d="M15 20v-4m0 0 2.5 2.5M15 16l-2.5 2.5"/><rect x="4" y="9" width="16" height="6" rx="1.5"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><span class="opt-label">Compression level</span>
            <div class="seg">
              <label><input type="radio" name="clevel" value="high"><span>Strong</span></label>
              <label><input type="radio" name="clevel" value="med" checked><span>Balanced</span></label>
              <label><input type="radio" name="clevel" value="low"><span>Light</span></label>
            </div>
            <span class="opt-hint">Stronger = smaller file, lower quality. Text becomes part of the image.</span>
          </div>
        </div>`),
      btn: 'Compress PDF',
      async run(files, ui) {
        const presets = { high: { scale: 1.0, q: 0.5 }, med: { scale: 1.35, q: 0.66 }, low: { scale: 1.7, q: 0.8 } };
        const p = presets[$('input[name=clevel]:checked').value];
        ui.status('Reading pages…');
        const canvases = await renderPages(files[0], p.scale, (i, n) => ui.status(`Rendering page ${i} / ${n}…`));
        const out = await PDFDocument.create();
        for (let i = 0; i < canvases.length; i++) {
          ui.status(`Compressing page ${i + 1} / ${canvases.length}…`);
          const jpg = await canvasToBlob(canvases[i], 'image/jpeg', p.q);
          const img = await out.embedJpg(await jpg.arrayBuffer());
          const page = out.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        }
        const bytes = await out.save();
        const before = files[0].size, after = bytes.byteLength;
        const saved = Math.max(0, Math.round((1 - after / before) * 100));
        return {
          blob: new Blob([bytes], { type: 'application/pdf' }), name: `${baseName(files[0].name)}-compressed.pdf`,
          note: after < before ? `${fmtSize(before)} → ${fmtSize(after)} · ${saved}% smaller` : `Result: ${fmtSize(after)} (already well-optimized — try a stronger level)`,
        };
      },
    },
    {
      id: 'rotate', name: 'Rotate PDF', desc: 'Turn pages the right way up — all of them or just some.',
      icon: icon('<path d="M4 9a8 8 0 0 1 14-3l2 2"/><path d="M20 4v5h-5"/><path d="M20 15a8 8 0 0 1-14 3l-2-2"/><path d="M4 20v-5h5"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><span class="opt-label">Direction</span>
            <div class="seg">
              <label><input type="radio" name="rdir" value="90" checked><span>90° right</span></label>
              <label><input type="radio" name="rdir" value="-90"><span>90° left</span></label>
              <label><input type="radio" name="rdir" value="180"><span>180°</span></label>
            </div>
          </div>
          <div class="opt"><label for="rpages">Pages</label>
            <input type="text" id="rpages" placeholder="all pages">
            <span class="opt-hint">e.g. 1-2, 5 — empty = all</span>
          </div>
        </div>`),
      btn: 'Rotate PDF',
      async run(files) {
        const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const delta = +$('input[name=rdir]:checked').value;
        const idx = parseRanges($('#rpages').value, doc.getPageCount());
        idx.forEach((i) => { const pg = doc.getPage(i); pg.setRotation(degrees(((pg.getRotation().angle + delta) % 360 + 360) % 360)); });
        const bytes = await doc.save();
        return { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${baseName(files[0].name)}-rotated.pdf` };
      },
    },
    {
      id: 'organize', name: 'Organize pages', desc: 'Reorder pages by dragging, and delete the ones you don’t want.',
      icon: icon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M17.5 14v7M14 17.5h7"/>'),
      accept: '.pdf,application/pdf', multiple: false, custom: true,
      dzHint: 'One PDF — then drag thumbnails to reorder',
      async onFiles(files, host) {
        host.innerHTML = '<span class="status"><span class="spinner"></span>Loading pages…</span>';
        const canvases = await renderPages(files[0], 0.4);
        host.innerHTML = '<p class="opt-hint" style="margin:0 0 10px">Drag to reorder · click ✕ to remove a page</p><div class="pagegrid" id="pagegrid"></div>';
        const grid = $('#pagegrid', host);
        canvases.forEach((cv, i) => {
          const card = document.createElement('div');
          card.className = 'pagecard'; card.draggable = true; card.dataset.page = i;
          card.append(cv);
          card.insertAdjacentHTML('beforeend', `<span class="pnum">${i + 1}</span><button class="pdel" title="Remove page" aria-label="Remove page ${i + 1}">✕</button>`);
          grid.append(card);
        });
        grid.addEventListener('click', (e) => { if (e.target.classList.contains('pdel')) e.target.closest('.pagecard').remove(); });
        makeSortable(grid);
      },
      btn: 'Save PDF',
      async run(files) {
        const order = $$('#pagegrid .pagecard').map((c) => +c.dataset.page);
        if (!order.length) throw new Error('No pages left — add at least one.');
        const src = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const out = await PDFDocument.create();
        (await out.copyPages(src, order)).forEach((p) => out.addPage(p));
        const bytes = await out.save();
        return { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${baseName(files[0].name)}-organized.pdf` };
      },
    },
    {
      id: 'img2pdf', name: 'Images → PDF', desc: 'Turn JPG and PNG images into a single PDF, one per page.',
      icon: icon('<rect x="3" y="4" width="18" height="14" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 16 4.5-4 3 2.5L15 10l5 5"/>'),
      accept: '.jpg,.jpeg,.png,image/jpeg,image/png', multiple: true, reorder: true,
      dzHint: 'Add JPG or PNG images', btn: 'Create PDF',
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><span class="opt-label">Page size</span>
            <div class="seg">
              <label><input type="radio" name="fit" value="img" checked><span>Fit to image</span></label>
              <label><input type="radio" name="fit" value="a4p"><span>A4 portrait</span></label>
              <label><input type="radio" name="fit" value="a4l"><span>A4 landscape</span></label>
            </div>
          </div>
        </div>`),
      async run(files, ui) {
        const fit = $('input[name=fit]:checked').value;
        const out = await PDFDocument.create();
        for (let i = 0; i < files.length; i++) {
          ui.status(`Adding image ${i + 1} / ${files.length}…`);
          const f = files[i];
          const bytes = await f.arrayBuffer();
          const isPng = (f.type || '').includes('png') || /\.png$/i.test(f.name);
          const img = isPng ? await out.embedPng(bytes) : await out.embedJpg(bytes);
          if (fit === 'img') {
            const page = out.addPage([img.width, img.height]);
            page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
          } else {
            const [pw, ph] = fit === 'a4p' ? [595.28, 841.89] : [841.89, 595.28];
            const m = 24, aw = pw - m * 2, ah = ph - m * 2;
            const s = Math.min(aw / img.width, ah / img.height);
            const w = img.width * s, h = img.height * s;
            const page = out.addPage([pw, ph]);
            page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
          }
        }
        const b = await out.save();
        return { blob: new Blob([b], { type: 'application/pdf' }), name: 'images.pdf' };
      },
    },
    {
      id: 'pdf2jpg', name: 'PDF → JPG', desc: 'Export every page of a PDF as a high-quality JPG image.',
      icon: icon('<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M5 21V5a2 2 0 0 1 2-2h7l5 5v3"/><rect x="4" y="13" width="16" height="8" rx="1.5"/><path d="m4 19 3-3 2 1.5L13 14l7 5"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><span class="opt-label">Resolution</span>
            <div class="seg">
              <label><input type="radio" name="res" value="1.5"><span>Screen</span></label>
              <label><input type="radio" name="res" value="2" checked><span>High</span></label>
              <label><input type="radio" name="res" value="3"><span>Print</span></label>
            </div>
          </div>
        </div>`),
      btn: 'Convert to JPG',
      async run(files, ui) {
        const scale = +$('input[name=res]:checked').value;
        ui.status('Rendering…');
        const canvases = await renderPages(files[0], scale, (i, n) => ui.status(`Rendering page ${i} / ${n}…`));
        const bn = baseName(files[0].name);
        if (canvases.length === 1) {
          const blob = await canvasToBlob(canvases[0], 'image/jpeg', 0.92);
          return { blob, name: `${bn}.jpg` };
        }
        const items = [];
        for (let i = 0; i < canvases.length; i++)
          items.push({ name: `${bn}-${String(i + 1).padStart(3, '0')}.jpg`, blob: await canvasToBlob(canvases[i], 'image/jpeg', 0.92) });
        ui.status('Zipping…');
        return zipBlobs(items, `${bn}-images.zip`);
      },
    },
    {
      id: 'numbers', name: 'Page numbers', desc: 'Stamp page numbers onto an existing PDF, your way.',
      icon: icon('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 17h3"/><path d="M14 13.5c.5-1 2.5-1 2.5.3 0 1-2.5 1.7-2.5 3.2H17"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt"><label for="npos">Position</label>
            <select id="npos">
              <option value="bc" selected>Bottom center</option>
              <option value="br">Bottom right</option>
              <option value="bl">Bottom left</option>
              <option value="tc">Top center</option>
              <option value="tr">Top right</option>
              <option value="tl">Top left</option>
            </select>
          </div>
          <div class="opt"><label for="nstart">Start at</label><input type="number" id="nstart" value="1" min="0" style="min-width:90px"></div>
          <div class="opt"><label for="nsize">Font size</label><input type="number" id="nsize" value="11" min="6" max="40" style="min-width:90px"></div>
          <div class="opt"><span class="opt-label">Format</span>
            <div class="seg">
              <label><input type="radio" name="nfmt" value="n" checked><span>1</span></label>
              <label><input type="radio" name="nfmt" value="nofN"><span>1 / N</span></label>
              <label><input type="radio" name="nfmt" value="pg"><span>Page 1</span></label>
            </div>
          </div>
        </div>`),
      btn: 'Add page numbers',
      async run(files) {
        const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const pos = $('#npos').value, start = +$('#nstart').value || 0, size = +$('#nsize').value || 11;
        const fmt = $('input[name=nfmt]:checked').value;
        const pages = doc.getPages(), N = pages.length, M = 26;
        pages.forEach((page, i) => {
          const num = start + i;
          const label = fmt === 'nofN' ? `${num} / ${start + N - 1}` : fmt === 'pg' ? `Page ${num}` : `${num}`;
          const { width, height } = page.getSize();
          const tw = font.widthOfTextAtSize(label, size);
          const top = pos[0] === 't';
          const h = pos[1];
          const x = h === 'c' ? (width - tw) / 2 : h === 'r' ? width - M - tw : M;
          const y = top ? height - M - size : M;
          page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.2, 0.25) });
        });
        const bytes = await doc.save();
        return { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${baseName(files[0].name)}-numbered.pdf` };
      },
    },
    {
      id: 'watermark', name: 'Watermark', desc: 'Stamp text across every page — diagonal or straight, at your opacity.',
      icon: icon('<rect x="4" y="4" width="16" height="16" rx="1.5" opacity=".3"/><path d="m8 16 8-8M10 14l4-4"/>'),
      accept: '.pdf,application/pdf', multiple: false,
      options: (host) => host.insertAdjacentHTML('beforeend', `
        <div class="opt-grid">
          <div class="opt" style="flex:1 1 220px"><label for="wtext">Watermark text</label><input type="text" id="wtext" value="CONFIDENTIAL"></div>
          <div class="opt"><label for="wsize">Size</label><input type="number" id="wsize" value="54" min="8" max="240" style="min-width:88px"></div>
          <div class="opt"><label for="wop">Opacity %</label><input type="number" id="wop" value="22" min="5" max="100" style="min-width:88px"></div>
          <div class="opt"><span class="opt-label">Angle</span>
            <div class="seg">
              <label><input type="radio" name="wang" value="45" checked><span>Diagonal</span></label>
              <label><input type="radio" name="wang" value="0"><span>Straight</span></label>
            </div>
          </div>
        </div>`),
      btn: 'Add watermark',
      async run(files) {
        const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const text = $('#wtext').value || 'WATERMARK';
        const size = +$('#wsize').value || 54;
        const op = Math.min(1, Math.max(0.05, (+$('#wop').value || 22) / 100));
        const deg = +$('input[name=wang]:checked').value, a = deg * Math.PI / 180;
        doc.getPages().forEach((page) => {
          const { width, height } = page.getSize();
          const tw = font.widthOfTextAtSize(text, size);
          const x = width / 2 - (tw / 2) * Math.cos(a);
          const y = height / 2 - (tw / 2) * Math.sin(a) - size / 3;
          page.drawText(text, { x, y, size, font, color: rgb(0.5, 0.5, 0.55), opacity: op, rotate: degrees(deg) });
        });
        const bytes = await doc.save();
        return { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${baseName(files[0].name)}-watermarked.pdf` };
      },
    },
  ];
  const TOOL_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
  const META = {
    merge: { cat: 'organize', color: '#e5533d' }, split: { cat: 'organize', color: '#f0592b' },
    compress: { cat: 'optimize', color: '#22b07d' }, rotate: { cat: 'organize', color: '#4b7bff' },
    organize: { cat: 'organize', color: '#ff8a3d' }, img2pdf: { cat: 'convert', color: '#f5b02e' },
    pdf2jpg: { cat: 'convert', color: '#17a673' }, numbers: { cat: 'edit', color: '#7b61ff' },
    watermark: { cat: 'edit', color: '#15b5c4' },
  };
  const CATS = [{ id: 'all', name: 'All tools' }, { id: 'organize', name: 'Organize' }, { id: 'optimize', name: 'Optimize' }, { id: 'convert', name: 'Convert' }, { id: 'edit', name: 'Edit' }];

  /* ---------- sortable (native drag) ---------- */
  function makeSortable(container) {
    let dragEl = null;
    container.addEventListener('dragstart', (e) => { dragEl = e.target.closest('[draggable]'); if (dragEl) dragEl.classList.add('dragging'); });
    container.addEventListener('dragend', () => { if (dragEl) dragEl.classList.remove('dragging'); dragEl = null; $$('.over', container).forEach((e) => e.classList.remove('over')); });
    container.addEventListener('dragover', (e) => {
      e.preventDefault();
      const over = e.target.closest('[draggable]');
      $$('.over', container).forEach((el) => el !== over && el.classList.remove('over'));
      if (!over || over === dragEl) return;
      over.classList.add('over');
      const r = over.getBoundingClientRect();
      const after = (e.clientY - r.top) / r.height > 0.5;
      container.insertBefore(dragEl, after ? over.nextSibling : over);
    });
  }

  /* ---------- workspace state ---------- */
  let current = null;
  let files = [];
  const elDrop = $('#dropzone'), elInput = $('#file-input'), elList = $('#filelist'),
        elOpts = $('#options'), elRun = $('#run-btn'), elStatus = $('#status'), elResult = $('#result');

  const setStatus = (html, err) => { elStatus.innerHTML = html || ''; elStatus.classList.toggle('err', !!err); };

  function renderFileList() {
    if (current && current.custom) { elList.innerHTML = ''; return; }
    elList.innerHTML = '';
    files.forEach((f, i) => {
      const ext = (f.name.split('.').pop() || 'file').toUpperCase().slice(0, 4);
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `<span class="fi">${ext}</span>
        <div class="file-meta"><div class="file-name" title="${f.name}">${f.name}</div><div class="file-size">${fmtSize(f.size)}</div></div>
        <button class="x" title="Remove" aria-label="Remove ${f.name}">✕</button>`;
      row.querySelector('.x').addEventListener('click', () => { files.splice(i, 1); afterFilesChanged(); });
      if (current && current.reorder) { row.draggable = true; row.dataset.idx = i; }
      elList.append(row);
    });
    if (current && current.reorder && files.length > 1) {
      makeSortable(elList);
      elList.addEventListener('dragend', () => {
        files = $$('.file-row', elList).map((r) => files[+r.dataset.idx]);
        renderFileList();
      }, { once: true });
    }
  }

  async function afterFilesChanged() {
    elResult.hidden = true; setStatus('');
    elRun.disabled = files.length === 0;
    renderFileList();
    if (current && current.custom && files.length) { try { await current.onFiles(files, elOpts); } catch (e) { setStatus('Could not read that PDF.', true); } }
    else if (current && current.custom) elOpts.innerHTML = '';
  }

  function addFiles(list) {
    const incoming = [...list];
    if (!incoming.length) return;
    if (current.multiple) files = files.concat(incoming);
    else files = [incoming[0]];
    afterFilesChanged();
  }

  async function runTool() {
    if (!current || !files.length) return;
    elRun.disabled = true; elResult.hidden = true;
    setStatus('<span class="spinner"></span>Working…');
    try {
      const res = await current.run(files, { status: (t) => setStatus('<span class="spinner"></span>' + t) });
      setStatus('');
      showResult(res);
    } catch (err) {
      console.error(err);
      setStatus('Could not finish: ' + (err && err.message ? err.message : 'unexpected error'), true);
    } finally { elRun.disabled = files.length === 0; }
  }

  function showResult(res) {
    const sub = res.note ? `<div class="r-sub">${res.note}</div>` : `<div class="r-sub">Ready — stays on your device.</div>`;
    elResult.innerHTML = `<h3>${icon('<path d="M20 6 9 17l-5-5"/>')} Done!</h3>${sub}
      <button class="dl-btn" id="dl">${icon('<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 21h14"/>')} Download ${res.name}</button>`;
    elResult.hidden = false;
    $('#dl').addEventListener('click', () => download(res.blob, res.name));
    elResult.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ---------- routing ---------- */
  function openTool(id) {
    current = TOOL_MAP[id]; files = [];
    if (!current) { location.hash = '#/'; return; }
    $('#view-home').hidden = true; $('#view-workspace').hidden = false;
    $('#ws-icon').innerHTML = current.icon;
    $('#ws-icon').style.setProperty('--tc', (META[current.id] || {}).color || 'var(--red)');
    $('#ws-title').textContent = current.name;
    $('#ws-desc').textContent = current.desc;
    $('#dz-primary').textContent = 'Drop files here or click to browse';
    $('#dz-hint').textContent = current.dzHint || (current.multiple ? 'Add one or more files' : 'Add a single file');
    elInput.accept = current.accept; elInput.multiple = !!current.multiple;
    elRun.textContent = current.btn || 'Process'; elRun.disabled = true;
    elList.innerHTML = ''; elResult.hidden = true; setStatus('');
    elOpts.innerHTML = '';
    if (current.options && !current.custom) current.options(elOpts);
    document.body.classList.add('tool-open');
    window.scrollTo(0, 0);
  }
  function showHome() {
    current = null; files = [];
    document.body.classList.remove('tool-open');
    $('#view-workspace').hidden = true; $('#view-home').hidden = false;
  }
  function route() {
    const id = (location.hash.replace(/^#\/?/, '') || '').trim();
    if (id && TOOL_MAP[id]) openTool(id); else { if (location.hash && location.hash !== '#/') location.hash = '#/'; showHome(); }
  }
  window.addEventListener('hashchange', route);

  /* ---------- build home grid ---------- */
  function buildGrid() {
    const grid = $('#tool-grid');
    grid.innerHTML = '';
    TOOLS.forEach((t) => {
      const m = META[t.id] || {};
      const card = document.createElement('a');
      card.className = 'tool-card'; card.href = '#/' + t.id;
      card.dataset.cat = m.cat || 'all';
      card.style.setProperty('--tc', m.color || 'var(--red)');
      card.innerHTML = `<span class="tool-ico">${t.icon}</span><h3>${t.name}</h3><p>${t.desc}</p>`;
      grid.append(card);
    });
    buildCats();
  }

  function buildCats() {
    const host = $('#cats'); if (!host) return;
    host.innerHTML = '';
    CATS.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cat' + (i === 0 ? ' active' : '');
      b.textContent = c.name; b.dataset.cat = c.id;
      b.addEventListener('click', () => {
        $$('.cat', host).forEach((x) => x.classList.toggle('active', x === b));
        $$('#tool-grid .tool-card').forEach((card) => card.classList.toggle('is-hidden', c.id !== 'all' && card.dataset.cat !== c.id));
      });
      host.append(b);
    });
  }

  /* ---------- dropzone wiring ---------- */
  elDrop.addEventListener('click', () => elInput.click());
  elDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elInput.click(); } });
  elInput.addEventListener('change', () => { addFiles(elInput.files); elInput.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => elDrop.addEventListener(ev, (e) => { e.preventDefault(); elDrop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => elDrop.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'dragleave' && elDrop.contains(e.relatedTarget)) return; elDrop.classList.remove('drag'); }));
  elDrop.addEventListener('drop', (e) => { const dt = e.dataTransfer; if (dt && dt.files && dt.files.length) addFiles(dt.files); });
  elRun.addEventListener('click', runTool);
  $('#back-link').addEventListener('click', () => { location.hash = '#/'; });

  /* ---------- github link ---------- */
  const REPO_URL = 'https://github.com/annitarik0/pdf-tools';
  if (REPO_URL) ['#gh-link', '#gh-link-foot'].forEach((s) => { const a = $(s); if (a) { a.href = REPO_URL; a.hidden = false; } });

  buildGrid();
  route();
  requestAnimationFrame(() => document.body.classList.add('ready'));
})();
