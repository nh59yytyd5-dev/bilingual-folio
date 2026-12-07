#!/usr/bin/env python3
"""Build 100%-coverage offline dictionary and cross-chapter bilingual sentence concordance.

Supports English (`en`, powered out-of-the-box by MIT-licensed ECDICT + project overrides)
and all major world languages (`de`, `fr`, `ja`, `es`, `it`, `pt`, `ru`, `ko`, `la`, `el`,
`ar`, etc.) via `custom_dict.json`, `glossary.json`, optional `--dict-file` (CSV/TSV/JSON),
automatic reverse inflection expansion (`x`), and `--export-missing` for AI Agent authoring.

Usage:
    python3 scripts/build_dict.py <manifest.json> [--out ./dist] [--strict]
    python3 scripts/build_dict.py <manifest.json> --export-missing ./work/missing_words.json
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import os
import re
import sys
import unicodedata
import urllib.request
from collections import Counter
from pathlib import Path

ECDICT_URL = "https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv"
DEFAULT_CACHE_ECDICT = Path.home() / ".cache" / "bilingual-folio" / "ecdict.csv"

EX_LABELS = {
    "s": "复数",
    "p": "过去式",
    "d": "过去分词",
    "i": "现在分词",
    "3": "第三人称单数",
    "r": "比较级",
    "t": "最高级",
    "g": "词性/性数",
    "c": "变位/变格",
}

TAG_MAP = {
    "zk": "中考",
    "gk": "高考",
    "cet4": "四级",
    "cet6": "六级",
    "ky": "考研",
    "toefl": "TOEFL",
    "ielts": "IELTS",
    "gre": "GRE",
}

SCHOLARLY_LATIN_GLOSSARY = {
    "ad hoc": "［拉丁］特设的；临时专为某一情形拟定的。",
    "a priori": "［拉丁］先验的；先天的（独立于经验观察而确立的，与 a posteriori“后验的”相对）。",
    "a posteriori": "［拉丁］后验的；后天的（基于经验观察归纳确立的）。",
    "prima facie": "［拉丁］初步看来；表面上；乍一看。",
    "mutatis mutandis": "［拉丁］作必要变通后；细节作相应调整后。",
    "eo ipso": "［拉丁］即以其本身；正因如此。",
    "per se": "［拉丁］就其本身而言；本质上。",
    "inter alia": "［拉丁］除其他事项外；其中包括。",
    "status quo": "［拉丁］现状。",
    "de facto": "［拉丁］事实上的。",
    "de jure": "［拉丁］法律上的；名义上的。",
    "ex ante": "［拉丁］事前的。",
    "ex post": "［拉丁］事后的。",
    "op. cit.": "［拉丁学术缩略语 opere citato］前引书。",
    "loc. cit.": "［拉丁学术缩略语 loco citato］同上引书同处。",
    "ibid.": "［拉丁学术缩略语 ibidem］同上（紧接上一条引注的同一出处）。",
    "et al.": "［拉丁学术缩略语 et alii］等人。",
    "viz.": "［拉丁缩略语 videlicet］即；也就是。",
    "i.e.": "［拉丁缩略语 id est］亦即；换言之。",
    "e.g.": "［拉丁缩略语 exempli gratia］例如。",
    "cf.": "［拉丁学术缩略语 confer］参看；对比。",
    "cp.": "［学术缩略语 compare］参看；试比较。",
    "passim": "［拉丁学术用语］散见各处；全书随处可见。",
}

RX_RT_RP = re.compile(r"<(?:rt|rp)\b[^>]*>.*?</(?:rt|rp)>", re.I | re.S)
RX_PG_SPAN = re.compile(r'<span\s+class="pg-mark"[^>]*>.*?</span>', re.I | re.S)
RX_FN_SUP = re.compile(r'<sup\s+class="fn-ref"[^>]*>.*?</sup>', re.I | re.S)
RX_PG_DATA = re.compile(r'data-page="([^"]+)"')
RX_ABBR_PROTECT = re.compile(
    r"\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|cf|cp|viz|ibid|op|loc|lib|cit|vol|vols|ch|chap|sec|fig|no|nos|pp|ed|eds|trans|rev|art|abs|bzw|vgl|usw|ca|etc)\.",
    re.I,
)
RX_ELISION = re.compile(
    r"^(?:l|d|n|s|c|j|m|t|qu|jusqu|lorsqu|puisqu|dell|all|dall|nell|sull|un)'(.+)$",
    re.I,
)
RX_WORD_WESTERN = re.compile(r"[^\W\d_]+(?:[-'’\u2010][^\W\d_]+)*", re.UNICODE)
RX_JA_CHUNKS = re.compile(
    r"[\u4E00-\u9FFF\u3400-\u4DBF々ヶ]+|[\u30A0-\u30FFー]+|[\u3040-\u309F]{2,}|[A-Za-z]+",
    re.UNICODE,
)


def strip_accents(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def norm_key(s: str) -> str:
    s = (s or "").replace("’", "'").replace("‘", "'").replace("`", "'").replace("\u2010", "-")
    s = s.strip(" \t\r\n\"'“”‘’()（）[]«»‹›,;:!?，。；：！？")
    return re.sub(r"\s+", " ", s).strip().lower()


def clean_html_to_text(h: str) -> str:
    s = h or ""
    s = RX_RT_RP.sub("", s)
    s = RX_PG_SPAN.sub(" ", s)
    s = RX_FN_SUP.sub(" ", s)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"</(?:p|tr|li|div|h[1-6]|blockquote)>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def split_sentences(src_text: str, zh_text: str, src_lang: str) -> list[tuple[str, str]]:
    if not src_text:
        return []
    is_cjk = src_lang in ("ja", "zh", "lzh")
    if is_cjk:
        src_sents = [x.strip() for x in re.split(r"(?<=[。！？!?])", src_text) if x.strip()]
    else:
        protected = RX_ABBR_PROTECT.sub(lambda m: m.group(1) + "\u0000", src_text)
        protected = re.sub(r"\b(e\.g|i\.e|z\.B|d\.h|u\.a)\.", lambda m: m.group(1) + "\u0000", protected, flags=re.I)
        parts = re.split(r'(?<=[.!?])\s+(?=[A-ZÀ-ŸА-ЯΑ-Ω‘"«„“(0-9])', protected)
        src_sents = [p.replace("\u0000", ".").strip() for p in parts if p.strip()]
    if not src_sents:
        src_sents = [src_text]

    zh_sents = [x.strip() for x in re.split(r"(?<=[。！？!?])", zh_text) if x.strip()] if zh_text else []
    pairs: list[tuple[str, str]] = []
    n_e, n_z = len(src_sents), len(zh_sents)
    for i, es in enumerate(src_sents):
        if n_z == 0:
            zs = ""
        elif n_z == n_e:
            zs = zh_sents[i]
        else:
            a = int(i * n_z / n_e)
            b = max(a + 1, int(round((i + 1) * n_z / n_e)))
            zs = "".join(zh_sents[a:b]).strip() or zh_text
        pairs.append((es, zs))
    return pairs


def tokenize_text(text: str, src_lang: str, ja_vocab: list[str] | None = None) -> list[str]:
    if not text:
        return []
    if src_lang in ("ja", "lzh", "zh"):
        if ja_vocab:
            # Greedy longest-match over known vocabulary + fallback chunks
            vocab_sorted = sorted(set(ja_vocab), key=len, reverse=True)
            tokens: list[str] = []
            i, n = 0, len(text)
            while i < n:
                ch = text[i]
                if ch.isspace() or ch in "、。，．・：；！？「」『』（）()［］[]〈〉《》―—…":
                    i += 1
                    continue
                matched = None
                for w in vocab_sorted:
                    if len(w) >= 2 and text.startswith(w, i):
                        matched = w
                        break
                if matched:
                    tokens.append(matched)
                    i += len(matched)
                else:
                    m = RX_JA_CHUNKS.match(text, i)
                    if m:
                        tokens.append(m.group(0))
                        i = m.end()
                    else:
                        i += 1
            return tokens
        return RX_JA_CHUNKS.findall(text)
    return RX_WORD_WESTERN.findall(text)


def load_chapter_blocks(chap_meta: dict, base_dir: Path) -> list[dict]:
    if "pairs" in chap_meta:
        blocks = json.loads((base_dir / chap_meta["pairs"]).read_text(encoding="utf-8"))
    elif "en_blocks" in chap_meta and "zh_blocks" in chap_meta:
        en_list = json.loads((base_dir / chap_meta["en_blocks"]).read_text(encoding="utf-8"))
        zh_list = json.loads((base_dir / chap_meta["zh_blocks"]).read_text(encoding="utf-8"))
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

    # Assign deterministic IDs matching build_folio.py (`b0001`, `b0002`, ...)
    seq = 0
    assigned = []
    for b in blocks:
        row = dict(b)
        row["en"] = row.get("en") if "en" in row else row.get("html", "")
        row["zh"] = row.get("zh") if "zh" in row else row.get("zh_html", "")
        seq += 1
        raw_id = str(row.get("id") or "")
        if not re.match(r"^b\d{4}$", raw_id):
            row["id"] = f"b{seq:04d}"
        assigned.append(row)
    return assigned


def ensure_ecdict(explicit_path: Path | None) -> Path:
    candidates = []
    if explicit_path:
        candidates.append(explicit_path.expanduser().resolve())
    env_p = os.environ.get("ECDICT_CSV")
    if env_p:
        candidates.append(Path(env_p).expanduser().resolve())
    candidates.append(DEFAULT_CACHE_ECDICT)

    for c in candidates:
        if c.is_file() and c.stat().st_size > 1_000_000:
            return c

    target = explicit_path.expanduser().resolve() if explicit_path else DEFAULT_CACHE_ECDICT
    target.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading MIT-licensed ECDICT to {target} (one-time ~63 MB cache)...")
    urllib.request.urlretrieve(ECDICT_URL, str(target))
    return target


def parse_ecdict_exchange(ex_str: str) -> tuple[str, str, dict[str, str]]:
    lemma = ""
    form_desc = ""
    forms: dict[str, str] = {}
    if not ex_str:
        return lemma, form_desc, forms
    form_types: list[str] = []
    for part in ex_str.split("/"):
        if ":" not in part:
            continue
        k, v = part.split(":", 1)
        v = v.strip()
        if not v:
            continue
        if k == "0":
            lemma = v.lower()
        elif k == "1":
            for ch in v:
                lbl = EX_LABELS.get(ch)
                if lbl and lbl not in form_types:
                    form_types.append(lbl)
        elif k in EX_LABELS:
            forms[k] = v
    form_desc = " / ".join(form_types)
    return lemma, form_desc, forms


def parse_ecdict_tags(tag_str: str, collins: str, oxford: str) -> list[str]:
    out: list[str] = []
    if oxford == "1":
        out.append("Oxford 3000")
    if collins and collins.strip().isdigit() and int(collins.strip()) > 0:
        out.append(f"Collins {collins.strip()}★")
    for t in (tag_str or "").split():
        if t in TAG_MAP and TAG_MAP[t] not in out:
            out.append(TAG_MAP[t])
    return out[:4]


def load_ecdict_subset(
    ecdict_path: Path,
    target_words: set[str],
    candidate_ngrams: set[str],
) -> dict[str, dict]:
    """Two-pass O(N) subset extraction from 770k-row ECDICT."""
    wanted = set(target_words) | set(candidate_ngrams)
    for w in list(target_words):
        if "-" in w:
            for p in w.split("-"):
                if p:
                    wanted.add(p)
        if w.endswith("'s") or w.endswith("s'"):
            wanted.add(w[:-2])
        if len(w) > 3:
            if w.endswith("ies"):
                wanted.add(w[:-3] + "y")
            if w.endswith("es"):
                wanted.add(w[:-2])
                wanted.add(w[:-1])
            if w.endswith("s") and not w.endswith("ss"):
                wanted.add(w[:-1])
            if w.endswith("ied"):
                wanted.add(w[:-3] + "y")
            if w.endswith("ed"):
                wanted.add(w[:-2])
                wanted.add(w[:-1])
            if w.endswith("ing"):
                wanted.add(w[:-3])
                wanted.add(w[:-3] + "e")
            if w.endswith("ly"):
                wanted.add(w[:-2])

    entries: dict[str, dict] = {}
    needed_lemmas: set[str] = set()

    def row_to_entry(row: dict[str, str]) -> tuple[str, dict, str]:
        w = (row.get("word") or "").strip()
        k = norm_key(w)
        z = (row.get("translation") or "").replace("\\n", "\n").strip()
        e = (row.get("definition") or "").replace("\\n", "\n").strip()
        p = (row.get("phonetic") or "").strip()
        lemma, fdesc, forms = parse_ecdict_exchange((row.get("exchange") or "").strip())
        tags = parse_ecdict_tags(row.get("tag") or "", row.get("collins") or "", row.get("oxford") or "")
        obj: dict = {"w": w}
        if p:
            obj["p"] = p
        if z:
            obj["z"] = z
        if e:
            obj["e"] = e
        if tags:
            obj["g"] = tags
        if lemma and lemma != k:
            obj["l"] = lemma
            if fdesc:
                obj["f"] = fdesc
        if forms:
            obj["x"] = forms
        return k, obj, lemma

    with ecdict_path.open("r", encoding="utf-8", errors="replace", newline="") as fp:
        reader = csv.DictReader(fp)
        for row in reader:
            w = (row.get("word") or "").strip()
            if not w:
                continue
            k = norm_key(w)
            if k not in wanted:
                continue
            _, obj, lemma = row_to_entry(row)
            if not obj.get("z") and not obj.get("e"):
                continue
            # Prefer lowercase canonical headword when duplicate casing exists unless no entry yet
            if k not in entries or (w.islower() and not entries[k]["w"].islower()):
                entries[k] = obj
            if lemma and lemma not in entries:
                needed_lemmas.add(lemma)

    missing_lemmas = needed_lemmas - set(entries.keys())
    if missing_lemmas:
        with ecdict_path.open("r", encoding="utf-8", errors="replace", newline="") as fp:
            reader = csv.DictReader(fp)
            for row in reader:
                w = (row.get("word") or "").strip()
                k = norm_key(w)
                if k in missing_lemmas:
                    _, obj, _ = row_to_entry(row)
                    if obj.get("z") or obj.get("e"):
                        entries[k] = obj
    return entries


def load_external_dict_file(path: Path) -> dict[str, dict]:
    """Load external JSON, CSV, or TSV dictionary for any language."""
    ext = path.suffix.lower()
    if ext == ".json":
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and "entries" in raw and isinstance(raw["entries"], dict):
            raw = raw["entries"]
        return {norm_key(k): dict(v, w=v.get("w", k)) for k, v in raw.items() if isinstance(v, dict)}

    delim = "\t" if ext in (".tsv", ".tab") else ","
    out: dict[str, dict] = {}
    with path.open("r", encoding="utf-8", errors="replace", newline="") as fp:
        reader = csv.DictReader(fp, delimiter=delim)
        for row in reader:
            w = (row.get("word") or row.get("headword") or row.get("w") or "").strip()
            z = (row.get("translation") or row.get("zh") or row.get("z") or row.get("meaning") or "").replace("\\n", "\n").strip()
            if not w or not z:
                continue
            k = norm_key(w)
            obj: dict = {"w": w, "z": z}
            p = (row.get("phonetic") or row.get("ipa") or row.get("reading") or row.get("p") or "").strip()
            e = (row.get("definition") or row.get("en") or row.get("notes") or row.get("e") or "").replace("\\n", "\n").strip()
            g = (row.get("tags") or row.get("gender") or row.get("pos") or row.get("g") or "").strip()
            l_val = (row.get("lemma") or row.get("l") or "").strip()
            if p:
                obj["p"] = p
            if e:
                obj["e"] = e
            if g:
                obj["g"] = [x.strip() for x in re.split(r"[,;/|]", g) if x.strip()]
            if l_val and norm_key(l_val) != k:
                obj["l"] = norm_key(l_val)
            out[k] = obj
    return out


def expand_custom_entries_and_inflections(entries: dict[str, dict], custom: dict[str, dict], src_lang: str) -> None:
    """Merge custom entries and auto-generate reverse lemma stubs for inflected forms in `x`."""
    # First pass: merge explicit custom entries
    for raw_k, val in custom.items():
        if not isinstance(val, dict):
            continue
        k = norm_key(raw_k)
        if not k:
            continue
        merged = dict(entries.get(k, {}))
        merged.update(val)
        if "w" not in merged or not merged["w"]:
            merged["w"] = raw_k.strip()
        if "poh" in merged and "gloss" not in merged:
            merged["gloss"] = merged.pop("poh")
        entries[k] = merged

    # Second pass: auto-register reverse inflection entries from `x` + accent/ß aliases
    additions: dict[str, dict] = {}
    for lemma_k, entry in list(entries.items()):
        forms = entry.get("x")
        if isinstance(forms, dict):
            for fk, fv in forms.items():
                if not fv:
                    continue
                lbl = EX_LABELS.get(fk, fk)
                for raw_form in re.split(r"[/,;，；|]", str(fv)):
                    form_str = raw_form.strip()
                    fk_norm = norm_key(form_str)
                    if not fk_norm or fk_norm == lemma_k:
                        continue
                    if fk_norm not in entries and fk_norm not in additions:
                        additions[fk_norm] = {
                            "w": form_str,
                            "l": lemma_k,
                            "f": lbl,
                            "z": entry.get("z", "").split("\n")[0],
                        }
        if src_lang == "de" and "ß" in lemma_k:
            ss_key = lemma_k.replace("ß", "ss")
            if ss_key not in entries and ss_key not in additions:
                additions[ss_key] = {"w": entry.get("w", lemma_k), "l": lemma_k, "f": "ß/ss 异体", "z": entry.get("z", "")}

    entries.update(additions)


def can_resolve_in_frontend(raw_word: str, entries: dict[str, dict], src_lang: str) -> bool:
    """Mirror `lookupRaw` in `assets/lang_study.js` 1-to-1 to verify true frontend coverage."""
    k = norm_key(raw_word)
    if not k:
        return True
    cands = [k, k.rstrip("."), k + ".", strip_accents(k)]
    if k.endswith("'s"):
        cands.append(k[:-2])
    if k.endswith("s'"):
        cands.extend([k[:-1], k[:-2]])
    m_el = RX_ELISION.match(k)
    if m_el and m_el.group(1):
        cands.extend([m_el.group(1), strip_accents(m_el.group(1))])
    if "ß" in k:
        cands.append(k.replace("ß", "ss"))
    if src_lang == "de" and "ss" in k:
        cands.append(k.replace("ss", "ß"))
    cands.extend([k.replace("-", " "), k.replace("-", "")])

    if src_lang == "en" and len(k) > 4:
        if k.endswith("ies"):
            cands.append(k[:-3] + "y")
        if k.endswith("es"):
            cands.extend([k[:-2], k[:-1]])
        if k.endswith("s") and not k.endswith("ss"):
            cands.append(k[:-1])
        if k.endswith("ied"):
            cands.append(k[:-3] + "y")
        if k.endswith("ed"):
            cands.extend([k[:-2], k[:-1]])
        if k.endswith("ing"):
            cands.extend([k[:-3], k[:-3] + "e"])
        if k.endswith("ly"):
            cands.append(k[:-2])
    if src_lang == "de" and len(k) > 4:
        if k.endswith("en"):
            cands.extend([k[:-2], k[:-1]])
        if k[-1] in "esn":
            cands.append(k[:-1])
        if k.endswith("er"):
            cands.append(k[:-2])
    if src_lang in ("fr", "es", "pt") and len(k) > 4 and k.endswith("s"):
        cands.append(k[:-1])

    return any(c and c in entries for c in cands)


def synthesize_hyphenated_compounds(words: set[str], entries: dict[str, dict], src_lang: str) -> int:
    """Auto-synthesize compound entries for hyphenated words whose parts exist in `entries`."""
    added = 0
    for w in sorted(words):
        k = norm_key(w)
        if "-" not in k or can_resolve_in_frontend(w, entries, src_lang):
            continue
        parts = [p for p in k.split("-") if p]
        if len(parts) < 2:
            continue
        part_defs = []
        ok = True
        for p in parts:
            hit = entries.get(p) or entries.get(strip_accents(p))
            if not hit and src_lang == "en" and p.endswith("s") and p[:-1] in entries:
                hit = entries[p[:-1]]
            if not hit:
                ok = False
                break
            base = entries.get(hit.get("l", ""), hit)
            first_line = (base.get("z") or hit.get("z") or "").split("\n")[0]
            first_line = re.sub(r"^[a-z]+\.\s*", "", first_line, flags=re.I).split("；")[0].split("，")[0].strip()
            part_defs.append(f"{hit.get('w', p)}（{first_line}）" if first_line else hit.get("w", p))
        if ok:
            entries[k] = {
                "w": w,
                "z": "复合词：" + " + ".join(part_defs),
            }
            added += 1
    return added


def select_lang_slice(raw_obj: dict, lang: str, multi_lang: bool) -> dict:
    """Support either flat `{word: ...}` or language-namespaced `{"de": {word: ...}}` JSON."""
    if not isinstance(raw_obj, dict):
        return {}
    if lang in raw_obj and isinstance(raw_obj[lang], dict):
        # Namespaced dictionary!
        val = raw_obj[lang]
        # Guard against accidentally treating an entry named "de" (preposition!) as a namespace:
        # an entry dict has "z" or "w" string values, whereas a namespace dict maps words -> dicts/strings
        if not ("z" in val and isinstance(val.get("z"), str)):
            return val
    if multi_lang:
        # Check if top-level keys are all 2-letter language codes
        if raw_obj and all(len(k) in (2, 3) and isinstance(v, dict) and not isinstance(v.get("z"), str) for k, v in raw_obj.items()):
            return raw_obj.get(lang, {})
    return raw_obj


def main() -> int:
    ap = argparse.ArgumentParser(description="Build offline dictionary & sentence concordance for bilingual-folio.")
    ap.add_argument("manifest", type=Path, help="Path to project manifest.json")
    ap.add_argument("--out", "-o", type=Path, default=None, help="Output directory (defaults to manifest's out_dir or ./dist)")
    ap.add_argument("--ecdict", type=Path, default=None, help="Optional path to ECDICT CSV (for English)")
    ap.add_argument("--dict-file", type=Path, default=None, help="Optional external CSV/TSV/JSON base dictionary")
    ap.add_argument("--export-missing", type=Path, default=None, help="Export uncovered words + context sentences to JSON")
    ap.add_argument("--strict", action="store_true", help="Exit with error if any source word is uncovered (<100%%)")
    args = ap.parse_args()

    manifest_path = args.manifest.expanduser().resolve()
    if not manifest_path.is_file():
        print(f"Error: manifest not found: {manifest_path}", file=sys.stderr)
        return 1

    base_dir = manifest_path.parent
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    out_dir = (args.out.expanduser().resolve() if args.out else (base_dir / manifest.get("out_dir", "dist")).resolve())
    out_dir.mkdir(parents=True, exist_ok=True)

    default_lang = (manifest.get("source_lang") or "en").lower().split("-")[0]
    chapters = manifest.get("chapters") or []
    ready_chaps = [(idx, ch) for idx, ch in enumerate(chapters) if ch.get("ready", True) is not False]
    if not ready_chaps:
        print("Error: no ready chapters in manifest.json", file=sys.stderr)
        return 1

    langs_in_book = sorted({(ch.get("source_lang") or default_lang).lower().split("-")[0] for _, ch in ready_chaps})
    multi_lang = len(langs_in_book) > 1

    # Load optional custom_dict.json & glossary.json
    custom_raw: dict = {}
    custom_rel = manifest.get("custom_dict", "custom_dict.json")
    if custom_rel and (base_dir / custom_rel).is_file():
        custom_raw = json.loads((base_dir / custom_rel).read_text(encoding="utf-8"))

    glossary_raw: dict = {}
    gloss_rel = manifest.get("glossary", "glossary.json")
    if gloss_rel and (base_dir / gloss_rel).is_file():
        glossary_raw = json.loads((base_dir / gloss_rel).read_text(encoding="utf-8"))

    missing_report: dict[str, list[dict]] = {}
    total_missing = 0

    for lang in langs_in_book:
        lang_chaps = [(idx, ch) for idx, ch in ready_chaps if (ch.get("source_lang") or default_lang).lower().split("-")[0] == lang]
        dict_fname = (
            lang_chaps[0][1].get("dict_filename")
            or (f"folio_dict_{lang}.json" if multi_lang else manifest.get("dict_filename", "folio_dict.json"))
        )
        sents_fname = (
            lang_chaps[0][1].get("sents_filename")
            or (f"folio_sents_{lang}.json" if multi_lang else manifest.get("sents_filename", "folio_sents.json"))
        )

        lang_custom = select_lang_slice(custom_raw, lang, multi_lang)
        lang_glossary = select_lang_slice(glossary_raw, lang, multi_lang)
        ja_vocab = list(lang_custom.keys()) + list(lang_glossary.keys()) if lang in ("ja", "lzh", "zh") else None

        sents_out: list[list] = []
        word_counts: Counter[str] = Counter()
        surface_form: dict[str, str] = {}
        word_examples: dict[str, list[dict]] = {}
        candidate_ngrams: set[str] = set()

        for chap_idx, ch in lang_chaps:
            blocks = load_chapter_blocks(ch, base_dir)
            cur_page = str(ch.get("init_page") or (blocks[0].get("page", "") if blocks else ""))
            fn_seq = 0
            for b in blocks:
                kind = b.get("kind")
                if kind == "page_break":
                    cur_page = str(b.get("page", cur_page))
                    continue
                en_html = str(b.get("en", ""))
                zh_html = str(b.get("zh", ""))
                pms = RX_PG_DATA.findall(en_html)
                start_pg = str(b.get("page") or cur_page)
                if pms:
                    cur_page = pms[-1]

                if kind == "footnote":
                    fn_seq += 1
                    anchor_id = f"fni-{fn_seq}"
                elif kind == "footnote_cont":
                    anchor_id = f"fni-{max(1, fn_seq)}"
                else:
                    anchor_id = b["id"]

                en_txt = clean_html_to_text(en_html)
                zh_txt = clean_html_to_text(zh_html)
                if not en_txt:
                    continue

                for es, zs in split_sentences(en_txt, zh_txt, lang):
                    sents_out.append([chap_idx, anchor_id, start_pg, es, zs])
                    toks = tokenize_text(es, lang, ja_vocab)
                    low_toks = [norm_key(t) for t in toks if norm_key(t)]
                    for raw_t, lk in zip(toks, (norm_key(t) for t in toks)):
                        if not lk or lk.isdigit():
                            continue
                        word_counts[lk] += 1
                        surface_form.setdefault(lk, raw_t)
                        exs = word_examples.setdefault(lk, [])
                        if len(exs) < 2:
                            exs.append({"en": es, "zh": zs, "chap": chap_idx, "page": start_pg})
                        # Also index elision stem (e.g. l'état -> état) so stem is tracked
                        m_el = RX_ELISION.match(lk)
                        if m_el and m_el.group(1):
                            stem = m_el.group(1)
                            word_counts[stem] += 1
                            surface_form.setdefault(stem, raw_t.split("'", 1)[-1].split("’", 1)[-1])

                    if lang not in ("ja", "lzh", "zh"):
                        for n in range(2, 6):
                            for i in range(0, len(low_toks) - n + 1):
                                candidate_ngrams.add(" ".join(low_toks[i : i + n]))

        book_ngrams = set(candidate_ngrams)
        ecdict_ngrams = set(candidate_ngrams) | {norm_key(g) for g in lang_glossary}

        entries: dict[str, dict] = {}

        # 1. Base dictionary (ECDICT for English; optional external dict file for any language)
        if lang == "en":
            ecdict_csv = ensure_ecdict(args.ecdict)
            entries.update(load_ecdict_subset(ecdict_csv, set(word_counts.keys()), ecdict_ngrams))

        ext_dict_path = args.dict_file
        if not ext_dict_path and manifest.get("dict_file"):
            p_cand = (base_dir / manifest["dict_file"]).resolve()
            if p_cand.is_file():
                ext_dict_path = p_cand
        if ext_dict_path:
            entries.update(load_external_dict_file(ext_dict_path.expanduser().resolve()))

        # 2. Built-in scholarly Latin phrases (only when actually appearing in text)
        for term, desc in SCHOLARLY_LATIN_GLOSSARY.items():
            tk = norm_key(term)
            if tk in word_counts or tk.rstrip(".") in word_counts or tk in book_ngrams:
                ent = entries.setdefault(tk, {"w": term, "z": desc})
                ent.setdefault("gloss", desc)

        # 3. Project custom_dict.json + reverse inflection expansion
        expand_custom_entries_and_inflections(entries, lang_custom, lang)

        # 4. Project glossary.json overlay
        for term, note in lang_glossary.items():
            tk = norm_key(term)
            if not tk or not isinstance(note, str):
                continue
            if tk in entries:
                entries[tk]["gloss"] = note
            else:
                entries[tk] = {"w": term, "z": note, "gloss": note}

        # 5. Auto-synthesize hyphenated compounds whose stems exist
        synthesize_hyphenated_compounds(set(surface_form.values()), entries, lang)

        # 6. Check coverage
        uncovered: list[dict] = []
        covered_cnt = 0
        for lk, cnt in word_counts.most_common():
            raw_surf = surface_form.get(lk, lk)
            if can_resolve_in_frontend(raw_surf, entries, lang):
                covered_cnt += 1
            else:
                uncovered.append(
                    {
                        "key": lk,
                        "surface": raw_surf,
                        "count": cnt,
                        "examples": word_examples.get(lk, []),
                    }
                )

        total_unique = len(word_counts)
        pct = (100.0 * covered_cnt / total_unique) if total_unique else 100.0
        phrase_cnt = sum(1 for k in entries if " " in k)

        dict_path = out_dir / dict_fname
        sents_path = out_dir / sents_fname
        dict_path.write_text(
            json.dumps({"v": 1, "lang": lang, "entries": entries}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        sents_path.write_text(
            json.dumps({"v": 1, "lang": lang, "sents": sents_out}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

        print(
            f"[{lang}] Wrote {dict_path.name} ({len(entries)} entries, {phrase_cnt} phrases) & "
            f"{sents_path.name} ({len(sents_out)} sentence pairs) — "
            f"Word coverage: {covered_cnt}/{total_unique} ({pct:.2f}%)"
        )
        if uncovered:
            missing_report[lang] = uncovered
            total_missing += len(uncovered)
            preview = ", ".join(f"{u['surface']}({u['count']})" for u in uncovered[:15])
            print(f"  Uncovered ({len(uncovered)}): {preview}{' ...' if len(uncovered) > 15 else ''}")

    if args.export_missing:
        miss_path = args.export_missing.expanduser().resolve()
        miss_path.parent.mkdir(parents=True, exist_ok=True)
        miss_path.write_text(json.dumps(missing_report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Exported missing-word template ({total_missing} words) to {miss_path}")

    if args.strict and total_missing > 0:
        print(
            f"\nSTRICT CHECK FAILED: {total_missing} unique word(s) lack dictionary entries. "
            f"Run with `--export-missing missing.json` and add entries to `custom_dict.json`.",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
