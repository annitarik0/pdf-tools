# PDF Tools

A private, **100% in-browser** PDF toolkit. Merge, split, compress, rotate, organize
and convert PDFs — your files **never leave your device**. Everything runs client-side
with [pdf-lib](https://pdf-lib.js.org) and [pdf.js](https://mozilla.github.io/pdf.js/).
No uploads, no server, no account.

## Tools
- **Merge PDF** — combine several PDFs (drag to reorder).
- **Split PDF** — extract a page range, or split every page into its own file (zip).
- **Compress PDF** — shrink heavy/scanned PDFs by re-encoding pages.
- **Rotate PDF** — rotate all or selected pages.
- **Organize pages** — drag thumbnails to reorder, delete pages.
- **Images → PDF** — JPG/PNG to a single PDF.
- **PDF → JPG** — export every page as a high-quality image (zip).
- **Page numbers** — stamp page numbers, your position/format.

## Private & secure by design
- All processing happens **in your browser** — files are never uploaded.
- **Static site** on Cloudflare: no server, no database, minimal attack surface.
- **Strict Content-Security-Policy**; all libraries are vendored (no third-party CDN at runtime).

## Stack
Vanilla JS, no build step · pdf-lib · pdf.js · JSZip · hosted on **Cloudflare** (Workers static assets).

## Local dev
```bash
php -S 127.0.0.1:8200 -t public    # or:  npx serve public
```

## Deploy (Cloudflare)
```bash
npx wrangler deploy
```
