/* bilingual-folio 本地批注模块（高亮 / 划线 / 笔记 / 书签 / 阅读进度恢复），通过 window.FOLIO_CFG 参数化驱动 */
(function () {
  'use strict';
  var CFG = window.FOLIO_CFG || {};
  var KEY = CFG.notesKey || 'folio-notes-v1';
  var POSKEY = CFG.posKey || 'folio-pos';
  var APP_ID = CFG.backupApp || 'folio-notes';
  var LASTC = 'folio-lastc', TIPKEY = 'folio-tip-notes';
  var COLORS = ['y', 'g', 'b', 'p', 'v', 'u'];
  var CNAME = { y: '黄色', g: '绿色', b: '蓝色', p: '粉色', v: '紫色', u: '划线' };
  var RID = /^[A-Za-z0-9_-]{1,40}$/, RK = /^(b\d{4}|fni-\d{1,3}):(en|zh|bg\d{1,2})$/, RO = /^(b\d{4}|fni-\d{1,3})$/;
  var SRC_EN = (CFG.authorEn ? CFG.authorEn + ', ' : '') + (CFG.bookTitleEn || 'Source Text');
  var BOOK_ZH = (CFG.authorZh ? CFG.authorZh : '') + '《' + (CFG.bookTitleZh || '双语读本') + '》';
  var SRC_LANG_NAME = CFG.sourceLangName || '原文';
  var TGT_LANG_NAME = CFG.targetLangName || '译文';
  var SRC_LANG_CODE = CFG.sourceLang || 'en';
  var CHAP_LABEL = CFG.chapTitle || '';
  var FILE_TAG = (CFG.bookTitleZh || '双语读本') + (CHAP_LABEL ? '_' + CHAP_LABEL.replace(/\s+/g, '') : '');
  var NOWRAP = /^(TABLE|THEAD|TBODY|TFOOT|TR|COLGROUP|COL)$/;

  var d = document, body = d.body, doc = d.getElementById('doc'), bar = d.querySelector('.bar');
  if (!doc || !bar) return;
  var TOC = CFG.toc || [];
  var COARSE = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
  var store = { hl: [], bm: [] }, canStore = true, dirty = false;

  var tb = d.getElementById('nbTb'), pn = d.getElementById('nbPanel'), md = d.getElementById('nbModal'),
      ts = d.getElementById('nbToast'), nbBtn = d.getElementById('nbBtn'), bmBtn = d.getElementById('bmBtn');
  var list = pn.querySelector('.nb-list'), tools = pn.querySelector('.nb-tools'), fileIn = d.getElementById('nbFile');
  var mdQ = md.querySelector('.q'), mdT = md.querySelector('textarea');
  var tsMsg = ts.querySelector('span'), tsBtn = ts.querySelector('button');

  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(label, fn, cls) { var b = el('button', cls || null, label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(t) { var x = new Date(t); return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()); }
  function fmtDT(t) { var x = new Date(t); return fmtDate(t) + ' ' + pad2(x.getHours()) + ':' + pad2(x.getMinutes()); }
  function ymd() { var x = new Date(); return '' + x.getFullYear() + pad2(x.getMonth() + 1) + pad2(x.getDate()); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
  function num(v) { return (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : 0; }
  function cleanPg(v) {
    if (typeof v === 'number' && isFinite(v) && v > 0) return '' + Math.floor(v);
    if (typeof v === 'string') { var s = v.trim().toLowerCase(); if (/^(?:[ivxlcdm]{1,8}|\d{1,4})$/.test(s)) return s; }
    return '';
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function each(nl, fn) { Array.prototype.forEach.call(nl, fn); }
  function owner(k) { return k.split(':')[0]; }
  function side(k) { return k.split(':')[1]; }
  function visible(e) { return e.getClientRects().length > 0; }
  function narrow() { return !!(window.matchMedia && window.matchMedia('(max-width:820px)').matches); }

  function cleanSeg(x) {
    if (!x || typeof x.k !== 'string' || !RK.test(x.k) || typeof x.x !== 'string' || !x.x) return null;
    return { k: x.k, a: num(x.a), b: num(x.b), x: x.x.slice(0, 20000), pre: str(x.pre, 64), suf: str(x.suf, 64) };
  }
  function cleanHL(h) {
    if (!h || typeof h !== 'object' || typeof h.id !== 'string' || !RID.test(h.id) || !Array.isArray(h.s)) return null;
    var s = h.s.map(cleanSeg).filter(Boolean);
    if (!s.length) return null;
    var t = num(h.t) || Date.now();
    return { id: h.id, c: COLORS.indexOf(h.c) >= 0 ? h.c : 'y', n: str(h.n, 20000), t: t, u: num(h.u) || t, pg: cleanPg(h.pg), s: s };
  }
  function cleanBM(m) {
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !RID.test(m.id) || typeof m.k !== 'string' || !RO.test(m.k)) return null;
    var t = num(m.t) || Date.now();
    return { id: m.id, k: m.k, t: t, u: num(m.u) || t, pg: cleanPg(m.pg), x: str(m.x, 200) };
  }
  function plainHL(h) {
    return { id: h.id, c: h.c, n: h.n, t: h.t, u: h.u, pg: h.pg,
             s: h.s.map(function (s) { return { k: s.k, a: s.a, b: s.b, x: s.x, pre: s.pre, suf: s.suf }; }) };
  }
  function uniq(arr) { var seen = {}; return arr.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; }); }
  function load() {
    store = { hl: [], bm: [] };
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { canStore = false; return; }
    if (!raw) return;
    try {
      var o = JSON.parse(raw);
      store.hl = uniq((Array.isArray(o.hl) ? o.hl : []).map(cleanHL).filter(Boolean));
      store.bm = uniq((Array.isArray(o.bm) ? o.bm : []).map(cleanBM).filter(Boolean));
    } catch (e) {
      lsSet(KEY + '-unreadable-' + Date.now(), raw);
    }
  }
  function save() {
    if (!canStore) return;
    if (!lsSet(KEY, JSON.stringify({ v: 1, hl: store.hl.map(plainHL), bm: store.bm })))
      toast('保存失败：浏览器存储不可用或已满，请先导出备份');
  }

  var CS = [].slice.call(d.querySelectorAll('[data-ak]')), AK = {}, AKI = {};
  CS.forEach(function (c, i) { var k = c.getAttribute('data-ak'); AK[k] = c; AKI[k] = i; });
  var ANCH = [].filter.call(doc.children, function (e) { return !!e.id; });
  var TOCI = {}, SEC = {}, ORD = {};
  TOC.forEach(function (t, i) { TOCI[t.id] = i; });
  (function () {
    var cur = -1;
    ANCH.forEach(function (e, i) { if (TOCI.hasOwnProperty(e.id)) cur = TOCI[e.id]; SEC[e.id] = cur; ORD[e.id] = i; });
  })();
  function ordOf(k) { return ORD.hasOwnProperty(k) ? ORD[k] : 1e9; }
  function secOf(k) { return SEC.hasOwnProperty(k) ? SEC[k] : -1; }
  function secTitle(si) { return si === -2 ? '未能定位的标记' : (si < 0 || !TOC[si]) ? '章首' : TOC[si].t; }
  function secChain(si) {
    if (si < 0 || !TOC[si]) return '';
    var out = [], lv = TOC[si].lv;
    for (var i = si - 1; i >= 0 && lv > 1; i--) if (TOC[i].lv < lv) { out.unshift(TOC[i].t); lv = TOC[i].lv; }
    return out.join(' › ');
  }
  function offsetIn(C, node, off) { var r = d.createRange(); r.setStart(C, 0); r.setEnd(node, off); return r.toString().length; }
  function pageAt(k, off) {
    var C = AK[k]; if (!C) return '';
    var p = '', pm = C.querySelectorAll('.pg-mark[data-page]');
    for (var i = 0; i < pm.length; i++) { if (offsetIn(C, pm[i], 0) <= off) p = cleanPg(pm[i].getAttribute('data-page')); else break; }
    if (p) return p;
    var e = C.closest('[data-pg]');
    return e ? cleanPg(e.getAttribute('data-pg')) : '';
  }

  function mkSeg(k, a, b) {
    var t = AK[k].textContent;
    return { k: k, a: a, b: b, x: t.slice(a, b), pre: t.slice(Math.max(0, a - 32), a), suf: t.slice(b, b + 32) };
  }
  function segsFromRange(R) {
    var out = [];
    for (var i = 0; i < CS.length; i++) {
      var C = CS[i];
      if (!R.intersectsNode(C) || !visible(C)) continue;
      var t = C.textContent, a = 0, b = t.length;
      if (C.contains(R.startContainer)) a = offsetIn(C, R.startContainer, R.startOffset);
      if (C.contains(R.endContainer)) b = offsetIn(C, R.endContainer, R.endOffset);
      while (a < b && /\s/.test(t.charAt(a))) a++;
      while (b > a && /\s/.test(t.charAt(b - 1))) b--;
      if (b > a) out.push(mkSeg(C.getAttribute('data-ak'), a, b));
    }
    return out;
  }
  function ctxScore(t, i, s) {
    var n = 0, j, e = i + s.x.length;
    for (j = 1; j <= s.pre.length && i - j >= 0; j++) { if (t.charAt(i - j) === s.pre.charAt(s.pre.length - j)) n++; else break; }
    for (j = 0; j < s.suf.length && e + j < t.length; j++) { if (t.charAt(e + j) === s.suf.charAt(j)) n++; else break; }
    return n;
  }
  function anchorSeg(s) {
    var C = AK[s.k]; if (!C) return false;
    var t = C.textContent;
    if (t.slice(s.a, s.b) === s.x) return true;
    var best = -1, bs = -1, i = t.indexOf(s.x);
    while (i >= 0) { var sc = ctxScore(t, i, s) - Math.abs(i - s.a) / 1e6; if (sc > bs) { bs = sc; best = i; } i = t.indexOf(s.x, i + 1); }
    if (best < 0) return false;
    s.a = best; s.b = best + s.x.length; dirty = true;
    return true;
  }

  function wrapRange(C, a, b, h) {
    var w = d.createTreeWalker(C, NodeFilter.SHOW_TEXT, null), n, pos = 0, parts = [], ms = [];
    while ((n = w.nextNode())) { var L = n.data.length; if (pos + L > a && pos < b) parts.push([n, pos]); pos += L; if (pos >= b) break; }
    parts.forEach(function (p) {
      var node = p[0], s = Math.max(0, a - p[1]), e = Math.min(node.data.length, b - p[1]);
      if (e <= s || !/\S/.test(node.data.slice(s, e)) || NOWRAP.test(node.parentNode.nodeName)) return;
      if (e < node.data.length) node.splitText(e);
      var mid = s > 0 ? node.splitText(s) : node;
      var m = d.createElement('mark'); m.setAttribute('data-hl', h.id);
      mid.parentNode.insertBefore(m, mid); m.appendChild(mid); ms.push(m);
    });
    return ms;
  }
  function marksOf(id) { return [].slice.call(doc.querySelectorAll('mark[data-hl="' + id + '"]')); }
  function decorate(h, ms) {
    ms = ms || marksOf(h.id);
    ms.forEach(function (m, i) {
      m.className = 'hl c-' + h.c + (h.n ? ' has-note' : '') + (i === ms.length - 1 ? ' hl-end' : '');
      if (h.n) m.title = h.n.length > 300 ? h.n.slice(0, 300) + '…' : h.n; else m.removeAttribute('title');
    });
  }
  function firstOk(h) { for (var i = 0; i < h.s.length; i++) if (h.s[i]._ok) return h.s[i]; return null; }
  function okSegs(h) { return h ? h.s.filter(function (s) { return s._ok; }) : []; }
  function render(h) {
    var ms = [];
    h.s.forEach(function (s) { s._ok = anchorSeg(s); if (s._ok) ms = ms.concat(wrapRange(AK[s.k], s.a, s.b, h)); });
    decorate(h, ms);
    var f = firstOk(h);
    if (ms.length && f) {
      h._ok = true;
      var p = pageAt(f.k, f.a); if (p && p !== h.pg) { h.pg = p; dirty = true; }
      h._sec = secOf(owner(f.k)); h._ord = AKI[f.k] * 1e6 + f.a;
    } else { h._ok = false; h._sec = -2; h._ord = Infinity; }
  }
  function unwrapMark(m) { var p = m.parentNode; if (!p) return; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }
  function unrender(h) { marksOf(h.id).forEach(unwrapMark); }
  function byId(id) { for (var i = 0; i < store.hl.length; i++) if (store.hl[i].id === id) return store.hl[i]; return null; }

  function createFromSegs(segs, c) {
    if (!segs || !segs.length) return null;
    var now = Date.now(), h;
    var ov = store.hl.filter(function (x) {
      return x._ok && x.s.some(function (s1) { return s1._ok && segs.some(function (s2) { return s1.k === s2.k && s1.a < s2.b && s2.a < s1.b; }); });
    });
    if (!ov.length) {
      h = { id: uid('h'), c: c, n: '', t: now, u: now, pg: '', s: segs };
      store.hl.push(h);
    } else {
      var by = {}, ns = [];
      var add = function (s) { (by[s.k] = by[s.k] || []).push([s.a, s.b]); };
      segs.forEach(add);
      ov.forEach(function (o) { o.s.forEach(function (s) { if (s._ok) add(s); }); unrender(o); });
      Object.keys(by).sort(function (x, y) { return AKI[x] - AKI[y]; }).forEach(function (k) {
        var iv = by[k].sort(function (x, y) { return x[0] - y[0]; }), cur = iv[0].slice();
        for (var i = 1; i < iv.length; i++) {
          if (iv[i][0] <= cur[1]) cur[1] = Math.max(cur[1], iv[i][1]);
          else { ns.push(mkSeg(k, cur[0], cur[1])); cur = iv[i].slice(); }
        }
        ns.push(mkSeg(k, cur[0], cur[1]));
      });
      h = ov[0];
      h.s = ns; h.c = c; h.u = now;
      h.n = ov.map(function (o) { return o.n; }).filter(Boolean).join('\n\n');
      h.t = Math.min.apply(null, ov.map(function (o) { return o.t; }));
      store.hl = store.hl.filter(function (x) { return x === h || ov.indexOf(x) < 0; });
    }
    render(h); save(); refresh();
    return h;
  }
  function removeHL(h) {
    unrender(h);
    var i = store.hl.indexOf(h);
    if (i >= 0) store.hl.splice(i, 1);
    save(); refresh();
    toast('已删除标记', '撤销', function () {
      if (byId(h.id)) return;
      store.hl.splice(Math.min(i < 0 ? store.hl.length : i, store.hl.length), 0, h);
      render(h); save(); refresh();
    });
  }

  function cite(segs, fallbackPg) {
    var txt = segs.map(function (s) { return s.x.replace(/\s+/g, ' '); }).join('\n');
    var k = { en: 0, zh: 0, bg: 0 };
    segs.forEach(function (s) { var sd = side(s.k); k[/^bg/.test(sd) ? 'bg' : sd] = 1; });
    var p1 = pageAt(segs[0].k, segs[0].a) || fallbackPg || '';
    var p2 = pageAt(segs[segs.length - 1].k, segs[segs.length - 1].a) || p1;
    var pg = p1 && p2 && p2 !== p1 ? p1 + '–' + p2 : (p1 ? '' + p1 : '');
    if (k.en && !k.zh && !k.bg) return '“' + txt + '”\n— ' + SRC_EN + (pg ? ', p. ' + pg : '') + '.';
    if (k.bg && !k.en && !k.zh) return txt + '\n——译者背景导读（非原书正文），' + BOOK_ZH + (CHAP_LABEL ? ' ' + CHAP_LABEL : '') + (pg ? '（原书第 ' + pg + ' 页处）' : '');
    return (k.zh && !k.en ? '“' + txt + '”' : txt) + '\n——' + BOOK_ZH + (pg ? '第 ' + pg + ' 页' : '') +
      '；以' + SRC_LANG_NAME + '原文为准' + (k.bg ? '；含译者背景导读（非原书正文）' : '');
  }
  function fallbackCopy(t) {
    var ta = el('textarea'); ta.value = t; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    body.appendChild(ta); ta.select();
    try { ta.setSelectionRange(0, t.length); } catch (e) {}
    try { d.execCommand('copy'); } catch (e) {}
    body.removeChild(ta);
  }
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(null, function () { fallbackCopy(t); });
    else fallbackCopy(t);
  }

  var tbMode = null, tbH = null, tbSegs = null, mouseDown = false, selTimer = null;
  function hideTb() { tb.hidden = true; tbMode = null; tbH = null; tbSegs = null; }
  function clearSel() { var s = window.getSelection && window.getSelection(); if (s && s.removeAllRanges) s.removeAllRanges(); }
  function rectsOf(arr) {
    var out = [];
    arr.forEach(function (x) { each(x.getClientRects(), function (r) { if (r.width > 0 && r.height > 0) out.push(r); }); });
    return out;
  }
  function lastColor() { var c = lsGet(LASTC); return COLORS.indexOf(c) >= 0 ? c : 'y'; }
  function showTb(mode, h, rects) {
    if (!rects.length) { hideTb(); return; }
    tbMode = mode; tbH = h || null;
    each(tb.querySelectorAll('.dot'), function (x) { x.classList.toggle('on', !!h && x.getAttribute('data-c') === h.c); });
    tb.querySelector('[data-act="del"]').hidden = mode !== 'edit';
    var tn = tb.querySelector('.tn');
    if (h && h.n) { tn.textContent = h.n; tn.hidden = false; } else tn.hidden = true;
    tb.style.visibility = 'hidden'; tb.hidden = false;
    var w = tb.offsetWidth, ht = tb.offsetHeight, vw = d.documentElement.clientWidth, vh = window.innerHeight;
    var barB = bar.getBoundingClientRect().bottom, f = rects[0], l = rects[rects.length - 1];
    var fitsAbove = f.top - ht - 10 > barB + 4, ref, top;
    if (!COARSE && fitsAbove) { ref = f; top = f.top - ht - 10; }
    else {
      ref = l; top = l.bottom + 10;
      if (top + ht > vh - 4) { if (!COARSE && fitsAbove) { ref = f; top = f.top - ht - 10; } else top = Math.max(barB + 4, vh - 4 - ht); }
    }
    var left = Math.max(8, Math.min((ref.left + ref.right) / 2 - w / 2, vw - w - 8));
    tb.style.left = (left + window.pageXOffset) + 'px';
    tb.style.top = (top + window.pageYOffset) + 'px';
    tb.style.visibility = '';
  }
  function onSel() {
    if (mouseDown) return;
    var s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) { if (tbMode === 'sel') hideTb(); return; }
    var R = s.getRangeAt(0), segs = R.intersectsNode(doc) ? segsFromRange(R) : [];
    if (!segs.length) { if (tbMode === 'sel') hideTb(); return; }
    showTb('sel', null, rectsOf([R]));
    if (tbMode === 'sel') tbSegs = segs;
  }
  d.addEventListener('selectionchange', function () { clearTimeout(selTimer); selTimer = setTimeout(onSel, COARSE ? 350 : 200); });
  d.addEventListener('mousedown', function (e) {
    if (tb.contains(e.target)) return;
    mouseDown = true;
    if (tbMode === 'edit' && !(e.target.closest && e.target.closest('mark.hl'))) hideTb();
  });
  d.addEventListener('mouseup', function (e) {
    if (!mouseDown) return;
    mouseDown = false;
    if (!tb.contains(e.target)) setTimeout(onSel, 0);
  });
  d.addEventListener('touchstart', function (e) {
    if (tbMode === 'edit' && !tb.contains(e.target) && !(e.target.closest && e.target.closest('mark.hl'))) hideTb();
  }, { passive: true });
  doc.addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('mark.hl');
    if (!m || e.target.closest('a')) return;
    var s = window.getSelection(); if (s && !s.isCollapsed) return;
    var h = byId(m.getAttribute('data-hl')); if (!h) return;
    showTb('edit', h, rectsOf(marksOf(h.id)));
  });
  tb.addEventListener('mousedown', function (e) { e.preventDefault(); });
  tb.addEventListener('click', function (e) {
    var b = e.target.closest('button,.tn'); if (!b) return;
    var c = b.getAttribute('data-c'), act = b.getAttribute('data-act'), h;
    if (b.classList.contains('tn')) { h = tbH; hideTb(); if (h) openNote(h); return; }
    if (c) {
      lsSet(LASTC, c);
      if (tbMode === 'sel') { h = createFromSegs(tbSegs, c); clearSel(); if (h) showTb('edit', h, rectsOf(marksOf(h.id))); else hideTb(); }
      else if (tbH) { tbH.c = c; tbH.u = Date.now(); decorate(tbH); save(); refresh(); showTb('edit', tbH, rectsOf(marksOf(tbH.id))); }
      return;
    }
    if (act === 'note') {
      h = tbMode === 'sel' ? createFromSegs(tbSegs, lastColor()) : tbH;
      clearSel(); hideTb(); if (h) openNote(h);
    } else if (act === 'copy') {
      var segs = tbMode === 'sel' ? tbSegs : okSegs(tbH), pg = tbH ? tbH.pg : '';
      hideTb(); clearSel();
      if (segs && segs.length) { copyText(cite(segs, pg)); toast('已复制，并附出处与原书页码'); }
    } else if (act === 'del') {
      h = tbH; hideTb(); if (h) removeHL(h);
    }
  });

  var mdId = null;
  function openNote(h) {
    hideTb();
    mdId = h.id;
    mdQ.textContent = h.s.map(function (s) { return s.x.replace(/\s+/g, ' '); }).join(' … ');
    if (h.s.every(function (s) { return side(s.k) === 'en'; })) mdQ.lang = SRC_LANG_CODE; else mdQ.removeAttribute('lang');
    mdQ.className = 'q c-' + h.c;
    mdT.value = h.n || '';
    md.querySelector('[data-md="del"]').hidden = !h.n;
    md.hidden = false;
    mdT.focus();
    try { mdT.setSelectionRange(mdT.value.length, mdT.value.length); } catch (e) {}
  }
  function closeNote() { md.hidden = true; mdId = null; }
  function saveNote() {
    var h = mdId && byId(mdId), v = mdT.value.replace(/\s+$/, '');
    closeNote();
    if (!h || v === (h.n || '')) return;
    h.n = v; h.u = Date.now(); decorate(h); save(); refresh();
  }
  md.addEventListener('click', function (e) {
    if (e.target === md) { saveNote(); return; }
    var a = e.target.getAttribute && e.target.getAttribute('data-md');
    if (a === 'save') saveNote();
    else if (a === 'cancel') closeNote();
    else if (a === 'del') { mdT.value = ''; saveNote(); toast('已删除笔记（标记保留）'); }
  });
  mdT.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(); } });

  var tsT = null, tsFn = null;
  function toast(msg, act, fn) {
    tsMsg.textContent = msg; tsFn = fn || null;
    if (act) { tsBtn.textContent = act; tsBtn.hidden = false; } else tsBtn.hidden = true;
    ts.hidden = false; clearTimeout(tsT);
    tsT = setTimeout(function () { ts.hidden = true; tsFn = null; }, act ? 6000 : 2600);
  }
  tsBtn.addEventListener('click', function () { var f = tsFn; ts.hidden = true; tsFn = null; clearTimeout(tsT); if (f) f(); });

  function topIdx() {
    var y = bar.getBoundingClientRect().bottom + 24, lo = 0, hi = ANCH.length - 1, ans = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (ANCH[mid].getBoundingClientRect().bottom > y) { ans = mid; hi = mid - 1; } else lo = mid + 1; }
    return ans;
  }
  function curAnchor() {
    var i = topIdx(); if (i < 0) return null;
    while (i < ANCH.length - 1 && ANCH[i].classList.contains('k-divider')) i++;
    return ANCH[i];
  }
  function pastHeader() { return ANCH.length > 0 && ANCH[0].getBoundingClientRect().top < bar.getBoundingClientRect().bottom; }
  function bmAt(k) { for (var i = 0; i < store.bm.length; i++) if (store.bm[i].k === k) return store.bm[i]; return null; }
  function snippet(e) { var z = e.querySelector('.zh') || e; return (z.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90); }
  function markBookmarks() {
    each(doc.querySelectorAll('.bm'), function (x) { x.classList.remove('bm'); });
    store.bm.forEach(function (m) { var e = d.getElementById(m.k); if (e) e.classList.add('bm'); });
  }
  function updBm() {
    var e = curAnchor(), on = !!(e && bmAt(e.id));
    bmBtn.classList.toggle('on', on);
    bmBtn.title = on ? '移除当前位置的书签' : '为当前阅读位置加书签';
  }
  bmBtn.addEventListener('click', function () {
    var e = curAnchor(); if (!e) return;
    var m = bmAt(e.id), p = cleanPg(e.getAttribute('data-pg'));
    if (m) { store.bm.splice(store.bm.indexOf(m), 1); save(); refresh(); toast('已移除书签'); return; }
    var now = Date.now();
    store.bm.push({ id: uid('m'), k: e.id, t: now, u: now, pg: p, x: snippet(e) });
    save(); refresh(); toast('已加书签' + (p ? ' · p.' + p : ''));
  });
  var posT = null;
  window.addEventListener('scroll', function () {
    if (posT) return;
    posT = setTimeout(function () { posT = null; var e = pastHeader() ? curAnchor() : null; lsSet(POSKEY, e ? e.id : ''); updBm(); }, 350);
  }, { passive: true });
  function restorePos() {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (location.hash) return false;
    var id = lsGet(POSKEY); if (!id || !RO.test(id)) return false;
    var e = d.getElementById(id); if (!e) return false;
    e.scrollIntoView({ block: 'start' });
    var p = cleanPg(e.getAttribute('data-pg'));
    toast('已回到上次阅读位置' + (p ? ' · p.' + p : ''), '回到开头', function () { window.scrollTo(0, 0); });
    return true;
  }

  var tab = 'hl', fC = '', fNote = false, fQ = '', sortBy = 'pos';
  function isOpen() { return !pn.hidden; }
  function keepPos(fn) { var e = curAnchor(), y = e ? e.getBoundingClientRect().top : 0; fn(); if (e) window.scrollBy(0, e.getBoundingClientRect().top - y); }
  function openPanel() { hideTb(); keepPos(function () { pn.hidden = false; body.classList.add('nb-open'); }); nbBtn.classList.add('on'); renderList(); }
  function closePanel() { keepPos(function () { pn.hidden = true; body.classList.remove('nb-open'); }); nbBtn.classList.remove('on'); }
  nbBtn.addEventListener('click', function () { if (isOpen()) closePanel(); else openPanel(); });
  pn.querySelector('.nb-x').addEventListener('click', closePanel);
  each(pn.querySelectorAll('.nb-tabs button'), function (b) {
    b.addEventListener('click', function () {
      tab = b.getAttribute('data-tab');
      each(pn.querySelectorAll('.nb-tabs button'), function (x) { x.classList.toggle('on', x === b); });
      tools.hidden = tab !== 'hl'; list.scrollTop = 0; renderList();
    });
  });
  each(pn.querySelectorAll('.nb-cf button'), function (b) {
    b.addEventListener('click', function () {
      fC = b.getAttribute('data-f') || '';
      each(pn.querySelectorAll('.nb-cf button'), function (x) { x.classList.toggle('on', x === b); });
      renderList();
    });
  });
  d.getElementById('nbOnly').addEventListener('change', function (e) { fNote = e.target.checked; renderList(); });
  d.getElementById('nbSort').addEventListener('change', function (e) { sortBy = e.target.value; renderList(); });
  d.getElementById('nbQ').addEventListener('input', function (e) { fQ = e.target.value; renderList(); });

  function kindLabel(h) {
    var seen = {}, out = [];
    h.s.forEach(function (s) {
      var sd = side(s.k), fn = /^fni-/.test(s.k);
      var l = /^bg/.test(sd) ? '背景导读' : fn ? (sd === 'en' ? '原注' + SRC_LANG_NAME : '原注' + TGT_LANG_NAME) : (sd === 'en' ? SRC_LANG_NAME + '原文' : TGT_LANG_NAME);
      if (!seen[l]) { seen[l] = 1; out.push(l); }
    });
    return out.join(' + ');
  }
  function byPos(a, b) { return (a._ord - b._ord) || (a.t - b.t); }
  function empty(msg) { list.appendChild(el('div', 'nb-empty', msg)); }
  function groupHead(si) {
    var g = el('div', 'nb-grp', secTitle(si));
    if (si === -2) g.appendChild(el('small', null, '页面文字已修订，这些标记暂时显示不出来；原文片段与笔记仍保留。'));
    else { var ch = secChain(si); if (ch) g.appendChild(el('small', null, ch)); }
    return g;
  }
  function itemEl(h) {
    var it = el('div', 'nb-it c-' + h.c), m = el('div', 'm');
    m.appendChild(el('span', 'sw c-' + h.c));
    m.appendChild(el('span', null, (h.pg ? 'p.' + h.pg + ' · ' : '') + kindLabel(h) + ' · ' + fmtDate(h.t)));
    it.appendChild(m);
    var q = el('div', 'q', h.s.map(function (s) { return s.x.replace(/\s+/g, ' '); }).join(' … '));
    if (h.s.every(function (s) { return side(s.k) === 'en'; })) q.lang = SRC_LANG_CODE;
    q.title = h._ok ? '跳到原处' : '当前页面中找不到这段文字';
    q.addEventListener('click', function () { jumpTo(h); });
    it.appendChild(q);
    if (h.n) { var n = el('div', 'n', h.n); n.title = '编辑笔记'; n.addEventListener('click', function () { openNote(h); }); it.appendChild(n); }
    var ops = el('div', 'ops');
    ops.appendChild(btn(h.n ? '编辑笔记' : '写笔记', function () { openNote(h); }));
    ops.appendChild(btn('复制', function () { copyText(cite(h.s, h.pg)); toast('已复制，并附出处与原书页码'); }));
    ops.appendChild(btn('删除', function () { removeHL(h); }, 'del'));
    it.appendChild(ops);
    return it;
  }
  function renderHL() {
    var q = fQ.replace(/^\s+|\s+$/g, '').toLowerCase();
    var items = store.hl.filter(function (h) {
      if (fC && h.c !== fC) return false;
      if (fNote && !h.n) return false;
      if (q) { var hay = (h.s.map(function (s) { return s.x; }).join(' ') + ' ' + (h.n || '')).toLowerCase(); if (hay.indexOf(q) < 0) return false; }
      return true;
    });
    if (!items.length) { empty(store.hl.length ? '没有符合筛选条件的标记。' : '还没有标记。\n选中正文里的文字，就可以高亮、划线或写笔记。'); return; }
    if (sortBy === 'pos') items.sort(byPos); else items.sort(function (a, b) { return b.t - a.t; });
    var last = null;
    items.forEach(function (h) {
      if (sortBy === 'pos' && h._sec !== last) { last = h._sec; list.appendChild(groupHead(h._sec)); }
      list.appendChild(itemEl(h));
    });
  }
  function renderBM() {
    if (!store.bm.length) { empty('还没有书签。\n点顶栏的“书签”，为当前阅读位置加书签。'); return; }
    store.bm.slice().sort(function (a, b) { return ordOf(a.k) - ordOf(b.k); }).forEach(function (m) {
      var it = el('div', 'nb-it nb-bm');
      it.appendChild(el('div', 'm', (m.pg ? 'p.' + m.pg + ' · ' : '') + secTitle(secOf(m.k)) + ' · ' + fmtDate(m.t)));
      var q = el('div', 'q', m.x || '（空白段落）'); q.title = '跳到书签位置';
      q.addEventListener('click', function () { go(m.k); });
      it.appendChild(q);
      var ops = el('div', 'ops');
      ops.appendChild(btn('删除', function () { store.bm.splice(store.bm.indexOf(m), 1); save(); refresh(); }, 'del'));
      it.appendChild(ops);
      list.appendChild(it);
    });
  }
  function renderList() {
    var st = list.scrollTop;
    list.textContent = '';
    if (tab === 'hl') renderHL(); else renderBM();
    list.scrollTop = st;
  }
  function refresh() {
    nbBtn.querySelector('.cnt').textContent = store.hl.length;
    pn.querySelector('[data-tab="hl"] span').textContent = store.hl.length;
    pn.querySelector('[data-tab="bm"] span').textContent = store.bm.length;
    markBookmarks(); updBm();
    if (isOpen()) renderList();
  }

  function flash(arr) {
    arr.forEach(function (m) { m.classList.remove('hl-flash'); void m.offsetWidth; m.classList.add('hl-flash'); });
    setTimeout(function () { arr.forEach(function (m) { m.classList.remove('hl-flash'); }); }, 1800);
  }
  var noKeep = false;
  function ensureVisible(k) {
    var sd = side(k);
    if (/^bg/.test(sd) && body.classList.contains('no-bg')) {
      var t = d.getElementById('bgToggle');
      if (t) { t.checked = true; t.dispatchEvent(new Event('change')); }
    }
    if ((sd === 'en' && body.classList.contains('mode-zh')) || (sd === 'zh' && body.classList.contains('mode-en'))) {
      var bb = d.querySelector('.seg button[data-mode="bi"]');
      if (bb) { noKeep = true; bb.click(); noKeep = false; }
    }
  }
  function jumpTo(h) {
    var f = firstOk(h), ms = marksOf(h.id);
    if (!f || !ms.length) { toast('这条标记在当前页面中找不到对应文字'); return; }
    ensureVisible(f.k);
    if (narrow()) closePanel();
    hideTb();
    var vis = ms.filter(visible);
    (vis[0] || ms[0]).scrollIntoView({ block: 'center' });
    flash(vis.length ? vis : ms);
  }
  function go(id) {
    var e = d.getElementById(id); if (!e) { toast('找不到这个位置'); return; }
    if (narrow()) closePanel();
    e.scrollIntoView({ block: 'start' });
    e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash');
    setTimeout(function () { e.classList.remove('flash'); }, 1700);
  }

  function base() { return location.origin + location.pathname; }
  function buildMD() {
    var hs = store.hl.slice().sort(byPos), notes = hs.filter(function (h) { return h.n; }).length, L = [], last = null;
    L.push('# ' + BOOK_ZH + (CHAP_LABEL ? ' ' + CHAP_LABEL : '') + ' · 我的标记与笔记', '');
    L.push('> 导出时间：' + fmtDT(Date.now()) + '；共 ' + hs.length + ' 条标记（其中 ' + notes + ' 条有笔记）、' + store.bm.length + ' 个书签。');
    L.push('> 出处：' + SRC_EN + (CHAP_LABEL ? ' · ' + CHAP_LABEL : '') + '；页面 ' + base());
    L.push('> 对照译本仅供参考，以' + SRC_LANG_NAME + '原文为准；“背景导读”为补充笺注，非原书正文。', '');
    hs.forEach(function (h) {
      if (h._sec !== last) { last = h._sec; L.push('## ' + secTitle(h._sec), ''); }
      var f = firstOk(h), pg = h.pg ? (f ? '[p.' + h.pg + '](' + base() + '#' + owner(f.k) + ')' : 'p.' + h.pg) : '';
      L.push('- **' + CNAME[h.c] + '**' + (pg ? ' · ' + pg : '') + ' · ' + kindLabel(h) + ' · ' + fmtDate(h.t));
      h.s.forEach(function (s) { L.push('  > ' + s.x.replace(/\s+/g, ' ')); });
      if (h.n) { L.push(''); h.n.split('\n').forEach(function (x, i) { L.push('  ' + (i ? '' : '**笔记**：') + x); }); }
      L.push('');
    });
    if (store.bm.length) {
      L.push('## 书签', '');
      store.bm.slice().sort(function (a, b) { return ordOf(a.k) - ordOf(b.k); }).forEach(function (m) {
        L.push('- [' + (m.pg ? 'p.' + m.pg : '位置') + '](' + base() + '#' + m.k + ') · ' + secTitle(secOf(m.k)) + (m.x ? ' · ' + m.x : ''));
      });
      L.push('');
    }
    return L.join('\n');
  }
  function buildJSON() { return JSON.stringify({ app: APP_ID, v: 1, exported: new Date().toISOString(), hl: store.hl.map(plainHL), bm: store.bm }, null, 1); }
  function download(name, text, type) {
    var b = new Blob([text], { type: type + ';charset=utf-8' }), u = URL.createObjectURL(b), a = el('a');
    a.href = u; a.download = name; body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); body.removeChild(a); }, 1500);
  }
  function importData(o) {
    var add = 0, upd = 0;
    (Array.isArray(o.hl) ? o.hl : []).map(cleanHL).filter(Boolean).forEach(function (h) {
      var x = byId(h.id);
      if (!x) { store.hl.push(h); render(h); add++; }
      else if (h.u > x.u) { unrender(x); store.hl[store.hl.indexOf(x)] = h; render(h); upd++; }
    });
    (Array.isArray(o.bm) ? o.bm : []).map(cleanBM).filter(Boolean).forEach(function (m) {
      var x = null;
      for (var i = 0; i < store.bm.length; i++) if (store.bm[i].id === m.id) x = store.bm[i];
      if (!x) { if (!bmAt(m.k)) { store.bm.push(m); add++; } }
      else if (m.u > x.u) { store.bm[store.bm.indexOf(x)] = m; upd++; }
    });
    save(); refresh();
    toast('导入完成：新增 ' + add + ' 条，更新 ' + upd + ' 条');
    return { add: add, upd: upd };
  }
  fileIn.addEventListener('change', function () {
    var f = fileIn.files && fileIn.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var o = null; try { o = JSON.parse(rd.result); } catch (e) {}
      fileIn.value = '';
      if (!o || o.app !== APP_ID) { toast('导入失败：这不是本章节导出的标记备份文件'); return; }
      importData(o);
    };
    rd.readAsText(f);
  });
  pn.querySelector('.nb-foot').addEventListener('click', function (e) {
    var a = e.target.getAttribute && e.target.getAttribute('data-io'); if (!a) return;
    if (a === 'md') {
      if (!store.hl.length && !store.bm.length) { toast('还没有可导出的标记'); return; }
      download(FILE_TAG + '_我的标记_' + ymd() + '.md', buildMD(), 'text/markdown');
    } else if (a === 'json') download(FILE_TAG + '_标记备份_' + ymd() + '.json', buildJSON(), 'application/json');
    else if (a === 'imp') fileIn.click();
    else if (a === 'clr') {
      if (!store.hl.length && !store.bm.length) return;
      if (window.confirm('确定清空本浏览器中的全部 ' + store.hl.length + ' 条标记和 ' + store.bm.length + ' 个书签吗？建议先点“备份”。')) {
        store.hl.forEach(unrender); store.hl = []; store.bm = []; save(); refresh(); toast('已清空');
      }
    }
  });

  d.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!md.hidden) { saveNote(); return; }
    if (!tb.hidden) { hideTb(); clearSel(); return; }
    if (isOpen()) closePanel();
  });
  var lastW = window.innerWidth;
  window.addEventListener('resize', function () { if (window.innerWidth !== lastW) { lastW = window.innerWidth; hideTb(); } });
  d.addEventListener('click', function (e) {
    var t = e.target;
    if (!(t.closest && (t.closest('.seg button') || t.id === 'bgToggle'))) return;
    hideTb();
    if (noKeep) return;
    var a = curAnchor(), y = a ? a.getBoundingClientRect().top : 0;
    setTimeout(function () { if (a) window.scrollBy(0, a.getBoundingClientRect().top - y); }, 0);
  }, true);
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    store.hl.forEach(unrender); load(); store.hl.forEach(render); refresh();
  });

  load();
  store.hl.forEach(render);
  if (dirty) save();
  dirty = false;
  refresh();
  var restored = restorePos();
  if (!canStore) toast('此浏览器禁止本地存储：标记在关闭页面后会丢失');
  else if (!restored && !lsGet(TIPKEY)) { lsSet(TIPKEY, '1'); toast('选中文字即可高亮、写笔记或查词学英语', '知道了', function () {}); }

  window.folioNotes = { store: function () { return store; }, buildMD: buildMD, buildJSON: buildJSON, importData: importData };
})();
