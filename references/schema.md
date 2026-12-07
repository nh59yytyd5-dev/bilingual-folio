# `bilingual-folio` JSON Data Schemas

This reference specifies all four JSON files consumed by `scripts/validate_chapter.py`, `scripts/build_dict.py`, and `scripts/build_folio.py`.

---

## 1. `manifest.json`

Placed at the root of a book/project directory.

```json
{
  "slug": "enlightenment-anthology",
  "title_zh": "启蒙与自由经典双语读本",
  "title_src": "Classics of Liberty and Enlightenment",
  "author_zh": "密尔 · 康德",
  "author_src": "J. S. Mill & Immanuel Kant",
  "brand_label": "启蒙与自由 · 双语精读",
  "source_lang": "en",
  "target_lang": "zh-CN",
  "source_name": "英文",
  "target_name": "中文",
  "commentary_label": "译者背景导读 · 非原书正文",
  "robots": "index,follow",
  "custom_dict": "custom_dict.json",
  "glossary": "glossary.json",
  "out_dir": "dist",
  "md_dir": "md",
  "chapters": [
    {
      "key": "ch1",
      "filename": "index.html",
      "md_prefix": "01_论自由导论",
      "nav_label": "第一篇　密尔《论自由》导论（英汉）",
      "title_zh": "第一篇　《论自由》导论（节选）",
      "title_src": "On Liberty · Chapter I: Introductory",
      "author_zh": "约翰·斯图亚特·密尔",
      "author_src": "John Stuart Mill",
      "source_lang": "en",
      "source_name": "英文",
      "page_range": "5–9",
      "init_page": "5",
      "source_html": "John Stuart Mill, <i>On Liberty</i> (London: John W. Parker and Son, 1859), pp. 5–9",
      "pairs": "chapters/ch1_pairs.json",
      "ready": true
    },
    {
      "key": "ch2",
      "filename": "ch2.html",
      "md_prefix": "02_什么是启蒙",
      "nav_label": "第二篇　康德《答：什么是启蒙？》（德汉）",
      "title_zh": "第二篇　答这个问题：什么是启蒙？（节选）",
      "title_src": "Beantwortung der Frage: Was ist Aufklärung?",
      "author_zh": "伊曼努尔·康德",
      "author_src": "Immanuel Kant",
      "source_lang": "de",
      "source_name": "德文",
      "page_range": "481–484",
      "init_page": "481",
      "source_html": "Immanuel Kant, <i>Berlinische Monatsschrift</i>, Dezember-Heft 1784, S. 481–484",
      "pairs": "chapters/ch2_pairs.json",
      "ready": true
    }
  ]
}
```

### Supported `source_lang` Codes & Built-in Presets

| `source_lang` | Default `source_name` | Default TTS Voices | Language-Specific Features |
| :--- | :--- | :--- | :--- |
| `en` | `英文` | `en-GB` (`🔊 英`), `en-US` (`🔊 美`) | Auto-downloads MIT `ECDICT` (770k entries), `'s` & regular suffix lemmatization |
| `de` | `德文` | `de-DE` (`🔊 德语`) | Capitalized noun headwords, `ß ↔ ss` equivalence, German declension/plural stripping |
| `fr` | `法文` | `fr-FR` (`🔊 法语`) | Elision stripping (`l'`, `d'`, `qu'`, `n'`, `s'`, `jusqu'`, `lorsqu'`), accent folding |
| `ja` | `日文` | `ja-JP` (`🔊 日语`) | Browser `Intl.Segmenter` word tokenization, `<ruby><rt>` furigana support, `【かな】` phonetic brackets |
| `es` | `西文` | `es-ES` (`🔊 西语`), `es-MX` (`🔊 拉美`) | Accent folding, plural stripping |
| `it` | `意文` | `it-IT` (`🔊 意语`) | Elision stripping (`l'`, `dell'`, `all'`, `nell'`, `sull'`, `un'`), accent folding |
| `pt` | `葡文` | `pt-PT` (`🔊 葡语`), `pt-BR` (`🔊 巴葡`) | Accent folding, plural stripping |
| `ru` | `俄文` | `ru-RU` (`🔊 俄语`) | Cyrillic Unicode word boundary & concordance highlighting |
| `ko` | `韩文` | `ko-KR` (`🔊 韩语`) | Hangul Unicode tokenization & native TTS |
| `la` | `拉丁文` | `it-IT` (`🔊 拉丁拟音`) | Classical Latin pronunciation & inflection expansion via `"x"` |
| `el` | `希腊文` | `el-GR` (`🔊 希腊`) | Polytonic & monotonic Greek Unicode tokenization & accent folding |
| `ar` | `阿文` | `ar-SA` (`🔊 阿语`) | Automatic `dir="rtl"` right-to-left source column layout |

> **Single-language books vs. Multi-language anthologies**: For a single-language book (e.g., an entire German monograph or an entire English book), set `"source_lang"` once at the top level of `manifest.json` — `build_dict.py` outputs `folio_dict.json` and `folio_sents.json`. When chapters override `"source_lang"` with multiple languages, `build_dict.py` and `build_folio.py` automatically isolate per-language files (`folio_dict_en.json`, `folio_dict_de.json`, etc.) so homographs across languages (like German `die` vs. English `die`) never collide.

---

## 2. `chapters/*_pairs.json`

A JSON array of ordered structural blocks. Note that the source-text key is always named `"en"` (for backward compatibility with DOM annotation selectors) even when `source_lang` is `"de"`, `"fr"`, `"ja"`, or `"la"`.

### Allowed Block `kind` Values

| `kind` | Purpose | Rendered HTML Wrapper |
| :--- | :--- | :--- |
| `page_break` | Page turn occurring cleanly **between** two paragraphs | `<div class="pg" data-page="6"><span>p.6</span></div>` (no `en`/`zh` fields needed) |
| `chap_head` | Chapter title block | `<h1 class="ct">...</h1>` (auto-added to TOC level 1) |
| `heading` | Major section heading | `<h2>...</h2>` (auto-added to TOC level 2) |
| `subheading` | Subsection heading | `<h3 class="sec2">...</h3>` (auto-added to TOC level 3) |
| `para` | Standard body paragraph | `<p>...</p>` |
| `blockquote` | Quoted passage / block quotation | `<blockquote>...</blockquote>` |
| `dedication` | Epigraph or dedication block | `<blockquote class="dedic">...</blockquote>` |
| `numbered_item` | Hanging-indent numbered/lettered thesis or list item | `<p class="item">...</p>` |
| `sign` | Right-aligned author signature / dateline | `<p class="sign">...</p>` |
| `footnote` | First (or sole) paragraph of a source footnote (requires `"num": "1"` or `"*"`) | Rendered inside `<div class="fnbox" id="fni-N">` right below the citing paragraph |
| `footnote_cont` | Continuation paragraph of the immediately preceding `footnote` | Appended as additional `<p>` inside the same `.fnbox` |

*(Split workflow option: instead of `"pairs": "chapters/ch1_pairs.json"`, a chapter in `manifest.json` may specify `"en_blocks": "..."` and `"zh_blocks": "..."` with identical block counts and order.)*

### Inline Markup Helpers Inside `en` and `zh`

1. **Mid-Paragraph Page Break (`pg-mark`)**:
   When a print page turn happens in the middle of a paragraph, place identical `pg-mark` spans in both `en` and `zh`:
   - In `en`: `<span class="pg-mark" data-page="7">[p.7]</span>`
   - In `zh`: `<span class="pg-mark">[p.7]</span>` *(omit `data-page` on `zh` or keep identical; `validate_chapter.py` verifies exact parity)*

2. **Footnote Reference (`fn-ref`)**:
   Place matching `fn-ref` tags in both `en` and `zh`, then include the corresponding `{"kind": "footnote", "num": "1", ...}` block anywhere in the chapter (typically right after the citing paragraph or at the end of the page):
   ```html
   <sup class="fn-ref" data-fn="1">[1]</sup>
   ```
   *(Per-page restarting footnote numbers such as `[1]` on p.5 and `[1]` again on p.12 are supported automatically because `build_folio.py` pairs references sequentially to `#fni-1`, `#fni-2`, ...)*

3. **Italics & Chinese Under-Dot Emphasis (`<em>`)**:
   Use `<em>...</em>` for authorial emphasis in both `en` (renders italic) and `zh` (renders bold with traditional Chinese under-dots `着重号`). Use `<i>...</i>` for book/journal titles in `en` and `《……》` in `zh`.

4. **Japanese Furigana (`<ruby>`)**:
   ```html
   <ruby>未成年状態<rt>みせいねんじょうたい</rt></ruby>
   ```

5. **Translator Commentary Cards (`bg_notes`)**:
   Attach an optional `"bg_notes"` array to any content block or `footnote` block:
   ```json
   {
     "kind": "para",
     "page": "481",
     "en": "<em>Sapere aude!</em> Habe Muth dich deines <em>eigenen</em> Verstandes zu bedienen! ist also der Wahlspruch der Aufklärung.",
     "zh": "<em>敢于求知！</em>（<i>Sapere aude!</i>）要有勇气运用你<em>自己的</em>理智！——这就是启蒙运动的箴言。",
     "bg_notes": [
       {
         "tag": "思想史背景",
         "term": "Sapere aude!（敢于求知／敢于明智）",
         "body": "出自古罗马诗人贺拉斯《书信集》（<i>Epistulae</i>, I, 2, 40）：“开始行动之人已成其半：敢于明智吧，动手开始！”1736 年德国启蒙学者阿勒泰诺夫曾将此语镌刻于“真理之友社”纪念章上，康德在此将其升华为整个启蒙运动的精神格言。"
       }
     ]
   }
   ```
   Built-in color-coded tags: `思想史背景` / `历史背景` / `案例背景` (amber), `方法论辨析` / `法理辨析` / `制度规则` (navy), `核心概念` / `术语精解` / `理论脉络` (teal), `逻辑与科学` / `语法与句法` / `结构拆解` (purple), `背景彩蛋` / `修辞与典故` / `文献典故` (rose), `旧译勘误` / `译注辨析` / `版本校勘` (olive). Any custom tag name is also accepted and assigned a deterministic color.

---

## 3. `custom_dict.json`

Supplies dictionary entries for non-English languages (`de`, `fr`, `ja`, `la`, `ru`, `es`, `it`, `ko`, etc.) or specialist/rare words missing from English `ECDICT`.

For a **single-language** project, `custom_dict.json` is a flat object mapping lowercase headwords to entry objects. For a **multi-language anthology**, namespace top-level keys by 2-letter language code (`{"en": {...}, "de": {...}}`).

### Entry Fields

| Key | Type | Meaning |
| :--- | :--- | :--- |
| `w` | `string` | Display headword preserving canonical casing (e.g. `"Unmündigkeit"`, `"État"`, `"啓蒙"`) |
| `p` | `string` | Phonetic transcription: IPA (`"ˈʊnˌmʏndɪçkaɪ̯t"`) or Japanese kana (`"けいもう"`, auto-rendered as `【けいもう】`) |
| `z` | `string` | Target-language full definitions, separated by `\n` across parts of speech (e.g. `"n. 未成年状态；不成熟，受监护状态\nn. ［法］无行为能力"`) |
| `e` | `string` | Optional source-language definition, etymology, or grammar note (shown in collapsible details) |
| `g` | `string[]` | Optional grammar/level badges (e.g. `["阴 die", "C1"]`, `["阳 le"]`, `["N1", "名・他サ"]`, `["第三变格"]`) |
| `x` | `object` | Optional inflected forms (`s` plural, `p` past, `d` past participle, `i` present participle, `3` 3rd-sg, `r` comparative, `t` superlative, `c` general conjugation/declension list separated by `,` or `/`). **`build_dict.py` automatically registers reverse lemma-linked lookup entries for every form listed in `x`!** |
| `l` | `string` | Optional lowercase lemma key (when writing an explicit irregular form entry manually) |
| `f` | `string` | Optional inflection label shown next to lemma link (e.g. `"第二格单数"`, `"虚拟式"`) |
| `gloss` | `string` | Optional book-specific terminology note highlighted at top of word card |

### Multilingual Entry Examples

```json
{
  "de": {
    "unmündigkeit": {
      "w": "Unmündigkeit",
      "p": "ˈʊnˌmʏndɪçkaɪ̯t",
      "z": "n. 未成年状态；不成熟状态\nn. ［法］未达法定成年，受监护状态",
      "e": "Zustand, in dem jemand noch nicht mündig (selbstständig urteils- und handlungsfähig) ist.",
      "g": ["阴 die", "核心词"],
      "gloss": "康德在开篇即界定：此处的“未成年状态”并非年龄不足，而是缺乏决心与勇气、不经他人引导便无力运用自己理智的精神依附状态。"
    },
    "bedienen": {
      "w": "bedienen",
      "p": "bəˈdiːnən",
      "z": "v. （反身 sich + 第二格）运用，使用，借助\nv. 服务，招待；操作（机器）",
      "e": "sich einer Sache (Gen.) bedienen: von etwas Gebrauch machen.",
      "g": ["弱变化动词", "支配第二格"],
      "x": { "c": "bedient, bediente, bedienen" }
    }
  }
}
```

---

## 4. `glossary.json`

Optional lightweight map of headwords or multi-word phrases to book-specific terminology commentary (`gloss`). Overlays onto existing `ECDICT` or `custom_dict.json` entries (or creates a dedicated phrase entry if absent):

```json
{
  "en": {
    "tyranny of the majority": "多数人的暴政（托克维尔在《论美国的民主》中提出、密尔在《论自由》导论中深化的核心概念：不仅指多数派通过政府法令施行的政治压迫，更包括主流社会舆论对异见与个性的精神窒息）。",
    "in the maturity of their faculties": "在其心智成熟之年（密尔对自由原则适用主体的限定：心智成熟的成年人，排除儿童与尚需监护者）。"
  }
}
```
