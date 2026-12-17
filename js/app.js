/* 11math · 10·10·10 연산 — 화면·이벤트·인쇄·동기화 설정
   부모 모드(출력) ⇄ 어린이 모드(채점) 토글, 30문제 A4 1장, 1·2·3단계 채점, 연산 달력 */
(function () {
  'use strict';

  var M = window.M11, C = M.CURRICULUM, G = M.GEN, S = M.STORE, SY = M.SYNC;
  var VERSION = '1.0.0';

  var ui = { pop: null, modal: null, grave: null };
  /** 한 번 열어 둔 세션 상태 — 부모 모드 잠금을 이번에 한 번 통과했는지 */
  var session = { parentOk: false };

  /* ----------------------------------------------------------- helpers */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return S.pad2(n); }
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function fmtDateLong(d) { d = d || new Date(); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')'; }
  function dateLabel(dateStr) {
    var d = S.toDate(dateStr);
    if (!d) return '날짜 없음';
    var dk = S.dateKey(d), t = S.dateKey(new Date());
    if (dk === t) return '오늘';
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (dk === S.dateKey(y)) return '어제';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function timeLabel(ms) {
    var d = S.toDate(ms);
    if (!d) return '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function unitName(key) { var u = C.unit(key); return u ? u.name : ''; }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2600);
  }

  var actx = null;
  /** 차분한 칭찬 효과음 (WebAudio) */
  function chime(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = actx || new AC();
      if (actx.state === 'suspended') actx.resume();
      var notes = kind === 'soft' ? [523.25, 659.25] : [523.25, 659.25, 783.99, 1046.5];
      var t0 = actx.currentTime + 0.03;
      notes.forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        var st = t0 + i * 0.115;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(kind === 'soft' ? 0.045 : 0.07, st + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.62);
        o.connect(g); g.connect(actx.destination);
        o.start(st); o.stop(st + 0.66);
      });
    } catch (e) { /* 소리가 안 나도 채점은 그대로 */ }
  }

  /* ------------------------------------------------------ sheet markup */
  function digitsB(n) {
    return String(n).split('').map(function (c) { return '<b>' + c + '</b>'; }).join('');
  }
  function digitsRow(n, cols) {
    var s = String(n), lead = cols - s.length, out = '';
    for (var i = 0; i < lead; i++) out += '<i></i>';
    for (var j = 0; j < s.length; j++) out += '<b>' + s[j] + '</b>';
    return out;
  }
  function calcHTML(p) {
    var cols = Math.max(String(p.a).length, String(p.b).length);
    return '<div class="calc' + (cols >= 4 ? ' wide4' : '') + '" style="--cols:' + cols + '">' +
      '<div class="r"><i></i>' + digitsRow(p.a, cols) + '</div>' +
      '<div class="r"><i class="op">' + p.o + '</i>' + digitsRow(p.b, cols) + '</div>' +
      '<div class="rule"></div></div>';
  }
  function exprTokens(e) {
    return String(e).split(' ').map(function (t) {
      var m = /^(\d+)\/(\d+)$/.exec(t);
      if (m) return '<span class="fr"><b>' + m[1] + '</b><i>' + m[2] + '</i></span>';
      return esc(t);
    }).join(' ');
  }
  function dvSymbol() {
    return '<i class="tl" aria-hidden="true"></i>' +
      '<svg class="sym" viewBox="0 0 40 100" aria-hidden="true"><path d="M 6 0 A 73.5 73.5 0 0 1 6 100"/></svg>';
  }
  function dvHTML(p) {
    var n = String(p.dvd).length, dn = String(p.dvs).length;
    return '<div class="dv" style="--n:' + n + ';--dn:' + dn + '">' +
      '<div class="q"></div>' +
      '<div class="row"><span class="dvs">' + p.dvs + '</span>' +
      '<div class="body">' + dvSymbol() +
      '<div class="num">' + digitsB(p.dvd) + '</div><div class="work"></div></div></div></div>';
  }
  function sheetKind(sheet) {
    var ps = sheet.problems || [];
    if (!ps.length) return '';
    var allH = ps.every(function (p) { return p.k === 'h' || p.f === 'h'; });
    if (allH) return 'k-horiz';
    var allDiv = ps.every(function (p) { return p.k === 'dv' && p.f !== 'h'; });
    if (allDiv) return 'k-div';
    return '';
  }

  /** 가로셈 — 인쇄지 한 칸 폭에 맞춰 두 줄로 쓸지(inline=false) 한 줄로 쓸지 */
  function arithHorizHTML(p, inline) {
    var ex = p.a + ' ' + p.o + ' ' + p.b;
    if (inline) return '<span class="hexpr">' + ex + ' <span class="eq">=</span> <span class="hblank"></span></span>';
    return '<span class="hstack"><span class="hexpr">' + ex + '</span>' +
      '<span class="hblanks"><span class="eq">=</span><span class="hblank"></span></span></span>';
  }
  function divHorizHTML(p, inline) {
    var ex = p.dvd + ' ÷ ' + p.dvs;
    var blanks = '<span class="hblank"></span>' + (p.r > 0 ? '<span class="hdots">…</span><span class="hblank"></span>' : '');
    if (inline) return '<span class="hexpr">' + ex + ' <span class="eq">=</span> ' + blanks + '</span>';
    return '<span class="hstack"><span class="hexpr">' + ex + '</span>' +
      '<span class="hblanks"><span class="eq">=</span>' + blanks + '</span></span>';
  }

  /** 긴 문장 문제 — 인쇄지 한 칸에 한 줄로는 넘쳐 두 줄로 (문제 / = 빈칸) */
  function hLongHTML(p) {
    var blanks = '<span class="hblank"></span>' + (p.suf ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '');
    return '<span class="hstack"><span class="hexpr">' + exprTokens(p.e) + '</span>' +
      '<span class="hblanks"><span class="eq">=</span>' + blanks + '</span></span>' +
      (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '');
  }

  function renderSheetHTML(sheet, opts) {
    opts = opts || {};
    var sel = sheet.sel, u = C.unit(sel.unitKey);
    var ufmt = C.fmtFor(sel, u);
    var kind = sheetKind(sheet);
    var inline = (kind === 'k-horiz');
    var bands = [1, 2, 3].map(function (stage) {
      var cells = sheet.problems.slice((stage - 1) * 10, stage * 10).map(function (p) {
        var body;
        if (p.k === 'dv') body = (p.f === 'h') ? divHorizHTML(p, inline) : dvHTML(p);
        else if (p.k === 'v') body = (p.f === 'h') ? arithHorizHTML(p, inline) : calcHTML(p);
        else if (p.fr) body = '<span class="hexpr">' + exprTokens(p.e) + ' <span class="eq">=</span></span>';
        else if (p.two) body = hLongHTML(p);
        else body = '<span class="hexpr">' + exprTokens(p.e) + ' <span class="eq">=</span> <span class="hblank"></span>' + (p.suf ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '') + '</span>' +
          (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '');
        return '<div class="pc"><span class="pn">(' + p.no + ')</span><div class="pb">' + body + '</div></div>';
      }).join('');
      return '<div class="band"><div class="band-h"><b>' + stage + '단계</b>' +
        '<span class="hit"><span class="hl">맞은 개수</span><span class="hbl"></span><span class="hmax">/ 10</span></span>' +
        '</div><div class="band-g">' + cells + '</div></div>';
    }).join('');
    var codeText = opts.codeText != null ? opts.codeText : sheet.code;
    return '<div class="sheet ' + kind + (opts.draft ? ' draft' : '') + '">' +
      '<div class="sh-top">' +
        '<div class="sh-brand"><img class="sh-icon" src="icons/icon-192.png?v=3" width="40" height="40" alt="연산"><span class="nm">연산</span></div>' +
        '<div class="sh-vr"></div>' +
        '<div class="sh-mid"><div class="l1">' + esc(sel.grade + '학년 ' + sel.semester + ' | ' + unitName(sel.unitKey) + ' 단원') + '</div>' +
        '<div class="l2"><span class="tx">' + esc(C.typeFull(sel)) + '</span><span class="sh-tag">' + esc(ufmt) + ' · 30문제</span></div></div>' +
        '<div class="sh-no"><div class="k">문제번호</div><div class="v">' + esc(codeText) + '</div></div>' +
      '</div>' +
      '<div class="sh-hair"></div>' +
      '<div class="bands">' + bands + '</div>' +
      '</div>';
  }

  /* ------------------------------------------------------------ header */
  function headerHTML() {
    var st = S.state, sel = st.parent.sel, view = st.view;
    var crumb;
    if (view === 'kid') crumb = '<div class="mode-lb">🧒 어린이 모드 <span>— 답을 쓰고 채점해요</span></div>';
    else if (view === 'calendar') crumb = '<div class="crumb">연산 달력 · 그날 끝난 단계 기록</div>';
    else crumb = '<div class="crumb">' + esc(sel.grade + '학년 ' + sel.semester + ' · ' + unitName(sel.unitKey) + ' · ' + C.typeShort(sel)) + '</div>';
    var pOn = view !== 'kid', kOn = view === 'kid';
    return '<div class="brand">' +
      '<div class="t"><b>텐텐텐 연산 챌린지</b><span>10·10·10 연산 · 하루 10분 · A4 1장 30문제</span></div></div>' +
      '<div class="sep"></div>' + crumb + '<div class="spacer"></div>' +
      '<div class="date">' + fmtDateLong(new Date()) + '</div>' +
      '<span class="ver-chip">v' + VERSION + '</span>' +
      '<button class="hbtn" data-hdr="settings" title="설정" aria-label="설정">⚙️</button>' +
      '<div class="msw" role="tablist" aria-label="모드 전환">' +
      '<button class="seg ' + (pOn ? 'on' : '') + '" data-mode="parent" role="tab" aria-selected="' + pOn + '"><span class="em">👩</span><span class="long">부모 모드 <em>(출력)</em></span><span class="short">부모</span></button>' +
      '<span class="swap">⇄</span>' +
      '<button class="seg ' + (kOn ? 'on' : '') + '" data-mode="kid" role="tab" aria-selected="' + kOn + '"><span class="em">🧒</span><span class="long">어린이 모드 <em>(채점)</em></span><span class="short">어린이</span></button>' +
      '</div>';
  }
  function bindHeader() {
    var hdr = document.getElementById('hdr');
    $all('[data-mode]', hdr).forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-mode');
        if (m === 'kid') setView('kid');
        else setView('parent');
      });
    });
    var g = $('[data-hdr="settings"]', hdr);
    if (g) g.addEventListener('click', function () {
      // 부모 모드 잠금을 통과해 들어온 상태라면 설정은 한 번 더 묻지 않는다
      if (S.state.view === 'parent' && session.parentOk) { openSettings(); return; }
      requireLock(openSettings);
    });
  }
  /** 어디서 달력을 열었는지 기억 — 3일 연속 추천은 부모 모드에서 연 달력에만 보인다 */
  function openCalendar(from) {
    var st = S.state;
    st.calFrom = from;
    st.calMonth = S.ymKey(new Date());
    setView('calendar');   // 잠금 확인은 setView 가 한다
  }
  /** 부모 화면(부모 모드·연산 달력)은 잠금을 통과해야 열린다. 어린이 모드로 나가는 건 잠금 없음. */
  function setView(view) {
    if ((view === 'parent' || view === 'calendar') && !session.parentOk) {
      requireParentLock(function () { setView(view); });
      return;
    }
    setViewNow(view);
  }
  function setViewNow(view) {
    var st = S.state;
    // 어린이 모드로 나가면 부모 화면은 다시 잠긴다 — 들어올 때마다 비번/패턴
    if (view === 'kid') session.parentOk = false;
    if (view === 'kid') {
      if (!st.kid.code || !st.sheets[st.kid.code]) {
        var list = S.listSheets();
        st.kid.code = (st.parent.code && st.sheets[st.parent.code]) ? st.parent.code : (list[0] ? list[0].code : null);
      }
      var ks = st.kid.code && st.sheets[st.kid.code];
      if (ks) st.kid.stage = S.kidStageFor(ks, st.kid.stage || 1);
    }
    st.view = view;
    ui.pop = null;
    S.save();
    try { history.replaceState(null, '', '#' + view); } catch (e) { /* noop */ }
    render();
    window.scrollTo(0, 0);
  }

  /* ============================================================ PARENT */
  function resolveParent() {
    var st = S.state, sel = S.normalizeSel(st.parent.sel);
    st.parent.sel = sel;
    var sheet = null;
    if (st.parent.code && st.sheets[st.parent.code] && S.selKey(st.sheets[st.parent.code].sel) === S.selKey(sel)) sheet = st.sheets[st.parent.code];
    if (!sheet) sheet = S.findTodaySheet(sel);
    if (sheet) {
      if (st.parent.code !== sheet.code) { st.parent.code = sheet.code; S.save(); }
      return { sheet: sheet, draft: false, problems: sheet.problems, code: sheet.code, seed: sheet.seed, sel: sel };
    }
    var k = S.selKey(sel);
    if (!st.parent.draft || st.parent.draft.selKey !== k) {
      st.parent.draft = { selKey: k, seed: S.randomSeed() };
      S.save();
    }
    var seed = st.parent.draft.seed;
    var probs = G.generateProblems({ unitKey: sel.unitKey, op: sel.op, carry: sel.carry, rem: sel.rem, form: sel.form, seed: seed });
    var next = S.nextCode(sel);
    return { sheet: null, draft: true, problems: probs, code: next.slice(0, -1) + '?', nextCode: next, seed: seed, sel: sel };
  }
  function commitDraft(res) {
    if (res.sheet) return res.sheet;
    var sheet = S.createSheet(res.sel, res.seed);
    var st = S.state;
    st.parent.code = sheet.code;
    st.parent.draft = null;
    followKid(sheet);
    S.save();
    SY.schedule();
    return sheet;
  }
  /** 부모 모드에서 문제지를 만들거나 고르면 어린이 모드도 그 문제지를 본다 */
  function followKid(sheet) {
    var st = S.state;
    var want = (st.kid.code === sheet.code) ? (st.kid.stage || 1) : 1;
    st.kid.code = sheet.code;
    st.kid.stage = S.kidStageFor(sheet, want);
    st.kid.focus = (st.kid.stage - 1) * 10 + 1;
    st.kid.field = 'q';
  }

  function popItems(kind) {
    var sel = S.state.parent.sel, out = '';
    if (kind === 'grade') {
      out = C.GRADES.map(function (g) {
        return '<button data-pick="grade:' + g + '" class="' + (g === sel.grade ? 'on' : '') + '">' + g + '학년</button>';
      }).join('');
    } else if (kind === 'semester') {
      out = C.SEMESTERS.map(function (s) {
        return '<button data-pick="semester:' + s + '" class="' + (s === sel.semester ? 'on' : '') + '">' + s + '</button>';
      }).join('');
    } else if (kind === 'unit') {
      out = C.unitsFor(sel.grade, sel.semester).map(function (u) {
        return '<button data-pick="unit:' + u.key + '" class="' + (u.key === sel.unitKey ? 'on' : '') + '">' + esc(u.name) + '<em>' + (u.term === 'both' ? '1·2학기' : u.term) + '</em></button>';
      }).join('');
    }
    return out;
  }
  function selBox(kind, label, value) {
    var open = ui.pop === kind;
    return '<div class="sel"><button class="sel-btn" data-pop="' + kind + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span>' + label + '</span><b>' + esc(value) + '</b><i></i></button>' +
      (open ? '<div class="sel-pop">' + popItems(kind) + '</div>' : '') + '</div>';
  }

  function planStages(sheet) {
    var rows = [
      { n: 1, no: '1~10번', status: '진행 중', cls: 'on' },
      { n: 2, no: '11~20번', status: '틀리면 열림', cls: '' },
      { n: 3, no: '21~30번', status: '또 틀리면', cls: '' }
    ];
    if (!sheet) return rows;
    var p = sheet.progress || {}, st = p.stages || {};
    var open = S.unlockedStage(sheet), fin = p.finalStage || 0;
    return rows.map(function (r) {
      var x = st[r.n], status = r.status, cls = '';
      if (x && x.graded) {
        if (x.correct === 10) { status = '10/10'; cls = (fin && r.n < fin) ? '' : 'done'; }
        else { status = x.correct + '/10'; cls = ''; }
        if (fin && r.n === fin) cls = (x.correct === 10) ? 'done' : '';
      } else if (fin) {
        status = '안 풀어도 돼요';
      } else if (r.n === open && open > 1) {
        status = '진행 중'; cls = 'on';
      } else if (r.n === 1 && open === 1) {
        status = '진행 중'; cls = 'on';
      }
      if (fin && r.n === fin) cls = cls || 'done';
      return { n: r.n, no: r.no, status: status, cls: cls };
    });
  }

  /* 삭제 버튼 — 목록 줄 오른쪽의 작은 휴지통 */
  var TRASH_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false">' +
    '<path d="M4.5 7h15M9.5 7V5.2h5V7M7.2 7l.9 11.3h7.8L16.8 7" fill="none" stroke="currentColor" ' +
    'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.4 10.4v5M13.6 10.4v5" ' +
    'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function delBtnHTML(code, from) {
    return '<button class="del" type="button" data-del="' + esc(code) + '"' + (from ? ' data-del-from="' + esc(from) + '"' : '') +
      ' title="문제지 삭제" aria-label="' + esc(code) + ' 문제지 삭제">' + TRASH_SVG + '</button>';
  }

  function recentItems(limit) {
    var list = S.listSheets().slice(0, limit);
    if (!list.length) return '<div class="recent-empty">아직 만든 문제지가 없어요.</div>';
    var curKey = S.selKey(S.state.parent.sel);
    return list.map(function (s) {
      var stt = S.sheetStatus(s);
      var cur = (s.code === S.state.parent.code) && S.selKey(s.sel) === curKey;
      return '<li data-sheet="' + s.code + '" class="' + (cur ? 'cur' : '') + '"><b>' + s.code + '</b><span class="sub">' + dateLabel(s.date) + ' · A4 1장</span><span class="r ' + (stt.ok ? 'ok' : '') + '">' + stt.text + '</span>' + delBtnHTML(s.code) + '</li>';
    }).join('');
  }

  function monthData(y, m) {
    var first = new Date(y, m, 1), lead = first.getDay(), days = new Date(y, m + 1, 0).getDate();
    var now = new Date();
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var tKey = S.dateKey(now);
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push({ blank: true });
    for (var d = 1; d <= days; d++) {
      var dk = y + '-' + pad2(m + 1) + '-' + pad2(d);
      var rec = S.state.calendar[dk] || null;
      var dt = new Date(y, m, d).getTime();
      cells.push({ day: d, dk: dk, rec: rec, isToday: dk === tKey, isFut: dt > t0 });
    }
    while (cells.length % 7) cells.push({ blank: true });
    return { y: y, m: m, lead: lead, days: days, weeks: cells.length / 7, cells: cells };
  }

  function miniCalHTML() {
    var now = new Date();
    var md = monthData(now.getFullYear(), now.getMonth());
    var cells = md.cells.map(function (c) {
      if (c.blank) return '<div class="mc blank"></div>';
      var cls = 'mc';
      if (c.rec) cls += ' lv' + c.rec.stage;
      if (c.isToday && !c.rec) cls += ' now';
      else if (c.isFut) cls += ' fut';
      return '<span class="' + cls + '">' + c.day + '</span>';
    }).join('');
    var counts = { 1: 0, 2: 0, 3: 0 };
    md.cells.forEach(function (c) { if (c.rec && c.day <= now.getDate()) counts[c.rec.stage] = (counts[c.rec.stage] || 0) + 1; });
    return '<div class="mini-wrap">' +
      '<div class="wd mini-wd"><span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>' +
      '<div class="mini">' + cells + '</div>' +
      '<div class="mini-sum"><span class="lg"><i style="background:#8FAF86"></i>1단계에서 끝 ' + counts[1] + '일</span>' +
      '<span class="lg"><i style="background:#DDB86A"></i>2단계 ' + counts[2] + '일</span>' +
      '<span class="lg"><i style="background:#C08260"></i>3단계 ' + counts[3] + '일</span></div></div>';
  }

  function parentHTML() {
    var st = S.state, sel = st.parent.sel, u = C.unit(sel.unitKey);
    var info = resolveParent();
    var probs = info.problems;
    var tags = [];
    var ot = C.optTag(sel);
    if (ot) tags.push('<span class="tag">' + esc(ot) + '</span>');
    tags.push('<span class="tag gray">' + esc(C.fmtFor(sel, u)) + '</span>');
    var chips = C.chipsFor(u).map(function (ch) {
      var on = sel.op === ch.key;
      var allowed = u.ops.indexOf(ch.key) >= 0;
      return '<button class="ch ' + (on ? 'on' : (allowed ? '' : 'off')) + '" data-chip="' + ch.key + '" ' + (allowed ? '' : 'disabled aria-disabled="true"') + '>' + ch.label + '</button>';
    }).join('');
    var optRow = '';
    if (u.opt === 'carry') {
      var cm = S.normalizeSel(sel).carry || 'with';
      optRow = '<div class="sw-row"><span class="sw-lb">받아올림·내림</span><div class="opts3">' +
        [['with', '포함'], ['mix', '섞어서'], ['none', '미포함']].map(function (o) {
          return '<button data-opt="carry:' + o[0] + '" class="' + (cm === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
        }).join('') + '</div></div>';
    } else if (u.opt === 'rem') {
      var rm = S.normalizeSel(sel).rem || 'mix';
      optRow = '<div class="sw-row"><span class="sw-lb">나머지</span><div class="opts3">' +
        [['mix', '섞어서'], ['with', '있음'], ['none', '없음']].map(function (o) {
          return '<button data-opt="rem:' + o[0] + '" class="' + (rm === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
        }).join('') + '</div></div>';
    }

    var formRow = '';
    if (C.formAllowed(u)) {
      var fm = S.normalizeSel(sel).form || 'v';
      formRow = '<div class="sw-row"><span class="sw-lb">문제 형태</span><div class="opts3">' +
        [['v', '세로셈'], ['h', '가로셈'], ['mix', '섞어서']].map(function (o) {
          return '<button data-form="' + o[0] + '" class="' + (fm === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
        }).join('') + '</div></div>';
    }
    var pickEm = C.formAllowed(u) ? '세로셈·가로셈·섞어서'
      : (u.opt === 'rem' ? '나눗셈은 세로셈으로' : (u.opt === 'carry' ? '받아올림·내림을 골라서' : '단원에 맞는 연산만'));

    var stages = planStages(info.sheet).map(function (s) {
      return '<li class="' + s.cls + '"><span class="sn">' + s.n + '단계</span><div><b>' + s.no + '</b><em>10문제</em></div><span class="ss">' + s.status + '</span></li>';
    }).join('');

    var sheetTags = '<span class="tag">30문제</span><span class="tag gray">1·2·3단계</span>' + (ot ? '<span class="tag gray">' + esc(ot) + '</span>' : '');
    var madeLbl = info.sheet ? timeLabel(info.sheet.createdAt) : '';
    var footLeft = info.sheet ? ((madeLbl ? '생성 ' + madeLbl + ' · ' : '') + '10문제씩 3단계')
      : '아직 저장 전 · 새 30문제 만들기 또는 출력을 누르면 문제번호가 발급돼요';
    var draftSheet = {
      code: info.code, sel: info.sel, problems: probs
    };
    var sheetPreview = renderSheetHTML(draftSheet, { codeText: info.code, draft: info.draft });

    return '<div id="parent" class="view">' +
      '<div class="main">' +
        '<div class="col-l">' +
          '<div class="card c-stage">' +
            '<div class="top"><span class="lab">오늘의 연산</span><button class="link" data-action="open-list">단계 바꾸기 ›</button></div>' +
            '<div class="lb">' + esc(sel.grade + '학년 ' + sel.semester + ' · ' + unitName(sel.unitKey) + ' 단원 대비') + '</div>' +
            '<div class="ti">' + esc(C.typeFull(sel)) + '</div>' +
            '<div class="tags">' + tags.join('') + '</div>' +
            '<div class="sels">' + selBox('grade', '학년', sel.grade + '학년') + selBox('semester', '학기', sel.semester) + selBox('unit', '단원', unitName(sel.unitKey)) + '</div>' +
            '<div data-streak-slot>' + streakHTML('parent') + '</div>' +
          '</div>' +
          '<div class="card c-type">' +
            '<div class="pick-h"><span>연산 유형</span><em>' + esc(pickEm) + '</em></div>' +
            '<div class="chips6">' + chips + '</div>' + optRow + formRow +
          '</div>' +
          '<div class="card c-plan">' +
            '<div class="top"><span class="lab">A4 1장 = 30문제</span><span class="link">하루 최대 3단계</span></div>' +
            '<ul class="stages">' + stages + '</ul>' +
            '<div class="note"><b>1단계를 다 맞히면 오늘 연산 끝!</b> 2·3단계 20문제는 안 풀어도 돼요</div>' +
            '<button class="btn primary" data-action="new-sheet">새 30문제 만들기</button>' +
          '</div>' +
        '</div>' +
        '<div class="col-r">' +
          '<div class="card c-sheet">' +
            '<div class="sh-head"><div class="lft">' +
              '<div class="lab">오늘의 문제지 · A4 1장</div>' +
              '<div class="no' + (info.draft ? ' draft' : '') + '">' + esc(info.code) + '</div>' +
              '<div class="chips">' + sheetTags + '</div>' +
            '</div><button class="btn primary" data-action="print">🖨️ A4 1장(30문제) 출력</button></div>' +
            '<div class="mat"><div class="paper-wrap">' + sheetPreview + '</div></div>' +
            '<div class="sh-footbar"><span>' + esc(footLeft) + '</span><span>어린이 모드에 문제번호를 넣으면 1단계부터 채점해요</span></div>' +
          '</div>' +
          '<div class="col-rs">' +
            '<div class="rec-home" data-streak-home></div>' +
            '<div class="card c-side">' +
              '<div class="side-h"><span class="lab">최근 문제지</span><button class="link" data-action="open-list">전체 보기</button></div>' +
              '<ul class="recent">' + recentItems(5) + '</ul>' +
            '</div>' +
            '<div class="card c-side">' +
              '<div class="side-h"><span class="lab">' + (new Date().getMonth() + 1) + '월 연산 달력</span><button class="link" data-action="open-cal">전체 보기 ›</button></div>' +
              miniCalHTML() +
            '</div>' +
            '<div class="card c-side grow">' +
              '<div class="side-h"><span class="lab">문제번호로 채점</span><span class="link">A4 1장</span></div>' +
              '<div class="lk">' +
                '<div class="lk-f"><input class="lk-in" id="lk-in" value="' + esc(info.sheet ? info.sheet.code : '') + '" placeholder="예: 261217-A1" autocomplete="off" spellcheck="false"><button class="lk-b" data-action="lookup">확인</button></div>' +
                '<div class="lk-t">문제지 오른쪽 위 번호를 넣으면 같은 30문제가 떠서 1단계 답만 입력하면 돼요.</div>' +
                '<div class="lk-msg" id="lk-msg"></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* 1단계 3일 연속 통과 — 부모 모드·연산 달력에서만, 조용하게 */
  function streakHTML(mode) {
    if (mode === 'cal' && S.state.calFrom === 'kid') return '';
    var sel = S.state.parent.sel;
    var n = S.stage1Streak(sel.unitKey).n;
    if (!n) return '';
    var nx = n >= 3 ? C.nextSel(sel) : null;
    var wrap = mode === 'cal' ? ' rec-cal' : '';
    if (n >= 3 && nx) {
      return '<div class="rec' + wrap + '">' +
        '<div class="tx"><b>현재 단원 1단계 ' + n + '일 연속 통과!</b>' +
        '<span>다음 단원(' + esc(unitName(nx.unitKey)) + ')으로 넘어갈까요?</span></div>' +
        '<button class="btn rec-b" data-action="next-unit">다음 단원으로 넘어가기</button>' +
        '</div>';
    }
    return '<div class="rec-lite' + wrap + '">1단계 연속 ' + n + '일째 통과' + (n >= 3 && !nx ? ' · 이 단원이 마지막이에요' : '') + '</div>';
  }
  function bindStreak(root) {
    $all('[data-action="next-unit"]', root).forEach(function (b) {
      b.addEventListener('click', gotoNextUnit);
    });
    // 넓은 화면(≥1240)은 왼쪽 열에 자리가 없어 추천을 오른쪽 열 위로 옮긴다
    var slot = $('[data-streak-slot]', root), home = $('[data-streak-home]', root);
    if (slot && home && slot.children.length && window.matchMedia && window.matchMedia('(min-width:1240px)').matches) home.appendChild(slot);
  }
  function gotoNextUnit() {
    var st = S.state;
    var nx = C.nextSel(st.parent.sel);
    if (!nx) { toast('이 단원이 마지막 단원이에요.'); return; }
    var nm = unitName(nx.unitKey);
    st.parent.sel = S.normalizeSel(nx);
    st.parent.code = null;
    st.parent.draft = null;
    ui.pop = null;
    S.save();
    render();
    toast(nm + ' 단원으로 넘어갔어요. 새 문제를 만들면 시작해요.');
  }

  function applySelChange(patch) {
    var st = S.state, sel = st.parent.sel, next;
    if (patch.grade != null) next = C.defaultsFor(patch.grade, sel.semester, null, null);
    else if (patch.semester != null) next = C.defaultsFor(sel.grade, patch.semester, sel.unitKey, sel);
    else next = C.defaultsFor(sel.grade, sel.semester, patch.unitKey, sel);
    st.parent.sel = S.normalizeSel(next);
    st.parent.code = null;
    st.parent.draft = null;
    ui.pop = null;
    S.save();
    render();
  }
  function applyOp(op) {
    var st = S.state, u = C.unit(st.parent.sel.unitKey);
    if (u.ops.indexOf(op) < 0) return;
    st.parent.sel = S.normalizeSel(Object.assign({}, st.parent.sel, { op: op }));
    st.parent.code = null; st.parent.draft = null;
    S.save(); render();
  }
  function applyOpt(kind, val) {
    var st = S.state;
    var patch = {}; patch[kind] = val;
    st.parent.sel = S.normalizeSel(Object.assign({}, st.parent.sel, patch));
    st.parent.code = null; st.parent.draft = null;
    S.save(); render();
  }
  function applyForm(val) {
    var st = S.state;
    st.parent.sel = S.normalizeSel(Object.assign({}, st.parent.sel, { form: val }));
    st.parent.code = null; st.parent.draft = null;
    S.save(); render();
  }

  function openSheetInParent(sheet) {
    var st = S.state;
    st.parent.sel = S.normalizeSel(sheet.sel);
    st.parent.code = sheet.code;
    st.parent.draft = null;
    followKid(sheet);
    ui.pop = null;
    S.save();
    if (st.view !== 'parent') setView('parent'); else render();
  }

  function bindParent(root) {
    $all('[data-pop]', root).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var k = b.getAttribute('data-pop');
        ui.pop = (ui.pop === k) ? null : k;
        render();
      });
    });
    $all('[data-pick]', root).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var p = b.getAttribute('data-pick').split(':');
        if (p[0] === 'grade') applySelChange({ grade: +p[1] });
        else if (p[0] === 'semester') applySelChange({ semester: p[1] });
        else applySelChange({ unitKey: p[1] });
      });
    });
    $all('[data-chip]', root).forEach(function (b) {
      b.addEventListener('click', function () { applyOp(b.getAttribute('data-chip')); });
    });
    $all('[data-opt]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var p = b.getAttribute('data-opt').split(':');
        applyOpt(p[0], p[1]);
      });
    });
    $all('[data-form]', root).forEach(function (b) {
      b.addEventListener('click', function () { applyForm(b.getAttribute('data-form')); });
    });
    $all('[data-sheet]', root).forEach(function (li) {
      li.addEventListener('click', function () {
        var s = S.findSheet(li.getAttribute('data-sheet'));
        if (s) openSheetInParent(s);
      });
    });
    bindDeleteBtns(root);
    var bn = $('[data-action="new-sheet"]', root);
    if (bn) bn.addEventListener('click', function () {
      var st = S.state, sel = S.normalizeSel(st.parent.sel);
      var seed = (st.parent.draft && st.parent.draft.selKey === S.selKey(sel)) ? st.parent.draft.seed : S.randomSeed();
      var sheet = S.createSheet(sel, seed);
      st.parent.code = sheet.code; st.parent.draft = null;
      followKid(sheet);
      S.save(); SY.schedule(); render();
      toast('새 문제지 ' + sheet.code + ' 를 만들었어요.');
    });
    var bp = $('[data-action="print"]', root);
    if (bp) bp.addEventListener('click', printCurrent);
    $all('[data-action="open-list"]', root).forEach(function (b) {
      b.addEventListener('click', function () { openCodeModal('parent'); });
    });
    $all('[data-action="open-cal"]', root).forEach(function (b) {
      b.addEventListener('click', function () { openCalendar('parent'); });
    });
    var bl = $('[data-action="lookup"]', root);
    var inp = $('#lk-in', root);
    function lookup() {
      var code = String(inp.value || '').trim().toUpperCase();
      var msg = $('#lk-msg', root);
      if (!code) { if (msg) msg.textContent = '문제번호를 넣어 주세요.'; return; }
      doLookupKid(code, msg);
    }
    if (bl) bl.addEventListener('click', lookup);
    if (inp) inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') lookup(); });
    bindStreak(root);
  }

  /** 목록 안의 휴지통 버튼 — 줄 전체 클릭(문제지 열기)과 섞이지 않게 막는다 */
  function bindDeleteBtns(root) {
    $all('[data-del]', root).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openDeleteModal(b.getAttribute('data-del'), b.getAttribute('data-del-from') || 'home');
      });
    });
  }

  /** 삭제 확인 — 되돌릴 수 없으니 한 번 묻고 지운다 */
  function openDeleteModal(code, from) {
    var s = S.findSheet(code);
    if (!s) { toast('그 문제번호를 찾을 수 없어요.'); return; }
    var stt = S.sheetStatus(s);
    var html = '<div class="mh"><b>문제지 삭제</b><button class="mx" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb delm">' +
        '<div class="del-no">' + esc(s.code) + '</div>' +
        '<div class="del-sub">' + esc(dateLabel(s.date) + ' · ' + C.typeShort(s.sel) + ' · ' + stt.text) + '</div>' +
        '<div class="del-warn">이 문제지가 이 기기와 구글 시트에서 지워져요. 되돌릴 수 없어요.</div>' +
        '<div class="row-btns"><button class="btn" type="button" data-dc="no">그대로 두기</button>' +
        '<button class="btn danger" type="button" data-dc="yes">삭제</button></div>' +
      '</div>';
    var root = modalShell(html, 'del-conf');
    ui.modal = { type: 'del' };
    $all('[data-dc]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-dc') !== 'yes') { closeModal(); return; }
        var ok = S.deleteSheet(code);
        closeModal();
        if (!ok) { toast('그 문제번호를 찾을 수 없어요.'); render(); return; }
        SY.schedule();
        render();
        toast(s.code + ' 문제지를 지웠어요.');
        if (from === 'list') openCodeModal('parent');
      });
    });
  }

  async function doLookupKid(code, msgEl) {
    var sheet = S.findSheet(code);
    if (!sheet && SY.configured()) {
      if (msgEl) msgEl.textContent = '다른 기기에서 찾아보는 중…';
      sheet = await SY.fetchSheet(code);
    }
    if (!sheet) { if (msgEl) msgEl.textContent = '그 문제번호를 찾을 수 없어요.'; return false; }
    var st = S.state;
    st.parent.sel = S.normalizeSel(sheet.sel);
    st.parent.code = sheet.code;
    st.kid.code = sheet.code;
    st.kid.stage = S.kidStageFor(sheet, 1);
    st.kid.focus = (st.kid.stage - 1) * 10 + 1;
    st.kid.field = 'q';
    S.save();
    setView('kid');
    return true;
  }

  /* =============================================================== KID */
  function kidCardHTML(p, ss, focusNo, field) {
    var no = p.no;
    var isFocus = no === focusNo && !ss.graded;
    var isWrong = ss.graded && ss.wrong.indexOf(no) >= 0;
    var badge = ss.graded ? ('<span class="badge-ck ' + (isWrong ? 'no">✕' : 'ok">✓') + '</span>') : '';
    if (p.k === 'dv' && p.f === 'h') {
      var hq = ss.answers[no] || '', hr = ss.answers[no + 'r'] || '';
      var hqOn = isFocus && field === 'q' && !ss.graded, hrOn = isFocus && field === 'r' && !ss.graded;
      var hcls = 'kc' + ((hq !== '' || hr !== '') ? ' filled' : '') + (isFocus ? ' focus' : '') + (ss.graded ? (isWrong ? ' wrong' : ' correct') : '');
      var hqIn = (hq !== '' ? esc(hq) : '<span class="ph"></span>') + (hqOn ? '<span class="caret"></span>' : '');
      var hrIn = (hr !== '' ? esc(hr) : '<span class="ph"></span>') + (hrOn ? '<span class="caret"></span>' : '');
      return '<div class="' + hcls + '" data-no="' + no + '"><span class="pn">(' + no + ')</span>' + badge +
        '<div class="blk"><span class="hexpr">' + p.dvd + ' ÷ ' + p.dvs + ' <span class="eq">=</span></span>' +
        '<div class="ansrow"><div class="ans' + (hq !== '' ? ' filled' : '') + '">' + hqIn + '</div>' +
        '<span class="hdots">…</span>' +
        '<div class="ans rin' + (hr !== '' ? ' filled' : '') + '">' + hrIn + '</div></div></div></div>';
    }
    if (p.k === 'dv') {
      var q = ss.answers[no] || '', r = ss.answers[no + 'r'] || '';
      var cls = 'qc' + ((q !== '' || r !== '') ? ' filled' : '') + (isFocus ? ' focus' : '') + (ss.graded ? (isWrong ? ' wrong' : ' correct') : '');
      var n = String(p.dvd).length, dn = String(p.dvs).length;
      var qInner;
      if (q !== '') qInner = q.split('').map(function (c) { return '<b>' + c + '</b>'; }).join('') + ((isFocus && field === 'q') ? '<span class="caret"></span>' : '');
      else qInner = '<span class="ph"></span>' + ((isFocus && field === 'q') ? '<span class="caret"></span>' : '');
      var rInner = r !== '' ? '<b>' + esc(r) + '</b>' : '<span class="ph"></span>';
      return '<div class="' + cls + '" data-no="' + no + '"><span class="pn">(' + no + ')</span>' + badge +
        '<div class="qmain"><div class="dv" style="--n:' + n + ';--dn:' + dn + '">' +
        '<div class="q"><span class="qin' + (q !== '' ? ' filled' : '') + (isFocus && field === 'q' ? ' focus' : '') + '">' + qInner + '</span></div>' +
        '<div class="row"><span class="dvs">' + p.dvs + '</span><div class="body">' + dvSymbol() +
        '<div class="num">' + digitsB(p.dvd) + '</div><div class="work"></div></div></div></div>' +
        '<div class="rem"><span class="rl">나머지</span><span class="rin' + (r !== '' ? ' filled' : '') + (isFocus && field === 'r' ? ' focus' : '') + '">' + rInner + '</span></div>' +
        '</div></div>';
    }
    var val = ss.answers[no] || '';
    var longE = !!(p.k === 'h' && (p.note || String(p.e || '').length > 12));
    var cls2 = 'kc' + (longE ? ' longx' : '') + (val !== '' ? ' filled' : '') + (isFocus ? ' focus' : '') + (ss.graded ? (isWrong ? ' wrong' : ' correct') : '');
    var ansInner = val !== '' ? (esc(val) + (isFocus ? '<span class="caret"></span>' : '')) : ('<span class="ph"></span>' + (isFocus ? '<span class="caret"></span>' : ''));
    var ans = '<div class="ans' + (val !== '' ? ' filled' : '') + '">' + ansInner + '</div>';
    var body;
    if (p.k === 'v' && p.f !== 'h') body = calcHTML(p) + '<div class="ansrow">' + ans + '</div>';
    else if (p.k === 'v') body = '<span class="hexpr">' + p.a + ' ' + p.o + ' ' + p.b + ' <span class="eq">=</span></span>' +
      '<div class="ansrow" style="margin-left:0">' + ans + '</div>';
    else if (longE) {
      // 긴 문장 문제 — 문제는 문제대로, '='는 답 칸 옆에 (좁은 화면에서도 안 잘리게)
      body = '<span class="hexpr">' + exprTokens(p.e) + '</span>' +
        (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '') +
        '<div class="ansrow" style="margin-left:0"><span class="eqnow">=</span>' + ans +
        ((p.suf && !p.fr) ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '') + '</div>';
    } else body = '<span class="hexpr">' + exprTokens(p.e) + ' <span class="eq">=</span></span>' +
      (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '') +
      '<div class="ansrow" style="margin-left:0">' + ans + ((p.suf && !p.fr) ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '') + '</div>';
    return '<div class="' + cls2 + '" data-no="' + no + '"><span class="pn">(' + no + ')</span>' + badge + '<div class="blk">' + body + '</div></div>';
  }

  function kidHTML() {
    var st = S.state, kid = st.kid;
    var sheet = S.findSheet(kid.code);
    if (!sheet) {
      return '<div id="kid" class="view"><div class="main-k"><div class="card" style="padding:22px 18px;display:flex;flex-direction:column;gap:12px">' +
        '<div class="ti" style="font-size:19px;font-weight:700">불러올 문제지가 없어요</div>' +
        '<div class="note">부모 모드에서 오늘의 문제지를 먼저 만들어 주세요.</div>' +
        '<button class="btn primary" data-action="go-parent" style="height:44px">👩 부모 모드로 가기</button></div></div></div>';
    }
    var sel = sheet.sel, u = C.unit(sel.unitKey);
    var stage = S.kidStageFor(sheet, kid.stage || 1);
    var probs = sheet.problems.slice((stage - 1) * 10, stage * 10);
    var ss = S.stageOf(sheet, stage);
    // 상태를 저장소 기본값에서 읽기만 했으면(answer 없음) 직렬화에 영향을 주지 않도록 여기서 answer 객체를 보장
    if (!ss.answers) ss.answers = {};
    var graded = !!ss.graded;
    var start = (stage - 1) * 10 + 1, end = stage * 10;
    if (!(kid.focus >= start && kid.focus <= end)) kid.focus = start;
    var focusNo = kid.focus;
    var field = kid.field === 'r' ? 'r' : 'q';
    var fin = (sheet.progress && sheet.progress.finalStage) || 0;
    var filled = 0;
    probs.forEach(function (p) {
      if (p.k === 'dv') { if ((ss.answers[p.no] || '') !== '' || (ss.answers[p.no + 'r'] || '') !== '') filled++; }
      else if ((ss.answers[p.no] || '') !== '') filled++;
    });

    var banner = '';
    if (fin) {
      var t = fin === 1 ? '오늘 연산 끝! 1단계 10문제를 모두 맞혔어요 · 2·3단계는 안 풀어도 돼요'
        : (fin === 2 ? '오늘 연산 끝! 2단계까지 10문제를 모두 맞혔어요'
          : '오늘 연산 끝! 3단계까지 풀고 채점했어요');
      banner = '<div class="kdone"><span>✓ ' + t + '</span><button class="btn" data-action="go-cal">연산 달력 보기</button></div>';
    } else if (graded && ss.wrong && ss.wrong.length) {
      banner = '<div class="kdone bad"><span>' + ss.wrong.length + '개 틀렸어요. ' + (stage + 1) + '단계(' + (end + 1) + '~' + end + 10 + '번)가 열렸어요!</span>' +
        '<button class="btn primary" data-action="next-stage">' + (stage + 1) + '단계 풀기 →</button></div>';
    }

    var cards = probs.map(function (p) { return kidCardHTML(p, ss, focusNo, field); }).join('');

    var stageText;
    if (fin) stageText = '오늘 연산 끝!';
    else if (graded && ss.wrong && ss.wrong.length) stageText = (stage + 1) + '단계가 열렸어요';
    else if (stage === 3) stageText = '3단계 푸는 중 · 마지막 단계예요';
    else stageText = stage + '단계 푸는 중 · 틀리면 ' + (stage + 1) + '단계가 열려요';
    var sd = '';
    for (var s = 1; s <= 3; s++) {
      var x = S.stageOf(sheet, s);
      var c = (x && x.graded && x.correct === 10) ? 'done' : (s === stage ? 'now' : '');
      sd += '<span class="sd ' + c + '">' + s + '</span>';
    }

    var focusP = sheet.problems[focusNo - 1];
    var displayHTML = '';
    if (focusP) {
      var dl = '(' + focusNo + ')번 문제 · ' + esc(G.stmt(focusP));
      if (focusP.k === 'dv') {
        var qv = ss.answers[focusNo] || '', rv = ss.answers[focusNo + 'r'] || '';
        var qAct = !graded && field === 'q', rAct = !graded && field === 'r';
        displayHTML = '<div class="display"><div class="dl">' + dl + '</div><div class="dfields">' +
          '<span class="df' + (qAct ? ' on' : '') + '"><span class="dfl">몫</span><span class="dfv' + (qv === '' ? ' ph' : '') + '">' + (qv === '' ? '' : esc(qv)) + (qAct ? '<span class="caret"></span>' : '') + '</span></span>' +
          '<span class="df' + (rAct ? ' on' : '') + '"><span class="dfl">나머지</span><span class="dfv' + (rv === '' ? ' ph' : '') + '">' + (rv === '' ? '' : esc(rv)) + (rAct ? '<span class="caret"></span>' : '') + '</span></span>' +
          '</div></div>';
      } else {
        var val = ss.answers[focusNo] || '';
        displayHTML = '<div class="display"><div class="dl">' + dl + '</div><div class="dv-big">' +
          (val === '' ? '<span class="ph"></span>' : esc(val)) + ((!graded) ? '<span class="caret"></span>' : '') + '</div></div>';
      }
    }

    var hasDec = probs.some(function (p) { return p.k === 'h' && p.dec; });
    var isFrac = probs.some(function (p) { return p.k === 'h' && p.fr; });
    var isDiv = probs[0] && probs[0].k === 'dv';
    var rightAfter;
    if (!graded) {
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(function (k) { return '<button class="key" data-key="' + k + '">' + k + '</button>'; }).join('');
      var bottomRight;
      if (isDiv) bottomRight = '<button class="key fn sm" data-key="field">' + (field === 'q' ? '나머지 →' : '몫 →') + '</button>';
      else if (hasDec) bottomRight = '<button class="key" data-key=".">.</button>';
      else if (isFrac) bottomRight = '<button class="key" data-key="/">/</button>';
      else bottomRight = '<button class="key fn sm" data-key="next">다음 문제</button>';
      keys += '<button class="key fn" data-key="del">⌫ 지우기</button><button class="key" data-key="0">0</button>' + bottomRight;
      // 아래 덧줄 — 분수는 공백(대분수) 키, 소수·분수가 같이 나오면 / 키까지
      var extra = [];
      if (isFrac) extra.push('<button class="wide half" data-key="space">공백</button>');
      if (isFrac && hasDec) extra.push('<button class="wide half" data-key="/">/</button>');
      if (hasDec || isDiv || isFrac) extra.push('<button class="wide' + (extra.length ? ' half' : '') + '" data-key="next">다음 문제 →</button>');
      var wide = extra.length ? '<div class="wide2">' + extra.join('') + '</div>' : '';
      rightAfter = '<div class="pad">' + keys + '</div>' + wide +
        '<button class="grade" data-action="grade">✅ 채점하기</button>';
    } else {
      var btns = '';
      if (ss.wrong && ss.wrong.length && stage < 3) btns += '<button class="grade" data-action="next-stage">' + (stage + 1) + '단계(' + (end + 1) + '~' + (end + 10) + '번) 풀기 →</button>';
      if (fin) btns += '<button class="grade" data-action="go-cal">연산 달력 보기</button>';
      btns += '<button class="wide" data-action="open-code" style="height:44px">다른 문제지 불러오기</button>';
      rightAfter = '<div class="graderes"><div class="gr-score"><b>' + ss.correct + '</b><span>/ 10</span></div>' +
        '<div class="gr-tx">' + (ss.correct === 10 ? '10문제를 모두 맞혔어요!' : '틀린 문제: ' + (ss.wrong || []).join(', ') + '번') + '</div></div>' + btns;
    }

    var knote;
    if (!graded) {
      if (isDiv) knote = '<div class="knote"><b>몫을 쓰고 나머지 칸으로 넘어가요</b><br>나머지가 없으면 0을 써요</div>';
      else if (hasDec && isFrac) knote = '<div class="knote"><b>소수는 점(.), 분수는 / 키로 넣어요</b><br>분수는 약분해서, 가분수는 대분수로(공백 키)</div>';
      else if (hasDec) knote = '<div class="knote"><b>소수점은 점(.) 키로 넣어요</b><br>10문제를 다 맞히면 오늘 연산 끝!</div>';
      else if (isFrac) knote = '<div class="knote"><b>약분해서 기약분수로, 가분수는 대분수로</b><br>예: 6/8 → 3/4 · 5/3 → 1 2/3 (공백 키)</div>';
      else knote = '<div class="knote"><b>10문제를 다 맞히면 오늘 연산 끝!</b><br>2·3단계는 안 풀어도 돼요</div>';
    } else knote = '';

    return '<div id="kid" class="view">' +
      '<div class="main-k">' +
        '<div class="kleft">' +
          '<div class="card num-bar">' +
            '<div class="nb-no"><span class="k">문제번호</span><span class="v">' + esc(sheet.code) + ' <button class="nb-edit" data-action="open-code">번호 입력</button></span></div>' +
            '<div class="sep"></div>' +
            '<div class="nb-stage"><span class="a">' + esc(sel.grade + '학년 ' + sel.semester + ' · ' + unitName(sel.unitKey) + ' 단원') + '</span><span class="b">' + esc(C.typeShort(sel)) + '</span></div>' +
            '<div class="nb-right"><span class="tag">' + stage + '단계 · ' + start + '~' + end + '번</span><span class="tag gray">10문제</span>' +
            '<div class="prog"><div class="bar"><i style="width:' + (filled * 10) + '%"></i></div><div class="tx">' + filled + '문제 씀</div></div></div>' +
          '</div>' +
          '<div class="kgrid-wrap' + (banner ? ' has-banner' : '') + '">' + banner + '<div class="kgrid">' + cards + '</div></div>' +
        '</div>' +
        '<div class="kright">' +
          '<div class="khd"><span class="kl">지금 쓰는 곳</span><span class="ks">' + stage + '단계 · ' + start + '~' + end + '번</span></div>' +
          '<div class="kstages">' + sd + '<span class="kt">' + stageText + '</span></div>' +
          displayHTML +
          rightAfter + knote +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function kidSheet() { return S.findSheet(S.state.kid.code); }

  function moveFocus(dir) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var stage = st.kid.stage, start = (stage - 1) * 10 + 1, end = stage * 10;
    var n = st.kid.focus + dir;
    if (n > end) n = start;
    if (n < start) n = end;
    st.kid.focus = n; st.kid.field = 'q';
    S.save();
    renderKidOnly();
  }

  function handleKey(k) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var stage = st.kid.stage, ss = S.stageOf(sheet, stage);
    if (ss.graded) return;
    var no = st.kid.focus, p = sheet.problems[no - 1]; if (!p) return;
    var field = st.kid.field === 'r' ? 'r' : 'q';
    if (k === 'next') { moveFocus(1); return; }
    if (k === 'field') { if (p.k === 'dv') { st.kid.field = field === 'q' ? 'r' : 'q'; S.save(); renderKidOnly(); } return; }
    var key = (p.k === 'dv' && field === 'r') ? (no + 'r') : String(no);
    var cur = ss.answers[key] || '';
    if (k === 'del') { cur = cur.slice(0, -1); ss.answers[key] = cur; }
    else if (k === 'space') {
      // 대분수 — '1 2/3' 처럼 정수부와 분수 사이를 띄우는 공백
      if (!(p.k === 'h' && p.fr)) return;
      if (cur === '' || cur.indexOf(' ') >= 0 || !/^\d{1,2}$/.test(cur)) return;
      cur += ' '; ss.answers[key] = cur;
    }
    else if (k === '/') {
      if (!(p.k === 'h' && p.fr)) return;
      if (cur === '' || cur.indexOf('/') >= 0 || cur.length >= 8) return;
      cur += '/'; ss.answers[key] = cur;
    } else if (k === '.') {
      if (!(p.k === 'h' && p.dec)) return;
      if (cur === '' || cur.indexOf('.') >= 0 || cur.length >= 6) return;
      cur += '.'; ss.answers[key] = cur;
    } else if (/^[0-9]$/.test(k)) {
      var maxLen;
      if (p.k === 'dv') maxLen = field === 'r' ? 2 : 3;
      else if (p.k === 'h' && p.fr) maxLen = cur.indexOf(' ') >= 0 ? 8 : 2;
      else maxLen = 6;
      if (cur.length >= maxLen) return;
      if (cur === '0') cur = '';
      if (p.k === 'h' && p.dec) {
        var dot = cur.indexOf('.');
        if (dot >= 0 && cur.length - dot - 1 >= 2) return;
      }
      cur += k; ss.answers[key] = cur;
    } else return;
    S.save();
    renderKidOnly();
  }

  function startStage(n) {
    var st = S.state;
    st.kid.stage = n; st.kid.focus = (n - 1) * 10 + 1; st.kid.field = 'q';
    S.save();
    closeModal();
    render();
    window.scrollTo(0, 0);
  }

  function gradeCurrent() {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var stage = st.kid.stage, ss = S.stageOf(sheet, stage);
    if (ss.graded) return;
    var probs = sheet.problems.slice((stage - 1) * 10, stage * 10);
    var wrong = [], correct = 0;
    probs.forEach(function (p) {
      var ok = p.k === 'dv'
        ? G.check(p, { q: ss.answers[p.no] || '', r: ss.answers[p.no + 'r'] || '' })
        : G.check(p, ss.answers[p.no] || '');
      if (ok) correct++; else wrong.push(p.no);
    });
    ss.graded = true; ss.correct = correct; ss.wrong = wrong;
    var dk = S.dateKey(new Date());
    var fin = 0;
    if (correct === 10) fin = stage;
    else if (stage === 3) fin = 3;
    if (fin) {
      if (!sheet.progress.stages) sheet.progress.stages = {};
      sheet.progress.finalStage = fin;
      S.recordCalendar(dk, fin, sheet.code);
    }
    S.addHistory({
      id: sheet.code + '-' + stage + '-' + Date.now().toString(36),
      ts: Date.now(), date: dk, code: sheet.code, stage: stage,
      correct: correct, total: 10, wrong: wrong, device: st.deviceId
    });
    S.touchSheet(sheet);
    SY.schedule();
    if (correct === 10) chime('praise'); else if (stage === 3) chime('soft');
    renderKidOnly();
    showResultModal({ stage: stage, correct: correct, wrong: wrong, fin: fin || (sheet.progress.finalStage || 0) });
  }

  function renderKidOnly() {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  function bindKid(root) {
    $all('[data-action="go-parent"]', root).forEach(function (b) { b.addEventListener('click', function () { setView('parent'); }); });
    $all('[data-action="go-cal"]', root).forEach(function (b) { b.addEventListener('click', function () { openCalendar('kid'); }); });
    $all('[data-action="next-stage"]', root).forEach(function (b) { b.addEventListener('click', function () { startStage(S.state.kid.stage + 1); }); });
    $all('[data-action="grade"]', root).forEach(function (b) { b.addEventListener('click', gradeCurrent); });
    $all('[data-action="open-code"]', root).forEach(function (b) { b.addEventListener('click', function () { openCodeModal('kid'); }); });
    $all('[data-key]', root).forEach(function (b) {
      b.addEventListener('click', function () { handleKey(b.getAttribute('data-key')); });
    });
    $all('.kc, .qc', root).forEach(function (card) {
      card.addEventListener('click', function (e) {
        var sheet = kidSheet(); if (!sheet) return;
        var no = +card.getAttribute('data-no');
        var stage = S.state.kid.stage, ss = S.stageOf(sheet, stage);
        S.state.kid.focus = no;
        if (e.target.closest && e.target.closest('.rin')) S.state.kid.field = 'r';
        else S.state.kid.field = 'q';
        S.save();
        if (!ss.graded) renderKidOnly();
      });
    });
  }

  /* ========================================================== CALENDAR */
  function calendarHTML() {
    var st = S.state, base = new Date();
    var ym = st.calMonth || S.ymKey(base);
    var parts = String(ym).split('-'), y = +parts[0], m = +parts[1] - 1;
    if (isNaN(y) || isNaN(m) || m < 0 || m > 11) { y = base.getFullYear(); m = base.getMonth(); }
    var md = monthData(y, m);
    var curYM = S.ymKey(base);
    var isCur = (y + '-' + pad2(m + 1)) === curYM;

    var cellsHtml = md.cells.map(function (c) {
      if (c.blank) return '<div class="dc blank"></div>';
      var cls = 'dc', inner = '<span class="d">' + c.day + '</span>';
      var lv = c.rec ? c.rec.stage : 0;
      if (lv) {
        cls += ' lv' + lv; if (c.isToday) cls += ' today';
        inner += '<span class="tb lv' + lv + '">' + lv + '단계 ✓</span>';
      } else if (c.isToday) { cls += ' today'; inner += '<span class="tb now">진행 중</span>'; }
      else if (c.isFut) cls += ' fut';
      return '<div class="' + cls + '">' + inner + '</div>';
    }).join('');

    var limitDay = isCur ? base.getDate() : ((y + '-' + pad2(m + 1)) < curYM ? md.days : 0);
    var n = { 1: 0, 2: 0, 3: 0 }, solved = 0, dates = { 1: [], 2: [], 3: [] };
    md.cells.forEach(function (c) {
      if (c.blank || c.day > limitDay || !c.rec) return;
      n[c.rec.stage] = (n[c.rec.stage] || 0) + 1;
      solved++;
      dates[c.rec.stage].push(c.day);
    });
    var none = Math.max(0, limitDay - solved);
    function barPct(v) { return limitDay > 0 ? Math.round(v / limitDay * 100) : 0; }
    function barRow(cls, label, count, color) {
      return '<div class="bar-row"><span class="bt"><i class="dt ' + cls + '"></i>' + label + '</span>' +
        '<span class="bb"><i style="width:' + barPct(count) + '%;background:' + color + '"></i></span>' +
        '<span class="bn">' + count + '일</span></div>';
    }
    function dateList(arr) {
      if (!arr.length) return '';
      return (m + 1) + '월 ' + arr.map(function (d) { return d + '일'; }).join(' · ');
    }
    var notes = '';
    if (n[1]) notes += '<div class="cn"><b>1단계에서 끝난 날이 ' + n[1] + '일</b><span>10문제를 다 맞히면 2·3단계는 안 풀어도 되니까, 민트색 칸이 많은 게 좋은 달이에요.</span></div>';
    if (n[2]) notes += '<div class="cn"><b>2단계까지 간 날 ' + n[2] + '일</b><span>' + dateList(dates[2]) + ' · 11~20번에서 한두 개 틀려 한 장 더 풀었어요.</span></div>';
    if (n[3]) notes += '<div class="cn"><b>3단계까지 간 날 ' + n[3] + '일</b><span>' + dateList(dates[3]) + ' · 21~30번까지 풀고 채점했어요.</span></div>';
    if (!notes) notes = '<div class="cn"><b>아직 기록이 없어요</b><span>어린이 모드에서 그날의 연산을 끝내면 날짜마다 끝낸 단계가 여기에 쌓여요.</span></div>';

    var rangeTxt = (m + 1) + '월 1일 ~ ' + (limitDay || md.days) + '일';

    return '<div id="cal" class="view"><div class="main">' +
      '<div class="card cal-card">' +
        '<div class="cal-h">' +
          '<button class="nav" data-cal="prev" aria-label="이전 달">‹</button>' +
          '<div class="m">' + y + '년 ' + (m + 1) + '월</div>' +
          '<button class="nav" data-cal="next" aria-label="다음 달">›</button>' +
          '<button class="today-btn" data-cal="today">오늘</button>' +
          '<div class="legend"><span class="lg"><i style="background:#8FAF86"></i>1단계에서 끝</span><span class="lg"><i style="background:#DDB86A"></i>2단계까지</span><span class="lg"><i style="background:#C08260"></i>3단계까지</span></div>' +
        '</div>' +
        '<div class="wd"><span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>' +
        '<div class="wgrid" style="grid-template-rows:repeat(' + md.weeks + ',minmax(52px,1fr))">' + cellsHtml + '</div>' +
        streakHTML('cal') +
      '</div>' +
      '<div class="cal-rs">' +
        '<div class="card cal-sum">' +
          '<div class="side-h"><span class="lab">' + (isCur ? '이번 달' : (m + 1) + '월') + '</span><span class="link">' + rangeTxt + '</span></div>' +
          '<div class="bignum"><b>' + solved + '</b><span>일 풀었어요 · 하루 10문제</span></div>' +
          '<div class="bars">' +
            barRow('lv1', '1단계에서 끝', n[1], '#8FAF86') +
            barRow('lv2', '2단계까지', n[2], '#DDB86A') +
            barRow('lv3', '3단계까지', n[3], '#C08260') +
            barRow('none', '안 푼 날', none, '#DDD4C4') +
          '</div>' +
        '</div>' +
        '<div class="card cal-note">' +
          '<div class="side-h"><span class="lab">' + (isCur ? '이번 달 흐름' : (m + 1) + '월 흐름') + '</span></div>' + notes +
        '</div>' +
      '</div>' +
    '</div></div>';
  }

  function bindCalendar(root) {
    $all('[data-cal]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-cal');
        var st = S.state;
        if (act === 'today') { st.calMonth = S.ymKey(new Date()); S.save(); render(); return; }
        var cur = st.calMonth || S.ymKey(new Date());
        var p = cur.split('-'), y = +p[0], m = +p[1] - 1;
        var d = new Date(y, m + (act === 'next' ? 1 : -1), 1);
        st.calMonth = S.ymKey(d); S.save(); render();
      });
    });
    bindStreak(root);
  }

  /* ============================================================ MODALS */
  function modalShell(inner, cls) {
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal-back"><div class="modal ' + (cls || '') + '">' + inner + '</div></div>';
    var back = $('.modal-back', root);
    back.addEventListener('click', function (e) { if (e.target === back) closeModal(); });
    var mx = $('[data-mx]', root);
    if (mx) mx.addEventListener('click', closeModal);
    return root;
  }
  function closeModal() {
    document.getElementById('modal-root').innerHTML = '';
    ui.modal = null;
  }

  function showResultModal(info) {
    var stage = info.stage, correct = info.correct, wrong = info.wrong || [], fin = info.fin || 0;
    var cls = 'result', big, badge, sub, btns = '';
    if (correct === 10) {
      big = '10<span>/ 10</span>';
      badge = fin === 3 ? '🎉 오늘 연산 끝!' : '✓ 오늘 연산 끝!';
      if (stage === 1) sub = '1단계 10문제를 모두 맞혔어요<br>2·3단계 20문제는 안 풀어도 돼요';
      else if (stage === 2) sub = '2단계 10문제까지 모두 맞혔어요<br>오늘은 여기서 끝내도 돼요';
      else sub = '3단계 10문제까지 모두 맞혔어요<br>오늘의 세 단계를 다 마쳤어요';
      btns = '<button class="btn primary" data-r="close">확인</button><button class="btn" data-r="cal">연산 달력 보기</button>';
    } else if (stage < 3) {
      cls += ' bad';
      big = correct + '<span>/ 10</span>';
      badge = wrong.length + '개 틀렸어요';
      sub = '틀린 문제: ' + wrong.join(', ') + '번<br>' + (stage + 1) + '단계(' + (stage * 10 + 1) + '~' + (stage + 1) * 10 + '번) 10문제가 열렸어요';
      btns = '<button class="btn" data-r="close">틀린 문제 보기</button><button class="btn primary" data-r="next">' + (stage + 1) + '단계 풀기 →</button>';
    } else {
      cls += ' bad';
      big = correct + '<span>/ 10</span>';
      badge = '오늘 연산 끝!';
      sub = '3단계까지 풀었어요<br>틀린 문제: ' + wrong.join(', ') + '번 · 오늘은 여기까지예요';
      btns = '<button class="btn primary" data-r="close">확인</button><button class="btn" data-r="cal">연산 달력 보기</button>';
    }
    var root = modalShell(
      '<div class="mb">' +
        '<div class="big">' + big + '</div>' +
        '<span class="badge-ok">' + badge + '</span>' +
        '<div class="sub">' + sub + '</div>' +
        '<div class="row-btns">' + btns + '</div>' +
      '</div>', cls);
    ui.modal = { type: 'result' };
    $all('[data-r]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var r = b.getAttribute('data-r');
        if (r === 'next') { startStage(stage + 1); return; }
        closeModal();
        if (r === 'cal') { openCalendar('kid'); }
      });
    });
  }

  function openCodeModal(target) {
    var list = S.listSheets();
    var curCode = target === 'kid' ? S.state.kid.code : S.state.parent.code;
    var items = list.length ? list.map(function (s) {
      var stt = S.sheetStatus(s);
      return '<li data-pick-sheet="' + s.code + '" class="' + (s.code === curCode ? 'cur' : '') + '"><div><b>' + s.code + '</b><span class="sl-sub">' + dateLabel(s.date) + ' · ' + esc(C.typeShort(s.sel)) + '</span></div><span class="sl-r ' + (stt.ok ? 'ok' : '') + '">' + stt.text + '</span>' +
        (target === 'parent' ? delBtnHTML(s.code, 'list') : '') + '</li>';
    }).join('') : '<li style="cursor:default;color:var(--ink3);font-size:12px">아직 만든 문제지가 없어요.</li>';
    var html = '<div class="mh"><b>' + (target === 'kid' ? '문제번호 선택' : '최근 문제지 전체 보기') + '</b><button class="mx" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb">' +
      (target === 'kid' ? '<div class="code-form"><input id="code-in" placeholder="문제번호 (예: 261217-A1)" autocomplete="off" spellcheck="false"><button class="btn primary" id="code-go">불러오기</button></div><div class="lk-msg" id="code-msg"></div>' : '') +
      '<div class="sheet-list">' + items + '</div>' +
      '</div>';
    var root = modalShell(html, target === 'kid' ? 'wide' : '');
    ui.modal = { type: 'code', target: target };
    $all('[data-pick-sheet]', root).forEach(function (li) {
      li.addEventListener('click', function () { chooseSheet(li.getAttribute('data-pick-sheet'), target); });
    });
    bindDeleteBtns(root);
    if (target === 'kid') {
      var inp = $('#code-in', root), go = $('#code-go', root), msg = $('#code-msg', root);
      async function submit() {
        var code = String(inp.value || '').trim().toUpperCase();
        if (!code) { msg.textContent = '문제번호를 넣어 주세요.'; return; }
        msg.textContent = '찾는 중…';
        var ok = await chooseSheet(code, 'kid', msg);
        if (!ok && SY.configured()) msg.textContent = '그 문제번호를 찾을 수 없어요.';
      }
      go.addEventListener('click', submit);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
      setTimeout(function () { try { inp.focus(); } catch (e) { /* noop */ } }, 30);
    }
  }

  async function chooseSheet(code, target, msgEl) {
    code = String(code || '').trim().toUpperCase();
    var sheet = S.findSheet(code);
    if (!sheet && SY.configured()) sheet = await SY.fetchSheet(code);
    if (!sheet) {
      var m = msgEl || document.getElementById('code-msg');
      if (m) m.textContent = '그 문제번호를 찾을 수 없어요. 부모 모드에서 문제지를 먼저 만들어 주세요.';
      else toast('그 문제번호를 찾을 수 없어요.');
      return false;
    }
    var st = S.state;
    if (target === 'kid') {
      st.kid.code = sheet.code;
      st.kid.stage = S.kidStageFor(sheet, 1);
      st.kid.focus = (st.kid.stage - 1) * 10 + 1;
      st.kid.field = 'q';
      S.save();
      closeModal();
      setView('kid');
    } else {
      closeModal();
      openSheetInParent(sheet);
    }
    return true;
  }

  /* ============================================================= LOCK */
  /** 설정 잠금 — 비밀번호(4자리) 또는 패턴(3×3). 비상비번 1004는 화면에 안내하지 않는다. */
  /**
   * 설정 잠금 — 비밀번호(4자리)와 패턴(3×3)을 따로 저장해 두고, 둘 중 아무거나 통과하면 열린다.
   * 비상비번 1004는 화면에 안내하지 않는다.
   */
  function lockCfg() {
    var s = S.state.settings;
    if (!s.lock || typeof s.lock !== 'object') s.lock = {};
    var c = s.lock;
    // 예전 한 벌(type/salt/h) 저장 → pin·pat 두 벌로 한 번만 옮긴다
    if (c.h && !c.pin && !c.pat) {
      var one = { salt: c.salt || '', h: c.h };
      if (c.type === 'pattern') c.pat = one; else c.pin = one;
    }
    if (!c.pin || typeof c.pin !== 'object' || !c.pin.h) c.pin = null;
    if (!c.pat || typeof c.pat !== 'object' || !c.pat.h) c.pat = null;
    c.type = c.pin ? 'pin' : (c.pat ? 'pattern' : 'pin');
    c.salt = ''; c.h = '';
    return c;
  }
  function lockHash(salt, v) {
    var str = String(salt || '') + '::' + String(v == null ? '' : v), h = 5381;
    for (var i = 0; i < str.length; i++) h = (((h << 5) + h) ^ str.charCodeAt(i)) >>> 0;
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function lockCheck(v) {
    var val = String(v == null ? '' : v);
    if (val === '1004') return true;          // 비상비번 — 비밀번호 칸에서 항상 통과
    var c = lockCfg();
    if (c.pin && lockHash(c.pin.salt, val) === c.pin.h) return true;
    if (c.pat && lockHash(c.pat.salt, val) === c.pat.h) return true;
    return false;
  }
  function lockSave(type, value) {
    var c = lockCfg();
    var slot = { salt: Math.random().toString(36).slice(2, 10) + Date.now().toString(36) };
    slot.h = lockHash(slot.salt, value);
    if (type === 'pattern') c.pat = slot; else c.pin = slot;
    c.type = c.pin ? 'pin' : (c.pat ? 'pattern' : 'pin');
    S.save();
  }
  function lockTypeLabel() {
    var c = lockCfg();
    if (c.pin && c.pat) return '비밀번호 · 패턴';
    if (c.pat) return '패턴';
    if (c.pin) return '비밀번호';
    return '아직 정하지 않음';
  }
  /** 잠금 화면을 열 때 처음 보여 줄 방식 — 정해 둔 것부터 */
  function lockStartMode() {
    var c = lockCfg();
    return (!c.pin && c.pat) ? 'pattern' : 'pin';
  }
  function lockTabsHTML(mode) {
    return '<div class="ltabs" role="tablist" aria-label="잠금 방식">' +
      '<button class="lt' + (mode === 'pin' ? ' on' : '') + '" type="button" data-lt="pin" role="tab" aria-selected="' + (mode === 'pin') + '">비밀번호</button>' +
      '<button class="lt' + (mode === 'pattern' ? ' on' : '') + '" type="button" data-lt="pattern" role="tab" aria-selected="' + (mode === 'pattern') + '">패턴</button>' +
      '</div>';
  }
  var LOCK_SUB_PIN = '비밀번호 4자리를 넣어 주세요';
  var LOCK_SUB_PAT = '패턴을 이어서 그려 주세요';

  function pinDots(n) {
    var out = '';
    for (var i = 1; i <= 4; i++) out += '<i class="' + (i <= n ? 'on' : '') + '"></i>';
    return out;
  }
  function padKeys() {
    var out = '';
    for (var k = 1; k <= 9; k++) out += '<button class="kp" data-lk="' + k + '" type="button">' + k + '</button>';
    out += '<button class="kp fn" data-lk="clear" type="button">전체지움</button>';
    out += '<button class="kp" data-lk="0" type="button">0</button>';
    out += '<button class="kp fn" data-lk="del" type="button">하나 지움</button>';
    return out;
  }
  function lockHead(title) {
    return '<div class="mh"><b>' + esc(title) + '</b><button class="mx" data-mx aria-label="닫기">✕</button></div>';
  }

  /** 잠금 방식 고르는 탭 — 어느 화면에서든 반대 방식으로 바로 넘어간다 */
  function bindLockTabs(root, title, onValue, opts, mode) {
    $all('[data-lt]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var to = b.getAttribute('data-lt');
        if (to === mode) return;
        if (to === 'pattern') askPattern(title, LOCK_SUB_PAT, onValue, opts);
        else askPin(title, LOCK_SUB_PIN, onValue, opts);
      });
    });
  }
  function lockHintHTML(tabs, kind) {
    if (!tabs) return '';
    var c = lockCfg();
    if (kind === 'pin' && !c.pin) return '<div class="lock-hint">아직 비밀번호를 정하지 않았어요. ⚙️ 설정에서 정할 수 있어요.</div>';
    if (kind === 'pattern' && !c.pat) return '<div class="lock-hint">아직 패턴을 정하지 않았어요. ⚙️ 설정 → 패턴으로 정할 수 있어요.</div>';
    return '';
  }

  /** 비밀번호 4자리 화면 — 누른 숫자는 입력 칸에도 버튼에도 드러나지 않는다(점만) */
  function askPin(title, sub, onValue, opts) {
    opts = opts || {};
    var tabs = !!opts.tabs, buf = '';
    var root = modalShell(lockHead(title) +
      '<div class="mb lockp">' +
        (tabs ? lockTabsHTML('pin') : '') +
        '<div class="lock-t">' + esc(sub) + '</div>' +
        lockHintHTML(tabs, 'pin') +
        '<div class="dots" id="lkm-dots">' + pinDots(0) + '</div>' +
        '<div class="lock-msg" id="lkm-msg"></div>' +
        '<div class="pad">' + padKeys() + '</div>' +
      '</div>');
    ui.modal = { type: 'lock' };
    if (tabs) bindLockTabs(root, title, onValue, opts, 'pin');
    var dots = $('#lkm-dots', root), msg = $('#lkm-msg', root);
    function paint() { dots.innerHTML = pinDots(buf.length); }
    $all('[data-lk]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-lk');
        if (k === 'clear') buf = '';
        else if (k === 'del') buf = buf.slice(0, -1);
        else if (buf.length < 4) buf += k;
        paint();
        if (buf.length === 4) {
          var v = buf;
          setTimeout(function () {
            if (onValue(v) === false) { buf = ''; paint(); msg.textContent = '비밀번호가 맞지 않아요'; }
          }, 90);
        }
      });
    });
  }

  /** 패턴(3×3) 화면 — 이어서 그리거나 점을 차례로 눌러 [확인] */
  function askPattern(title, sub, onValue, opts) {
    opts = opts || {};
    var allowPin = !!opts.allowPin, tabs = !!opts.tabs;
    var path = [];
    var root = modalShell(lockHead(title) +
      '<div class="mb lockp">' +
        (tabs ? lockTabsHTML('pattern') : '') +
        '<div class="lock-t">' + esc(sub) + '</div>' +
        lockHintHTML(tabs, 'pattern') +
        '<div class="pat" id="lkm-pat">' +
          '<svg class="pat-svg" aria-hidden="true"><polyline id="lkm-line" points=""></polyline></svg>' +
          '<div class="pat-g">' + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (d) { return '<span class="pdot" data-d="' + d + '"></span>'; }).join('') + '</div>' +
        '</div>' +
        '<div class="lock-msg" id="lkm-msg"></div>' +
        (allowPin && !tabs ? '<button class="lock-alt" id="lkm-alt" type="button">숫자로 입력</button>' : '') +
      '</div>');
    ui.modal = { type: 'lock' };
    var pat = $('#lkm-pat', root), line = $('#lkm-line', root), msg = $('#lkm-msg', root);
    var dots = $all('.pdot', root), centers = [];
    function measure() {
      var pb = pat.getBoundingClientRect();
      pat.setAttribute('viewBox', '0 0 ' + Math.max(1, Math.round(pb.width)) + ' ' + Math.max(1, Math.round(pb.height)));
      centers = dots.map(function (d) {
        var b = d.getBoundingClientRect();
        return { x: b.left + b.width / 2 - pb.left, y: b.top + b.height / 2 - pb.top };
      });
    }
    function draw(cur) {
      var pts = path.map(function (i) { return centers[i] ? centers[i].x + ',' + centers[i].y : ''; }).filter(Boolean);
      if (cur && centers.length) pts.push(cur.x + ',' + cur.y);
      line.setAttribute('points', pts.join(' '));
      dots.forEach(function (d, i) { d.classList.toggle('on', path.indexOf(i) >= 0); });
    }
    function reset() { path = []; draw(); msg.textContent = ''; }
    function hit(x, y) {
      var pb = pat.getBoundingClientRect(), px = x - pb.left, py = y - pb.top, best = -1, bd = 1e9;
      centers.forEach(function (c, i) {
        var dx = px - c.x, dy = py - c.y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      });
      return bd <= 46 * 46 ? best : -1;
    }
    function add(i) { if (i >= 0 && path.indexOf(i) < 0) { path.push(i); draw(); } }
    var dragging = false;
    pat.addEventListener('pointerdown', function (e) {
      e.preventDefault(); dragging = true;
      try { pat.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      reset(); measure(); add(hit(e.clientX, e.clientY));
    });
    pat.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      add(hit(e.clientX, e.clientY));
      var pb = pat.getBoundingClientRect();
      draw({ x: e.clientX - pb.left, y: e.clientY - pb.top });
    });
    function finish() {
      if (!dragging) return;
      dragging = false;
      draw();
      if (path.length >= 4) {
        var v = path.join('-');
        if (onValue(v) === false) { reset(); msg.textContent = '패턴이 맞지 않아요'; }
      } else if (path.length) {
        reset(); msg.textContent = '4개 이상 이어 주세요';
      }
    }
    pat.addEventListener('pointerup', finish);
    pat.addEventListener('pointercancel', finish);
    if (allowPin && !tabs) {
      var alt = $('#lkm-alt', root);
      if (alt) alt.addEventListener('click', function () { askPin(title, LOCK_SUB_PIN, onValue, opts); });
    }
    if (tabs) bindLockTabs(root, title, onValue, opts, 'pattern');
    setTimeout(measure, 0);
  }

  /** 잠금 화면 — 비밀번호/패턴 탭으로 골라 넣고, 통과하면 onOk */
  function askLock(title, onOk) {
    function verify(v) {
      if (!lockCheck(v)) return false;
      closeModal();
      onOk();
      return true;
    }
    if (lockStartMode() === 'pattern') askPattern(title, LOCK_SUB_PAT, verify, { tabs: true, allowPin: true });
    else askPin(title, LOCK_SUB_PIN, verify, { tabs: true, allowPattern: true });
  }

  /** 설정 잠금을 통과하면 onOk */
  function requireLock(onOk) {
    askLock('설정 잠금', onOk);
  }

  /** 부모 모드 잠금을 통과하면 onOk — 통과한 사실을 이번 세션에 기억한다 */
  function requireParentLock(onOk) {
    var c = lockCfg();
    if (!c.pin && !c.pat) {
      // 아직 비밀번호도 패턴도 정하지 않은 첫 사용 — 막지 않고 설정에서 정하도록 알린다
      session.parentOk = true;
      onOk();
      toast('부모 모드 잠금이 아직 없어요. ⚙️ 설정에서 비밀번호를 정해 두세요.', 4200);
      return;
    }
    askLock('부모 모드 잠금', function () { session.parentOk = true; onOk(); });
  }

  function changePin() {
    askPin('설정 잠금', '새 비밀번호 4자리를 넣어 주세요', function (v1) {
      askPin('설정 잠금', '한 번 더 넣어 주세요', function (v2) {
        if (v1 !== v2) {
          toast('두 번이 달라요. 처음부터 다시 해 주세요.');
          setTimeout(changePin, 500);
          return true;
        }
        lockSave('pin', v1);
        toast('설정 비밀번호를 바꿨어요.');
        setTimeout(openSettings, 300);
        return true;
      });
      return true;
    });
  }
  function changePattern() {
    askPattern('설정 잠금', '새 패턴을 그려 주세요 (4개 이상)', function (v1) {
      askPattern('설정 잠금', '한 번 더 그려 주세요', function (v2) {
        if (v1 !== v2) {
          toast('두 번이 달라요. 처음부터 다시 해 주세요.');
          setTimeout(changePattern, 500);
          return true;
        }
        lockSave('pattern', v1);
        toast('설정 패턴을 바꿨어요.');
        setTimeout(openSettings, 300);
        return true;
      });
      return true;
    });
  }

  function settingsStatusHTML() {
    var st = S.state.settings;
    if (st.lastSyncStatus && st.lastSyncStatus.indexOf('error:') === 0) {
      return '<div class="sync-status err" id="sync-status">' + esc(st.lastSyncStatus.slice(6)) + '</div>';
    }
    if (st.lastSyncAt) {
      return '<div class="sync-status ok" id="sync-status">마지막 동기화: ' + timeLabel(st.lastSyncAt) + ' · 문제지와 달력 기록이 이 기기에 맞춰져 있어요.</div>';
    }
    if (st.syncUrl) return '<div class="sync-status" id="sync-status">주소가 저장돼 있어요. [연결 확인]이나 [지금 동기화]를 눌러 보세요.</div>';
    return '<div class="sync-status" id="sync-status">아직 동기화하지 않았어요. 주소를 넣으면 문제지와 달력 기록이 태블릿·폰 사이에 자동으로 오가요.</div>';
  }

  function openSettings() {
    var st = S.state.settings, lc = lockCfg();
    var html = '<div class="mh"><b>설정</b><button class="mx" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb">' +
      '<div class="sec-t">구글 시트 다기기 동기화</div>' +
      '<label class="field">Apps Script 웹 앱 주소<input id="set-url" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(st.syncUrl || '') + '" autocomplete="off" spellcheck="false"></label>' +
      '<label class="field">동기화 비밀번호<input id="set-key" value="' + esc(st.syncKey || '1004') + '" autocomplete="off"></label>' +
      '<div class="row-btns"><button class="btn" id="btn-ping">연결 확인</button><button class="btn primary" id="btn-sync">지금 동기화</button></div>' +
      settingsStatusHTML() +
      '<div class="sec-t">설정 잠금</div>' +
      '<div class="lock-now">지금 잠금 · <b>' + lockTypeLabel() + '</b></div>' +
      '<div class="help">비밀번호와 패턴을 둘 다 정해 두면 잠금 화면에서 둘 중 아무거나 넣어도 열려요.</div>' +
      '<div class="row-btns"><button class="btn" id="lk-set-pin" type="button">' + (lc.pin ? '비밀번호 바꾸기' : '비밀번호 정하기') + '</button><button class="btn" id="lk-set-pat" type="button">' + (lc.pat ? '패턴 바꾸기' : '패턴 정하기') + '</button></div>' +
      '</div>';
    var root = modalShell(html);
    ui.modal = { type: 'settings' };
    var urlIn = $('#set-url', root), keyIn = $('#set-key', root), statusEl = $('#sync-status', root);
    function readInputs() {
      S.state.settings.syncUrl = String(urlIn.value || '').trim();
      S.state.settings.syncKey = String(keyIn.value || '').trim() || '1004';
      S.save();
    }
    urlIn.addEventListener('input', readInputs);
    keyIn.addEventListener('input', readInputs);
    $('#btn-ping', root).addEventListener('click', async function () {
      readInputs();
      var url = S.state.settings.syncUrl, key = S.state.settings.syncKey;
      if (!url) { statusEl.className = 'sync-status err'; statusEl.textContent = 'Apps Script 웹 앱 주소를 먼저 넣어 주세요.'; return; }
      statusEl.className = 'sync-status'; statusEl.textContent = '연결 확인 중…';
      try {
        var data = await SY.ping(url, key);
        statusEl.className = 'sync-status ok';
        statusEl.textContent = '연결됐어요 · 동기화 서버 v' + (data.version || VERSION) + ' (문제지 ' + (data.sheets || 0) + '장 · 달력 ' + (data.calendar || 0) + '일 기록됨)';
      } catch (err) {
        statusEl.className = 'sync-status err';
        statusEl.textContent = err.message || '연결하지 못했어요.';
      }
    });
    $('#lk-set-pin', root).addEventListener('click', changePin);
    $('#lk-set-pat', root).addEventListener('click', changePattern);
    $('#btn-sync', root).addEventListener('click', async function () {
      readInputs();
      var url = S.state.settings.syncUrl;
      if (!url) { statusEl.className = 'sync-status err'; statusEl.textContent = 'Apps Script 웹 앱 주소를 먼저 넣어 주세요.'; return; }
      statusEl.className = 'sync-status'; statusEl.textContent = '동기화 중…';
      var r = await SY.syncNow();
      if (r.ok) {
        statusEl.className = 'sync-status ok';
        statusEl.textContent = '동기화됐어요 · ' + timeLabel(Date.now()) + (r.changed ? ' · 다른 기기의 기록을 받아 왔어요.' : ' · 이 기기의 기록을 올렸어요.');
        render();
      } else {
        statusEl.className = 'sync-status err';
        statusEl.textContent = (r.error || '동기화에 실패했어요.');
      }
    });
  }

  /* ============================================================= PRINT */
  function currentSheetForPrint() {
    var st = S.state;
    if (st.view === 'kid') return S.findSheet(st.kid.code);
    var info = resolveParent();
    return info.sheet;
  }
  function fillPrintRoot() {
    var sheet = currentSheetForPrint();
    var root = document.getElementById('print-root');
    root.innerHTML = sheet ? renderSheetHTML(sheet, { codeText: sheet.code }) : '';
  }
  function printCurrent() {
    var info = resolveParent();
    var sheet = info.sheet || commitDraft(info);
    document.getElementById('print-root').innerHTML = renderSheetHTML(sheet, { codeText: sheet.code });
    setTimeout(function () { window.print(); }, 60);
  }

  /* ============================================================== FIT */
  function fitPaper() {
    $all('.paper-wrap').forEach(function (w) {
      var sc = w.clientWidth / 794;
      w.style.setProperty('--ps', sc.toFixed(4));
    });
  }

  /* ============================================================ RENDER */
  function render() {
    var st = S.state;
    if (st.view !== 'kid' && st.view !== 'calendar') st.view = 'parent';
    document.getElementById('hdr').innerHTML = headerHTML();
    bindHeader();
    var root = document.getElementById('view-root');
    if (st.view === 'calendar') { root.innerHTML = calendarHTML(); bindCalendar(root); }
    else if (st.view === 'kid') { root.innerHTML = kidHTML(); bindKid(root); }
    else { root.innerHTML = parentHTML(); bindParent(root); }
    fitPaper();
    fillPrintRoot();
  }

  /* ============================================================== INIT */
  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시는 없어도 앱은 동작 */ });
      });
    }
  }

  function init() {
    S.load();
    var st = S.state;
    // 교육과정 개정(2022) — 이 기기의 예전 단원 선택을 새 기본값으로 한 번만 옮긴다
    if (st.cur !== 2) {
      st.parent.sel = S.normalizeSel(Object.assign({}, C.DEFAULT));
      st.parent.code = null;
      st.parent.draft = null;
      st.cur = 2;
      S.save();
    }
    var h = String(location.hash || '').replace('#', '');
    // 이번 판부터는 처음 열 때 어린이 모드 — 보던 모드는 한 번만 어린이 모드로 옮긴다
    if (st.mode !== 2) {
      st.view = 'kid';
      st.mode = 2;
      S.save();
    }
    var target = (h === 'kid' || h === 'calendar' || h === 'parent') ? h : st.view;
    var needLock = (target === 'parent' || target === 'calendar');
    st.view = needLock ? 'kid' : target;   // 잠금을 통과하기 전엔 어린이 화면
    // 잠금 전에는 해시를 비워 둔다 — #parent 로 바로 열리거나 화면이 그 위치로 스크롤되지 않게
    if (needLock) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* noop */ }
    }

    if (Object.keys(st.sheets).length === 0) {
      var sheet = S.createSheet(st.parent.sel, null);
      st.parent.code = sheet.code;
      S.save();
    }
    if (!st.kid.code || !st.sheets[st.kid.code]) {
      var list = S.listSheets();
      st.kid.code = (st.parent.code && st.sheets[st.parent.code]) ? st.parent.code : (list[0] ? list[0].code : null);
      if (st.kid.code) st.kid.stage = S.kidStageFor(st.sheets[st.kid.code], 1);
    }

    render();
    registerSW();
    window.scrollTo(0, 0);

    // 저장돼 있던 보던 모드가 부모 화면이면 잠금부터 묻는다
    if (needLock) setTimeout(function () { requireParentLock(function () { setView(target); }); }, 340);

    window.addEventListener('beforeprint', fillPrintRoot);
    var wideNow = !!(window.matchMedia && window.matchMedia('(min-width:1240px)').matches);
    window.addEventListener('resize', function () {
      fitPaper();
      var wide = !!(window.matchMedia && window.matchMedia('(min-width:1240px)').matches);
      if (wide !== wideNow) {
        wideNow = wide;
        if (S.state.view === 'parent' && !ui.modal) render();
      }
    });
    window.addEventListener('orientationchange', fitPaper);

    document.addEventListener('click', function (e) {
      if (ui.pop && !(e.target.closest && e.target.closest('.sel'))) { ui.pop = null; render(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (ui.modal) closeModal(); else if (ui.pop) { ui.pop = null; render(); } return; }
      if (S.state.view !== 'kid' || ui.modal) return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (/^[0-9]$/.test(e.key)) { handleKey(e.key); e.preventDefault(); }
      else if (e.key === '.') { handleKey('.'); e.preventDefault(); }
      else if (e.key === '/') { handleKey('/'); e.preventDefault(); }
      else if (e.key === ' ') { handleKey('space'); e.preventDefault(); }
      else if (e.key === 'Backspace') { handleKey('del'); e.preventDefault(); }
      else if (e.key === 'Enter') { handleKey('next'); e.preventDefault(); }
      else if (e.key === 'Tab') { handleKey('field'); e.preventDefault(); }
    });

    SY.onChange(function (r) {
      if (r && r.ok && r.changed) render();
    });
    if (SY.configured()) {
      SY.syncNow().then(function (r) { if (r && r.ok) render(); });
    }
    window.addEventListener('hashchange', function () {
      var hh = String(location.hash || '').replace('#', '');
      if ((hh === 'kid' || hh === 'calendar' || hh === 'parent') && hh !== S.state.view) setView(hh);
    });
    setInterval(function () { if (!document.hidden && SY.configured()) SY.syncNow(); }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 테스트용 (앱 내부 상태를 읽기만 하는 디버그 훅)
  M.DEBUG = { version: VERSION, render: render, state: function () { return S.state; } };
})();
