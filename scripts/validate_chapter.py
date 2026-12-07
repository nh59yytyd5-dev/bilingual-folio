#!/usr/bin/env python3
"""Strict structural validator for bilingual-folio chapter JSON or manifest.json.

Checks:
1. Valid block `kind` values and required fields (`en`/`html`, `zh`/`zh_html`, `page`).
2. Balanced inline HTML tags in source text, translation, and `bg_notes` (both string and
   `{tag, term, body}` object formats).
3. Zero uninterpolated placeholders (`{pg(`, `{fn(`).
4. Exact inline page-marker parity (`data-page` in source vs `[p.X]` in translation)
   and consistency with `page_break` blocks (no duplicate or missing pages).
5. Exact footnote reference parity (`<sup class="fn-ref" data-fn="N">[N]</sup>` or `href="#fn-N"`)
   between source and translation, and 1-to-1 sequential matching with `footnote` blocks
   (supports both sequential chapter-wide numbering and per-page restarting `1` / `*` footnotes).

Usage:
    python3 scripts/validate_chapter.py <chapter_pairs.json | manifest.json>
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

VALID_KINDS = {
    "page_break",
    "chap_head",
    "heading",
    "subheading",
    "para",
    "blockquote",
    "dedication",
    "numbered_item",
    "sign",
    "footnote",
    "footnote_cont",
}

VOID_TAGS = {"br", "hr", "img", "col", "wbr"}
ALLOWED_TAGS = {
    "em",
    "strong",
    "b",
    "i",
    "u",
    "s",
    "sup",
    "sub",
    "span",
    "a",
    "code",
    "small",
    "abbr",
    "cite",
    "q",
    "ruby",
    "rt",
    "rp",
    "br",
    "hr",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "colgroup",
    "col",
}

RX_PG_DATA = re.compile(r'class="pg-mark"[^>]*data-page="([^"]+)"|data-page="([^"]+)"[^>]*class="pg-mark"')
RX_PG_TEXT = re.compile(r'<span\s+class="pg-mark"[^>]*>\[p\.([^\]]+)\]</span>')
RX_FN_REF = re.compile(
    r'<sup\s+class="fn-ref"\s+data-fn="([^"]+)"[^>]*>\[[^\]]+\]</sup>|href="#fn-([A-Za-z0-9_*-]+)"'
)
RX_UNINTERP = re.compile(r"\{(?:pg|fn)\s*\(")


class TagBalanceChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.errors: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t not in ALLOWED_TAGS:
            self.errors.append(f"disallowed HTML tag <{t}>")
        if t not in VOID_TAGS:
            self.stack.append(t)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t not in ALLOWED_TAGS:
            self.errors.append(f"disallowed HTML tag <{t}/>")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in VOID_TAGS:
            return
        if not self.stack:
            self.errors.append(f"unexpected closing tag </{t}>")
            return
        top = self.stack.pop()
        if top != t:
            self.errors.append(f"mismatched tag <{top}> ... </{t}>")

    def finish(self) -> list[str]:
        self.close()
        if self.stack:
            self.errors.append(f"unclosed tag(s): {', '.join(f'<{t}>' for t in self.stack)}")
        return self.errors


def check_html_fragment(text: str, label: str, errors: list[str]) -> None:
    if not isinstance(text, str):
        errors.append(f"{label}: expected string, got {type(text).__name__}")
        return
    if RX_UNINTERP.search(text):
        errors.append(f"{label}: contains uninterpolated {{pg(...)}} or {{fn(...)}} placeholder")
    checker = TagBalanceChecker()
    try:
        checker.feed(text)
        for err in checker.finish():
            errors.append(f"{label}: {err}")
    except Exception as exc:
        errors.append(f"{label}: HTML parse error: {exc}")


def load_chapter_blocks(chap_meta: dict, base_dir: Path) -> list[dict]:
    if "pairs" in chap_meta:
        p = (base_dir / chap_meta["pairs"]).resolve()
        return json.loads(p.read_text(encoding="utf-8"))
    if "en_blocks" in chap_meta and "zh_blocks" in chap_meta:
        en_list = json.loads((base_dir / chap_meta["en_blocks"]).read_text(encoding="utf-8"))
        zh_list = json.loads((base_dir / chap_meta["zh_blocks"]).read_text(encoding="utf-8"))
        if len(en_list) != len(zh_list):
            raise ValueError(f"en_blocks ({len(en_list)}) != zh_blocks ({len(zh_list)})")
        merged = []
        for idx, (eb, zb) in enumerate(zip(en_list, zh_list)):
            if eb.get("kind") != zb.get("kind"):
                raise ValueError(f"block #{idx} kind mismatch: {eb.get('kind')} vs {zb.get('kind')}")
            row = dict(eb)
            if "zh" in zb:
                row["zh"] = zb["zh"]
            elif "zh_html" in zb:
                row["zh"] = zb["zh_html"]
            if "bg_notes" in zb:
                row["bg_notes"] = zb["bg_notes"]
            merged.append(row)
        return merged
    raise ValueError("Chapter metadata must specify 'pairs' or ('en_blocks' + 'zh_blocks').")


def extract_fn_refs(html_str: str) -> list[str]:
    return [(m[0] or m[1]).strip() for m in RX_FN_REF.findall(html_str)]


def validate_blocks(blocks: list[dict], label: str) -> tuple[list[str], dict]:
    errors: list[str] = []
    if not isinstance(blocks, list) or not blocks:
        return [f"{label}: chapter block list is empty or not a JSON array"], {}

    page_breaks: list[str] = []
    inline_pages_en: list[str] = []
    fn_refs_seq: list[tuple[str, str]] = []
    fn_defs_seq: list[str] = []
    seen_ids: set[str] = set()
    commentary_count = 0

    for idx, b in enumerate(blocks):
        loc = f"{label}[#{idx}]"
        if not isinstance(b, dict):
            errors.append(f"{loc}: block must be an object")
            continue
        kind = b.get("kind")
        if kind not in VALID_KINDS:
            errors.append(f"{loc}: unknown kind {kind!r} (allowed: {sorted(VALID_KINDS)})")
            continue

        if kind == "page_break":
            if "page" not in b or not str(b["page"]).strip():
                errors.append(f"{loc} (page_break): missing 'page' field")
            else:
                page_breaks.append(str(b["page"]).strip().lower())
            continue

        if "id" in b and b["id"]:
            bid = str(b["id"])
            if bid in seen_ids:
                errors.append(f"{loc}: duplicate explicit block id {bid!r}")
            seen_ids.add(bid)

        en = b.get("en") if "en" in b else b.get("html", "")
        zh = b.get("zh") if "zh" in b else b.get("zh_html", "")
        if not str(en).strip():
            errors.append(f"{loc} ({kind}): empty 'en' (source text)")
        if not str(zh).strip():
            errors.append(f"{loc} ({kind}): empty 'zh' (target translation)")

        check_html_fragment(str(en), f"{loc}.en", errors)
        check_html_fragment(str(zh), f"{loc}.zh", errors)

        for n_i, note in enumerate(b.get("bg_notes") or []):
            commentary_count += 1
            if isinstance(note, dict):
                if "term" in note and note["term"]:
                    check_html_fragment(str(note["term"]), f"{loc}.bg_notes[{n_i}].term", errors)
                check_html_fragment(str(note.get("body", "")), f"{loc}.bg_notes[{n_i}].body", errors)
                if not str(note.get("body", "")).strip():
                    errors.append(f"{loc}.bg_notes[{n_i}]: empty 'body'")
            else:
                check_html_fragment(str(note), f"{loc}.bg_notes[{n_i}]", errors)

        pg_en = [(m[0] or m[1]).strip().lower() for m in RX_PG_DATA.findall(str(en))]
        pg_zh_text = [m.strip().lower() for m in RX_PG_TEXT.findall(str(zh))]
        if pg_en != pg_zh_text:
            errors.append(
                f"{loc} ({kind}): inline page-mark mismatch: source data-page={pg_en} vs translation [p.X]={pg_zh_text}"
            )
        inline_pages_en.extend(pg_en)

        if kind == "footnote":
            fn_num = b.get("num") if "num" in b else b.get("fn_num")
            if fn_num is None or str(fn_num).strip() == "":
                errors.append(f"{loc} (footnote): missing 'num' field")
            else:
                fn_defs_seq.append(str(fn_num).strip())
        elif kind != "footnote_cont":
            refs_e = extract_fn_refs(str(en))
            refs_z = extract_fn_refs(str(zh))
            if refs_e != refs_z:
                errors.append(
                    f"{loc} ({kind}): footnote ref mismatch between source {refs_e} and translation {refs_z}"
                )
            for r in refs_e:
                fn_refs_seq.append((loc, r))

    all_marked_pages = page_breaks + inline_pages_en
    seen_pg: set[str] = set()
    dup_pg: list[str] = []
    for p in all_marked_pages:
        if p in seen_pg and p not in dup_pg:
            dup_pg.append(p)
        seen_pg.add(p)
    if dup_pg:
        errors.append(
            f"{label}: duplicate page marker(s) across page_break and inline pg-mark: {dup_pg}"
        )

    arabic_pages = sorted({int(p) for p in all_marked_pages if p.isdigit()})
    if len(arabic_pages) >= 2:
        expected = list(range(arabic_pages[0], arabic_pages[-1] + 1))
        missing_arabic = [p for p in expected if p not in arabic_pages]
        if missing_arabic:
            errors.append(
                f"{label}: missing Arabic page marker(s) in range {arabic_pages[0]}..{arabic_pages[-1]}: {missing_arabic}"
            )

    # Sequential footnote alignment (supports both globally unique and per-page restarting footnote numbers)
    cur = 0
    for loc, ref_num in fn_refs_seq:
        found = None
        for j in range(cur, len(fn_defs_seq)):
            if fn_defs_seq[j] == ref_num:
                found = j
                break
        if found is None:
            errors.append(f"{loc}: footnote ref [{ref_num}] has no matching subsequent footnote block")
        else:
            if found > cur:
                skipped = fn_defs_seq[cur:found]
                errors.append(f"{label}: unreferenced footnote block(s) {skipped} skipped before [{ref_num}]")
            cur = found + 1
    if cur < len(fn_defs_seq):
        errors.append(f"{label}: orphan trailing footnote block(s) never referenced: {fn_defs_seq[cur:]}")

    stats = {
        "blocks": len(blocks),
        "pages": len(seen_pg),
        "page_breaks": len(page_breaks),
        "inline_pg_marks": len(inline_pages_en),
        "footnotes": len(fn_defs_seq),
        "commentary_cards": commentary_count,
    }
    return errors, stats


def main() -> int:
    ap = argparse.ArgumentParser(description="Validate bilingual-folio chapter pairs.json or manifest.json.")
    ap.add_argument("target", type=Path, help="Path to chapter *_pairs.json or project manifest.json")
    args = ap.parse_args()

    target = args.target.expanduser().resolve()
    if not target.is_file():
        print(f"Error: file not found: {target}", file=sys.stderr)
        return 1

    data = json.loads(target.read_text(encoding="utf-8"))
    all_errors: list[str] = []

    if isinstance(data, dict) and "chapters" in data:
        base_dir = target.parent
        ready_count = 0
        for ch in data["chapters"]:
            if ch.get("ready", True) is False:
                print(f"SKIP [{ch.get('key', '?')}] (ready=false)")
                continue
            ready_count += 1
            key = ch.get("key") or ch.get("filename") or "chapter"
            try:
                blocks = load_chapter_blocks(ch, base_dir)
            except Exception as exc:
                all_errors.append(f"{key}: failed to load blocks: {exc}")
                continue
            errs, stats = validate_blocks(blocks, key)
            all_errors.extend(errs)
            status = "PASS" if not errs else f"FAIL ({len(errs)} error(s))"
            print(
                f"{status} [{key}]: {stats.get('blocks', 0)} blocks, "
                f"{stats.get('pages', 0)} pages, {stats.get('footnotes', 0)} footnotes, "
                f"{stats.get('commentary_cards', 0)} commentary notes"
            )
        if ready_count == 0:
            print("Warning: no ready chapters found in manifest.json")
    elif isinstance(data, list):
        errs, stats = validate_blocks(data, target.name)
        all_errors.extend(errs)
        status = "PASS" if not errs else f"FAIL ({len(errs)} error(s))"
        print(
            f"{status} [{target.name}]: {stats.get('blocks', 0)} blocks, "
            f"{stats.get('pages', 0)} pages, {stats.get('footnotes', 0)} footnotes, "
            f"{stats.get('commentary_cards', 0)} commentary notes"
        )
    else:
        print("Error: input JSON must be a chapter block array or a manifest.json object.", file=sys.stderr)
        return 1

    if all_errors:
        print("\nValidation errors:", file=sys.stderr)
        for e in all_errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
