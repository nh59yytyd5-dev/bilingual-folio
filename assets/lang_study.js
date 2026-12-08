/* bilingual-folio 多语种外语学习模块（支持 en/de/fr/ja/es/it/pt/ru/ko/la/el/ar 等主流语言），通过 window.FOLIO_CFG 参数化驱动。
   纯静态前端运行，不改动正文容器 #doc 内任何节点，与已有高亮、笔记、书签完全兼容。 */
(function () {
  'use strict';
  var CFG = window.FOLIO_CFG || {};
  var SRC_LANG = (CFG.sourceLang || 'en').toLowerCase().split('-')[0];
  var SRC_NAME = CFG.sourceLangName || '外文';
  var IS_CJK_SRC = /^(ja|zh|lzh)$/.test(SRC_LANG);
  var VKEY = CFG.vocabKey || 'folio-vocab-v1';
  var AUTOKEY = CFG.autoDictKey || 'folio-es-auto';
  var VAPP = CFG.vocabApp || 'folio-vocab';
  var BOOK_TITLE = CFG.bookTitleZh || '双语读本';
  var BOOK_TAG = (CFG.slug || 'BilingualFolio').replace(/[^A-Za-z0-9_-]/g, '');
  var DICT_URL = CFG.dictUrl || 'folio_dict.json';
  var SENTS_URL = CFG.sentsUrl || 'folio_sents.json';
  var CHAP_IDX = typeof CFG.chapIdx === 'number' ? CFG.chapIdx : 0;
  var CHAP_META = CFG.chapters && CFG.chapters.length ? CFG.chapters : [['./', CFG.chapTitle || '正文']];

  /* 主流语种默认语音合成配置（可在 FOLIO_CFG.voices 中自定义覆盖） */
  var DEFAULT_VOICES = {
    en: [['en-GB', '🔊 英'], ['en-US', '🔊 美']],
    de: [['de-DE', '🔊 德语']],
    fr: [['fr-FR', '🔊 法语']],
    ja: [['ja-JP', '🔊 日语']],
    es: [['es-ES', '🔊 西语'], ['es-MX', '🔊 拉美']],
    it: [['it-IT', '🔊 意语']],
    pt: [['pt-PT', '🔊 葡语'], ['pt-BR', '🔊 巴葡']],
    ru: [['ru-RU', '🔊 俄语']],
    ko: [['ko-KR', '🔊 韩语']],
    nl: [['nl-NL', '🔊 荷语']],
    el: [['el-GR', '🔊 希腊']],
    la: [['it-IT', '🔊 拉丁拟音']],
    ar: [['ar-SA', '🔊 阿语']]
  };
  var VOICES = CFG.voices || DEFAULT_VOICES[SRC_LANG] || [[CFG.sourceLang || 'en-US', '🔊 朗读']];
  var PRIMARY_VOICE = (VOICES[0] && VOICES[0][0]) || 'en-GB';

  /* 多语种高频基础虚词表（选句精学时过滤虚词，聚焦核心实词） */
  var STOP_BY_LANG = {
    en: 'a,an,the,and,or,but,if,of,in,on,at,to,for,by,with,from,as,into,onto,upon,out,up,down,over,under,about,between,among,through,during,before,after,since,until,while,than,that,this,these,those,which,who,whom,whose,what,where,when,why,how,it,its,itself,he,him,his,himself,she,her,they,them,their,theirs,themselves,we,us,our,ourselves,you,your,i,me,my,mine,be,am,is,are,was,were,been,being,have,has,had,having,do,does,did,doing,will,would,shall,should,can,could,may,might,must,not,no,nor,so,too,very,just,only,also,even,more,most,less,least,much,many,some,any,all,both,each,every,other,another,such,own,same,there,here,then,now,one,two,three,first',
    de: 'der,die,das,den,dem,des,ein,eine,einen,einem,einer,eines,und,oder,aber,wenn,als,dass,daß,ob,weil,von,zu,mit,auf,für,in,im,am,an,aus,bei,nach,über,unter,vor,zwischen,durch,gegen,ohne,um,ich,du,er,sie,es,wir,ihr,mich,mir,dich,dir,ihn,ihm,uns,euch,ihnen,mein,dein,sein,ihr,unser,euer,dieser,diese,dieses,jener,welche,welcher,welches,wer,was,wie,wo,nicht,kein,keine,auch,noch,nur,schon,sehr,so,doch,ja,nein,ist,sind,war,waren,sein,haben,hat,hatte,hatten,werden,wird,wurde,wurden,kann,können,muss,müssen,soll,sollen,will,wollen',
    fr: 'le,la,les,un,une,des,du,de,au,aux,et,ou,mais,donc,or,ni,car,si,que,qui,quoi,dont,où,dans,sur,sous,avec,sans,pour,par,en,vers,chez,entre,contre,je,tu,il,elle,on,nous,vous,ils,elles,me,te,se,lui,leur,y,ce,cet,cette,ces,mon,ton,son,ma,ta,sa,mes,tes,ses,notre,votre,nos,vos,leurs,ne,pas,plus,jamais,rien,très,bien,aussi,comme,tout,tous,toute,toutes,être,est,sont,était,avoir,a,ont,avait,faire,fait',
    es: 'el,la,los,las,un,una,unos,unas,al,del,y,e,o,u,pero,si,que,quien,cual,cuyo,donde,cuando,como,de,en,a,por,para,con,sin,sobre,entre,hasta,desde,contra,yo,tú,él,ella,ello,nosotros,vosotros,ellos,ellas,me,te,se,le,les,lo,mi,tu,su,mis,tus,sus,este,esta,estos,estas,ese,esa,aquel,no,sí,muy,más,menos,también,ya,todo,toda,todos,todas,ser,es,son,era,estar,está,haber,ha,han',
    it: 'il,lo,la,i,gli,le,un,uno,una,e,ed,o,ma,se,che,chi,cui,dove,quando,come,di,a,da,in,con,su,per,tra,fra,del,dello,della,dei,degli,delle,al,allo,alla,ai,agli,alle,dal,nel,sul,io,tu,lui,lei,noi,voi,loro,mi,ti,si,ci,vi,mio,tuo,suo,nostro,vostro,questo,questa,quello,quella,non,più,meno,molto,anche,già,essere,è,sono,era,avere,ha,hanno',
    ru: 'и,в,во,не,что,он,на,я,с,со,как,а,то,все,она,так,его,но,да,ты,к,у,же,вы,за,бы,по,только,ее,мне,было,вот,от,меня,еще,нет,о,из,ему,теперь,когда,даже,ну,вдруг,ли,если,уже,или,ни,быть,был,него,до,вас,нибудь,опять,уж,вам,ведь,там,потом,себя,ничего,ей,может,они,тут,где,есть,надо,ней,для,мы,тебя,их,чем,была,сам,чтоб,без,будто,чего,раз,тоже,себе,под,будет,ж,тогда,кто,этот,того,потому,этого,какой,совсем,ним,здесь,этом,один,почти,мой,тем,чтобы,нее,сейчас,были,куда,зачем,всех,никогда,можно,при,наконец,два,об,другой,хоть,после,над,больше,тот,через,эти,нас,про,всего,них,какая,много,разве,три,эту,моя,впрочем,хорошо,свою,этой,перед,иногда,лучше,чуть,том,нельзя,такой,им,более,всегда,конечно,всю,между',
    ja: 'の,に,は,を,た,が,で,て,と,し,れ,さ,ある,いる,も,する,から,な,こと,として,い,や,れる,など,なっ,ない,この,ため,その,あっ,よう,また,もの,という,あり,まで,られ,なる,へ,か,だ,これ,によって,により,おり,より,による,ず,なり,られる,において,ば,なかっ,なく,しかし,について,せ,だっ,その後,できる,それ,う,ので,なお,のみ,でき,き,つ,における,および,いう,さらに,でも,ら,たり,その他,に関する,たち,ます,ん,なら,に対して,特に,せる,及び,これら,とき,では,にて,ほか,ながら,うち,そして,とともに,ただし,かつて,それぞれ,または,おけ,ほど,ものの,に対する,ほとんど,と共に,といった,です,とも,ところ,ここ'
  };
  var STOP = {};
  ((STOP_BY_LANG[SRC_LANG] || STOP_BY_LANG.en).split(',')).forEach(function (w) { if (w) STOP[w] = 1; });

  var EX_NAMES = { s: '复数', p: '过去式', d: '过去分词', i: '现在分词', '3': '三单', r: '比较级', t: '最高级', g: '词性/性数', c: '变位/变格' };

  var d = document, body = d.body, doc = d.getElementById('doc'), bar = d.querySelector('.bar');
  var tb = d.getElementById('nbTb'), nbPanel = d.getElementById('nbPanel'), nbBtn = d.getElementById('nbBtn');
  var esBtn = d.getElementById('esBtn'), pop = d.getElementById('esPop'), pn = d.getElementById('esPanel');
  var toastEl = d.getElementById('nbToast');
  if (!doc || !bar || !tb || !esBtn || !pop || !pn) return;

  var dictBtn = tb.querySelector('[data-act="dict"]'), dpEl = tb.querySelector('.dp');
  var DICT = null, PHRASES_BY_WORD = null, DICT_PROMISE = null;
  var SENTS = null, SENTS_PROMISE = null;
  var vocab = { words: [], sents: [] };
  var curCtx = null, navStack = [], lastRect = null, lastClickedMark = null;
  var pTab = 'words', pSort = 'time', pQuiz = false, pQ = '';

  /* Unicode 词切分器（兼容拉丁扩展、西里尔、希腊、韩文及日文 Intl.Segmenter） */
  var SEGMENTER = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? (function () { try { return new Intl.Segmenter(SRC_LANG, { granularity: 'word' }); } catch (e) { return null; } })()
    : null;
  var RX_UNICODE_WORD = (function () {
    try { return new RegExp("[\\p{L}\\p{M}]+(?:[-’'\\u2010][\\p{L}\\p{M}]+)*", 'gu'); }
    catch (e) { return /[A-Za-zÀ-ÿ\u0100-\u024F\u0370-\u04FF\u3040-\u9FFF\uAC00-\uD7AF]+(?:[-’'][A-Za-zÀ-ÿ\u0100-\u024F\u0370-\u04FF]+)*/g; }
  })();
  var RX_NON_ZH_SCRIPT = /[A-Za-zÀ-ÿ\u0100-\u024F\u0370-\u04FF\u0600-\u06FF\u3040-\u30FF\uAC00-\uD7AF]/;

  function tokenizeWords(txt) {
    if (!txt) return [];
    if (IS_CJK_SRC && SEGMENTER) {
      var out = [], it = SEGMENTER.segment(txt);
      Array.from(it).forEach(function (seg) {
        if (seg.isWordLike && seg.segment.trim()) out.push(seg.segment.trim());
      });
      return out;
    }
    return txt.match(RX_UNICODE_WORD) || [];
  }

  function el(tag, cls, text) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(t) { var x = new Date(t); return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()); }
  function ymd() { var x = new Date(); return '' + x.getFullYear() + pad2(x.getMonth() + 1) + pad2(x.getDate()); }
  function narrow() { return !!(window.matchMedia && window.matchMedia('(max-width:820px)').matches); }
  function chapName(idx) { return (CHAP_META[idx] && CHAP_META[idx][1]) ? CHAP_META[idx][1] : ''; }
  function fmtPhonetic(p) {
    if (!p) return '';
    if (/^[\[\/【].*[\]\/】]$/.test(p)) return p;
    if (/[\u3040-\u30FF]/.test(p)) return '【' + p + '】';
    return '/' + p + '/';
  }
  function toast(msg) {
    if (!toastEl) return;
    var sp = toastEl.querySelector('span'), b = toastEl.querySelector('button');
    if (sp) sp.textContent = msg;
    if (b) b.hidden = true;
    toastEl.hidden = false;
    setTimeout(function () { toastEl.hidden = true; }, 2400);
  }
  function normKey(s) {
    return (s || '')
      .replace(/[’‘`]/g, "'")
      .replace(/^[“"'(（\[«‹\s]+|[”"')）\]»›,;:!?，。；：！？\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
  function stripAccents(s) {
    try { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { return s; }
  }

  function speak(text, lang, rate) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      toast('当前浏览器不支持原生语音朗读');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = lang || PRIMARY_VOICE;
      u.rate = rate || 0.96;
      var vs = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      var target = (lang || PRIMARY_VOICE).toLowerCase(), best = null;
      for (var i = 0; i < vs.length; i++) {
        var vl = (vs[i].lang || '').toLowerCase().replace('_', '-');
        if (vl === target && (!best || /enhanced|premium|natural|daniel|samantha|anna|thomas|amelie|kyoko|google/i.test(vs[i].name))) best = vs[i];
      }
      if (!best) {
        for (var j = 0; j < vs.length; j++) {
          if ((vs[j].lang || '').toLowerCase().indexOf(target.slice(0, 2)) === 0) { best = vs[j]; break; }
        }
      }
      if (best) u.voice = best;
      window.speechSynthesis.speak(u);
    } catch (e) { toast('语音播放失败'); }
  }
  if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.getVoices();
  }

  function ensureDict() {
    if (DICT) return Promise.resolve(DICT);
    if (DICT_PROMISE) return DICT_PROMISE;
    DICT_PROMISE = fetch(DICT_URL).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      DICT = data.entries || {};
      PHRASES_BY_WORD = {};
      Object.keys(DICT).forEach(function (k) {
        if (k.indexOf(' ') > 0) {
          k.split(' ').forEach(function (w) {
            if (w.length >= 2) (PHRASES_BY_WORD[w] = PHRASES_BY_WORD[w] || []).push(k);
          });
        }
      });
      return DICT;
    }).catch(function (err) { DICT_PROMISE = null; throw err; });
    return DICT_PROMISE;
  }

  function ensureSents() {
    if (SENTS) return Promise.resolve(SENTS);
    if (SENTS_PROMISE) return SENTS_PROMISE;
    SENTS_PROMISE = fetch(SENTS_URL).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      SENTS = data.sents || [];
      return SENTS;
    }).catch(function (err) { SENTS_PROMISE = null; throw err; });
    return SENTS_PROMISE;
  }

  setTimeout(function () {
    if (window.requestIdleCallback) window.requestIdleCallback(function () { ensureDict().catch(function () {}); });
    else ensureDict().catch(function () {});
  }, 900);

  function lookupRaw(raw) {
    if (!DICT || !raw) return null;
    var k = normKey(raw);
    if (!k) return null;
    var cands = [k, k.replace(/\.$/, ''), k + '.', stripAccents(k)];
    /* 英语名词所有格与法语/意大利语省音前缀（l'État, d'histoire, qu'il, dell'arte） */
    if (k.slice(-2) === "'s") cands.push(k.slice(0, -2));
    if (k.slice(-2) === "s'") { cands.push(k.slice(0, -1)); cands.push(k.slice(0, -2)); }
    var elis = k.match(/^(?:l|d|n|s|c|j|m|t|qu|jusqu|lorsqu|puisqu|dell|all|dall|nell|sull|un)'(.+)$/);
    if (elis && elis[1]) { cands.push(elis[1]); cands.push(stripAccents(elis[1])); }
    /* 德语 ß <-> ss 互换 */
    if (k.indexOf('ß') >= 0) cands.push(k.replace(/ß/g, 'ss'));
    if (SRC_LANG === 'de' && k.indexOf('ss') >= 0) cands.push(k.replace(/ss/g, 'ß'));
    cands.push(k.replace(/-/g, ' '), k.replace(/-/g, ''));
    if (SRC_LANG === 'en' && k.length > 4) {
      if (/ies$/.test(k)) cands.push(k.slice(0, -3) + 'y');
      if (/es$/.test(k)) cands.push(k.slice(0, -2), k.slice(0, -1));
      if (/s$/.test(k) && !/ss$/.test(k)) cands.push(k.slice(0, -1));
      if (/ied$/.test(k)) cands.push(k.slice(0, -3) + 'y');
      if (/ed$/.test(k)) cands.push(k.slice(0, -2), k.slice(0, -1));
      if (/ing$/.test(k)) cands.push(k.slice(0, -3), k.slice(0, -3) + 'e');
      if (/ly$/.test(k)) cands.push(k.slice(0, -2));
    }
    if (SRC_LANG === 'de' && k.length > 4) {
      if (/en$/.test(k)) cands.push(k.slice(0, -2), k.slice(0, -1));
      if (/[esn]$/.test(k)) cands.push(k.slice(0, -1));
      if (/er$/.test(k)) cands.push(k.slice(0, -2));
    }
    if ((SRC_LANG === 'fr' || SRC_LANG === 'es' || SRC_LANG === 'pt') && k.length > 4 && /s$/.test(k)) {
      cands.push(k.slice(0, -1));
    }
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c && DICT.hasOwnProperty(c)) return { key: c, entry: DICT[c] };
    }
    return null;
  }

  function resolveFull(raw) {
    var hit = lookupRaw(raw);
    if (!hit) return null;
    var e = hit.entry, base = (e.l && DICT[e.l]) ? DICT[e.l] : null;
    return {
      query: raw,
      key: hit.key,
      entry: e,
      base: base,
      lemmaKey: base ? e.l : hit.key,
      headword: e.w || hit.key,
      ipa: e.p || (base && base.p) || '',
      tags: (e.g && e.g.length ? e.g : (base && base.g)) || [],
      gloss: e.gloss || e.poh || (base && (base.gloss || base.poh)) || '',
      forms: (base && base.x) || e.x || null
    };
  }

  function briefMeaning(res) {
    if (!res) return '';
    if (res.gloss) return res.gloss.split('（')[0].replace(/^本书核心术语：|^［[^］]+］/, '').trim();
    var z = (res.base && (!res.entry.z || /的过去|的复数|的现在分词|第三人称|所有格|变位|变格/.test(res.entry.z)))
      ? (res.base.z || res.entry.z)
      : (res.entry.z || (res.base && res.base.z) || '');
    return z.split('\n')[0].replace(/^[a-z]+\.\s*/i, '').trim();
  }

  function parseDefLines(zText) {
    if (!zText) return [];
    return zText.split('\n').map(function (ln) {
      ln = ln.trim();
      if (!ln) return null;
      var m = ln.match(/^([a-z]{1,8}\.|\[[^\]]+\]|【[^】]+】)\s*(.+)$/i);
      return m ? { pos: m[1], text: m[2] } : { pos: '', text: ln };
    }).filter(Boolean);
  }

  function detectPhrasesInContext(wordKey, sentence) {
    if (!DICT || !PHRASES_BY_WORD || !sentence) return [];
    var cands = PHRASES_BY_WORD[wordKey] || [];
    if (!cands.length) return [];
    var sLow = sentence.toLowerCase().replace(/[’‘]/g, "'");
    var found = [];
    cands.forEach(function (ph) {
      if (sLow.indexOf(ph) >= 0 && found.indexOf(ph) < 0) found.push(ph);
    });
    found.sort(function (a, b) { return b.length - a.length; });
    return found.slice(0, 3);
  }

  function loadVocab() {
    vocab = { words: [], sents: [] };
    var raw = lsGet(VKEY);
    if (!raw) return;
    try {
      var o = JSON.parse(raw);
      if (Array.isArray(o.words)) vocab.words = o.words;
      if (Array.isArray(o.sents)) vocab.sents = o.sents;
    } catch (e) {}
  }
  function saveVocab() {
    lsSet(VKEY, JSON.stringify({ v: 1, words: vocab.words, sents: vocab.sents }));
    updBadge();
  }
  function findSavedWord(lemmaKey) {
    for (var i = 0; i < vocab.words.length; i++) if (vocab.words[i].k === lemmaKey) return i;
    return -1;
  }
  function findSavedSent(enText) {
    var norm = (enText || '').replace(/\s+/g, ' ').trim();
    for (var i = 0; i < vocab.sents.length; i++) if (vocab.sents[i].en === norm) return i;
    return -1;
  }
  function toggleWordFav(res, ctx) {
    var idx = findSavedWord(res.lemmaKey);
    if (idx >= 0) {
      vocab.words.splice(idx, 1); saveVocab();
      if (!pn.hidden) renderPanel();
      toast('已从生词本移除：' + (res.base ? res.base.w : res.headword));
      return false;
    }
    var target = res.base || res.entry;
    vocab.words.unshift({
      k: res.lemmaKey,
      w: target.w || res.lemmaKey,
      p: res.ipa || '',
      z: (res.gloss ? '【本书专译】' + res.gloss + '\n' : '') + (target.z || res.entry.z || ''),
      t: Date.now(),
      c: ctx ? ctx.chap : CHAP_IDX,
      b: ctx ? ctx.bid : '',
      pg: ctx ? ctx.pg : '',
      ce: ctx ? (ctx.sentEn || '').slice(0, 260) : '',
      cz: ctx ? (ctx.sentZh || '').slice(0, 260) : ''
    });
    saveVocab();
    if (!pn.hidden) renderPanel();
    toast('已加入生词本：' + (target.w || res.lemmaKey));
    return true;
  }
  function toggleSentFav(ctx) {
    var enNorm = (ctx.selText || ctx.sentEn || '').replace(/\s+/g, ' ').trim();
    var idx = findSavedSent(enNorm);
    if (idx >= 0) {
      vocab.sents.splice(idx, 1); saveVocab();
      if (!pn.hidden) renderPanel();
      toast('已取消收藏该句');
      return false;
    }
    vocab.sents.unshift({
      id: 's' + Date.now().toString(36),
      en: enNorm.slice(0, 600),
      zh: (ctx.sentZh || '').slice(0, 600),
      t: Date.now(),
      c: ctx.chap != null ? ctx.chap : CHAP_IDX,
      b: ctx.bid || '',
      pg: ctx.pg || ''
    });
    saveVocab();
    if (!pn.hidden) renderPanel();
    toast('已收藏至好句本');
    return true;
  }
  function updBadge() {
    var total = vocab.words.length + vocab.sents.length;
    var cnt = esBtn.querySelector('.cnt');
    if (cnt) cnt.textContent = total;
    var tw = pn.querySelector('[data-estab="words"] span');
    var ts = pn.querySelector('[data-estab="sents"] span');
    if (tw) tw.textContent = vocab.words.length;
    if (ts) ts.textContent = vocab.sents.length;
  }

  doc.addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('mark.hl');
    lastClickedMark = m || null;
  }, true);

  function cleanNodeText(n) {
    if (!n) return '';
    if (!n.querySelector || !n.querySelector('rt, rp')) return n.textContent || '';
    var c = n.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('rt, rp'), function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
    return c.textContent || '';
  }
  function cleanRangeText(R) {
    var frag = R.cloneContents();
    if (frag.querySelectorAll) {
      Array.prototype.forEach.call(frag.querySelectorAll('rt, rp'), function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
    }
    return frag.textContent || '';
  }

  function extractSelectionContext() {
    var s = window.getSelection && window.getSelection();
    var txt = '', node = null, rect = null;
    if (s && !s.isCollapsed && s.rangeCount) {
      var R = s.getRangeAt(0);
      if (R.intersectsNode(doc)) {
        txt = cleanRangeText(R).replace(/\s+/g, ' ').trim();
        node = R.startContainer.nodeType === 1 ? R.startContainer : R.startContainer.parentNode;
        var rs = R.getClientRects();
        rect = (rs && rs.length) ? rs[0] : R.getBoundingClientRect();
      }
    } else if (lastClickedMark && doc.contains(lastClickedMark)) {
      var hid = lastClickedMark.getAttribute('data-hl');
      var ms = hid ? doc.querySelectorAll('mark[data-hl="' + hid + '"]') : [lastClickedMark];
      var parts = [];
      for (var k = 0; k < ms.length; k++) parts.push(cleanNodeText(ms[k]));
      txt = parts.join(' ').replace(/\s+/g, ' ').trim();
      node = lastClickedMark;
      rect = lastClickedMark.getBoundingClientRect();
    }
    if (!txt) return null;
    var inSourceCol = !!(node && node.closest && node.closest('.en'));
    /* 若选区不在左栏原文区，则仅当包含外文字母/假名/谚文时才触发查词 */
    if (!inSourceCol && !RX_NON_ZH_SCRIPT.test(txt)) return null;

    txt = txt.replace(/\[(?:p\.[ivxlcdm\d]+|\d+|\*)\]/gi, ' ').replace(/\s+/g, ' ').trim();
    var words = tokenizeWords(txt);
    if (!words.length) return null;

    var rowEl = node && node.closest ? node.closest('.row, .fnbox, .bgs') : null;
    var ownerEl = node && node.closest ? node.closest('[id]') : null;
    var bid = ownerEl ? ownerEl.id : '';
    var pg = (rowEl && rowEl.getAttribute('data-pg')) || (ownerEl && ownerEl.getAttribute('data-pg')) || '';

    var sentEn = txt, sentZh = '';
    if (rowEl) {
      var enBox = rowEl.querySelector('.en'), zhBox = rowEl.querySelector('.zh');
      if (enBox) {
        var fullEn = cleanNodeText(enBox).replace(/\[(?:p\.[ivxlcdm\d]+|\d+|\*)\]/gi, ' ').replace(/\s+/g, ' ').trim();
        var fullZh = zhBox ? cleanNodeText(zhBox).replace(/\[(?:p\.[ivxlcdm\d]+|\d+|\*)\]/gi, '').replace(/\s+/g, ' ').trim() : '';
        var enSents = IS_CJK_SRC ? fullEn.split(/(?<=[。！？!?])/) : fullEn.split(/(?<=[.!?])\s+(?=[A-ZÀ-ŸА-Я‘"«„“(])/);
        var zhSents = fullZh ? fullZh.split(/(?<=[。！？!?])/) : [];
        var hitIdx = -1;
        for (var i = 0; i < enSents.length; i++) {
          if (enSents[i].indexOf(txt) >= 0 || txt.indexOf(enSents[i]) >= 0) { hitIdx = i; break; }
        }
        if (hitIdx < 0) {
          var w0 = words[0];
          for (var j = 0; j < enSents.length; j++) {
            if (enSents[j].indexOf(w0) >= 0) { hitIdx = j; break; }
          }
        }
        if (hitIdx >= 0) {
          sentEn = enSents[hitIdx].trim();
          if (zhSents.length) {
            if (zhSents.length === enSents.length) sentZh = zhSents[hitIdx].trim();
            else {
              var a = Math.floor(hitIdx * zhSents.length / enSents.length);
              var b = Math.max(a + 1, Math.ceil((hitIdx + 1) * zhSents.length / enSents.length));
              sentZh = zhSents.slice(a, b).join('').trim() || fullZh;
            }
          }
        } else {
          sentEn = fullEn.slice(0, 320);
          sentZh = fullZh.slice(0, 320);
        }
      }
    }
    var isWordMode = IS_CJK_SRC ? (words.length <= 2 && txt.length <= 10) : (words.length <= 4 && txt.length <= 48);
    return {
      selText: txt,
      words: words,
      wordCount: words.length,
      isWordMode: isWordMode,
      chap: CHAP_IDX,
      bid: bid,
      pg: pg,
      sentEn: sentEn,
      sentZh: sentZh,
      rect: rect
    };
  }

  var adjustingTb = false;
  function syncToolbar() {
    if (adjustingTb || tb.hidden) return;
    var ctx = extractSelectionContext();
    curCtx = ctx;
    if (!ctx) { dictBtn.hidden = true; dpEl.hidden = true; return; }
    lastRect = ctx.rect;
    dictBtn.hidden = false;
    dictBtn.textContent = ctx.isWordMode ? '查词' : '学句';

    if (ctx.isWordMode && DICT) {
      var res = resolveFull(ctx.selText) || (ctx.words.length === 1 ? resolveFull(ctx.words[0]) : null);
      if (res) {
        dpEl.textContent = '';
        dpEl.appendChild(el('b', null, res.headword));
        if (res.ipa) dpEl.appendChild(el('span', 'ph', fmtPhonetic(res.ipa)));
        dpEl.appendChild(el('span', 'zm', (res.base && res.entry.l ? '← ' + res.base.w + ' · ' : '') + briefMeaning(res)));
        dpEl.appendChild(el('span', 'more', '全部意思 ▸'));
        dpEl.hidden = false;
      } else dpEl.hidden = true;
    } else {
      dpEl.hidden = true;
      if (ctx.isWordMode && !DICT) {
        ensureDict().then(function () { if (!tb.hidden) syncToolbar(); }).catch(function () {});
      }
    }

    var selNow = window.getSelection && window.getSelection();
    if (ctx.isWordMode && ctx.wordCount <= 2 && selNow && !selNow.isCollapsed && lsGet(AUTOKEY) === '1') {
      tb.hidden = true;
      openLookup(ctx);
      return;
    }

    adjustingTb = true;
    var vw = d.documentElement.clientWidth, barB = bar.getBoundingClientRect().bottom;
    var r = tb.getBoundingClientRect();
    if (r.right > vw - 8) tb.style.left = Math.max(8, vw - r.width - 8 + window.pageXOffset) + 'px';
    if (ctx.rect && r.top < ctx.rect.top && r.bottom > ctx.rect.top - 4) {
      var newTop = ctx.rect.top - r.height - 8;
      if (newTop > barB + 4) tb.style.top = (newTop + window.pageYOffset) + 'px';
      else tb.style.top = (ctx.rect.bottom + 10 + window.pageYOffset) + 'px';
    }
    adjustingTb = false;
  }

  var obs = new MutationObserver(function () { if (!tb.hidden) syncToolbar(); });
  obs.observe(tb, { attributes: true, attributeFilter: ['hidden', 'style'] });

  tb.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act="dict"], .dp');
    if (!t) return;
    e.stopPropagation();
    var ctx = curCtx || extractSelectionContext();
    tb.hidden = true;
    if (ctx) openLookup(ctx);
  });

  function positionPop(rect) {
    pop.hidden = false;
    if (narrow()) { pop.style.left = ''; pop.style.top = ''; return; }
    var vw = d.documentElement.clientWidth, vh = window.innerHeight;
    var barB = bar.getBoundingClientRect().bottom + 6;
    var pw = pop.offsetWidth || 450, ph = Math.min(pop.offsetHeight || 380, vh - barB - 16);
    var left = (vw - pw) / 2, top = barB + 24;
    if (rect && (rect.width || rect.height)) {
      left = Math.max(12, Math.min((rect.left + rect.right) / 2 - pw / 2, vw - pw - 12));
      if (rect.bottom + ph + 14 <= vh) top = Math.max(barB, rect.bottom + 10);
      else if (rect.top - ph - 12 >= barB) top = rect.top - ph - 10;
      else top = Math.max(barB, Math.min(rect.bottom + 8, vh - ph - 10));
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function closePop() { pop.hidden = true; navStack = []; }

  function openLookup(ctx) {
    navStack = [];
    pop.innerHTML = '<div class="es-pop-h"><div class="es-pop-title"><span class="es-hw">正在加载离线词典……</span></div></div>';
    positionPop(ctx.rect || lastRect);
    ensureDict().then(function () {
      if (ctx.isWordMode) {
        var res = resolveFull(ctx.selText) || (ctx.words.length === 1 ? resolveFull(ctx.words[0]) : null);
        if (res) { renderWordCard(res, ctx); return; }
      }
      renderSentenceCard(ctx);
    }).catch(function () {
      pop.innerHTML = '<div class="es-pop-b">离线词库尚未构建或加载失败。</div>';
    });
  }

  function buildFooter(container) {
    var f = el('div', 'es-pop-f');
    var lb = el('label');
    var cb = el('input'); cb.type = 'checkbox'; cb.checked = lsGet(AUTOKEY) === '1';
    cb.addEventListener('change', function () { lsSet(AUTOKEY, cb.checked ? '1' : '0'); });
    lb.appendChild(cb); lb.appendChild(d.createTextNode('选词直开详卡'));
    f.appendChild(lb);

    var inp = el('input'); inp.type = 'search'; inp.placeholder = '查全书' + SRC_NAME + '词条…';
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var q = inp.value.trim();
        if (!q) return;
        ensureDict().then(function () {
          var r = resolveFull(q);
          if (r) {
            navStack.push({ fn: function () { openLookup(curCtx || { selText: q, words: [q], wordCount: 1, isWordMode: true }); } });
            renderWordCard(r, { chap: CHAP_IDX, bid: '', pg: '', sentEn: '', sentZh: '' });
          } else toast('未在全书词库中找到 "' + q + '"');
        });
      }
    });
    f.appendChild(inp);
    container.appendChild(f);
  }

  function jumpToRef(chapIdx, bid) {
    if (chapIdx === CHAP_IDX) {
      closePop();
      if (!pn.hidden && narrow()) closePanel();
      var target = bid ? d.getElementById(bid) : null;
      if (target) {
        target.scrollIntoView({ block: 'center' });
        target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
        setTimeout(function () { target.classList.remove('flash'); }, 1700);
      }
    } else if (CHAP_META[chapIdx]) {
      location.href = CHAP_META[chapIdx][0] + (bid ? '#' + bid : '');
    }
  }

  /* Unicode 安全的全书原句词边界正则构建（兼容带重音字母、德语 ß、俄语、希腊语及日文无空格匹配） */
  function buildConcordanceRegex(forms) {
    var uniq = [];
    forms.forEach(function (f) {
      f = (f || '').trim();
      if (!f) return;
      var esc = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (uniq.indexOf(esc) < 0) uniq.push(esc);
    });
    if (!uniq.length) return null;
    uniq.sort(function (a, b) { return b.length - a.length; });
    var core = '(' + uniq.join('|') + ')';
    if (IS_CJK_SRC) return new RegExp(core, 'gi');
    try {
      return new RegExp('(?<![\\p{L}\\p{M}])' + core + '(?![\\p{L}\\p{M}])', 'giu');
    } catch (e) {
      return new RegExp('\\b' + core + '\\b', 'gi');
    }
  }

  function mountBookExamples(box, res, ctx) {
    var sec = el('div', 'es-sec');
    var st = el('div', 'es-sec-t', '本书原句例句与用法（全书对照检索）');
    sec.appendChild(st);
    var holder = el('div', null, '正在检索全书例句……');
    holder.style.fontSize = '12.5px';
    holder.style.color = 'var(--gray)';
    sec.appendChild(holder);
    box.appendChild(sec);

    ensureSents().then(function (allSents) {
      holder.textContent = ''; holder.style.color = '';
      var forms = [res.lemmaKey, res.key, res.headword.toLowerCase()];
      if (res.base && res.base.w) forms.push(res.base.w.toLowerCase());
      if (res.forms) {
        Object.keys(res.forms).forEach(function (k) {
          String(res.forms[k] || '').split(/[\/,;，；|]/).forEach(function (part) {
            var v = part.trim().toLowerCase();
            if (v && forms.indexOf(v) < 0) forms.push(v);
          });
        });
      }
      var rx = buildConcordanceRegex(forms);
      var matches = [];
      if (rx) {
        for (var i = 0; i < allSents.length; i++) {
          var row = allSents[i];
          rx.lastIndex = 0;
          if (rx.test(row[3])) matches.push(row);
        }
      }
      if (ctx && ctx.bid) {
        matches.sort(function (a, b) {
          var aCur = (a[0] === ctx.chap && a[1] === ctx.bid) ? 0 : 1;
          var bCur = (b[0] === ctx.chap && b[1] === ctx.bid) ? 0 : 1;
          return aCur - bCur;
        });
      }
      st.textContent = '本书原句例句与用法（共出现 ' + matches.length + ' 句）';
      if (!matches.length) {
        holder.textContent = '（该词原形在正文中主要以复合词或注释变形出现）';
        holder.style.color = 'var(--gray)';
        return;
      }
      var shown = 0;
      function renderBatch(limit) {
        var end = Math.min(matches.length, shown + limit);
        for (var j = shown; j < end; j++) {
          (function (m) {
            var card = el('div', 'es-ex');
            var enDiv = el('div', 'en');
            enDiv.lang = SRC_LANG;
            var parts = m[3].split(rx);
            for (var k = 0; k < parts.length; k++) {
              if (k % 2 === 1) enDiv.appendChild(el('mark', null, parts[k]));
              else if (parts[k]) enDiv.appendChild(d.createTextNode(parts[k]));
            }
            card.appendChild(enDiv);
            if (m[4]) card.appendChild(el('div', 'zh', m[4]));
            var meta = el('div', 'meta');
            var spkBtn = el('button', 'es-spk', '🔊 读原句'); spkBtn.type = 'button';
            spkBtn.addEventListener('click', function () { speak(m[3], PRIMARY_VOICE, 0.94); });
            meta.appendChild(spkBtn);
            var lk = el('a', 'es-link', chapName(m[0]) + (m[2] ? ' · p.' + m[2] : '') + ' ↗');
            lk.addEventListener('click', function () { jumpToRef(m[0], m[1]); });
            meta.appendChild(lk);
            card.appendChild(meta);
            holder.appendChild(card);
          })(matches[j]);
        }
        shown = end;
      }
      renderBatch(3);
      if (matches.length > shown) {
        var moreBtn = el('button', 'es-more-btn', '展开更多本书例句（剩余 ' + (matches.length - shown) + ' 句）');
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', function () {
          renderBatch(6);
          if (shown >= matches.length) moreBtn.remove();
          else moreBtn.textContent = '展开更多本书例句（剩余 ' + (matches.length - shown) + ' 句）';
        });
        sec.appendChild(moreBtn);
      }
    }).catch(function () { holder.textContent = '例句索引加载失败'; });
  }

  function renderWordCard(res, ctx) {
    pop.textContent = '';
    var hd = el('div', 'es-pop-h'), ttl = el('div', 'es-pop-title'), hwRow = el('div', 'es-hw-row');
    var hwSpan = el('span', 'es-hw', res.headword); hwSpan.lang = SRC_LANG;
    hwRow.appendChild(hwSpan);
    if (res.ipa) hwRow.appendChild(el('span', 'es-ipa', fmtPhonetic(res.ipa)));

    VOICES.forEach(function (vp) {
      var vBtn = el('button', 'es-spk', vp[1]); vBtn.type = 'button';
      vBtn.addEventListener('click', function () { speak(res.headword, vp[0], 0.94); });
      hwRow.appendChild(vBtn);
    });
    ttl.appendChild(hwRow);

    if (res.tags && res.tags.length) {
      var tgRow = el('div', 'es-tags');
      res.tags.forEach(function (tg) { tgRow.appendChild(el('span', 'es-tag' + (tg.indexOf('★') >= 0 ? ' star' : ''), tg)); });
      ttl.appendChild(tgRow);
    }
    hd.appendChild(ttl);

    var ops = el('div', 'es-pop-ops');
    if (navStack.length) {
      var backBtn = el('button', null, '← 返回'); backBtn.type = 'button';
      backBtn.addEventListener('click', function () { var prev = navStack.pop(); if (prev && prev.fn) prev.fn(); });
      ops.appendChild(backBtn);
    }
    var isFav = findSavedWord(res.lemmaKey) >= 0;
    var favBtn = el('button', 'fav' + (isFav ? ' on' : ''), isFav ? '★ 已收生词' : '☆ 生词本'); favBtn.type = 'button';
    favBtn.addEventListener('click', function () {
      var nowFav = toggleWordFav(res, ctx);
      favBtn.classList.toggle('on', nowFav);
      favBtn.textContent = nowFav ? '★ 已收生词' : '☆ 生词本';
    });
    ops.appendChild(favBtn);
    var xBtn = el('button', 'x', '×'); xBtn.type = 'button'; xBtn.addEventListener('click', closePop);
    ops.appendChild(xBtn); hd.appendChild(ops); pop.appendChild(hd);

    var bd = el('div', 'es-pop-b');
    if (res.base && res.entry.l) {
      var lbar = el('div', 'es-lemma-bar');
      lbar.appendChild(d.createTextNode('词形还原：' + res.headword + ' ← 原形 '));
      var la = el('a', null, res.base.w || res.entry.l);
      la.addEventListener('click', function () {
        var bRes = resolveFull(res.entry.l);
        if (bRes) { navStack.push({ fn: function () { renderWordCard(res, ctx); } }); renderWordCard(bRes, ctx); }
      });
      lbar.appendChild(la);
      if (res.entry.f) lbar.appendChild(d.createTextNode('（' + res.entry.f + '）'));
      bd.appendChild(lbar);
    }

    if (ctx && ctx.sentEn && res.key.indexOf(' ') < 0) {
      detectPhrasesInContext(res.key, ctx.sentEn).forEach(function (ph) {
        var pRes = resolveFull(ph);
        if (!pRes) return;
        var tip = el('div', 'es-phrase-tip');
        tip.appendChild(d.createTextNode('💡 文中固定搭配：'));
        var pa = el('a', 'es-link', pRes.headword);
        pa.addEventListener('click', function () {
          navStack.push({ fn: function () { renderWordCard(res, ctx); } });
          renderWordCard(pRes, ctx);
        });
        tip.appendChild(pa);
        tip.appendChild(d.createTextNode(' — ' + briefMeaning(pRes)));
        bd.appendChild(tip);
      });
    }

    if (res.gloss) {
      var pohBox = el('div', 'es-poh');
      pohBox.appendChild(el('span', 'lb', '本书语境专译'));
      pohBox.appendChild(d.createTextNode(res.gloss));
      bd.appendChild(pohBox);
    }

    var defSec = el('div', 'es-sec');
    defSec.appendChild(el('div', 'es-sec-t', '词典完整释义'));
    var ul = el('ul', 'es-defs');
    var ownLines = parseDefLines(res.entry.z), baseLines = res.base ? parseDefLines(res.base.z) : [], combined = [];
    ownLines.forEach(function (item) {
      if (baseLines.length && /^v\.\s*.*\b的过去|\b的复数|\b的现在分词/.test((item.pos + ' ' + item.text))) return;
      combined.push(item);
    });
    baseLines.forEach(function (item) {
      if (!combined.some(function (x) { return x.pos === item.pos && x.text === item.text; })) combined.push(item);
    });
    if (!combined.length) combined = ownLines;
    combined.forEach(function (item) {
      var li = el('li');
      if (item.pos) li.appendChild(el('span', 'es-pos', item.pos));
      li.appendChild(el('span', null, item.text));
      ul.appendChild(li);
    });
    defSec.appendChild(ul);

    if (res.forms) {
      var fWrap = el('div', 'es-forms');
      Object.keys(res.forms).forEach(function (fk) {
        if (!res.forms[fk]) return;
        var chip = el('span', 'es-form-chip', EX_NAMES[fk] || fk);
        chip.appendChild(el('b', null, res.forms[fk]));
        fWrap.appendChild(chip);
      });
      if (fWrap.childNodes.length) defSec.appendChild(fWrap);
    }

    var enDefText = (res.base && res.base.e) || res.entry.e || '';
    if (enDefText && !/^imp\.\s*&\s*p\.\s*p\./i.test(enDefText)) {
      var det = el('details', 'es-endef');
      det.appendChild(el('summary', null, '查看原文释义与语法说明'));
      var eul = el('ul');
      enDefText.split('\n').forEach(function (ln) { if (ln.trim()) eul.appendChild(el('li', null, ln.trim())); });
      det.appendChild(eul);
      defSec.appendChild(det);
    }
    bd.appendChild(defSec);
    mountBookExamples(bd, res, ctx);
    pop.appendChild(bd);
    buildFooter(pop);
    positionPop(ctx && ctx.rect ? ctx.rect : lastRect);
  }

  function renderSentenceCard(ctx) {
    pop.textContent = '';
    var hd = el('div', 'es-pop-h'), ttl = el('div', 'es-pop-title'), hwRow = el('div', 'es-hw-row');
    hwRow.appendChild(el('span', 'es-hw', '选句精学与词汇拆解'));
    var spk1 = el('button', 'es-spk', '🔊 常速朗读'); spk1.type = 'button';
    spk1.addEventListener('click', function () { speak(ctx.selText, PRIMARY_VOICE, 0.96); });
    var spk2 = el('button', 'es-spk', '🐢 慢速跟读'); spk2.type = 'button';
    spk2.addEventListener('click', function () { speak(ctx.selText, PRIMARY_VOICE, 0.76); });
    hwRow.appendChild(spk1); hwRow.appendChild(spk2);
    ttl.appendChild(hwRow); hd.appendChild(ttl);

    var ops = el('div', 'es-pop-ops');
    var isSaved = findSavedSent(ctx.selText) >= 0;
    var favBtn = el('button', 'fav' + (isSaved ? ' on' : ''), isSaved ? '★ 已收好句' : '☆ 收藏本句'); favBtn.type = 'button';
    favBtn.addEventListener('click', function () {
      var ok = toggleSentFav(ctx);
      favBtn.classList.toggle('on', ok);
      favBtn.textContent = ok ? '★ 已收好句' : '☆ 收藏本句';
    });
    ops.appendChild(favBtn);
    var xBtn = el('button', 'x', '×'); xBtn.type = 'button'; xBtn.addEventListener('click', closePop);
    ops.appendChild(xBtn); hd.appendChild(ops); pop.appendChild(hd);

    var bd = el('div', 'es-pop-b'), sbox = el('div', 'es-sent-box');
    var enDiv = el('div', 'en', ctx.selText); enDiv.lang = SRC_LANG;
    sbox.appendChild(enDiv);
    if (ctx.sentZh) sbox.appendChild(el('div', 'zh', '参考译文：' + ctx.sentZh));
    bd.appendChild(sbox);

    var lowToks = (ctx.words || []).map(function (w) { return w.toLowerCase().replace(/[’‘]/g, "'"); });
    var hitPhrases = [], seenPh = {};
    if (!IS_CJK_SRC) {
      for (var n = 5; n >= 2; n--) {
        for (var i = 0; i <= lowToks.length - n; i++) {
          var g = lowToks.slice(i, i + n).join(' ');
          if (!seenPh[g] && DICT && DICT[g]) { seenPh[g] = 1; hitPhrases.push(resolveFull(g)); }
        }
      }
    }
    if (hitPhrases.length) {
      var pSec = el('div', 'es-sec');
      pSec.appendChild(el('div', 'es-sec-t', '句中短语与固定搭配（点击查看详情）'));
      var pList = el('div', 'es-wlist');
      hitPhrases.forEach(function (pr) {
        if (!pr) return;
        var row = el('div', 'es-witem');
        row.appendChild(el('span', 'w', pr.headword));
        row.appendChild(el('span', 'z', briefMeaning(pr)));
        row.addEventListener('click', function () {
          navStack.push({ fn: function () { renderSentenceCard(ctx); } });
          renderWordCard(pr, ctx);
        });
        pList.appendChild(row);
      });
      pSec.appendChild(pList); bd.appendChild(pSec);
    }

    var keyWords = [], seenLemma = {};
    (ctx.words || []).forEach(function (w) {
      var low = w.toLowerCase().replace(/[’‘]/g, "'");
      if ((!IS_CJK_SRC && low.length < 2) || STOP[low]) return;
      var r = resolveFull(w);
      if (!r || STOP[r.lemmaKey] || seenLemma[r.lemmaKey]) return;
      seenLemma[r.lemmaKey] = 1;
      keyWords.push(r);
    });

    var wSec = el('div', 'es-sec');
    wSec.appendChild(el('div', 'es-sec-t', '句中重点词汇逐词解析（共 ' + keyWords.length + ' 词 · 点击查看全部意思）'));
    var wList = el('div', 'es-wlist');
    keyWords.forEach(function (r) {
      var row = el('div', 'es-witem');
      row.appendChild(el('span', 'w', r.base && r.entry.l ? r.headword + ' → ' + r.base.w : r.headword));
      if (r.ipa) row.appendChild(el('span', 'ph', fmtPhonetic(r.ipa)));
      row.appendChild(el('span', 'z', briefMeaning(r)));
      var sb = el('button', 'sbtn', findSavedWord(r.lemmaKey) >= 0 ? '★' : '☆'); sb.type = 'button';
      sb.addEventListener('click', function (ev) { ev.stopPropagation(); sb.textContent = toggleWordFav(r, ctx) ? '★' : '☆'; });
      row.appendChild(sb);
      row.addEventListener('click', function () {
        navStack.push({ fn: function () { renderSentenceCard(ctx); } });
        renderWordCard(r, ctx);
      });
      wList.appendChild(row);
    });
    wSec.appendChild(wList); bd.appendChild(wSec);
    pop.appendChild(bd); buildFooter(pop);
    positionPop(ctx.rect || lastRect);
  }

  d.addEventListener('mousedown', function (e) {
    if (pop.hidden) return;
    if (pop.contains(e.target) || tb.contains(e.target) || (esBtn && esBtn.contains(e.target))) return;
    closePop();
  });

  var listEl = pn.querySelector('.nb-list');
  var quizCb = d.getElementById('esQuiz'), sortSel = d.getElementById('esSort'), qIn = d.getElementById('esQ'), impFile = d.getElementById('esFile');

  function openPanel() {
    closePop(); tb.hidden = true;
    if (nbPanel && !nbPanel.hidden) { var x = nbPanel.querySelector('.nb-x'); if (x) x.click(); }
    pn.hidden = false; body.classList.add('nb-open'); esBtn.classList.add('on');
    ensureDict().then(renderPanel).catch(renderPanel);
  }
  function closePanel() {
    pn.hidden = true;
    if (!nbPanel || nbPanel.hidden) body.classList.remove('nb-open');
    esBtn.classList.remove('on');
  }
  esBtn.addEventListener('click', function () { if (!pn.hidden) closePanel(); else openPanel(); });
  if (nbBtn) nbBtn.addEventListener('click', function () { if (!pn.hidden) { pn.hidden = true; esBtn.classList.remove('on'); } }, true);
  pn.querySelector('.nb-x').addEventListener('click', closePanel);

  Array.prototype.forEach.call(pn.querySelectorAll('.nb-tabs button'), function (b) {
    b.addEventListener('click', function () {
      pTab = b.getAttribute('data-estab');
      Array.prototype.forEach.call(pn.querySelectorAll('.nb-tabs button'), function (x) { x.classList.toggle('on', x === b); });
      if (quizCb && quizCb.parentNode) quizCb.parentNode.hidden = pTab !== 'words';
      if (sortSel) sortSel.hidden = pTab === 'dict';
      if (qIn) qIn.placeholder = pTab === 'dict' ? '输入' + SRC_NAME + '单词或短语查全书词典…' : '搜索生词、释义或例句…';
      listEl.scrollTop = 0; renderPanel();
    });
  });
  if (quizCb) quizCb.addEventListener('change', function () { pQuiz = quizCb.checked; listEl.classList.toggle('es-quiz-mask', pQuiz); });
  if (sortSel) sortSel.addEventListener('change', function () { pSort = sortSel.value; renderPanel(); });
  if (qIn) qIn.addEventListener('input', function () { pQ = qIn.value; renderPanel(); });

  function renderPanel() {
    listEl.textContent = '';
    listEl.classList.toggle('es-quiz-mask', pQuiz && pTab === 'words');
    var q = (pQ || '').trim().toLowerCase();

    if (pTab === 'dict') {
      if (!DICT) { listEl.appendChild(el('div', 'nb-empty', '正在加载词库……')); ensureDict().then(renderPanel); return; }
      if (!q) {
        listEl.appendChild(el('div', 'nb-empty', '在上方搜索框输入' + SRC_NAME + '词条或短语，\n即可查看完整词典释义、发音与全书例句。\n\n阅读时直接选中原文词句，\n点浮动工具条上的“查词 / 学句”更方便！'));
        return;
      }
      var matches = [];
      Object.keys(DICT).forEach(function (k) { if (k.indexOf(q) === 0 || (q.length >= 2 && k.indexOf(q) > 0)) matches.push(k); });
      matches.sort(function (a, b) { return (a.indexOf(q) - b.indexOf(q)) || (a.length - b.length) || (a < b ? -1 : 1); });
      var sugUl = el('ul', 'es-sug');
      matches.slice(0, 40).forEach(function (k) {
        var r = resolveFull(k);
        if (!r) return;
        var li = el('li');
        li.appendChild(el('b', null, r.headword));
        li.appendChild(el('span', null, briefMeaning(r)));
        li.addEventListener('click', function () { renderWordCard(r, { chap: CHAP_IDX, bid: '', pg: '', sentEn: '', sentZh: '' }); });
        sugUl.appendChild(li);
      });
      if (!sugUl.childNodes.length) listEl.appendChild(el('div', 'nb-empty', '未找到匹配的词条。'));
      else listEl.appendChild(sugUl);
      return;
    }

    if (pTab === 'words') {
      var items = vocab.words.filter(function (w) { return !q || (w.w + ' ' + w.z + ' ' + (w.ce || '')).toLowerCase().indexOf(q) >= 0; });
      if (!items.length) {
        listEl.appendChild(el('div', 'nb-empty', vocab.words.length ? '没有符合搜索条件的生词。' : '生词本还是空的。\n阅读时选中原文单词点“查词 → ☆ 生词本”，\n全书各章遇到的生词都会汇总在这里。'));
        return;
      }
      items = items.slice();
      if (pSort === 'az') items.sort(function (a, b) { return a.w.toLowerCase() < b.w.toLowerCase() ? -1 : 1; });
      else if (pSort === 'chap') items.sort(function (a, b) { return (a.c - b.c) || (a.t - b.t); });
      else items.sort(function (a, b) { return b.t - a.t; });

      items.forEach(function (w) {
        var it = el('div', 'nb-it'); it.style.borderLeftColor = 'var(--teal)';
        var m = el('div', 'm');
        m.appendChild(el('b', null, w.w));
        if (w.p) m.appendChild(el('span', null, fmtPhonetic(w.p)));
        var sb = el('button', 'es-spk', '🔊'); sb.type = 'button';
        sb.addEventListener('click', function (ev) { ev.stopPropagation(); speak(w.w, PRIMARY_VOICE, 0.94); });
        m.appendChild(sb);
        m.appendChild(el('span', null, chapName(w.c) + (w.pg ? ' p.' + w.pg : '') + ' · ' + fmtDate(w.t)));
        it.appendChild(m);

        var zDiv = el('div', 'n qz-hide', w.z); zDiv.style.background = '#f4faf9';
        zDiv.addEventListener('click', function () {
          if (pQuiz && !it.classList.contains('reveal')) { it.classList.add('reveal'); return; }
          ensureDict().then(function () {
            var r = resolveFull(w.k) || resolveFull(w.w);
            if (r) renderWordCard(r, { chap: w.c, bid: w.b, pg: w.pg, sentEn: w.ce, sentZh: w.cz });
          });
        });
        it.appendChild(zDiv);

        if (w.ce) {
          var qDiv = el('div', 'q', w.ce); qDiv.lang = SRC_LANG;
          qDiv.addEventListener('click', function () { jumpToRef(w.c, w.b); });
          it.appendChild(qDiv);
        }
        var ops = el('div', 'ops');
        var detailBtn = el('button', null, '词卡与例句'); detailBtn.type = 'button';
        detailBtn.addEventListener('click', function () {
          ensureDict().then(function () {
            var r = resolveFull(w.k) || resolveFull(w.w);
            if (r) renderWordCard(r, { chap: w.c, bid: w.b, pg: w.pg, sentEn: w.ce, sentZh: w.cz });
          });
        });
        ops.appendChild(detailBtn);
        if (w.b) {
          var goBtn = el('button', null, '定位原文'); goBtn.type = 'button';
          goBtn.addEventListener('click', function () { jumpToRef(w.c, w.b); });
          ops.appendChild(goBtn);
        }
        var delBtn = el('button', 'del', '移除'); delBtn.type = 'button';
        delBtn.addEventListener('click', function () { var idx = findSavedWord(w.k); if (idx >= 0) { vocab.words.splice(idx, 1); saveVocab(); renderPanel(); } });
        ops.appendChild(delBtn); it.appendChild(ops); listEl.appendChild(it);
      });
      return;
    }

    var sItems = vocab.sents.filter(function (s) { return !q || (s.en + ' ' + (s.zh || '')).toLowerCase().indexOf(q) >= 0; });
    if (!sItems.length) {
      listEl.appendChild(el('div', 'nb-empty', vocab.sents.length ? '没有符合搜索条件的句子。' : '还没有收藏的好句。\n选中长句点“学句 → ☆ 收藏本句”，即可收入此处。'));
      return;
    }
    sItems.forEach(function (s) {
      var it = el('div', 'nb-it'); it.style.borderLeftColor = '#3b82f6';
      var m = el('div', 'm');
      var sb = el('button', 'es-spk', '🔊 朗读'); sb.type = 'button';
      sb.addEventListener('click', function () { speak(s.en, PRIMARY_VOICE, 0.95); });
      m.appendChild(sb);
      m.appendChild(el('span', null, chapName(s.c) + (s.pg ? ' p.' + s.pg : '') + ' · ' + fmtDate(s.t)));
      it.appendChild(m);
      var qDiv = el('div', 'q', s.en); qDiv.lang = SRC_LANG; qDiv.style.webkitLineClamp = '8';
      qDiv.addEventListener('click', function () {
        ensureDict().then(function () {
          var ws = tokenizeWords(s.en);
          renderSentenceCard({ selText: s.en, words: ws, wordCount: ws.length, isWordMode: false, chap: s.c, bid: s.b, pg: s.pg, sentEn: s.en, sentZh: s.zh });
        });
      });
      it.appendChild(qDiv);
      if (s.zh) it.appendChild(el('div', 'n qz-hide', s.zh));
      var ops = el('div', 'ops');
      var studyBtn = el('button', null, '逐词拆解'); studyBtn.type = 'button';
      studyBtn.addEventListener('click', function () { qDiv.click(); });
      ops.appendChild(studyBtn);
      if (s.b) {
        var goBtn = el('button', null, '定位原文'); goBtn.type = 'button';
        goBtn.addEventListener('click', function () { jumpToRef(s.c, s.b); });
        ops.appendChild(goBtn);
      }
      var delBtn = el('button', 'del', '移除'); delBtn.type = 'button';
      delBtn.addEventListener('click', function () { var idx = findSavedSent(s.en); if (idx >= 0) { vocab.sents.splice(idx, 1); saveVocab(); renderPanel(); } });
      ops.appendChild(delBtn); it.appendChild(ops); listEl.appendChild(it);
    });
  }

  function download(name, text, mime) {
    var b = new Blob([text], { type: mime + ';charset=utf-8' }), u = URL.createObjectURL(b), a = el('a');
    a.href = u; a.download = name; body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 1500);
  }
  function exportMD() {
    var L = ['# 《' + BOOK_TITLE + '》生词与好句本', ''];
    L.push('> 导出日期：' + fmtDate(Date.now()) + '；共 ' + vocab.words.length + ' 个生词、' + vocab.sents.length + ' 条原句。', '');
    if (vocab.words.length) {
      L.push('## 一、生词本', '');
      vocab.words.forEach(function (w, i) {
        L.push('### ' + (i + 1) + '. ' + w.w + (w.p ? ' `' + fmtPhonetic(w.p) + '`' : '') + (w.pg ? '（' + chapName(w.c) + ' p.' + w.pg + '）' : ''));
        w.z.split('\n').forEach(function (ln) { if (ln.trim()) L.push('- ' + ln.trim()); });
        if (w.ce) L.push('> **原句**：' + w.ce);
        if (w.cz) L.push('> **译文**：' + w.cz);
        L.push('');
      });
    }
    if (vocab.sents.length) {
      L.push('## 二、收藏好句', '');
      vocab.sents.forEach(function (s, i) {
        L.push((i + 1) + '. **原文**: ' + s.en + (s.pg ? ' *(' + chapName(s.c) + ', p.' + s.pg + ')*' : ''));
        if (s.zh) L.push('   **译文**: ' + s.zh);
        L.push('');
      });
    }
    return L.join('\n');
  }
  function exportAnkiTSV() {
    var rows = ['#separator:tab', '#html:true'];
    vocab.words.forEach(function (w) {
      var front = '<b>' + w.w + '</b>' + (w.p ? ' <span style="color:#666">' + fmtPhonetic(w.p) + '</span>' : '') +
        (w.ce ? '<br><br><small>' + w.ce.replace(/\t|\n/g, ' ') + '</small>' : '');
      var back = w.z.replace(/\t/g, ' ').replace(/\n/g, '<br>') +
        (w.cz ? '<br><hr><small>' + w.cz.replace(/\t|\n/g, ' ') + (w.pg ? ' (p.' + w.pg + ')' : '') + '</small>' : '');
      rows.push(front + '\t' + back + '\t' + BOOK_TAG);
    });
    return rows.join('\n');
  }

  pn.querySelector('.nb-foot').addEventListener('click', function (e) {
    var act = e.target.getAttribute && e.target.getAttribute('data-esio');
    if (!act) return;
    if (act === 'md') {
      if (!vocab.words.length && !vocab.sents.length) { toast('生词与好句本还是空的'); return; }
      download(BOOK_TITLE + '_生词与好句本_' + ymd() + '.md', exportMD(), 'text/markdown');
    } else if (act === 'anki') {
      if (!vocab.words.length) { toast('还没有可导出的生词'); return; }
      download(BOOK_TITLE + '_Anki词卡_' + ymd() + '.tsv', exportAnkiTSV(), 'text/tab-separated-values');
    } else if (act === 'json') {
      download(BOOK_TITLE + '_生词本备份_' + ymd() + '.json', JSON.stringify({ app: VAPP, v: 1, words: vocab.words, sents: vocab.sents }, null, 1), 'application/json');
    } else if (act === 'imp') { if (impFile) impFile.click(); }
    else if (act === 'clr') {
      if (!vocab.words.length && !vocab.sents.length) return;
      if (window.confirm('确定清空本浏览器中的全部 ' + vocab.words.length + ' 个生词和 ' + vocab.sents.length + ' 条好句吗？建议先点“备份”。')) {
        vocab = { words: [], sents: [] }; saveVocab(); renderPanel(); toast('已清空生词本');
      }
    }
  });
  if (impFile) {
    impFile.addEventListener('change', function () {
      var f = impFile.files && impFile.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        impFile.value = '';
        var o = null; try { o = JSON.parse(rd.result); } catch (e) {}
        if (!o || o.app !== VAPP) { toast('导入失败：这不是本书导出的生词本备份文件'); return; }
        var addW = 0, addS = 0;
        (o.words || []).forEach(function (w) { if (w && w.k && findSavedWord(w.k) < 0) { vocab.words.push(w); addW++; } });
        (o.sents || []).forEach(function (s) { if (s && s.en && findSavedSent(s.en) < 0) { vocab.sents.push(s); addS++; } });
        saveVocab(); renderPanel();
        toast('导入完成：新增 ' + addW + ' 个生词、' + addS + ' 条好句');
      };
      rd.readAsText(f);
    });
  }

  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!pop.hidden) { closePop(); e.stopPropagation(); return; }
      if (!pn.hidden) closePanel();
    }
  });
  window.addEventListener('storage', function (e) {
    if (e.key === VKEY) { loadVocab(); updBadge(); if (!pn.hidden) renderPanel(); }
  });

  loadVocab();
  updBadge();
})();
