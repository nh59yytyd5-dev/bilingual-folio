---
name: bilingual-folio
description: Builds self-contained, zero-backend bilingual side-by-side book, classic, and paper reading websites (plus pure-translation and bilingual Markdown editions) supporting English, German, French, Japanese, Spanish, Italian, Portuguese, Russian, Korean, Latin, Ancient Greek, Arabic, and Classical Chinese. Includes paragraph-level alignment, inline print page-number jumping (Roman & Arabic), inline footnotes, toggleable translator commentary/errata cards, Apple Books-style local highlights/notes/bookmarks, and a 100%-coverage offline language-learning suite (click/select dictionary lookup, native TTS pronunciation, inflection/lemma resolution, cross-chapter bilingual sentence concordance, and vocabulary/sentences notebook with Anki TSV export). Activate whenever the user wants to translate, retranslate, annotate, or publish a book, chapter, treatise, statute, or reading-group text as an interactive bilingual web edition.
---

# Bilingual Folio (`bilingual-folio`)

`bilingual-folio` turns any foreign-language book, chapter, philosophical treatise, legal judgment, or academic paper into a **pure-static, zero-backend, publication-grade bilingual study website** alongside clean Markdown editions.

## Core Capabilities

1. **Strict Scholarly Alignment**: Paragraph-by-paragraph two-column layout (`对照` / `仅译文` / `仅原文`), inline print page markers (`[p.ix]`, `[p.42]`) with instant page-number search, inline bidirectional footnotes, Chinese under-dot emphasis (`<em>`) mirroring source italics, Japanese `<ruby><rt>` furigana support, and RTL layout (`ar`/`he`/`fa`).
2. **Toggleable Commentary Cards**: Structured translator notes (`思想史背景`, `核心概念`, `法理辨析`, `语法与句法`, `旧译勘误`, etc.) attached beneath paragraphs or footnotes, one-click hideable from the top bar.
3. **Apple Books–Style Local Annotations**: 5-color highlights, red underline, margin notes, bookmarks, automatic reading-position restore, source-cited copy (with author, book title, and exact print page), Markdown reading-notes export, and JSON backup/merge-restore — stored 100% in `localStorage`.
4. **Multilingual "Learn While Reading" Suite (`顺手学外语`)**:
   - Supports **English (`en`)**, **German (`de`)**, **French (`fr`)**, **Japanese (`ja`)**, **Spanish (`es`)**, **Italian (`it`)**, **Portuguese (`pt`)**, **Russian (`ru`)**, **Korean (`ko`)**, **Dutch (`nl`)**, **Latin (`la`)**, **Greek (`el`)**, and **Arabic (`ar`)** — including multi-language anthologies where different chapters use different source languages.
   - Instant floating word/phrase preview, full dictionary card (all POS definitions, IPA/kana reading, native Web Speech TTS voices, lemma/conjugation resolution, book-specific terminology notes, in-sentence fixed-phrase detection, and cross-chapter bilingual sentence concordance).
   - Long-sentence study card (normal/slow shadowing TTS + phrase & content-word breakdown).
   - Cross-chapter Vocabulary & Good-Sentences Notebook with blur-quiz flashcard mode, Markdown study-sheet export, and **Anki `.tsv` deck export**.

---

## Standard Project Layout

Create a clean working directory for the book/project (never edit files inside this skill folder):

```text
<project-dir>/
├── manifest.json            # Book metadata, source/target language, chapter roster
├── glossary.json            # Optional: book-specific terminology & scholarly notes
├── custom_dict.json         # Non-English vocabulary or rare specialist/coined terms
├── chapters/
│   ├── ch1_pairs.json       # Paragraph-aligned source/translation blocks + footnotes + commentary
│   └── ch2_pairs.json
├── work/
│   └── pages/               # Rendered PDF page PNGs for visual proofreading
├── md/                      # Generated *_译文.md and *_双语对照.md
└── dist/                    # Self-contained deployable static site
    ├── index.html
    ├── ch2.html
    ├── folio_dict.json      # 100%-coverage offline dictionary for this book
    └── folio_sents.json     # Cross-chapter bilingual sentence concordance
```

Read [references/schema.md](references/schema.md) before authoring `manifest.json`, `chapters/*_pairs.json`, `custom_dict.json`, or `glossary.json`.

---

## End-to-End Workflow

Always execute these 5 phases in order. Do **not** skip visual PDF verification or `--strict` dictionary verification.

### Phase 1: Visual PDF Proofreading (When Working from a PDF)

Raw PDF text extraction silently drops footnote superscripts, merges running headers into sentences, mangles hyphenated line breaks, and loses italics. Render the target PDF pages to PNG images first:

```bash
python3 <SKILL_DIR>/scripts/render_pdf_pages.py source.pdf --start 1 --end 30 --out ./work/pages
```

Inspect the rendered PNGs directly (using `read_file` on batches of PNG pages alongside extracted `.txt`) to verify:
- Exact print page-turn boundaries (`page_break` between paragraphs vs inline `<span class="pg-mark" data-page="12">[p.12]</span>` mid-paragraph).
- Every italic word/phrase (`<em>...</em>` in both source and Chinese under-dot translation).
- Every footnote superscript (`<sup class="fn-ref" data-fn="1">[1]</sup>` at identical semantic positions in both `en` and `zh`) and multi-paragraph footnotes (`footnote` + `footnote_cont`).

### Phase 2: Author `manifest.json` and `chapters/*_pairs.json`

1. Follow the exact block schema in [references/schema.md](references/schema.md).
2. Translate directly from the verified source text in idiomatic, rigorous target prose. When an older published translation is available for reference, consult it on subtle passages and document genuine mistranslations in `bg_notes` cards (`"tag": "旧译勘误"`).
3. Keep `en` (the source-language HTML field, regardless of whether the source language is English, German, French, Japanese, or Latin) and `zh` (the target translation HTML field) aligned 1-to-1 per block.
4. For Japanese (`"source_lang": "ja"`), you may annotate kanji with `<ruby>啓蒙<rt>けいもう</rt></ruby>` — `<rt>` furigana is automatically excluded from text selection so mouse word-lookup works cleanly on the kanji headword.

### Phase 3: Validate Structural Parity

Run the standalone validator on each chapter or on `manifest.json`:

```bash
python3 <SKILL_DIR>/scripts/validate_chapter.py ./manifest.json
```

Fix all reported errors (unbalanced tags, mismatched inline `[p.X]` page markers, missing/duplicate Arabic page numbers, or mismatched footnote references) before proceeding.

### Phase 4: Build 100%-Coverage Offline Dictionary & Concordance

1. **First pass — discover any uncovered words**:
   ```bash
   python3 <SKILL_DIR>/scripts/build_dict.py ./manifest.json --out ./dist --export-missing ./work/missing.json
   ```
   - **For English (`source_lang: "en"`)**: `build_dict.py` automatically downloads/caches the MIT-licensed 770k-entry `ECDICT` (`~/.cache/bilingual-folio/ecdict.csv`) and typically achieves 98%–99.5% coverage immediately, leaving only rare proper nouns, foreign phrases, or author coinages in `missing.json`.
   - **For German, French, Japanese, Spanish, Italian, Russian, Korean, Latin, Greek, Arabic, etc.**: Either pass an external `.csv`/`.tsv`/`.json` dictionary via `--dict-file <path>`, or inspect `./work/missing.json` (which lists every unique word in the book with occurrence frequency and sample bilingual sentences) and populate `./custom_dict.json`.
   - **Tip — Inflection Auto-Expansion**: In `custom_dict.json`, list inflected/conjugated forms under `"x"` on the lemma entry (e.g., `"x": {"s": "Gesetze / Gesetzen"}` or `"x": {"c": "ist, sind, war, waren"}`); `build_dict.py` automatically creates reverse lemma-linked entries for every form so you never have to write repetitive inflection stubs by hand.

2. **Add book-specific terminology notes** in `./glossary.json` (key concepts, false friends, author-specific usages).

3. **Verify 100.00% coverage with `--strict`**:
   ```bash
   python3 <SKILL_DIR>/scripts/build_dict.py ./manifest.json --out ./dist --strict
   ```
   Do not ship a site until `--strict` exits with code `0` (`100.00%` word coverage).

### Phase 5: Build & Verify Static Website + Markdown Editions

```bash
python3 <SKILL_DIR>/scripts/build_folio.py ./manifest.json --out ./dist --md-out ./md --check-js
```

`build_folio.py` automatically verifies:
- Zero duplicate HTML `id` attributes,
- Zero invalid or duplicate `data-ak` annotation anchors,
- Zero broken internal `#anchor` links,
- Valid JavaScript syntax across all inlined `<script>` blocks (`--check-js`).

#### Incremental Chapter Updates (Preserving Existing Reader Highlights)

Reader highlights and notes anchor to `<main id="doc">` character offsets (`b0001:en`, `b0001:zh`, `fni-1:en`, etc.). Whenever you add Chapter 2+ to an already-deployed site, pass `--preserve-doc-from <previous_dist_dir>` so `build_folio.py` asserts byte-for-byte identity of `<main id="doc">` on all previously published chapters:

```bash
python3 <SKILL_DIR>/scripts/build_folio.py ./manifest.json --out ./dist_v2 --preserve-doc-from ./dist_v1 --check-js
```

---

## Deployment Notes

The generated `./dist/` directory is 100% static (`*.html`, `folio_dict*.json`, `folio_sents*.json`) and requires **no server runtime or database**:
- **GitHub Pages / Cloudflare Pages / Netlify / Vercel**: Publish `./dist/` directly.
- **Nginx / Caddy**: Serve `./dist/` with `gzip on;` (or `encode zstd gzip` in Caddy) and include `application/json` in `gzip_types` so the offline dictionary transfers in a fraction of a megabyte.
- **Local Preview**: Run `python3 -m http.server 8000 -d ./dist` (note: open via `http://localhost:8000` rather than `file://` so `fetch('folio_dict.json')` loads cleanly under browser CORS rules).
