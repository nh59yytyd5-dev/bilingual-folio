# Bilingual Folio (`bilingual-folio`)

**零后端、多语种学术级双语对照精读网站与顺手学外语建站引擎（AI Agent Skill & Python CLI）**  
*Zero-backend, multilingual side-by-side scholarly reading & language-learning static site generator — packaged as an AI Agent Skill for Antigravity, Claude Code, and Codex.*

[![License: MIT](https://img.shields.io/badge/License-MIT-007c78.svg)](LICENSE)
[![Python 3.9+](https://img.shields.io/badge/Python-3.9%2B%20(Zero%20Deps)-1a4d8f.svg)](scripts/build_folio.py)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-英%20·%20德%20·%20法%20·%20日%20四语示例-b5651d.svg)](https://nh59yytyd5-dev.github.io/bilingual-folio/)

👉 **在线四语交互演示（Live Demo）**：<https://nh59yytyd5-dev.github.io/bilingual-folio/>  
（内置公版经典四篇：**英文** 密尔《论自由》 · **德文** 康德《什么是启蒙？》 · **法文** 卢梭《社会契约论》 · **日文** 福泽谕吉《劝学篇》）

---

## 界面效果预览（Screenshots）

### 1. 英汉逐段对照、五色高亮批注与「顺手学外语」完整词典 + 全书真题例句联动
> 选中单词或短语即可查看全部词性释义、英/美发音、词形还原、固定搭配识别（如 `tyranny of the majority`）以及全书跨章节双语真题原句定位；正文同步支持五色高亮、中文下加圆点着重号与译者背景导读卡片。

![英汉对照与离线查词真题例句联动](docs/screenshots/en-word-lookup.png)

### 2. 德汉经典精读与长句逐词拆解跟读（康德《答这个问题：什么是启蒙？》）
> 选中任意外文长句点击「学句」，即可常速/慢速原生语音跟读、自动对齐中文译文，并智能过滤虚词、逐词拆解句中核心词汇（含德语名词性数标签与屈折词形自动还原 `Menschen → Mensch`）。

![德汉长句精学与词汇拆解](docs/screenshots/de-sentence-breakdown.png)

### 3. 多语种无缝切换、日文 `<ruby>` 振假名排版与跨章生词本 / Anki 导出（福泽谕吉《劝学篇》）
> 支持 `<ruby><rt>` 振假名防划词干扰与浏览器原生 `Intl.Segmenter` 日语分词；右侧生词与好句本跨章节自动汇总，支持遮住释义自测背单词、导出 Markdown 讲义与一键导出 **Anki `.tsv` 记忆词卡**。

![日汉振假名排版与生词本面板](docs/screenshots/ja-furigana-vocab.png)

---

## 核心特性（Features）

### 1. 学术级双语逐段对照排版
- **三态无缝切换**：`对照` / `仅中文` / `仅原文`（自适应宽屏双栏与移动端上下对照）。
- **原书页码精准锚定**：支持罗马数字卷首页码（如 `ix`、`xii`）与阿拉伯数字正文页码（如 `481`），段间与段内切页标记 `[p.X]` 一键高亮跳转。
- **原书脚注与译者导读**：段落下方紧附双语原注卡片（支持每页重新编号的 `[1]`、`[*]` 脚注）与可一键显隐的**译者背景导读 / 旧译勘误 / 核心概念 / 法理辨析**色标卡片。
- **多语种专业排印**：中文斜体自动渲染为传统**下加圆点着重号**（`<em>`），日文支持 `<ruby><rt>` **振假名注音**（自动屏蔽注音干扰划词），阿拉伯语/希伯来语支持 `dir="rtl"` 右起排版。
- **双版本 Markdown 同步输出**：一键同时生成纯译文（`*_译文.md`）与双语对照（`*_双语对照.md`）文稿。

### 2. Apple Books 式纯本地批注系统
- **五色高亮与红色划线**：选中任意原文、译文、脚注或导读即可高亮、划线、撰写读书笔记。
- **带学术出处复制**：一键复制选中文本并自动附带「作者、书名、章节与原书精确页码」。
- **书签与进度记忆**：自动记住每章上次阅读位置，支持按颜色/笔记筛选、全文检索、**导出 Markdown 读书笔记**与 **JSON 跨设备合并备份**。
- **零隐私泄露**：100% 存储于浏览器本地 `localStorage`，无需数据库与后端服务；支持 `--preserve-doc-from` 增量更新校验，新增后续章节绝不破坏读者已有高亮偏移。

### 3. 多语种「顺手学外语」离线套件
- **主流语种全面覆盖**：原生支持 **英语 (`en`)、德语 (`de`)、法语 (`fr`)、日语 (`ja`)、西班牙语 (`es`)、意大利语 (`it`)、葡萄牙语 (`pt`)、俄语 (`ru`)、韩语 (`ko`)、荷兰语 (`nl`)、拉丁语 (`la`)、古希腊语 (`el`)、阿拉伯语 (`ar`)**，并支持同一读本按章节混排多种源语言。
- **100% 离线全书词库**：
  - **英语 (`en`)** 首次构建自动缓存开源 MIT 词典 [ECDICT](https://github.com/skywind3000/ECDICT)（77 万词条），毫秒级提取全书词汇、词形变化与 2–5 词固定短语搭配；
  - **德 / 法 / 日 / 西 / 俄 / 拉丁等语种** 支持导入任意 CSV/TSV/JSON 词表，并提供 `--export-missing` 自动导出全书未覆盖词频与上下文双语例句模板，配合 `custom_dict.json` 的 **`x` 屈折变位自动反向展开**与 `--strict` 100% 覆盖校验，让 AI Agent 一次性补齐整本书的离线精读词典。
- **语境化查词与选句精学**：
  - 选中单词/短语：即时浮现音标/假名与简明释义，点「**查词**」查看全部词性义项、英/美或多语种原生语音朗读（Web Speech TTS）、词形还原（支持法/意省音 `l'`/`d'`/`qu'`、德语 `ß ↔ ss`、日语 `Intl.Segmenter` 分词）、本书术语专译，以及**全书跨章双语真题原句联动检索**；
  - 选中长句：点「**学句**」支持整句常速/慢速跟读、自动对齐参考译文，并智能剥离虚词、逐词拆解句中固定搭配与核心实词。
- **跨章生词本与 Anki 制卡**：支持遮住释义自测背单词、导出 Markdown 复习讲义，以及一键导出 **Anki `.tsv` 记忆卡片**（正面词头+音标+全书原句，背面完整释义+专译+参考译文+出处页码）。

---

## 快速安装（Installation）

本仓库零第三方 Python 依赖（仅使用 Python 3.9+ 标准库）。直接克隆到你的 AI Agent 全局 Skills 目录即可：

```bash
# 1. Antigravity / 通用 ~/.agents 目录
git clone https://github.com/nh59yytyd5-dev/bilingual-folio.git ~/.agents/skills/bilingual-folio

# 2. Claude Code（软链接共享）
mkdir -p ~/.claude/skills
ln -s ~/.agents/skills/bilingual-folio ~/.claude/skills/bilingual-folio

# 3. OpenAI Codex CLI（可选）
mkdir -p ~/.codex/skills
ln -s ~/.agents/skills/bilingual-folio ~/.codex/skills/bilingual-folio
```

安装后，直接用自然语言对 Agent 说：
> - *“用 bilingual-folio 把这本英文/德文/法文/日文 PDF 第一章重译成双语精读网站，加上旧译勘误卡片和离线词库”*
> - *“帮我把这篇法学判例做成带顺手学外语和批注功能的双语网页”*

---

## 命令行独立使用（Standalone CLI Quickstart）

你也可以直接运行 `scripts/` 下的四个脚本构建任意双语项目（以仓库自带的四语公版经典集 `examples/classics-anthology` 为例）：

```bash
# 1.（可选）将原书 PDF 指定页渲染为高清 PNG 供逐页校对
python3 scripts/render_pdf_pages.py source.pdf --start 1 --end 25 --out ./work/pages

# 2. 校验章节段落、页码切分点与原书脚注结构一致性
python3 scripts/validate_chapter.py examples/classics-anthology/manifest.json

# 3. 构建 100% 覆盖的全书离线词典与双语分句索引（--strict 强制要求零漏词）
python3 scripts/build_dict.py examples/classics-anthology/manifest.json --out ./docs --strict

# 4. 生成单文件内联静态站点与双版本 Markdown，并用 Node 校验内联脚本语法
python3 scripts/build_folio.py examples/classics-anthology/manifest.json --out ./docs --check-js

# 5. 本地预览（请通过 HTTP 访问以加载离线词典 JSON）
python3 -m http.server 8000 -d ./docs
```

随后在浏览器打开 <http://localhost:8000> 即可体验。完整 JSON 字段规范请查阅 [references/schema.md](references/schema.md)，Agent 执行规程请查阅 [SKILL.md](SKILL.md)。

---

## 仓库目录结构（Repository Layout）

```text
bilingual-folio/
├── SKILL.md                     # AI Agent 端到端五步工作流主规程
├── assets/
│   ├── reader.{css,js}          # 多语种双栏排版、模式切换、目录与罗马/阿拉伯页码跳转
│   ├── annotate.{css,js}        # Apple Books 式高亮、划线、笔记、书签、出处复制与备份
│   └── lang_study.{css,js}      # 多语种离线查词、TTS 朗读、全书例句检索、选句拆解与 Anki 导出
├── scripts/
│   ├── render_pdf_pages.py      # PDF 页面渲染辅助（Poppler 优先，macOS 原生 PDFKit 自动兜底）
│   ├── validate_chapter.py      # HTML 标签平衡、页码连续性与双语脚注一致性严格校验器
│   ├── build_dict.py            # 多语种离线词典、屈折词形展开与跨章双语例句库构建器
│   └── build_folio.py           # 单文件静态 HTML 站点 + 双版 Markdown 生成与完整性校验器
├── references/
│   └── schema.md                # manifest.json / pairs.json / custom_dict.json / glossary.json 规范
├── examples/
│   └── classics-anthology/      # 英(密尔)·德(康德)·法(卢梭)·日(福泽谕吉) 四语公版完整示例工程
└── docs/                        # 由示例工程构建生成的静态站点（直接托管于 GitHub Pages）
```

---

## English Overview

**Bilingual Folio** (`bilingual-folio`) is an AI Agent Skill and zero-dependency Python 3.9+ static site generator for crafting scholarly side-by-side bilingual editions of books, philosophical treatises, legal classics, and reading-group texts.

- **Multilingual out of the box**: Supports `en`, `de`, `fr`, `ja`, `es`, `it`, `pt`, `ru`, `ko`, `nl`, `la`, `el`, and `ar` (including multi-language anthologies, `<ruby>` furigana, French/Italian elisions, German `ß ↔ ss`, and RTL scripts).
- **100% Static & Self-Contained**: Generates standalone HTML pages + offline JSON dictionary & cross-chapter sentence concordance. Host anywhere (GitHub Pages, Cloudflare Pages, Nginx, Caddy) with zero backend or user tracking.
- **Built-in Language Study & Local Annotations**: Combines Apple Books–style local highlights/notes/bookmarks (`localStorage`) with instant word/phrase lookup, native Web Speech TTS, lemma resolution, in-book bilingual concordance examples, sentence breakdown, flashcard quiz mode, and Anki `.tsv` export.

---

## 致谢与许可（Acknowledgments & License）

- 英语离线词典构建默认按需下载缓存 [skywind3000/ECDICT](https://github.com/skywind3000/ECDICT)（MIT License）。
- `examples/classics-anthology/` 所收录之密尔《论自由》（1859）、康德《答这个问题：什么是启蒙？》（1784）、卢梭《社会契约论》（1762）与福泽谕吉《劝学篇》初编（1872）原文均属公有领域（Public Domain）文献。
- 本项目以 [MIT License](LICENSE) 开源发布。
