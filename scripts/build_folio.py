#!/usr/bin/env python3
"""Build self-contained bilingual reading website + Markdown editions from manifest.json.

Features:
- Multilingual side-by-side HTML edition (`en`, `de`, `fr`, `ja`, `es`, `it`, `pt`, `ru`,
  `ko`, `la`, `el`, `ar`, etc.) with per-chapter optional language overrides.
- Zero external CSS/JS runtime dependencies: inlines `reader.{css,js}`, `annotate.{css,js}`,
  and `lang_study.{css,js}` driven by `window.FOLIO_CFG`.
- Generates pure-translation and bilingual Markdown editions (`*_译文.md`, `*_对照.md`).
- Built-in integrity checks: zero duplicate HTML `id`s, valid `data-ak` keys, zero broken `#`
  anchors, optional `--preserve-doc-from` `<main id="doc">` byte-identity verification for
  incremental chapter additions, and optional `--check-js` via Node.js.

Usage:
    python3 scripts/build_folio.py <manifest.json> [--out ./dist] [--md-out ./md] [--check-js]
"""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = SKILL_ROOT / "assets"

LANG_META = {
    "en": {"name": "英文", "study": "英语", "rtl": False},
    "de": {"name": "德文", "study": "德语", "rtl": False},
    "fr": {"name": "法文", "study": "法语", "rtl": False},
    "ja": {"name": "日文", "study": "日语", "rtl": False},
    "es": {"name": "西文", "study": "西语", "rtl": False},
    "it": {"name": "意文", "study": "意语", "rtl": False},
    "pt": {"name": "葡文", "study": "葡语", "rtl": False},
    "ru": {"name": "俄文", "study": "俄语", "rtl": False},
    "ko": {"name": "韩文", "study": "韩语", "rtl": False},
    "nl": {"name": "荷文", "study": "荷语", "rtl": False},
    "la": {"name": "拉丁文", "study": "拉丁语", "rtl": False},
    "el": {"name": "希腊文", "study": "希腊语", "rtl": False},
    "ar": {"name": "阿文", "study": "阿语", "rtl": True},
    "he": {"name": "希伯来文", "study": "希伯来语", "rtl": True},
    "fa": {"name": "波斯文", "study": "波斯语", "rtl": True},
    "lzh": {"name": "文言原文", "study": "古汉语", "rtl": False},
}

TAG_CLASS = {
    "思想史背景": "t-case",
    "历史背景": "t-case",
    "案例背景": "t-case",
    "方法论辨析": "t-rule",
    "法理辨析": "t-rule",
    "制度规则": "t-rule",
    "核心概念": "t-theory",
    "术语精解": "t-theory",
    "理论脉络": "t-theory",
    "逻辑与科学": "t-fin",
    "语法与句法": "t-fin",
    "结构拆解": "t-fin",
    "背景彩蛋": "t-culture",
    "修辞与典故": "t-culture",
    "文献典故": "t-culture",
    "旧译勘误": "t-comp",
    "译注辨析": "t-comp",
    "版本校勘": "t-comp",
}
FALLBACK_TAG_CLASSES = ["t-theory", "t-rule", "t-case", "t-comp", "t-fin", "t-culture"]

RX_FN_REF = re.compile(
    r'<sup\s+class="fn-ref"\s+data-fn="([^"]+)"[^>]*>\[([^\]]+)\]</sup>|'
    r'<sup\s+class="fn-ref"[^>]*>\s*<a\s+href="#fn-([^"]+)"[^>]*>\[([^\]]+)\]</a>\s*</sup>'
)
RX_PG_DATA = re.compile(r'data-page="([^"]+)"')
RX_VALID_AK = re.compile(r"^(b\d{4}|fni-\d{1,3}):(en|zh|bg\d{1,2})$")


def esc(s: object) -> str:
    return html.escape(str(s or ""), quote=True)


def strip_tags(s: str) -> str:
    s = re.sub(r"<(?:rt|rp)\b[^>]*>.*?</(?:rt|rp)>", "", s or "", flags=re.I | re.S)
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def strip_toc_title(s: str) -> str:
    s = RX_FN_REF.sub("", s or "")
    s = re.sub(r'<span\s+class="pg-mark"[^>]*>.*?</span>', "", s, flags=re.I | re.S)
    return re.sub(r"\s+", " ", strip_tags(s)).strip()


def safe_inline_json(obj: object) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def load_chapter_blocks(chap_meta: dict, base_dir: Path) -> list[dict]:
    if "pairs" in chap_meta:
        blocks = json.loads((base_dir / chap_meta["pairs"]).read_text(encoding="utf-8"))
    elif "en_blocks" in chap_meta and "zh_blocks" in chap_meta:
        en_list = json.loads((base_dir / chap_meta["en_blocks"]).read_text(encoding="utf-8"))
        zh_list = json.loads((base_dir / chap_meta["zh_blocks"]).read_text(encoding="utf-8"))
        if len(en_list) != len(zh_list):
            raise ValueError(f"{chap_meta.get('key')}: en_blocks ({len(en_list)}) != zh_blocks ({len(zh_list)})")
        blocks = []
        for eb, zb in zip(en_list, zh_list):
            row = dict(eb)
            row["en"] = eb.get("en") if "en" in eb else eb.get("html", "")
            row["zh"] = zb.get("zh") if "zh" in zb else zb.get("zh_html", "")
            if "bg_notes" in zb:
                row["bg_notes"] = zb["bg_notes"]
            blocks.append(row)
    else:
        raise ValueError(f"Chapter {chap_meta.get('key')} missing 'pairs' or 'en_blocks'+'zh_blocks'")

    seq = 0
    assigned = []
    for b in blocks:
        row = dict(b)
        row["en"] = str(row.get("en") if "en" in row else row.get("html", ""))
        row["zh"] = str(row.get("zh") if "zh" in row else row.get("zh_html", ""))
        seq += 1
        raw_id = str(row.get("id") or "")
        if not re.match(r"^b\d{4}$", raw_id):
            row["id"] = f"b{seq:04d}"
        assigned.append(row)
    return assigned


def extract_fn_nums(html_str: str) -> list[str]:
    return [(m[0] or m[2]).strip() for m in RX_FN_REF.findall(html_str)]


def collect_and_map_footnotes(blocks: list[dict], chap_key: str) -> tuple[list[dict], dict[str, list[int]]]:
    fns: list[dict] = []
    for b in blocks:
        k = b["kind"]
        if k == "footnote":
            fn_num = str(b.get("num") if "num" in b else b.get("fn_num", "")).strip()
            fns.append(
                {
                    "num": fn_num,
                    "ids": [b["id"]],
                    "en": [b["en"]],
                    "zh": [b["zh"]],
                    "bg": list(b.get("bg_notes") or []),
                }
            )
        elif k == "footnote_cont":
            if not fns:
                raise ValueError(f"{chap_key}: footnote_cont block {b['id']} without preceding footnote")
            f = fns[-1]
            f["ids"].append(b["id"])
            f["en"].append(b["en"])
            f["zh"].append(b["zh"])
            f["bg"].extend(b.get("bg_notes") or [])

    refs: dict[str, list[int]] = {}
    cur = 0
    for b in blocks:
        if b["kind"] in ("footnote", "footnote_cont", "page_break"):
            continue
        nums_en = extract_fn_nums(b["en"])
        nums_zh = extract_fn_nums(b["zh"])
        if nums_en != nums_zh:
            raise ValueError(f"{chap_key} {b['id']}: footnote ref mismatch: source={nums_en} vs zh={nums_zh}")
        for n in nums_en:
            j = next((idx for idx in range(cur, len(fns)) if fns[idx]["num"] == n), None)
            if j is None:
                raise ValueError(f"{chap_key} {b['id']}: footnote ref [{n}] has no matching footnote block")
            refs.setdefault(b["id"], []).append(j)
            fns[j]["ref_block"] = b["id"]
            cur = j + 1

    if cur != len(fns) or any("ref_block" not in f for f in fns):
        raise ValueError(f"{chap_key}: {len(fns) - cur} footnote block(s) were not matched to body references")
    return fns, refs


def link_sups(h: str, seqs: list[int], side: str) -> str:
    it = iter(seqs)

    def rep(m: re.Match) -> str:
        s = next(it)
        num = (m.group(1) or m.group(3)).strip()
        disp = (m.group(2) or m.group(4)).strip()
        return (
            f'<sup class="fn-ref"><a href="#fni-{s + 1}" id="fnref-{s + 1}-{side}" '
            f'title="原注 {esc(num)}">[{esc(disp)}]</a></sup>'
        )

    return RX_FN_REF.sub(rep, h or "")


def tag_css_class(tag: str) -> str:
    if tag in TAG_CLASS:
        return TAG_CLASS[tag]
    h = sum(ord(c) for c in tag) % len(FALLBACK_TAG_CLASSES)
    return FALLBACK_TAG_CLASSES[h]


def render_bg_cards(notes: list, owner: str, pg: str, bg_label: str) -> str:
    if not notes:
        return ""
    out = []
    for i, raw_n in enumerate(notes):
        if isinstance(raw_n, dict):
            tag = str(raw_n.get("tag") or "译注导读")
            term = str(raw_n.get("term") or "")
            body = str(raw_n.get("body") or "")
        else:
            tag = "译注导读"
            term = ""
            body = str(raw_n)
        cls = tag_css_class(tag)
        out.append(
            f'<aside class="bg {cls}"><div class="bg-h"><span class="bg-tag">{esc(tag)}</span>'
            f'<span class="bg-term">{term}</span><span class="bg-lab">{esc(bg_label)}</span></div>'
            f'<div class="bg-b" data-ak="{owner}:bg{i}">{body}</div></aside>'
        )
    return f'<div class="bgs" data-pg="{esc(pg)}">{"".join(out)}</div>'


def wrap_block_html(kind: str, h: str) -> str:
    stripped = (h or "").lstrip()
    if stripped.startswith("<table"):
        return h
    if kind == "chap_head":
        return f'<h1 class="ct">{h}</h1>'
    if kind == "heading":
        return f"<h2>{h}</h2>"
    if kind == "subheading":
        return f'<h3 class="sec2">{h}</h3>'
    if kind == "dedication":
        return f'<blockquote class="dedic">{h}</blockquote>'
    if kind == "blockquote":
        return f"<blockquote>{h}</blockquote>"
    if kind == "sign":
        return f'<p class="sign">{h}</p>'
    if kind == "numbered_item":
        return f'<p class="item">{h}</p>'
    return f"<p>{h}</p>"


def build_chap_nav(chapters: list[dict], cur_key: str) -> str:
    if len(chapters) <= 1:
        return ""
    items = []
    for idx, ch in enumerate(chapters):
        key = ch.get("key") or f"ch{idx + 1}"
        fname = ch.get("filename") or ("index.html" if idx == 0 else f"{key}.html")
        href = "./" if fname == "index.html" else fname
        label = ch.get("nav_label") or ch.get("title_zh") or key
        ready = ch.get("ready", True) is not False
        if key == cur_key:
            items.append(f'<a href="{esc(href)}" class="on" aria-current="page">{esc(label)}</a>')
        elif ready:
            items.append(f'<a href="{esc(href)}">{esc(label)}</a>')
        else:
            pend_tip = ch.get("pending_note") or "后续上线"
            items.append(f'<span class="pend" title="{esc(pend_tip)}">{esc(label)}</span>')
    return '<nav class="chap" aria-label="全书章节"><span class="lb">全书章节：</span>' + "".join(items) + "</nav>"


def build_pager(chapters: list[dict], cur_idx: int) -> str:
    ready_indices = [i for i, c in enumerate(chapters) if c.get("ready", True) is not False]
    if cur_idx not in ready_indices or len(ready_indices) <= 1:
        return ""
    pos = ready_indices.index(cur_idx)
    links = []
    if pos > 0:
        pi = ready_indices[pos - 1]
        pch = chapters[pi]
        pf = pch.get("filename") or ("index.html" if pi == 0 else f"{pch.get('key', f'ch{pi+1}')}.html")
        phref = "./" if pf == "index.html" else pf
        plabel = pch.get("nav_label") or pch.get("title_zh") or f"第 {pi + 1} 章"
        links.append(f'<a class="pv" href="{esc(phref)}">← 上一章：{esc(plabel)}</a>')
    if pos + 1 < len(ready_indices):
        ni = ready_indices[pos + 1]
        nch = chapters[ni]
        nf = nch.get("filename") or ("index.html" if ni == 0 else f"{nch.get('key', f'ch{ni+1}')}.html")
        nhref = "./" if nf == "index.html" else nf
        nlabel = nch.get("nav_label") or nch.get("title_zh") or f"第 {ni + 1} 章"
        links.append(f'<a class="nx" href="{esc(nhref)}">下一章：{esc(nlabel)} →</a>')
    return f'<nav class="pager" aria-label="章节翻页">{"".join(links)}</nav>' if links else ""


def render_chapter_html(
    manifest: dict,
    chapters: list[dict],
    chap_idx: int,
    blocks: list[dict],
    assets: dict[str, str],
    multi_lang: bool,
) -> tuple[str, set[str], int]:
    ch = chapters[chap_idx]
    slug = re.sub(r"[^A-Za-z0-9_-]", "-", str(manifest.get("slug") or "folio")).strip("-") or "folio"
    chap_key = str(ch.get("key") or f"ch{chap_idx + 1}")

    src_lang_full = str(ch.get("source_lang") or manifest.get("source_lang") or "en")
    src_lang = src_lang_full.lower().split("-")[0]
    tgt_lang = str(ch.get("target_lang") or manifest.get("target_lang") or "zh-CN")
    lmeta = LANG_META.get(src_lang, {"name": "原文", "study": "外语", "rtl": False})
    src_name = str(ch.get("source_name") or manifest.get("source_name") or lmeta["name"])
    tgt_name = str(ch.get("target_name") or manifest.get("target_name") or "中文")
    study_name = str(ch.get("study_name") or manifest.get("study_name") or lmeta["study"])
    is_rtl = bool(ch.get("rtl", lmeta["rtl"]))
    dir_attr = ' dir="rtl"' if is_rtl else ""

    bg_label = str(manifest.get("commentary_label") or "译者背景导读 · 非原书正文")
    book_zh = str(manifest.get("title_zh") or "双语读本")
    book_src = str(ch.get("book_title_src") or manifest.get("title_src") or manifest.get("title_en") or "")
    author_zh = str(ch.get("author_zh") or manifest.get("author_zh") or "")
    author_src = str(ch.get("author_src") or manifest.get("author_src") or manifest.get("author_en") or "")

    chap_title_zh = str(ch.get("title_zh") or book_zh)
    chap_title_src = str(ch.get("title_src") or ch.get("title_en") or book_src)

    fns, refs = collect_and_map_footnotes(blocks, chap_key)

    has_explicit_toc = any(
        b.get("toc") or b.get("toc_lv")
        for b in blocks
        if b.get("kind") not in ("footnote", "footnote_cont", "page_break")
    )

    rows: list[str] = []
    toc_opts: list[str] = []
    toc_items: list[str] = []
    toc_js: list[dict] = []
    all_pages: set[str] = set()

    first_pg = ""
    for b in blocks:
        if b.get("page") is not None and str(b.get("page")).strip():
            first_pg = str(b["page"]).strip()
            break
    page = str(ch.get("init_page") or first_pg or "1")
    sec_title = ""
    sec_of_fn: dict[int, str] = {}

    for b in blocks:
        bid, k = b["id"], b["kind"]
        if k in ("footnote", "footnote_cont"):
            continue
        start_page = str(b.get("page") or page)
        if k == "page_break":
            page = start_page = str(b["page"])
            all_pages.add(page.lower())
        else:
            pms = RX_PG_DATA.findall(b["en"])
            for pm in pms:
                all_pages.add(pm.lower())
            if pms:
                page = pms[-1]

        toc_meta = b.get("toc")
        toc_lv = b.get("toc_lv")
        auto_lv = {"chap_head": 1, "heading": 2, "subheading": 3}.get(k) if (not has_explicit_toc and toc_meta is not False) else None

        if toc_meta or toc_lv or auto_lv:
            if isinstance(toc_meta, list) and len(toc_meta) == 3:
                zt, et, lv = str(toc_meta[0]), str(toc_meta[1]), int(toc_meta[2])
            else:
                lv = int(toc_lv or auto_lv or 2)
                zt, et = strip_toc_title(b["zh"]), strip_toc_title(b["en"])
            sec_title = zt
            pg_suffix = f"（p.{esc(start_page)}）" if start_page else ""
            toc_opts.append(f'<option value="#{bid}">{"　" * max(0, lv - 1)}{esc(zt)}{pg_suffix}</option>')
            toc_items.append(
                f'<li class="lv{min(3, max(1, lv))}"><a href="#{bid}">{esc(zt)}</a>'
                f'<span class="toc-en">{esc(et)}</span>'
                f'<span class="toc-pg">{f"p.{esc(start_page)}" if start_page else ""}</span></li>'
            )
            toc_js.append({"id": bid, "lv": lv, "t": zt, "e": et, "p": start_page})

        if k == "page_break":
            rows.append(f'<div class="pg" data-page="{esc(page)}"><span>p.{esc(page)}</span></div>')
            continue

        seqs = refs.get(bid, [])
        en_h = wrap_block_html(k, link_sups(b["en"], seqs, "en"))
        zh_h = wrap_block_html(k, link_sups(b["zh"], seqs, "zh"))
        rows.append(
            f'<div class="row k-{k}" id="{bid}" data-pg="{esc(start_page)}">'
            f'<div class="en" lang="{esc(src_lang_full)}"{dir_attr} data-ak="{bid}:en">{en_h}</div>'
            f'<div class="zh" lang="{esc(tgt_lang)}" data-ak="{bid}:zh">{zh_h}</div></div>'
        )

        for s in seqs:
            f = fns[s]
            fid = f"fni-{s + 1}"
            sec_of_fn[s] = sec_title
            for fn_en_seg in f["en"]:
                for pm in RX_PG_DATA.findall(fn_en_seg):
                    all_pages.add(pm.lower())
            en_f = "\n".join(f"<p>{x}</p>" for x in f["en"])
            zh_f = "\n".join(f"<p>{x}</p>" for x in f["zh"])
            rows.append(
                f'<div class="fnbox" id="{fid}" data-pg="{esc(page)}"><div class="fn-h">原注 [{esc(f["num"])}]'
                f'<span class="fn-case">{esc(sec_title)}</span><a class="fn-back" href="#{bid}" title="回到引用段落">↩</a></div>'
                f'<div class="row k-fn"><div class="en" lang="{esc(src_lang_full)}"{dir_attr} data-ak="{fid}:en">{en_f}</div>'
                f'<div class="zh" lang="{esc(tgt_lang)}" data-ak="{fid}:zh">{zh_f}</div></div>'
                f'{render_bg_cards(f["bg"], fid, page, bg_label)}</div>'
            )

        bg_html = render_bg_cards(b.get("bg_notes") or [], bid, page, bg_label)
        if bg_html:
            rows.append(bg_html)

    n_bg = sum(len(b.get("bg_notes") or []) for b in blocks)
    n_para = sum(1 for b in blocks if b["kind"] not in ("page_break", "footnote", "footnote_cont"))

    pg_range = str(ch.get("page_range") or "")
    if not pg_range and all_pages:
        arabic = sorted(int(p) for p in all_pages if p.isdigit())
        if arabic:
            pg_range = f"{arabic[0]}–{arabic[-1]}" if arabic[0] != arabic[-1] else str(arabic[0])
    pg_placeholder = f"原书页 ({pg_range})" if pg_range else "原书页码"
    pg_err = f"请输入本章收录范围内的有效原书页码（{pg_range}）" if pg_range else "请输入本页收录范围内的有效原书页码"

    brand = str(manifest.get("brand_label") or f"{book_zh} · 双语对照")
    doc_title = (
        f"{book_zh} · {chap_title_zh}"
        if chap_title_zh and chap_title_zh != book_zh
        else f"{book_zh} · {tgt_name}{src_name}双语对照"
    )
    h1_zh = f"《{esc(book_zh)}》{esc(chap_title_zh)}" if chap_title_zh != book_zh else f"《{esc(book_zh)}》"
    h1_html = f'<h1>{h1_zh}{f"<span class=\"en\">{esc(chap_title_src)}</span>" if chap_title_src else ""}</h1>'

    source_html = str(
        ch.get("source_html")
        or manifest.get("source_html")
        or f"{esc(author_src + ', ' if author_src else '')}<i>{esc(book_src or book_zh)}</i>"
        + (f"（pp. {esc(pg_range)}）" if pg_range else "")
    )
    disclaimer_html = str(
        ch.get("disclaimer_html")
        or manifest.get("disclaimer_html")
        or f"<b>版本与译注说明</b>：本页对照 {source_html} 原文逐段校核精译；仅供学术研读与语言学习参考，如有歧义，<b>一律以{esc(src_name)}原文为准</b>。"
    )
    layout_note = str(
        ch.get("layout_note_html")
        or manifest.get("layout_note_html")
        or f"左栏为{esc(src_name)}原文，右栏为{esc(tgt_name)}译文（窄屏时自动上下排列），按原书自然段逐段严格对齐；"
        f"<code>[p.X]</code> 为原书页码切分点，可在顶栏输入页码直接跳转。"
        f"译文栏带下加圆点着重号处对应原文斜体或着重强调；标有“{esc(bg_label)}”的卡片可使用顶栏开关一键显示或隐藏。"
    )
    study_note = (
        "<b>本地批注</b>：选中正文或导读文字，可用五色高亮、红色划线、写笔记，或连同出处与原书页码一起复制；下次打开自动回到上次阅读位置，所有标记仅保存在本机浏览器本地。<br>"
        f"<b>顺手学{esc(study_name)}</b>：在{esc(src_name)}栏选中单词或短语可即时预览词义，点工具条“<b>查词</b>”查看<b>完整词典释义、原生语音朗读、词形还原、本书专译与全书双语原句例句</b>；"
        f"选中长句点“<b>学句</b>”可常速/慢速跟读并逐词拆解核心词汇。顶栏“<b>生词</b>”打开跨章节生词与好句本（支持遮住释义自测、导出 Markdown 与 Anki 词卡）。"
    )

    dict_fname = ch.get("dict_filename") or (
        f"folio_dict_{src_lang}.json" if multi_lang else manifest.get("dict_filename", "folio_dict.json")
    )
    sents_fname = ch.get("sents_filename") or (
        f"folio_sents_{src_lang}.json" if multi_lang else manifest.get("sents_filename", "folio_sents.json")
    )
    notes_key = f"folio-{slug}-{chap_key}-notes-v1"
    pos_key = f"folio-{slug}-{chap_key}-pos"
    vocab_key = f"folio-{slug}-{src_lang}-vocab-v1" if multi_lang else f"folio-{slug}-vocab-v1"

    chap_list_cfg = []
    for idx, c in enumerate(chapters):
        fn = c.get("filename") or ("index.html" if idx == 0 else f"{c.get('key', f'ch{idx+1}')}.html")
        href = "./" if fn == "index.html" else fn
        lbl = c.get("nav_label") or c.get("title_zh") or f"第 {idx + 1} 章"
        chap_list_cfg.append([href, lbl])

    folio_cfg = {
        "slug": slug,
        "chapKey": chap_key,
        "chapIdx": chap_idx,
        "chapTitle": chap_title_zh,
        "bookTitleZh": book_zh,
        "bookTitleEn": book_src or book_zh,
        "authorZh": author_zh,
        "authorEn": author_src,
        "sourceLang": src_lang_full,
        "targetLang": tgt_lang,
        "sourceLangName": src_name,
        "targetLangName": tgt_name,
        "modeKey": f"folio-{slug}-mode",
        "bgKey": f"folio-{slug}-bg",
        "notesKey": notes_key,
        "posKey": pos_key,
        "backupApp": f"folio-{slug}-{chap_key}",
        "vocabKey": vocab_key,
        "vocabApp": f"folio-{slug}-vocab",
        "autoDictKey": f"folio-{slug}-autodict",
        "dictUrl": dict_fname,
        "sentsUrl": sents_fname,
        "pageErr": pg_err,
        "chapters": chap_list_cfg,
        "toc": toc_js,
    }
    if ch.get("voices") or manifest.get("voices"):
        folio_cfg["voices"] = ch.get("voices") or manifest.get("voices")

    toc_details = (
        f'<details class="toc" open><summary>目录（点击小节可直接跳转）</summary><ul>{"".join(toc_items)}</ul></details>'
        if toc_items
        else ""
    )
    toc_select = (
        f'<select id="toc" aria-label="目录跳转"><option value="">目录跳转……</option>{"".join(toc_opts)}</select>'
        if toc_opts
        else ""
    )
    bg_toggle_html = '<label class="chk"><input type="checkbox" id="bgToggle" checked>背景导读</label>' if n_bg > 0 else ""

    fn_index_items = "".join(
        f'<li><a href="#fni-{s + 1}">原注 [{esc(f["num"])}]</a><span>{esc(sec_of_fn.get(s, ""))}</span></li>'
        for s, f in enumerate(fns)
    )
    fn_section = f'<section class="fnidx"><h3>原书脚注索引</h3><ol>{fn_index_items}</ol></section>' if fns else ""

    robots_meta = str(manifest.get("robots") or "index,follow")
    today_str = str(manifest.get("build_date") or date.today().isoformat())
    css_bundle = "\n".join([assets["reader.css"], assets["annotate.css"], assets["lang_study.css"]])

    page_html = f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="{esc(robots_meta)}">
<title>{esc(doc_title)}</title>
<style>{css_bundle}</style></head>
<body class="mode-bi">
<div class="bar"><b class="brand">{esc(brand)}</b>
{toc_select}
<span class="seg" role="group" aria-label="显示模式"><button data-mode="bi" class="on">对照</button><button data-mode="zh">仅{esc(tgt_name)}</button><button data-mode="en">仅{esc(src_name)}</button></span>
{bg_toggle_html}
<form id="pgForm"><input id="pgInput" type="text" placeholder="{esc(pg_placeholder)}" title="输入原书页码跳转"><button type="submit">跳转</button></form>
<span class="sp"></span>
<button type="button" id="bmBtn" class="nbb" title="为当前阅读位置加书签"><svg viewBox="0 0 12 16" aria-hidden="true"><path d="M1.5 1.2h9v13.4l-4.5-3.3-4.5 3.3z"/></svg><span class="lb">书签</span></button>
<button type="button" id="nbBtn" class="nbb" title="我的标记、笔记与书签">标记<span class="cnt">0</span></button>
<button type="button" id="esBtn" class="nbb" title="顺手学{esc(study_name)}：生词本、好句与全书查词">生词<span class="cnt">0</span></button></div>
<header class="pad">
{build_chap_nav(chapters, chap_key)}
{h1_html}
<div class="meta">{source_html}</div>
<div class="stats">{n_para} 个正文段落块 · {n_bg} 条译者导读 · {len(fns)} 条原书脚注</div>
<div class="note disc">{disclaimer_html}</div>
<div class="note">{layout_note}</div>
<div class="note">{study_note}</div>
{toc_details}
</header>
<main id="doc">
{chr(10).join(rows)}
</main>
{build_pager(chapters, chap_idx)}
{fn_section}
<footer>{disclaimer_html}<br>底本信息：{source_html}。<br>{esc(today_str)} · 由 <code>bilingual-folio</code> 双语精读引擎构建。</footer>
<div id="nbTb" class="nb-tb" role="toolbar" aria-label="标记工具" hidden><div class="r">
<button type="button" class="dot c-y" data-c="y" title="黄色高亮" aria-label="黄色高亮"></button>
<button type="button" class="dot c-g" data-c="g" title="绿色高亮" aria-label="绿色高亮"></button>
<button type="button" class="dot c-b" data-c="b" title="蓝色高亮" aria-label="蓝色高亮"></button>
<button type="button" class="dot c-p" data-c="p" title="粉色高亮" aria-label="粉色高亮"></button>
<button type="button" class="dot c-v" data-c="v" title="紫色高亮" aria-label="紫色高亮"></button>
<button type="button" class="dot c-u" data-c="u" title="红色划线" aria-label="红色划线">U</button>
<span class="vs"></span>
<button type="button" class="act dict" data-act="dict" hidden>查词</button>
<button type="button" class="act" data-act="note">笔记</button>
<button type="button" class="act" data-act="copy">复制</button>
<button type="button" class="act del" data-act="del">删除</button>
</div><div class="dp" title="点击查看全部词典释义与本书例句" hidden></div><div class="tn" title="点击编辑笔记" hidden></div></div>
<aside id="nbPanel" class="nb-panel" aria-label="我的标记、笔记与书签" hidden>
<div class="nb-head"><div class="nb-tabs"><button type="button" data-tab="hl" class="on">标记与笔记<span>0</span></button><button type="button" data-tab="bm">书签<span>0</span></button></div>
<button type="button" class="nb-x" title="关闭" aria-label="关闭">×</button></div>
<div class="nb-tools"><span class="nb-cf"><button type="button" class="all on" data-f="">全部</button><button type="button" class="c-y" data-f="y" title="只看黄色"></button><button type="button" class="c-g" data-f="g" title="只看绿色"></button><button type="button" class="c-b" data-f="b" title="只看蓝色"></button><button type="button" class="c-p" data-f="p" title="只看粉色"></button><button type="button" class="c-v" data-f="v" title="只看紫色"></button><button type="button" class="c-u" data-f="u" title="只看划线"></button></span>
<label><input type="checkbox" id="nbOnly">只看有笔记的</label>
<select id="nbSort" aria-label="排序"><option value="pos">按原书顺序</option><option value="time">按时间（新→旧）</option></select>
<input type="search" id="nbQ" placeholder="搜索标记原文与笔记"></div>
<div class="nb-list"></div>
<div class="nb-foot"><button type="button" data-io="md">导出 Markdown</button><button type="button" data-io="json">备份</button><button type="button" data-io="imp">导入备份</button><button type="button" data-io="clr" class="del">清空</button><input type="file" id="nbFile" accept=".json,application/json" hidden>
<small>标记只保存在本浏览器（键 {esc(notes_key)}）：换设备或清除网站数据前请点“备份”下载 JSON 文件，在别处用“导入备份”合并恢复。</small></div>
</aside>
<div id="nbModal" class="nb-modal" hidden><div class="nb-card" role="dialog" aria-modal="true" aria-label="笔记">
<div class="h">笔记</div><div class="q"></div>
<textarea id="nbText" placeholder="写下你的读书笔记……"></textarea>
<div class="btns"><button type="button" class="del" data-md="del">删除笔记</button><span class="sp"></span><small>⌘/Ctrl + Enter 保存</small><button type="button" data-md="cancel">取消</button><button type="button" class="pri" data-md="save">保存</button></div>
</div></div>
<div id="nbToast" class="nb-toast" role="status" aria-live="polite" hidden><span></span><button type="button" hidden></button></div>
<div id="esPop" class="es-pop" role="dialog" aria-label="{esc(study_name)}词句学习" hidden></div>
<aside id="esPanel" class="nb-panel es-panel" aria-label="生词本与{esc(study_name)}学习" hidden>
<div class="nb-head"><div class="nb-tabs"><button type="button" data-estab="words" class="on">生词本<span>0</span></button><button type="button" data-estab="sents">好句<span>0</span></button><button type="button" data-estab="dict">查词典</button></div>
<button type="button" class="nb-x" title="关闭" aria-label="关闭">×</button></div>
<div class="nb-tools"><label><input type="checkbox" id="esQuiz">遮住释义自测</label>
<select id="esSort" aria-label="生词排序"><option value="time">按加入时间</option><option value="az">按字母/词条排序</option><option value="chap">按全书章节</option></select>
<input type="search" id="esQ" placeholder="搜索生词、释义或例句…"></div>
<div class="nb-list"></div>
<div class="nb-foot"><button type="button" data-esio="md">导出 Markdown</button><button type="button" data-esio="anki">导出 Anki 词卡</button><button type="button" data-esio="json">备份</button><button type="button" data-esio="imp">导入</button><button type="button" data-esio="clr" class="del">清空</button><input type="file" id="esFile" accept=".json,application/json" hidden>
<small>生词本与好句保存在本浏览器（键 {esc(vocab_key)}，跨章自动汇总共享）；导出 Anki 词卡 (.tsv) 可直接导入 Anki、欧路词典或 Quizlet。</small></div>
</aside>
<script>window.FOLIO_CFG={safe_inline_json(folio_cfg)};</script>
<script>{assets["reader.js"]}</script>
<script>{assets["annotate.js"]}</script>
<script>{assets["lang_study.js"]}</script>
</body></html>
"""
    return page_html, all_pages, len(fns)


def html_to_md_line(h: str) -> str:
    s = h or ""
    s = re.sub(r"<rt\b[^>]*>(.*?)</rt>", r"(\1)", s, flags=re.I | re.S)
    s = re.sub(r"</?rp\b[^>]*>", "", s, flags=re.I)
    s = RX_FN_REF.sub(lambda m: f"[{m.group(2) or m.group(4)}]", s)
    s = re.sub(r'<span\s+class="pg-mark"[^>]*>\[(p\.[^\]]+)\]</span>', r" [\1] ", s, flags=re.I)
    s = re.sub(r"<br\s*/?>", " / ", s, flags=re.I)
    s = re.sub(r"</?(?:i|em)>", "*", s, flags=re.I)
    s = re.sub(r"</?(?:b|strong)>", "**", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"[ \t]{2,}", " ", s).strip()


def build_chapter_markdown(manifest: dict, ch: dict, blocks: list[dict], bilingual: bool) -> str:
    book_zh = str(manifest.get("title_zh") or "双语读本")
    chap_zh = str(ch.get("title_zh") or book_zh)
    chap_src = str(ch.get("title_src") or ch.get("title_en") or manifest.get("title_src") or "")
    bg_label = str(manifest.get("commentary_label") or "译者背景导读 · 非原书正文")

    fns, refs = collect_and_map_footnotes(blocks, str(ch.get("key") or "chapter"))
    title_line = f"# 《{book_zh}》{chap_zh}" if chap_zh != book_zh else f"# 《{book_zh}》"
    if bilingual and chap_src:
        title_line += f" ｜ {chap_src}"

    lines = [title_line, ""]
    md_head_prefix = {
        "chap_head": "## ",
        "heading": "### ",
        "subheading": "#### ",
    }

    for b in blocks:
        k = b["kind"]
        if k in ("footnote", "footnote_cont"):
            continue
        if k == "page_break":
            lines.append(f"\n---\n*`[p.{b['page']}]`*\n")
            continue

        en_m = html_to_md_line(b["en"])
        zh_m = html_to_md_line(b["zh"])
        pfx = md_head_prefix.get(k, "")

        if pfx:
            lines.append(f"{pfx}{zh_m} ｜ {en_m}" if bilingual else f"{pfx}{zh_m}")
        elif k in ("blockquote", "dedication"):
            if bilingual:
                lines.append(f"> {en_m}\n>\n> {zh_m}")
            else:
                lines.append(f"> {zh_m}")
        else:
            if bilingual:
                lines.append(f"{en_m}\n\n{zh_m}")
            else:
                lines.append(zh_m)
        lines.append("")

        for s in refs.get(b["id"], []):
            f = fns[s]
            en_f = " ".join(html_to_md_line(x) for x in f["en"])
            zh_f = " ".join(html_to_md_line(x) for x in f["zh"])
            if bilingual:
                lines.append(f"> **原注 [{f['num']}]** {en_f}\n>\n> **译注 [{f['num']}]** {zh_f}\n")
            else:
                lines.append(f"> **原注 [{f['num']}]** {zh_f}\n")

        for raw_n in b.get("bg_notes") or []:
            if isinstance(raw_n, dict):
                tag = raw_n.get("tag") or "译注导读"
                term = raw_n.get("term") or ""
                body = html_to_md_line(str(raw_n.get("body") or ""))
                head = f"【{bg_label} · {tag}】{html_to_md_line(term)}：" if term else f"【{bg_label} · {tag}】"
            else:
                head = f"【{bg_label}】"
                body = html_to_md_line(str(raw_n))
            lines.append(f"> {head}{body}\n")

    return "\n".join(lines).strip() + "\n"


def verify_rendered_html(fname: str, page_html: str, check_js: bool) -> None:
    # Strip <script> and <style> contents before scanning HTML attributes
    dom_only = re.sub(r"<script\b[^>]*>.*?</script>", "", page_html, flags=re.I | re.S)
    dom_only = re.sub(r"<style\b[^>]*>.*?</style>", "", dom_only, flags=re.I | re.S)

    ids = re.findall(r'\sid="([^"]+)"', dom_only)
    if len(ids) != len(set(ids)):
        dups = sorted({x for x in ids if ids.count(x) > 1})
        raise AssertionError(f"{fname}: duplicate HTML id(s): {dups}")

    aks = re.findall(r'data-ak="([^"]+)"', dom_only)
    if len(aks) != len(set(aks)):
        dups = sorted({x for x in aks if aks.count(x) > 1})
        raise AssertionError(f"{fname}: duplicate data-ak attribute(s): {dups}")
    bad_aks = [k for k in aks if not RX_VALID_AK.match(k)]
    if bad_aks:
        raise AssertionError(f"{fname}: invalid data-ak format(s) incompatible with annotate.js: {bad_aks[:5]}")

    id_set = set(ids)
    href_anchors = re.findall(r'href="#([^"]+)"', dom_only)
    broken = sorted({h for h in href_anchors if h not in id_set})
    if broken:
        raise AssertionError(f"{fname}: broken internal #anchor link(s): {broken}")

    if check_js:
        node = shutil.which("node")
        if not node:
            print("  (node not found on PATH; skipping `node --check` JS syntax check)")
            return
        scripts = re.findall(r"<script>([\s\S]*?)</script>", page_html)
        for idx, code in enumerate(scripts):
            with tempfile.NamedTemporaryFile("w", suffix=f"_{idx}.js", delete=False, encoding="utf-8") as tmp:
                tmp.write(code)
                tmp_path = Path(tmp.name)
            try:
                res = subprocess.run([node, "--check", str(tmp_path)], capture_output=True, text=True)
                if res.returncode != 0:
                    raise AssertionError(f"{fname} inline <script> #{idx} failed `node --check`:\n{res.stderr}")
            finally:
                tmp_path.unlink(missing_ok=True)


def extract_doc_inner(html_text: str) -> str:
    m = re.search(r'<main id="doc">([\s\S]*?)</main>', html_text)
    if not m:
        raise ValueError("Missing <main id=\"doc\">...</main>")
    return m.group(1)


def main() -> int:
    ap = argparse.ArgumentParser(description="Build bilingual-folio static website and Markdown files.")
    ap.add_argument("manifest", type=Path, help="Path to project manifest.json")
    ap.add_argument("--out", "-o", type=Path, default=None, help="HTML output directory (default: manifest out_dir or ./dist)")
    ap.add_argument("--md-out", type=Path, default=None, help="Optional Markdown output directory")
    ap.add_argument("--preserve-doc-from", type=Path, default=None, help="Verify <main id='doc'> byte-identity against previous site build")
    ap.add_argument("--check-js", action="store_true", help="Run `node --check` on every inlined <script> block")
    args = ap.parse_args()

    manifest_path = args.manifest.expanduser().resolve()
    if not manifest_path.is_file():
        print(f"Error: manifest not found: {manifest_path}", file=sys.stderr)
        return 1

    base_dir = manifest_path.parent
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    out_dir = args.out.expanduser().resolve() if args.out else (base_dir / manifest.get("out_dir", "dist")).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    md_dir: Path | None = None
    if args.md_out:
        md_dir = args.md_out.expanduser().resolve()
    elif manifest.get("md_dir"):
        md_dir = (base_dir / manifest["md_dir"]).resolve()
    if md_dir:
        md_dir.mkdir(parents=True, exist_ok=True)

    required_assets = [
        "reader.css",
        "reader.js",
        "annotate.css",
        "annotate.js",
        "lang_study.css",
        "lang_study.js",
    ]
    assets = {name: (ASSETS_DIR / name).read_text(encoding="utf-8") for name in required_assets}

    chapters = manifest.get("chapters") or []
    default_lang = (manifest.get("source_lang") or "en").lower().split("-")[0]
    ready_langs = {
        (ch.get("source_lang") or default_lang).lower().split("-")[0]
        for ch in chapters
        if ch.get("ready", True) is not False
    }
    multi_lang = len(ready_langs) > 1

    built_count = 0
    for idx, ch in enumerate(chapters):
        if ch.get("ready", True) is False:
            continue
        key = str(ch.get("key") or f"ch{idx + 1}")
        fname = str(ch.get("filename") or ("index.html" if idx == 0 else f"{key}.html"))
        blocks = load_chapter_blocks(ch, base_dir)

        page_html, pages, n_fn = render_chapter_html(manifest, chapters, idx, blocks, assets, multi_lang)
        verify_rendered_html(fname, page_html, check_js=args.check_js)

        if args.preserve_doc_from:
            prev_file = args.preserve_doc_from.expanduser().resolve() / fname
            if prev_file.is_file():
                old_inner = extract_doc_inner(prev_file.read_text(encoding="utf-8"))
                new_inner = extract_doc_inner(page_html)
                if old_inner != new_inner:
                    raise AssertionError(
                        f"{fname}: <main id='doc'> changed relative to {prev_file}! "
                        f"Existing user localStorage highlights would shift."
                    )
                print(f"  Verified <main id='doc'> 100% byte-identical with {prev_file}")

        out_file = out_dir / fname
        out_file.write_text(page_html, encoding="utf-8")
        built_count += 1
        print(
            f"Built {out_file.name}: {len(page_html) // 1024} KB, "
            f"{len(pages)} book pages, {n_fn} footnotes"
        )

        if md_dir:
            md_prefix = str(ch.get("md_prefix") or key)
            (md_dir / f"{md_prefix}_译文.md").write_text(
                build_chapter_markdown(manifest, ch, blocks, bilingual=False),
                encoding="utf-8",
            )
            (md_dir / f"{md_prefix}_双语对照.md").write_text(
                build_chapter_markdown(manifest, ch, blocks, bilingual=True),
                encoding="utf-8",
            )

    if str(manifest.get("robots", "")).startswith("noindex"):
        (out_dir / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")

    if built_count == 0:
        print("Warning: 0 chapters built (all chapters marked ready=false).", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
