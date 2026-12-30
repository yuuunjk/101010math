/* 11math · 텐텐텐 연산 챌린지 v1.1.0
   - 부모 모드: 코스(학년·학기별 / 영역별) → 학년·학기 → 마당 → 스텝, 인쇄 구성 1장/3장
   - 어린이 모드: 한 문제씩 크게 (1~10 번호 바 · 문제 카드 · 키패드) — 2026-12-18 확정 시안
   - 문제지는 A4 1장(30문제) 또는 A4 3장(단계별 10문제씩)
   - r17: 어린이 모드가 기본 — 루틴 '오늘의 공부'에서 ?mode=kid 로 열면 저장된 마지막 모드와 상관없이 어린이 모드로 시작하고,
          해시 없는 새 진입(직접 열기·홈 화면 아이콘)도 어린이 모드다. 부모 모드는 잠금을 거쳐 들어가며 새로고침 때만 #parent 해시로 유지된다.
   - r18: 가로세로셈 '섞어서' 모드 긴급 수정 — 섞어서에서 가로셈으로 뽑힌 문제의 식이 'undefined'로 보이던 것(generator V()에 e 누락 +
          저장된 문제지 호환용 horizExprText 폴백)을 고치고, 어린이 모드 가로셈 답 칸(.abox)을 자릿수에 맞춰 넉넉히 넓히고 키웠다.
          섞어서 1장 문제지의 가로셈 답 빈칸(.hblank)도 46px → 74px로 넓혔다. v1.1.0 유지, ?v=r18, sw r18. */
(function () {
  'use strict';

  var M = window.M11, C = M.CURRICULUM, G = M.GEN, S = M.STORE, SY = M.SYNC;
  var VERSION = '1.1.0';

  var ui = { pop: null, modal: null, printPage: 1, kidCalYM: null };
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
  function unitName(key) { return C.unitName(key); }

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
    var hasRem = (p.dec ? Number(p.r) > 0 : p.r > 0);
    var blanks = '<span class="hblank"></span>' + (hasRem ? '<span class="hdots">…</span><span class="hblank"></span>' : '');
    if (inline) return '<span class="hexpr">' + ex + ' <span class="eq">=</span> ' + blanks + '</span>';
    return '<span class="hstack"><span class="hexpr">' + ex + '</span>' +
      '<span class="hblanks"><span class="eq">=</span>' + blanks + '</span></span>';
  }
  function hLongHTML(p) {
    var blanks = '<span class="hblank"></span>' + (p.suf ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '');
    return '<span class="hstack"><span class="hexpr">' + exprTokens(p.e) + '</span>' +
      '<span class="hblanks"><span class="eq">=</span>' + blanks + '</span></span>' +
      (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '');
  }

  /** 문제 하나의 몸통 — 1장·3장 인쇄지가 함께 쓴다 */
  function problemBodyHTML(p, inline) {
    if (p.k === 'dv') return (p.f === 'h' || p.dec) ? divHorizHTML(p, inline) : dvHTML(p);
    if (p.k === 'v') return (p.f === 'h') ? arithHorizHTML(p, inline) : calcHTML(p);
    var blank = '<span class="hblank' + (p.fr ? ' frb' : '') + '"></span>';
    var suf = p.suf ? '<span class="hsuf">' + esc(p.suf) + '</span>' : '';
    if (p.two) return hLongHTML(p);
    return '<span class="hexpr">' + exprTokens(p.e) + ' <span class="eq">=</span> ' + blank + suf + '</span>' +
      (p.note ? '<span class="hnote">' + esc(p.note) + '</span>' : '');
  }

  function sheetTopHTML(sheet, opts) {
    var sel = sheet.sel;
    var ufmt = C.fmtFor(sel, C.unit(sel.unitKey));
    var codeText = opts.codeText != null ? opts.codeText : sheet.code;
    var pageTag = opts.mode === '3' ? ' · ' + opts.page + '/3쪽' : '';
    return '<div class="sh-top">' +
      '<div class="sh-brand"><img class="sh-icon" src="icons/icon-192.png?v=3" width="40" height="40" alt="연산"><span class="nm">연산</span></div>' +
      '<div class="sh-vr"></div>' +
      '<div class="sh-mid"><div class="l1">' + esc(C.selLabel(sel) + ' | ' + unitName(sel.unitKey)) + '</div>' +
      '<div class="l2"><span class="tx">' + esc(C.typeFull(sel)) + '</span><span class="sh-tag">' + esc(ufmt) + ' · 30문제' + pageTag + '</span></div></div>' +
      '<div class="sh-no"><div class="k">문제번호</div><div class="v">' + esc(codeText) + '</div></div>' +
      '</div>' +
      '<div class="sh-hair"></div>';
  }

  /** A4 1장 — 3단계 × 10문제 */
  function renderPage1(sheet, opts) {
    var kind = sheetKind(sheet);
    var inline = (kind === 'k-horiz');
    var bands = [1, 2, 3].map(function (stage) {
      var cells = sheet.problems.slice((stage - 1) * 10, stage * 10).map(function (p) {
        // 섞어서(세로·가로가 섞인) 문제지 — 가로셈 칸은 번호 옆 여백을 줄여 답 빈칸을 넓게 쓴다
        var horizCell = !((p.k === 'v' && p.f !== 'h') || (p.k === 'dv' && p.f !== 'h' && !p.dec));
        var cls = 'pc' + (kind === '' && horizCell ? ' pc-h' : '');
        return '<div class="' + cls + '"><span class="pn">(' + p.no + ')</span><div class="pb">' + problemBodyHTML(p, inline) + '</div></div>';
      }).join('');
      return '<div class="band"><div class="band-h"><b>' + stage + '단계</b>' +
        '<span class="hit"><span class="hl">맞은 개수</span><span class="hbl"></span><span class="hmax">/ 10</span></span>' +
        '</div><div class="band-g">' + cells + '</div></div>';
    }).join('');
    return '<div class="sheet ' + kind + (opts.draft ? ' draft' : '') + '">' +
      sheetTopHTML(sheet, opts) +
      '<div class="bands">' + bands + '</div>' +
      '</div>';
  }

  /** A4 3장 — 한 쪽에 한 단계(10문제), 문제 아래 넉넉한 손글씨 자리 */
  function renderPage3(sheet, page, opts) {
    var stage = page;
    var probs = sheet.problems.slice((stage - 1) * 10, stage * 10);
    var cells = probs.map(function (p) {
      return '<div class="pc"><span class="pn">(' + p.no + ')</span><div class="pb">' + problemBodyHTML(p, true) + '</div>' +
        '<div class="work-space"></div></div>';
    }).join('');
    return '<div class="sheet p3">' + sheetTopHTML(sheet, { codeText: opts.codeText, mode: '3', page: page, draft: opts.draft }) +
      '<div class="band one"><div class="band-h"><b>' + stage + '단계</b><span class="bnote">' + (stage - 1) * 10 + 1 + '~' + stage * 10 + '번</span>' +
      '<span class="hit"><span class="hl">맞은 개수</span><span class="hbl"></span><span class="hmax">/ 10</span></span>' +
      '</div><div class="band-g p3g">' + cells + '</div></div></div>';
  }

  function renderSheetHTML(sheet, opts) {
    opts = opts || {};
    if (opts.mode === '3') return renderPage3(sheet, opts.page || 1, opts);
    return renderPage1(sheet, opts);
  }

  /* ------------------------------------------------------------ header */
  function headerHTML() {
    var st = S.state, sel = st.parent.sel, view = st.view;
    var crumb;
    if (view === 'kid') crumb = '<div class="mode-lb">🧒 어린이 모드 <span>— 한 문제씩 풀고 채점해요</span></div>';
    else if (view === 'calendar') crumb = '<div class="crumb">연산 달력 · 그날 끝난 단계 기록</div>';
    else crumb = '<div class="crumb">' + esc(C.selLabel(sel) + ' · ' + unitName(sel.unitKey) + ' · ' + C.typeShort(sel)) + '</div>';
    var pOn = view !== 'kid', kOn = view === 'kid';
    return '<div class="brand">' +
      '<div class="t"><b>텐텐텐 연산 챌린지</b><span>10·10·10 연산 · 하루 10분 · A4 30문제</span></div></div>' +
      '<div class="sep"></div>' + crumb + '<div class="spacer"></div>' +
      '<div class="date">' + fmtDateLong(new Date()) + '</div>' +
      '<span class="ver-chip">v' + VERSION + '</span>' +
      (view === 'kid' ? '<button class="hbtn kcal-btn" type="button" data-hdr="kidcal" title="연산 달력" aria-label="연산 달력"><span class="em" aria-hidden="true">📅</span><span class="lb">달력</span></button>' : '') +
      '<button class="hbtn" data-hdr="refresh" title="새로고침 (새 버전 받기)" aria-label="새로고침">🔄</button>' +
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
      if (S.state.view === 'parent' && session.parentOk) { openSettings(); return; }
      requireLock(openSettings);
    });
    var r = $('[data-hdr="refresh"]', hdr);
    if (r) r.addEventListener('click', refreshApp);
    var kc = $('[data-hdr="kidcal"]', hdr);
    if (kc) kc.addEventListener('click', function () { openKidCalendar(); });
  }

  /** 새로고침 — 시트 동기화 → 서비스워커 갱신 → 캐시 비우기 → 새로 열기 */
  async function refreshApp() {
    var btn = $('[data-hdr="refresh"]');
    if (btn) { btn.disabled = true; btn.classList.add('spin'); }
    toast('새 버전을 확인하는 중…', 1500);
    try {
      if (SY.configured()) { try { await SY.syncNow(); } catch (e) { /* 동기화가 안 돼도 새로고침은 한다 */ } }
    } catch (e) { /* noop */ }
    try {
      if ('serviceWorker' in navigator) {
        var reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          try { await reg.update(); } catch (e) { /* noop */ }
          if (reg.waiting) { try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) { /* noop */ } }
        }
      }
      if (window.caches && caches.keys) {
        var keys = await caches.keys();
        await Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }
    } catch (e) { /* noop */ }
    toast('새로 불러오는 중…', 1200);
    setTimeout(function () { location.reload(); }, 160);
  }

  function openCalendar(from) {
    // 어린이 모드에서는 화면을 옮기거나 부모 비밀번호를 묻지 않고 간단한 달력 팝업만 띄운다
    if (from === 'kid') { openKidCalendar(); return; }
    var st = S.state;
    st.calFrom = from;
    st.calMonth = S.ymKey(new Date());
    setView('calendar');
  }

  /* ---------------------------------------- 어린이 모드 간단 연산 달력 팝업
     부모 전용 기능(삭제·초기화·연속 통과 추천 등) 없이 이번 달 달력과
     날짜별 1·2·3단계 완료 표시(민트·노랑·코랄)·오늘 표시·완료 요약만 보여 준다. */
  function openKidCalendar(ym) {
    ui.kidCalYM = ym || S.ymKey(new Date());
    showKidCalendar();
  }
  function showKidCalendar() {
    var base = new Date();
    var curYM = S.ymKey(base);
    var ym = ui.kidCalYM || curYM;
    var parts = String(ym).split('-'), y = +parts[0], m = +parts[1] - 1;
    if (isNaN(y) || isNaN(m) || m < 0 || m > 11) { y = base.getFullYear(); m = base.getMonth(); ym = curYM; ui.kidCalYM = ym; }
    var md = monthData(y, m);
    var viewYM = y + '-' + pad2(m + 1);
    var isCur = viewYM === curYM;
    var cellsHtml = md.cells.map(function (c) {
      if (c.blank) return '<div class="kdc blank" aria-hidden="true"></div>';
      var cls = 'kdc', lv = c.rec ? c.rec.stage : 0, badge = '';
      if (lv) { cls += ' lv' + lv; badge = '<span class="kb lv' + lv + '">' + lv + '단계 ✓</span>'; }
      else if (c.isToday) badge = '<span class="kb now">오늘</span>';
      if (c.isToday) cls += ' today';
      else if (c.isFut) cls += ' fut';
      var lab = (m + 1) + '월 ' + c.day + '일' + (lv ? ' · ' + lv + '단계 완료' : '') + (c.isToday ? ' · 오늘' : '');
      return '<div class="' + cls + '" role="listitem" aria-label="' + esc(lab) + '"><span class="d">' + c.day + '</span>' + badge + '</div>';
    }).join('');
    var limitDay = isCur ? base.getDate() : (viewYM < curYM ? md.days : 0);
    var n = { 1: 0, 2: 0, 3: 0 }, solved = 0;
    md.cells.forEach(function (c) {
      if (c.blank || c.day > limitDay || !c.rec) return;
      n[c.rec.stage] = (n[c.rec.stage] || 0) + 1;
      solved++;
    });
    var prevYM = S.ymKey(new Date(y, m - 1, 1));
    var nextYM = S.ymKey(new Date(y, m + 1, 1));
    var mTxt = (isCur ? '이번 달' : (m + 1) + '월');
    var note = solved
      ? mTxt + '에 <b>' + solved + '일</b> 완료했어요!'
      : mTxt + '에는 아직 기록이 없어요.<br>연산을 끝내면 날짜에 색이 칠해져요.';
    var html = '<div class="mh"><b>📅 연산 달력</b><button class="mx" type="button" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb kcal-body">' +
        '<div class="kcal-nav">' +
          '<button class="nav" type="button" data-kcal="prev" aria-label="이전 달">‹</button>' +
          '<span class="kcal-m" aria-live="polite">' + y + '년 ' + (m + 1) + '월</span>' +
          '<button class="nav" type="button" data-kcal="next" aria-label="다음 달"' + (viewYM >= curYM ? ' disabled' : '') + '>›</button>' +
          '<button class="today-btn" type="button" data-kcal="today"' + (isCur ? ' disabled' : '') + '>오늘</button>' +
          '<div class="legend"><span class="lg"><i style="background:#8FAF86"></i>1단계에서 끝</span><span class="lg"><i style="background:#DDB86A"></i>2단계까지</span><span class="lg"><i style="background:#C08260"></i>3단계까지</span></div>' +
        '</div>' +
        '<div class="kcal-wd"><span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>' +
        '<div class="kcal-grid" role="list" aria-label="' + y + '년 ' + (m + 1) + '월 연산 달력">' + cellsHtml + '</div>' +
        '<div class="kcal-sum">' +
          '<div class="kcal-note">' + note + '</div>' +
          '<div class="kcal-cnts">' +
            '<span class="kcnt"><i class="lv1"></i>1단계 ' + n[1] + '일</span>' +
            '<span class="kcnt"><i class="lv2"></i>2단계 ' + n[2] + '일</span>' +
            '<span class="kcnt"><i class="lv3"></i>3단계 ' + n[3] + '일</span>' +
          '</div>' +
        '</div>' +
        '<button class="btn primary kcal-close" type="button" data-kcal="close">닫기</button>' +
      '</div>';
    var root = modalShell(html, 'kcal');
    ui.modal = { type: 'kidcal' };
    $all('[data-kcal]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-kcal');
        if (act === 'close') { closeModal(); return; }
        if (act === 'prev') { openKidCalendar(prevYM); return; }
        if (act === 'next') { if (viewYM < curYM) openKidCalendar(nextYM); return; }
        if (act === 'today') { openKidCalendar(curYM); return; }
      });
    });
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
    if (view === 'kid') session.parentOk = false;
    if (view === 'kid') {
      if (!st.kid.code || !st.sheets[st.kid.code]) {
        var list = S.listSheets();
        st.kid.code = (st.parent.code && st.sheets[st.parent.code]) ? st.parent.code : (list[0] ? list[0].code : null);
      }
      var ks = st.kid.code && st.sheets[st.kid.code];
      if (ks) kidPos(ks);
    }
    st.view = view;
    ui.pop = null;
    S.save();
    try { history.replaceState(null, '', '#' + view); } catch (e) { /* noop */ }
    render();
    window.scrollTo(0, 0);
  }

  /* ============================================================ PARENT */
  function printMode() {
    var st = S.state;
    var sel = st.parent.sel;
    var by = (st.parent.printBy || {})[sel.unitKey];
    return by === '3' || by === '1' ? by : C.recommendPrint(C.unit(sel.unitKey));
  }
  function setPrintMode(mode) {
    var st = S.state;
    if (!st.parent.printBy) st.parent.printBy = {};
    st.parent.printBy[st.parent.sel.unitKey] = mode;
    st.parent.print = mode;
    // 지금 열어 둔 문제지에도 인쇄 구성을 기억시켜 둔다 (다른 기기로도 따라간다)
    if (st.parent.code && st.sheets[st.parent.code]) st.sheets[st.parent.code].print = mode;
    S.save();
    render();
  }

  /** 지금 선택(학년·학기·단원·스텝·연산 유형·문제 형태)의 오늘의 문제지.
      오늘 같은 선택으로 이미 발행한 문제지(진행 포함)가 있으면 새 번호를 만들지 않고 그대로 쓴다.
      아직 발행한 문제지가 없으면 미리보기(draft)만 만들고 sheets·최근 문제지·동기화에는 등록하지 않는다.
      정식 발행은 `문제지 발행`(issueSheet)을 눌렀을 때만 한다. */
  function resolveParent() {
    var st = S.state, sel = S.normalizeSel(st.parent.sel);
    st.parent.sel = sel;
    var sheet = null, switched = false;
    if (st.parent.code && st.sheets[st.parent.code] && S.selKey(st.sheets[st.parent.code].sel) === S.selKey(sel)) sheet = st.sheets[st.parent.code];
    if (!sheet) { sheet = S.findTodaySheet(sel); switched = true; }
    if (sheet) {
      if (st.parent.code !== sheet.code) { st.parent.code = sheet.code; S.save(); }
      // 선택을 바꿔 오늘 이미 발행한 문제지로 돌아온 경우 — 어린이 모드도 그 문제지를 본다
      if (switched && st.kid.code !== sheet.code) followKid(sheet);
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
      out = C.unitsOf('A', sel.grade, sel.semester).map(function (g) {
        return '<button data-pick="unit:' + esc(g.name) + '" class="' + (g.name === unitName(sel.unitKey) ? 'on' : '') + '">' + esc(g.name) +
          '<em>' + g.steps.length + '스텝</em></button>';
      }).join('');
    } else if (kind === 'step') {
      var list = C.stepsOfUnit('A', sel.grade, sel.semester, '', unitName(sel.unitKey));
      out = list.map(function (st) {
        return '<button data-pick="step:' + st.id + '" class="' + (st.id === sel.unitKey ? 'on' : '') + '">' +
          '<span class="sp">' + st.seq + '. ' + esc(st.title) + '</span></button>';
      }).join('');
    } else if (kind === 'area') {
      out = C.AREAS.map(function (a) {
        return '<button data-pick="area:' + esc(a) + '" class="' + (a === sel.area ? 'on' : '') + '">' + esc(a) + '</button>';
      }).join('');
    } else if (kind === 'stepB') {
      var listB = C.stepsOfUnit('B', 0, '', sel.area, sel.area);
      out = listB.map(function (st) {
        return '<button data-pick="step:' + st.id + '" class="' + (st.id === sel.unitKey ? 'on' : '') + '">' +
          '<span class="sp">' + st.seq + '. ' + esc(st.title) + '</span></button>';
      }).join('');
    }
    return out;
  }
  /* 선택 칸 값 — 끝의 괄호 묶음(예: "(일→십)")은 한 덩어리로 둬서 좁은 칸에서 줄바꿈돼도 괄호 안이 갈라지지 않게 */
  function selValueHTML(value) {
    return esc(value).replace(/(\s)(\([^()]+\))$/, '$1<span class="nw">$2</span>');
  }

  function selBox(kind, label, value, cls) {
    var open = ui.pop === kind;
    return '<div class="sel ' + (cls || '') + '"><button class="sel-btn" data-pop="' + kind + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span>' + label + '</span><b>' + selValueHTML(value) + '</b><i></i></button>' +
      (open ? '<div class="sel-pop">' + popItems(kind) + '</div>' : '') + '</div>';
  }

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
      return '<li data-sheet="' + s.code + '" class="' + (cur ? 'cur' : '') + '"><b>' + s.code + '</b><span class="sub">' + dateLabel(s.date) + ' · A4 ' + (s.print === '3' ? '3장' : '1장') + '</span><span class="r ' + (stt.ok ? 'ok' : '') + '">' + stt.text + '</span>' + delBtnHTML(s.code) + '</li>';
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

  function stepNavHTML() {
    var sel = S.state.parent.sel;
    var nav = C.navOf(sel);
    var pct = nav.total ? Math.round(nav.index / nav.total * 100) : 0;
    return '<div class="stepnav">' +
      '<button class="sn-b" data-action="prev-step" aria-label="이전 스텝"' + (nav.prev ? '' : ' disabled') + '>‹</button>' +
      '<div class="sn-t"><b>' + nav.index + '</b> / ' + nav.total + ' 스텝<span class="sn-bar"><i style="width:' + pct + '%"></i></span></div>' +
      '<button class="sn-b" data-action="next-step" aria-label="다음 스텝"' + (nav.next ? '' : ' disabled') + '>›</button>' +
      '</div>';
  }

  function parentHTML() {
    var st = S.state, sel = st.parent.sel, u = C.unit(sel.unitKey);
    var info = resolveParent();
    var probs = info.problems;
    var isB = sel.course === 'B';
    var tags = [];
    var ot = C.optTag(sel);
    if (ot) tags.push('<span class="tag">' + esc(ot) + '</span>');
    tags.push('<span class="tag gray">' + esc(C.fmtFor(sel, u)) + '</span>');
    tags.push('<span class="tag gray">' + esc(unitName(sel.unitKey)) + '</span>');

    var chips = C.chipsFor(u).map(function (ch) {
      var on = sel.op === ch.key;
      return '<button class="ch ' + (on ? 'on' : '') + '" data-chip="' + ch.key + '">' + ch.label + '</button>';
    }).join('');

    var formRow = '';
    if (C.formAllowed(u)) {
      var fm = S.normalizeSel(sel).form || 'v';
      formRow = '<div class="sw-row"><span class="sw-lb">문제 형태</span><div class="opts3">' +
        [['v', '세로셈'], ['h', '가로셈'], ['mix', '섞어서']].map(function (o) {
          return '<button data-form="' + o[0] + '" class="' + (fm === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
        }).join('') + '</div></div>';
    }

    var selRows;
    if (isB) {
      selRows = '<div class="sels2 two">' +
        selBox('area', '영역', sel.area || '', 'full') +
        selBox('stepB', '스텝', (u && u.seq ? u.seq + '. ' : '') + C.typeShort(sel), 'full') +
        '</div>';
    } else {
      selRows = '<div class="sels2">' +
        selBox('grade', '학년', sel.grade + '학년') +
        selBox('semester', '학기', sel.semester) +
        '</div><div class="sels2 two">' +
        selBox('unit', '단원', unitName(sel.unitKey), 'full') +
        selBox('step', '스텝', (u && u.seq ? u.seq + '. ' : '') + C.typeShort(sel), 'full') +
        '</div>';
    }
    var courseTabs = '<div class="ctabs">' + C.COURSES.map(function (c) {
      return '<button class="ct ' + (sel.course === c.key ? 'on' : '') + '" data-course="' + c.key + '">' + c.label + '</button>';
    }).join('') + '</div>';

    var pm = printMode();
    var pmSheet = pm;
    var printRow = '<div class="pr-row"><span class="pr-lb">인쇄 구성</span><div class="opts3 pr">' +
      [['1', '1장 (30문제)'], ['3', '3장 (10문제씩)']].map(function (o) {
        return '<button data-print="' + o[0] + '" class="' + (pmSheet === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="pr-hint">' + (pmSheet === '3' ? '한 쪽에 10문제 · 문제마다 손글씨 풀이 자리가 넉넉해요' : 'A4 한 장에 30문제 · 1·2·3단계') + '</div>';

    var draftSheet = { code: info.code, sel: info.sel, problems: probs, print: pmSheet };
    var pages = pmSheet === '3' ? 3 : 1;
    var page = Math.min(Math.max(1, ui.printPage || 1), pages);
    var sheetPreview = renderSheetHTML(draftSheet, { codeText: info.code, draft: info.draft, mode: pmSheet, page: page });
    var pager = pmSheet === '3'
      ? '<div class="pager" role="tablist" aria-label="3장 미리보기 쪽">' + [1, 2, 3].map(function (n) {
        return '<button class="pg ' + (n === page ? 'on' : '') + '" data-page="' + n + '" role="tab" aria-selected="' + (n === page) + '">' + n + '쪽</button>';
      }).join('') + '<span class="pg-hint">' + page + '단계 ' + ((page - 1) * 10 + 1) + '~' + page * 10 + '번</span></div>'
      : '';
    var sheetTags = (info.draft ? '<span class="tag prev">미리보기</span>' : '') + '<span class="tag">30문제</span><span class="tag gray">' + (pmSheet === '3' ? 'A4 3장' : 'A4 1장') + '</span>' + (ot ? '<span class="tag gray">' + esc(ot) + '</span>' : '');
    var madeLbl = info.sheet ? timeLabel(info.sheet.createdAt) : '';
    var footLeft = info.draft ? '발행 전 미리보기 · 문제지 발행을 누르면 문제번호가 발급돼요'
      : ((madeLbl ? '생성 ' + madeLbl + ' · ' : '') + '10문제씩 3단계');

    return '<div id="parent" class="view">' +
      '<div class="main">' +
        '<div class="card c-stage">' +
          '<div class="top"><span class="lab">오늘의 연산</span><button class="link" data-action="open-list">단계 바꾸기 ›</button></div>' +
          '<div class="stg-grid">' +
            '<div class="stg-a">' +
              courseTabs +
              '<div class="ti">' + esc(C.typeFull(sel)) + '</div>' +
              '<div class="tags">' + tags.join('') + '</div>' +
              selRows +
            '</div>' +
            '<div class="stg-b">' +
              stepNavHTML() +
              (chips ? '<div class="pick-blk"><div class="pick-h"><span>연산 유형</span><em>고른 스텝 안에서</em></div><div class="chips6">' + chips + '</div></div>' : '') +
              '<div class="stg-f">' + formRow +
              '<div class="issue-row"><button class="btn primary issue-b" type="button" data-action="issue-sheet">📄 문제지 발행</button></div></div>' +
              '<div data-streak-slot>' + streakHTML('parent') + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="col-r">' +
          '<div class="card c-sheet">' +
            '<div class="sh-head"><div class="lft">' +
              '<div class="lab">오늘의 문제지 · ' + (pmSheet === '3' ? 'A4 3장' : 'A4 1장') + '</div>' +
              '<div class="no' + (info.draft ? ' draft' : '') + '">' + esc(info.code) + '</div>' +
              '<div class="chips">' + sheetTags + '</div>' +
            '</div><button class="btn primary" data-action="print"' + (info.draft ? ' disabled title="문제지 발행 후 출력할 수 있어요"' : '') + '>🖨️ A4 ' + (pmSheet === '3' ? '3장(10문제씩)' : '1장(30문제)') + ' 출력</button></div>' +
            printRow +
            '<div class="mat">' + pager + '<div class="paper-wrap">' + sheetPreview + '</div></div>' +
            '<div class="sh-footbar"><span>' + esc(footLeft) + '</span><span>어린이 모드에 문제번호를 넣으면 1단계부터 채점해요</span></div>' +
          '</div>' +
          '<div class="col-rs">' +
            '<div class="card c-side grow c-lookup">' +
              '<div class="side-h"><span class="lab">문제번호로 채점</span><span class="link">A4 ' + (pmSheet === '3' ? '3장' : '1장') + '</span></div>' +
              '<div class="lk">' +
                '<div class="lk-f"><input class="lk-in" id="lk-in" value="' + esc(info.sheet ? info.sheet.code : '') + '" placeholder="예: 261217-A1" autocomplete="off" spellcheck="false"><button class="lk-b" data-action="lookup">확인</button></div>' +
                '<div class="lk-t">문제지 오른쪽 위 번호를 넣으면 같은 30문제가 떠서 1단계 답만 입력하면 돼요.</div>' +
                '<div class="lk-msg" id="lk-msg"></div>' +
                '<div class="lk-rst"><button class="rst-b" type="button" data-action="reset-answers">↺ 오늘의 답안 초기화하기</button></div>' +
              '</div>' +
            '</div>' +
            '<div class="card c-side c-recent">' +
              '<div class="side-h"><span class="lab">최근 문제지</span><button class="link" data-action="open-list">전체 보기</button></div>' +
              '<ul class="recent">' + recentItems(12) + '</ul>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="col-b">' +
          '<div class="card c-side c-cal">' +
            '<div class="side-h"><span class="lab">' + (new Date().getMonth() + 1) + '월 연산 달력</span><button class="link" data-action="open-cal">전체 보기 ›</button></div>' +
            miniCalHTML() +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function streakHTML(mode) {
    if (mode === 'cal' && S.state.calFrom === 'kid') return '';
    var sel = S.state.parent.sel;
    var n = S.stage1Streak(sel.unitKey).n;
    if (!n) return '';
    var nx = n >= 3 ? C.nextSel(sel) : null;
    var wrap = mode === 'cal' ? ' rec-cal' : '';
    if (n >= 3 && nx) {
      return '<div class="rec' + wrap + '">' +
        '<div class="tx"><b>현재 스텝 1단계 ' + n + '일 연속 통과!</b>' +
        '<span>다음 스텝(' + esc(C.typeShort(nx)) + ')으로 넘어갈까요?</span></div>' +
        '<button class="btn rec-b" data-action="next-unit">다음 스텝으로</button>' +
        '</div>';
    }
    return '<div class="rec-lite' + wrap + '">1단계 연속 ' + n + '일째 통과' + (n >= 3 && !nx ? ' · 이 코스가 마지막이에요' : '') + '</div>';
  }
  function bindStreak(root) {
    $all('[data-action="next-unit"]', root).forEach(function (b) {
      b.addEventListener('click', gotoNextUnit);
    });
    var slot = $('[data-streak-slot]', root), home = $('[data-streak-home]', root);
    if (slot && home && slot.children.length && window.matchMedia && window.matchMedia('(min-width:1240px)').matches) home.appendChild(slot);
  }
  function gotoNextUnit() {
    var st = S.state;
    var nx = C.nextSel(st.parent.sel);
    if (!nx) { toast('이 코스가 마지막 스텝이에요.'); return; }
    var nm = C.typeShort(nx);
    st.parent.sel = S.normalizeSel(nx);
    st.parent.code = null;
    st.parent.draft = null;
    ui.pop = null;
    S.save();
    render();
    toast(nm + ' 스텝으로 넘어갔어요 · 미리 본 뒤 문제지 발행을 눌러 주세요.');
  }

  function applySelChange(patch) {
    var st = S.state, sel = st.parent.sel, next;
    if (patch.course != null) {
      if (patch.course === 'B') {
        var area = sel.area || C.AREAS[0];
        next = C.defaultsForArea(area, sel);
      } else {
        next = C.defaultsFor(sel.grade || 3, sel.semester || '1학기', sel.unitKey, sel);
      }
    } else if (patch.grade != null) {
      next = C.defaultsFor(patch.grade, sel.semester === '1·2학기' ? '1학기' : sel.semester, null, null);
    } else if (patch.semester != null) {
      next = C.defaultsFor(sel.grade, patch.semester, sel.unitKey, sel);
    } else if (patch.unit != null) {
      var list = C.stepsOfUnit('A', sel.grade, sel.semester, '', patch.unit);
      next = list.length ? C.selFor(list[0], sel) : sel;
    } else if (patch.area != null) {
      next = C.defaultsForArea(patch.area, sel);
    } else if (patch.step != null) {
      var s = C.step(patch.step);
      next = s ? C.selFor(s, sel) : sel;
    } else next = sel;
    st.parent.sel = S.normalizeSel(next);
    st.parent.code = null;
    st.parent.draft = null;
    ui.pop = null;
    ui.printPage = 1;
    S.save();
    render();
  }
  function stepMove(dir) {
    var st = S.state;
    var nx = dir > 0 ? C.nextSel(st.parent.sel) : C.prevSel(st.parent.sel);
    if (!nx) { toast(dir > 0 ? '이 코스의 마지막 스텝이에요.' : '이 코스의 첫 스텝이에요.'); return; }
    st.parent.sel = S.normalizeSel(nx);
    st.parent.code = null;
    st.parent.draft = null;
    ui.pop = null;
    ui.printPage = 1;
    S.save();
    render();
  }
  function applyOp(op) {
    var st = S.state, u = C.unit(st.parent.sel.unitKey);
    if ((u.ops || []).indexOf(op) < 0) return;
    st.parent.sel = S.normalizeSel(Object.assign({}, st.parent.sel, { op: op }));
    st.parent.code = null; st.parent.draft = null;
    S.save(); render();
  }
  function applyForm(val) {
    var st = S.state;
    st.parent.sel = S.normalizeSel(Object.assign({}, st.parent.sel, { form: val }));
    st.parent.code = null; st.parent.draft = null;
    S.save(); render();
  }
  /** 문제지 발행 — 지금 선택(코스·스텝·연산 유형·문제 형태)으로 새 30문제 문제지를 바로 만든다.
      미리보기와 같은 seed로 문제를 만들어 미리 본 그대로 발행되고,
      오늘 같은 선택으로 이미 발행한 문제지가 있어도 새 번호(-A2, -A3…)로 새 문제지를 낸다. */
  function issueSheet() {
    var st = S.state;
    var sel = S.normalizeSel(st.parent.sel);
    st.parent.sel = sel;
    var k = S.selKey(sel);
    var seed = (st.parent.draft && st.parent.draft.selKey === k) ? st.parent.draft.seed : S.randomSeed();
    var sheet = S.createSheet(sel, seed, printMode());
    st.parent.code = sheet.code;
    st.parent.draft = null;
    followKid(sheet);
    ui.pop = null;
    ui.printPage = 1;
    S.save();
    SY.syncNow();   // r14 — 발행도 바로 시트로 보낸다
    render();
    toast('새 문제지 ' + sheet.code + '가 발행됐어요.');
  }

  function openSheetInParent(sheet) {
    var st = S.state;
    st.parent.sel = S.normalizeSel(sheet.sel);
    st.parent.code = sheet.code;
    st.parent.draft = null;
    if (!st.parent.printBy) st.parent.printBy = {};
    if (!st.parent.printBy[st.parent.sel.unitKey] && sheet.print) st.parent.printBy[st.parent.sel.unitKey] = sheet.print;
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
    $all('[data-course]', root).forEach(function (b) {
      b.addEventListener('click', function () { applySelChange({ course: b.getAttribute('data-course') }); });
    });
    $all('[data-pick]', root).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var p = b.getAttribute('data-pick'), i = p.indexOf(':');
        var kind = p.slice(0, i), val = p.slice(i + 1);
        if (kind === 'grade') applySelChange({ grade: +val });
        else if (kind === 'semester') applySelChange({ semester: val });
        else if (kind === 'unit') applySelChange({ unit: val });
        else if (kind === 'area') applySelChange({ area: val });
        else if (kind === 'step') applySelChange({ step: val });
      });
    });
    $all('[data-chip]', root).forEach(function (b) {
      b.addEventListener('click', function () { applyOp(b.getAttribute('data-chip')); });
    });
    $all('[data-form]', root).forEach(function (b) {
      b.addEventListener('click', function () { applyForm(b.getAttribute('data-form')); });
    });
    $all('[data-print]', root).forEach(function (b) {
      b.addEventListener('click', function () { setPrintMode(b.getAttribute('data-print')); });
    });
    $all('[data-page]', root).forEach(function (b) {
      b.addEventListener('click', function () { ui.printPage = +b.getAttribute('data-page'); render(); });
    });
    $all('[data-action="prev-step"]', root).forEach(function (b) { b.addEventListener('click', function () { stepMove(-1); }); });
    $all('[data-action="next-step"]', root).forEach(function (b) { b.addEventListener('click', function () { stepMove(1); }); });
    $all('[data-sheet]', root).forEach(function (li) {
      li.addEventListener('click', function () {
        var s = S.findSheet(li.getAttribute('data-sheet'));
        if (s) openSheetInParent(s);
      });
    });
    bindDeleteBtns(root);
    var bp = $('[data-action="print"]', root);
    if (bp) bp.addEventListener('click', printCurrent);
    var bi = $('[data-action="issue-sheet"]', root);
    if (bi) bi.addEventListener('click', issueSheet);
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
    var br = $('[data-action="reset-answers"]', root);
    if (br) br.addEventListener('click', function () {
      var typed = String((inp && inp.value) || '').trim().toUpperCase();
      openResetModal(typed || String(S.state.parent.code || '').trim().toUpperCase());
    });
    bindStreak(root);
  }

  function bindDeleteBtns(root) {
    $all('[data-del]', root).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openDeleteModal(b.getAttribute('data-del'), b.getAttribute('data-del-from') || 'home');
      });
    });
  }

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
        SY.syncNow();   // r14 — 삭제도 바로 시트로 보낸다
        render();
        toast(s.code + ' 문제지를 지웠어요.');
        if (from === 'list') openCodeModal('parent');
      });
    });
  }

  /* 오늘의 답안 초기화 — 실수 방지로 한 번 더 확인한다 */
  function openResetModal(code) {
    code = String(code || '').trim().toUpperCase();
    var s = code ? S.findSheet(code) : null;
    if (!s) { toast(code ? '그 문제번호를 찾을 수 없어요.' : '초기화할 오늘의 문제지가 없어요. 먼저 문제지를 발행해 주세요.', 3000); return; }
    var stt = S.sheetStatus(s);
    var html = '<div class="mh"><b>오늘의 답안 초기화</b><button class="mx" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb rstm">' +
        '<div class="rst-no">' + esc(s.code) + '</div>' +
        '<div class="rst-sub">' + esc(dateLabel(s.date) + ' · ' + C.typeShort(s.sel) + ' · ' + stt.text) + '</div>' +
        '<div class="rst-q">오늘 문제지(문제번호)의 답안과 채점 기록을 초기화하고 1단계부터 다시 시작할까요?</div>' +
        '<div class="rst-warn">쓴 답·채점 결과·오늘 달력 기록이 지워져요. 되돌릴 수 없어요.</div>' +
        '<div class="row-btns"><button class="btn" type="button" data-rs="no">취소</button>' +
        '<button class="btn danger" type="button" data-rs="yes">초기화하기</button></div>' +
      '</div>';
    var root = modalShell(html, 'rst-conf');
    ui.modal = { type: 'reset' };
    $all('[data-rs]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-rs') !== 'yes') { closeModal(); return; }
        var ok = S.resetSheet(code);
        closeModal();
        if (!ok) { toast('그 문제번호를 찾을 수 없어요.'); render(); return; }
        SY.syncNow();   // r14 — 초기화는 기다리지 않고 바로 시트로 보낸다
        render();
        toast('답안을 초기화했어요. 어린이 모드에서 1단계 1번부터 다시 풀 수 있어요.', 3400);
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
  /** 답 칸에 넣을 글자 — 자릿수 칸에 오른쪽부터 채운다 */
  function digitCells(str, cols, cls) {
    str = String(str == null ? '' : str);
    var out = '';
    for (var i = 0; i < cols; i++) {
      var idx = str.length - (cols - i);
      out += '<b' + (cls ? ' class="' + cls + '"' : '') + '>' + (idx >= 0 ? esc(str.charAt(idx)) : '') + '</b>';
    }
    return out;
  }

  function answerLenOf(p) {
    if (p.k === 'dv') return 3;
    if (p.fr) { var f = G.fracOf(p), r = G.reduceFrac(f[0], f[1]); return String(r[0]).length + (r[1] > 1 ? 3 : 0); }
    return String(p.ans == null ? '' : p.ans).length;
  }

  /** 답 칸이 다 채워졌는지 — 나눗셈은 몫과 나머지 둘 다. 쓰다 만 "/"·"." 는 아직 안 쓴 것으로 본다 */
  function answerFilled(ss, p) {
    if (!p) return false;
    function ok(v) {
      v = String(v == null ? '' : v).trim();
      if (!v) return false;
      return !/[\/\.]$/.test(v);
    }
    if (p.k === 'dv') return ok(ss.answers[p.no]) && ok(ss.answers[p.no + 'r']);
    return ok(ss.answers[p.no]);
  }

  /** 이 단계 10문제 중 아직 안 쓴 번호들 (앞에서부터) */
  function emptyProblems(sheet, ss, stage) {
    var start = (stage - 1) * 10 + 1, miss = [];
    for (var n = start; n < start + 10; n++) {
      if (!answerFilled(ss, sheet.problems[n - 1])) miss.push(n);
    }
    return miss;
  }

  /** 검토 팝업용 — '18/11' 같은 분수를 위아래로 쌓아 보여 준다 */
  function fracTextHTML(text) {
    return String(text == null ? '' : text).split(/(\d+\s*\/\s*\d+)/).map(function (part) {
      var m = /^(\d+)\s*\/\s*(\d+)$/.exec(part);
      if (!m) return esc(part);
      return '<span class="fr"><b>' + m[1] + '</b><i>' + m[2] + '</i></span>';
    }).join('');
  }

  /** 검토 팝업·문제 카드에 쓰는 문제 식 한 줄 */
  function problemExprText(p) {
    if (!p) return '';
    var base;
    if (p.k === 'dv') base = p.dvd + ' ÷ ' + p.dvs;
    else if (p.k === 'v') base = p.a + ' ' + p.o + ' ' + p.b;
    else base = p.e;
    return base + (p.suf ? ' ' + p.suf : '');
  }

  /** 세로셈 — 문제 두 줄과 답 줄이 같은 칸 그리드 (자릿수 칼정렬) */
  function sumHTML(p, val, focus, ss) {
    var a = String(p.a), b = String(p.b);
    var ansLen = Math.max(String(p.ans).length, 2);
    // 지금 친 답이 칸 수보다 길어도 앞자리가 잘려 보이지 않게 — 친 만큼 칸을 넓힌다
    var cols = Math.max(a.length, b.length, ansLen, String(val == null ? '' : val).length);
    var graded = !!ss.graded;
    var wrong = graded && ss.wrong && ss.wrong.indexOf(p.no) >= 0;
    var cls = 'arow' + (val === '' ? ' empty' : '') + (graded ? (wrong ? ' bad' : ' ok') : '');
    return '<div class="sum" style="--cols:' + cols + '">' +
      '<div class="ln"><i></i>' + digitCells(a, cols) + '</div>' +
      '<div class="ln"><i>' + p.o + '</i>' + digitCells(b, cols) + '</div>' +
      '<div class="rule2"></div>' +
      '<div class="' + cls + '"><i></i>' + digitCells(val, cols) +
      (focus && !graded ? '<span class="caret"></span>' : '') + '</div>' +
      '</div>';
  }

  /** 가로셈 식 글자 — 예전에 저장된 '섞어서' 가로셈(e 없이 a·o·b만 있는 문제)도 그대로 보여 준다 */
  function horizExprText(p) {
    if (p.e != null && p.e !== '') return p.e;
    if (p.k === 'v') return p.a + ' ' + p.o + ' ' + p.b;
    return '';
  }

  /** 가로셈·글 문제 — 식 하나 크게 + 답 칸 */
  function horizHTML(p, val, focus, ss) {
    var graded = !!ss.graded;
    var wrong = graded && ss.wrong && ss.wrong.indexOf(p.no) >= 0;
    var len = Math.max(2, Math.min(8, answerLenOf(p)));
    var boxCls = 'abox' + (val === '' ? ' empty' : '') + (graded ? (wrong ? ' bad' : ' ok') : '');
    return '<div class="fhoriz">' +
      '<span class="hexpr big">' + exprTokens(horizExprText(p)) + '</span>' +
      '<span class="eqbig">=</span>' +
      '<div class="' + boxCls + '" style="--aw:' + len + '"><span class="atext">' + esc(val) + '</span>' +
      (focus && !graded ? '<span class="caret"></span>' : '') + '</div>' +
      (p.suf ? '<span class="sufbig">' + esc(p.suf) + '</span>' : '') +
      '</div>' +
      (p.note ? '<div class="fnote">' + esc(p.note) + '</div>' : '');
  }

  /** 나눗셈 — 몫은 나눗셈 기호 위, 나머지는 옆 칸 */
  function divBigHTML(p, ss, focusNo, field) {
    var no = p.no;
    var qv = ss.answers[no] || '', rv = ss.answers[no + 'r'] || '';
    var graded = !!ss.graded;
    var wrong = graded && ss.wrong && ss.wrong.indexOf(no) >= 0;
    var qFocus = focusNo === no && !graded && field === 'q';
    var rFocus = focusNo === no && !graded && field === 'r';
    var n = String(p.dvd).length, dn = String(p.dvs).length;
    var qLen = Math.max(2, String(p.q).length);
    var qInner = qv !== '' ? qv.split('').map(function (c) { return '<b>' + esc(c) + '</b>'; }).join('') : '<span class="ph"></span>';
    return '<div class="fdv">' +
      '<div class="dv" style="--n:' + qLen + ';--dn:' + dn + '">' +
        '<div class="q"><span class="qin' + (qv !== '' ? ' filled' : '') + (qFocus ? ' focus' : '') + (graded ? (wrong ? ' wrongfill' : ' okfill') : '') + '">' + qInner +
          (qFocus ? '<span class="caret"></span>' : '') + '</span></div>' +
        '<div class="row"><span class="dvs">' + esc(p.dvs) + '</span><div class="body">' + dvSymbol() +
          '<div class="num">' + digitsB(p.dvd) + '</div><div class="work"></div></div></div>' +
      '</div>' +
      '<div class="frem"><span class="rl">나머지</span>' +
        '<div class="abox sm' + (rv === '' ? ' empty' : '') + (rFocus ? ' focus' : '') + (graded ? (wrong ? ' bad' : ' ok') : '') + '" data-no="' + no + '" data-field="r">' +
        '<span class="atext">' + esc(rv) + '</span>' + (rFocus ? '<span class="caret"></span>' : '') + '</div></div>' +
      '</div>';
  }

  function problemHTML(p, ss, focusNo, field) {
    if (!p) return '';
    if (p.k === 'dv' && p.f !== 'h' && !p.dec) return divBigHTML(p, ss, focusNo, field);
    if (p.k === 'dv') {
      var qv = ss.answers[p.no] || '', rv = ss.answers[p.no + 'r'] || '';
      var graded = !!ss.graded;
      var wrong = graded && ss.wrong && ss.wrong.indexOf(p.no) >= 0;
      return '<div class="fhoriz">' +
        '<span class="hexpr big">' + esc(p.dvd) + ' ÷ ' + esc(p.dvs) + '</span><span class="eqbig">=</span>' +
        '<div class="abox' + (qv === '' ? ' empty' : '') + (focusNo === p.no && field === 'q' ? ' focus' : '') + (graded ? (wrong ? ' bad' : ' ok') : '') + '" data-field="q" style="--aw:3"><span class="atext">' + esc(qv) + '</span>' + (focusNo === p.no && !graded && field === 'q' ? '<span class="caret"></span>' : '') + '</div>' +
        '<span class="eqbig small">…</span>' +
        '<div class="abox sm' + (rv === '' ? ' empty' : '') + (focusNo === p.no && field === 'r' ? ' focus' : '') + (graded ? (wrong ? ' bad' : ' ok') : '') + '" data-field="r" style="--aw:3"><span class="atext">' + esc(rv) + '</span>' + (focusNo === p.no && !graded && field === 'r' ? '<span class="caret"></span>' : '') + '</div>' +
        '</div>';
    }
    if (p.k === 'v' && p.f !== 'h') return sumHTML(p, ss.answers[p.no] || '', focusNo === p.no, ss);
    return horizHTML(p, ss.answers[p.no] || '', focusNo === p.no, ss);
  }

  /** 1~10 번호 바 — kidHTML·부분 갱신이 같은 마크업을 쓴다 */
  function kidBarHTML(sheet, ss, stage, focusNo) {
    var graded = !!ss.graded;
    var start = (stage - 1) * 10 + 1, end = stage * 10;
    var bar = '';
    for (var n = start; n <= end; n++) {
      var pn = sheet.problems[n - 1];
      var val = ss.answers[n] || (pn && pn.k === 'dv' ? ss.answers[n + 'r'] || '' : '');
      var done = val !== '';
      var isNow = n === focusNo;
      var cls = 'nb';
      if (graded) {
        var bad = ss.wrong && ss.wrong.indexOf(n) >= 0;
        cls += bad ? ' wrong' : ' done';
      } else if (isNow) cls += ' now';
      else if (done) cls += ' done';
      bar += '<button class="' + cls + (isNow && !graded ? ' now' : '') + '" data-goto="' + n + '" aria-label="' + n + '번 문제">' +
        '<span class="n">' + (n - start + 1) + '</span>' +
        (graded ? '<i class="ck">' + (bad ? '✕' : '✓') + '</i>' : (done ? '<i class="ck">✓</i>' : '')) +
        '</button>';
    }
    return bar;
  }

  /** 채점 버튼 모양·진행률 — 10문제를 다 쓰기 전에는 (n/10) */
  function kidGradeInfo(sheet, ss, stage) {
    var miss = ss.graded ? [] : emptyProblems(sheet, ss, stage);
    var filled = 10 - miss.length;
    var allFilled = !miss.length;
    return {
      filled: filled, allFilled: allFilled,
      cls: 'grade ' + (allFilled ? 'ready' : 'pending'),
      html: allFilled ? '<span class="em">✅</span>10문제 채점하기'
                      : '<span class="em">✅</span>채점하기 <i class="prog">(' + filled + "/10)</i>"
    };
  }

  /** 어린이 모드 위치 — 열린 단계 안, 그 단계 1~10번 안으로 맞춘다.
      기기 동기화·초기화로 문제지 진행이 바뀌면 저장돼 있던 단계·번호가 어긋나(예: 2단계 번호를 1단계 화면에서)
      화면과 키 입력이 서로 다른 문제를 보게 된다. 화면·키 입력·채점이 모두 이 한 곳을 거친다. */
  function kidPos(sheet) {
    var st = S.state;
    var want = Number(st.kid.stage);
    var stage = S.kidStageFor(sheet, isFinite(want) ? want : 1);
    var start = (stage - 1) * 10 + 1, end = stage * 10;
    var focus = Number(st.kid.focus);
    if (!isFinite(focus) || focus < start || focus > end) focus = start;
    var p = sheet.problems[focus - 1];
    var field = (st.kid.field === 'r' && p && p.k === 'dv') ? 'r' : 'q';
    var changed = (st.kid.stage !== stage || st.kid.focus !== focus || st.kid.field !== field);
    st.kid.stage = stage; st.kid.focus = focus; st.kid.field = field;
    if (changed) S.save();
    return { stage: stage, start: start, end: end, focus: focus, field: field, changed: changed };
  }

  function kidHTML() {
    var st = S.state, kid = st.kid;
    var sheet = S.findSheet(kid.code);
    if (!sheet) {
      return '<div id="kid" class="view"><div class="fempty card">' +
        '<div class="ti">불러올 문제지가 없어요</div>' +
        '<div class="note">부모 모드에서 오늘의 문제지를 먼저 발행해 주세요.</div>' +
        '<button class="btn primary" data-action="go-parent">👩 부모 모드로 가기</button></div></div>';
    }
    var sel = sheet.sel, u = C.unit(sel.unitKey);
    var pos = kidPos(sheet);
    var stage = pos.stage;
    var ss = S.stageOf(sheet, stage);
    if (!ss.answers) ss.answers = {};
    var graded = !!ss.graded;
    var start = pos.start, end = pos.end;
    var focusNo = pos.focus;
    var field = pos.field;
    var p = sheet.problems[focusNo - 1];
    var fin = (sheet.progress && sheet.progress.finalStage) || 0;

    // 1~10 번호 바
    var bar = kidBarHTML(sheet, ss, stage, focusNo);

    // 지금 풀 문제 — 서랍장
    var needSlash = !!(p && p.fr), needDot = !!((p && p.dec) || (p && p.k === 'dv' && p.dec));
    var needSpace = !!needSlash;
    var needField = !!(p && p.k === 'dv');

    var note;
    if (graded) note = '';
    else if (p && p.k === 'dv') note = '<b>몫을 쓰고 나머지 칸으로 넘어가요</b> · 나머지가 없으면 0을 써요';
    else if (needDot && needSlash) note = '<b>소수는 점(.)</b>, 분수는 / 키 · 대분수는 공백 키';
    else if (needDot) note = '<b>소수점은 점(.) 키로</b> 넣어요';
    else if (needSlash) note = '<b>약분해서 기약분수로</b> · 가분수는 대분수로(공백 키)';
    else note = '<b>10문제를 다 맞히면</b> 오늘 연산 끝 · 2·3단계는 안 풀어도 돼요';

    // 답을 다 썼는지 — 10문제를 다 쓰기 전에는 채점하지 않는다
    var gi = kidGradeInfo(sheet, ss, stage);

    // 키패드
    var right;
    if (!graded) {
      var keys = '';
      for (var k = 1; k <= 9; k++) keys += '<button class="k" data-key="' + k + '">' + k + '</button>';
      keys += '<button class="k fn" data-key="prev"><span class="ar">←</span> 이전 문제</button>' +
        '<button class="k" data-key="0">0</button>' +
        '<button class="k fn" data-key="next">다음 문제 <span class="ar">→</span></button>';
      var extra = '';
      if (needDot) extra += '<button class="k fn aux" data-key=".">점 (.)</button>';
      if (needSlash) extra += '<button class="k fn aux" data-key="/">/ 분수</button>';
      if (needSpace) extra += '<button class="k fn aux" data-key="space">공백 (대분수)</button>';
      if (needField) extra += '<button class="k fn aux" data-key="field">' + (field === 'q' ? '나머지 →' : '몫 →') + '</button>';
      right = '<div class="kpad' + (extra ? ' has-aux' : '') + '">' + keys + '</div>' +
        (extra ? '<div class="kaux">' + extra + '</div>' : '') +
        '<button class="kdel" data-key="del"><span class="gl">×</span> 숫자 지우기</button>' +
        '<button class="' + gi.cls + '" data-action="grade" data-filled="' + gi.filled + '">' + gi.html + '</button>' +
        '<div class="knote">' + note + '</div>';
    } else {
      var btns = '';
      if (ss.wrong && ss.wrong.length && stage < 3) btns += '<button class="grade" data-action="next-stage">' + (stage + 1) + '단계(' + (end + 1) + '~' + (end + 10) + '번) 풀기 →</button>';
      if (fin) btns += '<button class="wide" data-action="go-cal">연산 달력 보기</button>';
      btns += '<button class="wide" data-action="open-code">다른 문제지 불러오기</button>';
      right = '<div class="kres">' +
        '<div class="score"><b>' + ss.correct + '</b><span>/ 10</span></div>' +
        '<div class="rtx">' + (ss.correct === 10 ? '10문제를 모두 맞혔어요!' : '틀린 문제: ' + (ss.wrong || []).join(', ') + '번') + '</div>' +
        btns + '</div>';
    }

    // 잘못 쓴 문제 안내 + 정답
    var foot = '';
    if (graded) {
      var wrongNow = ss.wrong && ss.wrong.indexOf(focusNo) >= 0;
      foot = wrongNow ? '<span class="ft-bad">정답은 <b>' + esc(G.answerOf(p).q != null ? G.answerOf(p).q : G.answerOf(p)) + '</b>이에요</span>'
        : '<span class="ft-ok">✓ 맞았어요</span>';
    } else {
      foot = '답을 쓰고, 고칠 문제는 <b>윗줄 번호</b>를 눌러요';
    }

    var ansVal = p ? (p.k === 'dv' ? '' : (ss.answers[focusNo] || '')) : '';
    var answerer;
    if (p && p.k === 'dv' && p.f !== 'h' && !p.dec) answerer = problemHTML(p, ss, focusNo, field);

    return '<div id="kid" class="view">' +
      '<div class="fmain">' +
        '<div class="nbar">' + bar + '</div>' +
        '<div class="stage">' +
          '<div class="pcard">' +
            '<div class="pc-top">' +
              '<span class="tag">' + stage + '단계 · ' + start + '~' + end + '번</span>' +
              '<span class="bigno"><b>' + focusNo + '</b><em>번</em></span>' +
              '<span class="psub">' + esc(C.selLabel(sel) + ' · ' + unitName(sel.unitKey) + ' · ' + C.typeShort(sel)) + '</span>' +
              '<div class="pright"><button class="code-chip" data-action="open-code">' + esc(sheet.code) + '</button>' +
              '<span class="count">' + (focusNo - start + 1) + ' / 10</span></div>' +
            '</div>' +
            '<div class="pc-body">' + (p ? problemHTML(p, ss, focusNo, field) : '') + '</div>' +
            '<div class="pc-foot">' + foot + '</div>' +
          '</div>' +
          '<div class="kcard">' +
            '<div class="khd"><span class="kl">답 입력</span><span class="kr"><b>' + (focusNo - start + 1) + '번째 문제</b> · 10문제 중</span></div>' +
            right +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function kidSheet() { return S.findSheet(S.state.kid.code); }

  function moveFocus(dir) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var n = pos.focus + dir;
    if (n > pos.end) n = pos.end;
    if (n < pos.start) n = pos.start;
    st.kid.focus = n; st.kid.field = 'q';
    S.save();
    renderKidOnly();
  }
  function focusProblem(no) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    if (no < pos.start || no > pos.end) return;
    st.kid.focus = no; st.kid.field = 'q';
    S.save();
    renderKidOnly();
  }

  function handleKey(k) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var stage = pos.stage, ss = S.stageOf(sheet, stage);
    if (ss.graded) return;
    var no = pos.focus, p = sheet.problems[no - 1]; if (!p) return;
    var field = pos.field;
    if (k === 'next') { moveFocus(1); return; }
    if (k === 'prev') { moveFocus(-1); return; }
    if (k === 'field') {
      if (p.k === 'dv') { st.kid.field = field === 'q' ? 'r' : 'q'; S.save(); patchKidView(); }
      return;
    }
    var key = (p.k === 'dv' && field === 'r') ? (no + 'r') : String(no);
    var cur = ss.answers[key] || '';
    if (k === 'del') { cur = cur.slice(0, -1); ss.answers[key] = cur; }
    else if (k === 'space') {
      if (!(p.k === 'h' && p.fr)) return;
      if (cur === '' || cur.indexOf(' ') >= 0 || !/^\d{1,2}$/.test(cur)) return;
      cur += ' '; ss.answers[key] = cur;
    }
    else if (k === '/') {
      if (!(p.k === 'h' && p.fr)) return;
      if (cur === '' || cur.indexOf('/') >= 0 || cur.length >= 8) return;
      cur += '/'; ss.answers[key] = cur;
    } else if (k === '.') {
      var dotOk = (p.k === 'h' && p.dec) || (p.k === 'dv' && p.dec);
      if (!dotOk) return;
      if (cur === '' || cur.indexOf('.') >= 0 || cur.length >= 6) return;
      cur += '.'; ss.answers[key] = cur;
    } else if (/^[0-9]$/.test(k)) {
      var maxLen;
      if (p.k === 'dv') maxLen = field === 'r' ? 3 : 4;
      else if (p.k === 'h' && p.fr) maxLen = cur.indexOf(' ') >= 0 ? 8 : 4;
      else maxLen = 7;
      if (cur.length >= maxLen) return;
      if (cur === '0' && k !== '.') cur = '';
      if ((p.k === 'h' && p.dec) || (p.k === 'dv' && p.dec)) {
        var dot = cur.indexOf('.');
        if (dot >= 0 && cur.length - dot - 1 >= 2) return;
      }
      cur += k; ss.answers[key] = cur;
    } else return;
    S.save();
    patchKidView();
  }

  function startStage(n) {
    var st = S.state, sheet = kidSheet();
    if (sheet) n = S.kidStageFor(sheet, n);
    st.kid.stage = n; st.kid.focus = (n - 1) * 10 + 1; st.kid.field = 'q';
    S.save();
    closeModal();
    render();
    window.scrollTo(0, 0);
  }

  function gradeCurrent() {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var stage = pos.stage, ss = S.stageOf(sheet, stage);
    if (ss.graded) return;
    // 안전장치 — 답을 다 쓰지 않았으면 절대 채점하지 않고 그 문제로 데려간다
    var miss = emptyProblems(sheet, ss, stage);
    if (miss.length) { gotoEmptyProblem(miss[0]); return; }
    var probs = sheet.problems.slice((stage - 1) * 10, stage * 10);
    var wrong = [], correct = 0;
    probs.forEach(function (p) {
      var ok = p.k === 'dv'
        ? G.check(p, { q: ss.answers[p.no] || '', r: ss.answers[p.no + 'r'] || '' })
        : G.check(p, ss.answers[p.no] || '');
      if (ok) correct++; else wrong.push(p.no);
    });
    ss.graded = true; ss.correct = correct; ss.wrong = wrong;
    ss.gradedAt = Date.now();   // r15 — 실제 풀이 날짜 보조 기록 (달력에 연결이 없을 때 대비)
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
    // 오답 결과 팝업이 열린 동안 배경에 정답이 드러나지 않게 — 첫 맞은 문제(없으면 단계 첫 문제)로 둔다
    var focusNext = (stage - 1) * 10 + 1;
    for (var fi = (stage - 1) * 10 + 1; fi <= stage * 10; fi++) {
      if (wrong.indexOf(fi) < 0) { focusNext = fi; break; }
    }
    st.kid.focus = focusNext;
    st.kid.field = 'q';
    S.save();
    renderKidOnly();
    showResultModal({ stage: stage, correct: correct, wrong: wrong, fin: fin || (sheet.progress.finalStage || 0) });
  }

  function renderKidOnly() {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  /** 키를 누른 직후 — 키패드 버튼 DOM은 그대로 두고 답안 칸·번호 바·진행률만 갈아 끼운다.
      매 입력마다 #kid 전체 innerHTML을 갈아엎으면 누르던 버튼이 사라져 빠른 연타가 씹힌다. */
  function patchKidView() {
    var kid = document.getElementById('kid');
    var st = S.state, sheet = kidSheet();
    if (!kid || !sheet) { renderKidOnly(); return; }
    var pos = kidPos(sheet);
    var stage = pos.stage;
    var ss = S.stageOf(sheet, stage);
    if (!ss.answers) ss.answers = {};
    if (ss.graded || !$('.kpad', kid)) { renderKidOnly(); return; }
    var focusNo = pos.focus;
    var field = pos.field;
    var p = sheet.problems[focusNo - 1];
    var nbar = $('.nbar', kid);
    if (nbar) nbar.innerHTML = kidBarHTML(sheet, ss, stage, focusNo);
    var body = $('.pc-body', kid);
    if (body) body.innerHTML = p ? problemHTML(p, ss, focusNo, field) : '';
    var g = $('[data-action="grade"]', kid);
    if (g && !ss.graded) {
      var gi = kidGradeInfo(sheet, ss, stage);
      g.className = gi.cls;
      g.setAttribute('data-filled', gi.filled);
      g.innerHTML = gi.html;
    }
    var fbtn = $('.kaux [data-key="field"]', kid);
    if (fbtn) fbtn.innerHTML = (field === 'q' ? '나머지 →' : '몫 →');
  }

  /** 빈 문제로 이동 — 몫을 썼으면 나머지 칸부터 */
  function gotoEmptyProblem(no) {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var ss = S.stageOf(sheet, pos.stage), p = sheet.problems[no - 1];
    st.kid.focus = no;
    st.kid.field = (p && p.k === 'dv' && String(ss.answers[no] || '').trim() !== '') ? 'r' : 'q';
    S.save();
    renderKidOnly();
    toast('아직 안 쓴 문제가 있어요! (' + no + '번)', 2600);
  }

  /** ✅ 채점하기 — 하나라도 비어 있으면 안내 + 이동, 다 썼으면 검토 팝업 */
  function onGradeClick() {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var stage = pos.stage, ss = S.stageOf(sheet, stage);
    if (ss.graded) return;
    var miss = emptyProblems(sheet, ss, stage);
    if (miss.length) { gotoEmptyProblem(miss[0]); return; }
    openReviewModal();
  }

  /** 2단계 확인 — 1~10번 문제와 내가 쓴 답을 보여 주고 한 번 더 누르게 한다 */
  function openReviewModal() {
    var st = S.state, sheet = kidSheet(); if (!sheet) return;
    var pos = kidPos(sheet);
    var stage = pos.stage, ss = S.stageOf(sheet, stage);
    var start = (stage - 1) * 10 + 1, end = stage * 10;
    var cards = '';
    for (var n = start; n <= end; n++) {
      var p = sheet.problems[n - 1]; if (!p) continue;
      var ans;
      if (p.k === 'dv') {
        var qv = String(ss.answers[n] || '').trim(), rv = String(ss.answers[n + 'r'] || '').trim();
        ans = esc(qv) + '<i>나머지 ' + esc(rv) + '</i>';
      } else {
        ans = fracTextHTML(String(ss.answers[n] || '').trim());
      }
      cards += '<button class="rv" type="button" data-rv-no="' + n + '">' +
        '<span class="rno">' + (n - start + 1) + '</span>' +
        '<span class="rb"><span class="rq">' + fracTextHTML(problemExprText(p)) + '</span>' +
        '<span class="ra">' + ans + '</span></span>' +
        '</button>';
    }
    var html = '<div class="mh"><b>답을 확인해요</b><button class="mx" data-mx aria-label="닫기">✕</button></div>' +
      '<div class="mb rvm">' +
        '<div class="rv-sub">' + stage + '단계 ' + start + '~' + end + '번 · 고칠 문제는 번호를 눌러요</div>' +
        '<div class="rv-grid">' + cards + '</div>' +
        '<div class="row-btns"><button class="btn" type="button" data-rv="back">돌아가서 고치기</button>' +
        '<button class="btn primary" type="button" data-rv="go">✅ 채점하기</button></div>' +
      '</div>';
    var root = modalShell(html, 'review');
    ui.modal = { type: 'review' };
    $all('[data-rv-no]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var no = +b.getAttribute('data-rv-no');
        closeModal();
        var st2 = S.state, s2 = kidSheet();
        if (!s2) return;
        st2.kid.focus = no; st2.kid.field = 'q';
        S.save(); renderKidOnly();
      });
    });
    $all('[data-rv]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-rv');
        closeModal();
        if (act === 'go') { gradeCurrent(); return; }
        renderKidOnly();
      });
    });
  }

  /** 어린이 모드 클릭은 #view-root 한 곳에서 위임으로 받는다.
      화면을 다시 그려도 버튼마다 리스너를 새로 붙일 필요가 없고, 연타 중에 버튼이 갈리지 않는다. */
  function onKidClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (!t.closest('#kid')) return;
    var b;
    if ((b = t.closest('[data-key]'))) { handleKey(b.getAttribute('data-key')); return; }
    if ((b = t.closest('[data-goto]'))) { focusProblem(+b.getAttribute('data-goto')); return; }
    if ((b = t.closest('[data-field]'))) {
      var st = S.state;
      st.kid.field = b.getAttribute('data-field') === 'r' ? 'r' : 'q';
      S.save(); patchKidView(); return;
    }
    if ((b = t.closest('[data-action]'))) {
      var act = b.getAttribute('data-action');
      if (act === 'grade') { onGradeClick(); return; }
      if (act === 'go-parent') { setView('parent'); return; }
      if (act === 'go-cal') { openCalendar('kid'); return; }
      if (act === 'next-stage') { startStage(S.state.kid.stage + 1); return; }
      if (act === 'open-code') { openCodeModal('kid'); return; }
    }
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
    document.body.classList.remove('rp-open');
    ui.modal = null;
  }

  var KOR_CNT = ['', '하나', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

  /** 오답 결과 팝업 — 틀린 번호만 짚어 주고 다음 단계 바로 풀기 버튼 하나만 (3단계는 확인·연산 달력 보기) */
  function showWrongResultPopup(info) {
    var stage = info.stage, correct = info.correct, wrong = info.wrong || [];
    var start = (stage - 1) * 10 + 1;
    var localWrong = wrong.map(function (n) { return n - start + 1; }).sort(function (a, b) { return a - b; });
    var nWrong = localWrong.length;
    var numTxt = localWrong.map(function (n) { return n + '번'; }).join(', ');
    var cap = nWrong === 1
      ? '틀린 문제는 <b>' + numTxt + '</b> 하나예요'
      : '틀린 문제는 <b>' + numTxt + '</b> ' + (KOR_CNT[nWrong] || nWrong) + ' 문제예요';
    var note = '정답은 알려주지 않아요 · 종이 시험지 ' + numTxt + '을 다시 풀어 봐요';
    var ickOk = '<svg class="ck" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.3 4.7 9 10 3.1" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var ickNo = '<svg class="ck" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 3.2 8.8 8.8M8.8 3.2 3.2 8.8" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/></svg>';
    var chips = '';
    for (var i = 1; i <= 10; i++) {
      var bad = localWrong.indexOf(i) >= 0;
      chips += '<div class="rp-num' + (bad ? ' bad' : '') + '"><span class="n">' + i + '</span>' + (bad ? ickNo : ickOk) + '</div>';
    }
    var btns;
    if (stage < 3) {
      btns = '<button class="rp-go" type="button" data-r="next">' + (stage + 1) + '단계 (' + (stage * 10 + 1) + '~' + (stage + 1) * 10 + '번) 바로 풀기 <span class="ar">→</span></button>';
    } else {
      btns = '<div class="rp-btns"><button class="rp-go" type="button" data-r="close">확인</button><button class="rp-alt" type="button" data-r="cal">연산 달력 보기</button></div>';
    }
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="rp-back"><div class="rp" role="dialog" aria-modal="true" aria-label="' + stage + '단계 결과">' +
      '<button class="rp-x" type="button" data-r="close" aria-label="닫기">✕</button>' +
      '<div class="rp-top">' +
        '<span class="rp-tag">' + stage + '단계 결과</span>' +
        '<div class="rp-score"><b>' + correct + '</b><span class="sl">/ 10</span><span class="txt">맞았어요!</span></div>' +
        '<div class="rp-cheer">아쉽다! ' + nWrong + '문제만 더 힘내 볼까요?</div>' +
      '</div>' +
      '<div class="rp-panel">' +
        '<div class="rp-cap">' + cap + '</div>' +
        '<div class="rp-nums">' + chips + '</div>' +
        '<div class="rp-note">' + note + '</div>' +
      '</div>' +
      btns +
    '</div></div>';
    document.body.classList.add('rp-open');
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

  function showResultModal(info) {
    var stage = info.stage, correct = info.correct, fin = info.fin || 0;
    if (correct < 10) { showWrongResultPopup(info); return; }
    var big, badge, sub, btns = '';
    big = '10<span>/ 10</span>';
    badge = fin === 3 ? '🎉 오늘 연산 끝!' : '✓ 오늘 연산 끝!';
    if (stage === 1) sub = '1단계 10문제를 모두 맞혔어요<br>2·3단계 20문제는 안 풀어도 돼요';
    else if (stage === 2) sub = '2단계 10문제까지 모두 맞혔어요<br>오늘은 여기서 끝내도 돼요';
    else sub = '3단계 10문제까지 모두 맞혔어요<br>오늘의 세 단계를 다 마쳤어요';
    btns = '<button class="btn primary" data-r="close">확인</button><button class="btn" data-r="cal">연산 달력 보기</button>';
    var root = modalShell(
      '<div class="mb">' +
        '<div class="big">' + big + '</div>' +
        '<span class="badge-ok">' + badge + '</span>' +
        '<div class="sub">' + sub + '</div>' +
        '<div class="row-btns">' + btns + '</div>' +
      '</div>', 'result');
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
  function lockCfg() {
    var s = S.state.settings;
    if (!s.lock || typeof s.lock !== 'object') s.lock = {};
    var c = s.lock;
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
    if (val === '1004') return true;          // 비상비번 — 화면에 안내하지 않는다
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

  /* ---------- 부모 모드 잠금 화면 (승인 시안: 2단 스튜디오) ----------
     기존 잠금 로직(lockCheck 검증 · 1004 비상비번 · 시트 비번 동기화)은 그대로 두고 화면만 바꾼다.
     비상비번(1004)은 화면·힌트·예시 어디에도 드러내지 않고, 키패드는 눌러도 색이 바뀌지 않는다(스텔스).
     비밀번호 4자리 → lockCheck(v), 패턴 → 점 문자열('0-1-2-5')을 lockCheck(v) 로 검증한다. */
  var LOCK_SCENE_T = `<div class="lks-scene" role="dialog" aria-modal="true" aria-label="@@TITLE@@">
  <button type="button" class="lks-close" id="lks-close" aria-label="닫기" title="닫기">✕</button>

  <!-- 왼쪽: 웰컴 패널 -->
  <section class="lks-welcome" aria-label="연산 챌린지">
    <div class="lks-brand">
      <div class="lks-logo" aria-hidden="true">
        <svg viewBox="0 0 40 40">
          <rect x="4.5" y="4.5" width="14.5" height="14.5" rx="4.5" fill="#7fd6cd"/>
          <rect x="21" y="4.5" width="14.5" height="14.5" rx="4.5" fill="#ffd980"/>
          <rect x="4.5" y="21" width="14.5" height="14.5" rx="4.5" fill="#ffb9a6"/>
          <rect x="21" y="21" width="14.5" height="14.5" rx="4.5" fill="#9fd0f2"/>
          <g fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round">
            <path d="M11.8 8.6 v6 M8.8 11.6 h6"/>
            <path d="M8.8 8.6 l6 6 M14.8 8.6 l-6 6"/>
            <path d="M25 27.8 h6.5 M28.2 31 h6.5"/>
          </g>
          <path d="M8 31.6 h7.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
        </svg>
      </div>
      <h1>연산 챌린지 <i class="d1"></i><i class="d2"></i><i class="d3"></i></h1>
    </div>

    <!-- 아기자기한 스터디 데스크 일러스트 -->
    <svg class="lks-art" viewBox="0 0 640 440" aria-hidden="true">
      <defs>
        <linearGradient id="mtMat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#c4ebe4"/><stop offset=".55" stop-color="#a3ddd6"/><stop offset="1" stop-color="#8ad0ca"/>
        </linearGradient>
        <linearGradient id="mtPencil" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#ffe9a0"/><stop offset=".55" stop-color="#ffd670"/><stop offset="1" stop-color="#f2b844"/>
        </linearGradient>
        <linearGradient id="mtWoodA" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f2d8b0"/><stop offset="1" stop-color="#d3aa75"/>
        </linearGradient>
        <linearGradient id="mtWoodB" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#e9c797"/><stop offset="1" stop-color="#c99a63"/>
        </linearGradient>
        <linearGradient id="mtSilver" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#f3f7fa"/><stop offset=".5" stop-color="#cdd6de"/><stop offset="1" stop-color="#9fb0bd"/>
        </linearGradient>
        <g id="mtSpark"><path d="M0 -11 Q1.4 -1.4 11 0 Q1.4 1.4 0 11 Q-1.4 1.4 -11 0 Q-1.4 -1.4 0 -11 Z"/></g>
        <g id="mtStar5"><path d="M0 -14 l4.1 8.4 9.3 1.3 -6.7 6.6 1.6 9.2 -8.3 -4.4 -8.3 4.4 1.6 -9.2 -6.7 -6.6 9.3 -1.3z"/></g>
        <g id="mtBlock">
          <rect x="-27" y="-31" width="54" height="62" rx="15" fill="#000" opacity=".12"/>
          <rect x="-27" y="-33" width="54" height="60" rx="15" fill="currentColor"/>
          <rect x="-21" y="-28" width="42" height="9" rx="4.5" fill="#fff" opacity=".38"/>
        </g>
      </defs>

      <!-- 부드러운 배경 블롭 -->
      <path d="M52 262 C34 130 168 26 328 30 C486 34 612 122 592 266 C576 374 476 426 326 426 C176 426 68 366 52 262 Z" fill="#dff3ee"/>
      <path d="M96 252 C84 154 190 68 322 70 C452 72 560 144 548 258 C536 346 452 388 326 390 C198 392 108 342 96 252 Z" fill="#effaf7" opacity=".9"/>
      <g fill="#fff" opacity=".85">
        <circle cx="140" cy="212" r="5"/><circle cx="106" cy="262" r="3.5"/><circle cx="582" cy="212" r="4"/>
        <circle cx="548" cy="276" r="3.5"/><circle cx="470" cy="52" r="3.5"/>
      </g>

      <!-- 스카이민트 스터디 매트 -->
      <ellipse cx="320" cy="420" rx="268" ry="13" fill="#1f6b68" opacity=".16"/>
      <rect x="44" y="280" width="552" height="118" rx="32" fill="url(#mtMat)"/>
      <rect x="58" y="288" width="524" height="9" rx="4.5" fill="#fff" opacity=".4"/>
      <rect x="62" y="296" width="516" height="88" rx="24" fill="none" stroke="#ffffff" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round" opacity=".85"/>
      <rect x="52" y="386" width="536" height="26" rx="13" fill="#7cc6c0"/>
      <rect x="52" y="386" width="536" height="26" rx="13" fill="none" stroke="#63b0aa" stroke-width="2" opacity=".5"/>

      <!-- 연필 (뒤쪽 왼쪽) -->
      <g transform="translate(128 250) rotate(30)">
        <rect x="-17" y="-152" width="34" height="32" rx="10" fill="#f59a8e" stroke="#dd7d70" stroke-width="2.4"/>
        <rect x="-10" y="-148" width="7" height="22" rx="3.5" fill="#fff" opacity=".45"/>
        <rect x="-17" y="-124" width="34" height="20" fill="url(#mtSilver)" stroke="#8fa1ae" stroke-width="2.2"/>
        <path d="M-17 -118 H17 M-17 -110 H17" stroke="#8fa1ae" stroke-width="1.6" opacity=".7"/>
        <rect x="-17" y="-106" width="34" height="144" fill="url(#mtPencil)" stroke="#d9a53a" stroke-width="2.2"/>
        <rect x="-8" y="-104" width="9" height="140" fill="#fff" opacity=".35"/>
        <rect x="8" y="-104" width="9" height="140" fill="#d99a2c" opacity=".5"/>
        <polygon points="-17,36 17,36 0,76" fill="#f6d9ad" stroke="#d3a970" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="-6.4,61 6.4,61 0,76" fill="#5d5852"/>
      </g>

      <!-- 주판 (뒤쪽 오른쪽) -->
      <g transform="translate(450 222) rotate(-3)">
        <ellipse cx="4" cy="92" rx="90" ry="10" fill="#1f6b68" opacity=".16"/>
        <rect x="-88" y="-85" width="176" height="170" rx="22" fill="url(#mtWoodB)"/>
        <rect x="-88" y="-91" width="176" height="170" rx="22" fill="url(#mtWoodA)" stroke="#c1915c" stroke-width="2.6"/>
        <rect x="-70" y="-73" width="140" height="134" rx="12" fill="#eef8f5" stroke="#d1b78d" stroke-width="2.2"/>
        <!-- 막대 -->
        <g stroke="#c09561" stroke-width="4.5" stroke-linecap="round">
          <path d="M-70 -50 H70"/><path d="M-70 -16 H70"/><path d="M-70 18 H70"/><path d="M-70 52 H70"/>
        </g>
        <!-- 구슬 4줄 -->
        <g>
          <g fill="#f7a690" stroke="#de836c" stroke-width="2">
            <rect x="-64" y="-64" width="23" height="28" rx="11"/><rect x="-39" y="-64" width="23" height="28" rx="11"/>
            <rect x="14" y="-64" width="23" height="28" rx="11"/><rect x="39" y="-64" width="23" height="28" rx="11"/>
          </g>
          <g fill="#7fd6cd" stroke="#58b9b0" stroke-width="2">
            <rect x="-64" y="-30" width="23" height="28" rx="11"/><rect x="-39" y="-30" width="23" height="28" rx="11"/><rect x="-14" y="-30" width="23" height="28" rx="11"/>
            <rect x="39" y="-30" width="23" height="28" rx="11"/>
          </g>
          <g fill="#ffd36e" stroke="#e2b247" stroke-width="2">
            <rect x="-14" y="4" width="23" height="28" rx="11"/><rect x="11" y="4" width="23" height="28" rx="11"/>
            <rect x="36" y="4" width="23" height="28" rx="11"/>
          </g>
          <g fill="#8fc8ee" stroke="#69aadb" stroke-width="2">
            <rect x="-64" y="38" width="23" height="28" rx="11"/><rect x="-39" y="38" width="23" height="28" rx="11"/>
            <rect x="-14" y="38" width="23" height="28" rx="11"/><rect x="11" y="38" width="23" height="28" rx="11"/><rect x="36" y="38" width="23" height="28" rx="11"/>
          </g>
          <!-- 구슬 하이라이트 -->
          <g fill="#fff" opacity=".5">
            <rect x="-60" y="-61" width="15" height="5" rx="2.5"/><rect x="18" y="-61" width="15" height="5" rx="2.5"/>
            <rect x="-60" y="-27" width="15" height="5" rx="2.5"/><rect x="43" y="-27" width="15" height="5" rx="2.5"/>
            <rect x="-10" y="7" width="15" height="5" rx="2.5"/><rect x="40" y="7" width="15" height="5" rx="2.5"/>
            <rect x="-60" y="41" width="15" height="5" rx="2.5"/><rect x="-10" y="41" width="15" height="5" rx="2.5"/><rect x="40" y="41" width="15" height="5" rx="2.5"/>
          </g>
        </g>
      </g>

      <!-- 숫자 블록 피라미드 (가운데 앞) -->
      <g transform="translate(330 330)">
        <ellipse cx="0" cy="32" rx="74" ry="10" fill="#1f6b68" opacity=".18"/>
        <g transform="translate(-31 0) rotate(-3)" color="#7fd6cd">
          <use href="#mtBlock"/>
          <text x="0" y="11" text-anchor="middle" font-family="BusanDandi, sans-serif" font-weight="800" font-size="31" fill="#ffffff">1</text>
        </g>
        <g transform="translate(31 0) rotate(3)" color="#8fc8ee">
          <use href="#mtBlock"/>
          <text x="0" y="11" text-anchor="middle" font-family="BusanDandi, sans-serif" font-weight="800" font-size="31" fill="#ffffff">2</text>
        </g>
        <g transform="translate(0 -60) rotate(-2)" color="#ffd36e">
          <use href="#mtBlock"/>
          <text x="0" y="10" text-anchor="middle" font-family="BusanDandi, sans-serif" font-weight="800" font-size="31" fill="#ffffff">3</text>
        </g>
      </g>

      <!-- 지우개 (앞쪽 왼쪽) -->
      <g transform="translate(196 348) rotate(-11)">
        <ellipse cx="4" cy="26" rx="44" ry="8" fill="#1f6b68" opacity=".18"/>
        <rect x="-40" y="-23" width="80" height="46" rx="14" fill="#8fc8ee" stroke="#69aadb" stroke-width="2.6"/>
        <rect x="-40" y="-23" width="50" height="46" rx="14" fill="#fbfdff" stroke="#b9d9f2" stroke-width="2.6"/>
        <rect x="0" y="-11" width="4" height="22" rx="2" fill="#b9d9f2"/>
        <path d="M-32 -14 Q-30 -19 -22 -18" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>
        <use href="#mtStar5" transform="translate(-16 0) scale(.62)" fill="#ffd980"/>
        <path d="M10 -12 Q14 -16 22 -14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>
        <circle cx="44" cy="22" r="3.4" fill="#8fc8ee"/><circle cx="52" cy="16" r="2.4" fill="#8fc8ee"/><circle cx="38" cy="27" r="2" fill="#69aadb"/>
      </g>

      <!-- 별 도장 (앞쪽 오른쪽) -->
      <g transform="translate(550 348) rotate(8) scale(1.08)">
        <ellipse cx="4" cy="14" rx="46" ry="8" fill="#1f6b68" opacity=".18"/>
        <rect x="-11" y="-66" width="22" height="38" rx="11" fill="url(#mtWoodA)" stroke="#c1915c" stroke-width="2.4"/>
        <circle cx="0" cy="-74" r="15" fill="#f6ddb8" stroke="#c1915c" stroke-width="2.4"/>
        <circle cx="-5" cy="-79" r="4" fill="#fff" opacity=".7"/>
        <rect x="-29" y="-36" width="58" height="28" rx="9" fill="#f7a48e" stroke="#dd7d70" stroke-width="2.4"/>
        <rect x="-35" y="-12" width="70" height="20" rx="7" fill="#e38973" stroke="#c96e5a" stroke-width="2.4"/>
        <rect x="-30" y="6" width="60" height="6" rx="3" fill="#b96250"/>
        <use href="#mtStar5" transform="translate(0 -22) scale(.6)" fill="#fff6e8"/>
        <path d="M-22 -30 Q-20 -33 -15 -33" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".7"/>
      </g>
      <!-- 도장 찍힌 별 -->
      <g transform="translate(492 372) rotate(-10)" opacity=".9">
        <circle cx="0" cy="0" r="19" fill="none" stroke="#f7a48e" stroke-width="3" stroke-dasharray="4 5" stroke-linecap="round"/>
        <use href="#mtStar5" transform="scale(.78)" fill="#f7a48e"/>
      </g>

      <!-- 떠 있는 연산 스티커 -->
      <g transform="translate(318 88) rotate(-8)">
        <rect x="-19" y="-19" width="38" height="38" rx="12" fill="#9fd0f2" stroke="#7db8e4" stroke-width="2.4"/>
        <path d="M0 -9 V9 M-9 0 H9" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/>
      </g>
      <g transform="translate(424 108) rotate(9)">
        <rect x="-16" y="-16" width="32" height="32" rx="10" fill="#ffd980" stroke="#eabb55" stroke-width="2.4"/>
        <path d="M-7 0 H7" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/>
      </g>
      <g transform="translate(244 62) rotate(6)">
        <rect x="-13" y="-13" width="26" height="26" rx="8.5" fill="#f7b8a6" stroke="#e2957f" stroke-width="2.2"/>
        <text x="0" y="6" text-anchor="middle" font-family="BusanDandi, sans-serif" font-weight="800" font-size="18" fill="#fff">×</text>
      </g>

      <!-- 반짝이 -->
      <use href="#mtSpark" transform="translate(298 128) scale(.62)" fill="#ffd166"/>
      <use href="#mtSpark" transform="translate(490 96) scale(.55)" fill="#ffffff"/>
      <use href="#mtSpark" transform="translate(592 232) scale(.6)" fill="#7fd6cd"/>
      <use href="#mtSpark" transform="translate(76 122) scale(.66)" fill="#8fc8ee"/>
      <use href="#mtSpark" transform="translate(614 268) scale(.5)" fill="#ffd166"/>
      <use href="#mtSpark" transform="translate(376 138) scale(.46)" fill="#ffffff"/>
      <use href="#mtSpark" transform="translate(256 346) scale(.5)" fill="#ffd166"/>
      <use href="#mtSpark" transform="translate(86 300) scale(.5)" fill="#ffffff"/>
    </svg>

    <!-- 차분한 안내 문구 -->
    <div class="lks-copy">
      <span class="lks-eyebrow">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 7.2V5.4a3.4 3.4 0 0 1 6.8 0v1.8" fill="none" stroke="#2e8d88" stroke-width="1.9" stroke-linecap="round"/><rect x="2.6" y="7" width="10.8" height="7.2" rx="2.6" fill="#2e8d88"/><circle cx="8" cy="10.4" r="1.3" fill="#e2f4f0"/><rect x="7.3" y="10.8" width="1.4" height="2.2" rx=".7" fill="#e2f4f0"/></svg>
        부모 · 선생님 잠금
      </span>
      <h2>부모·선생님이 열어 주세요</h2>
      <p>부모 모드와 설정은 어른만 열 수 있어요.<br>부모님이 오른쪽에서 비밀번호나 패턴을 넣으면 부모 모드로 들어가요.</p>
    </div>
  </section>

  <!-- 오른쪽: 파스텔 프레임 키패드 -->
  <section class="lks-studio" aria-label="부모 모드 잠금 입력">
    <div class="lks-frame">
      <div class="lks-panel">
        <div class="lks-emblem" aria-hidden="true">
          <svg viewBox="0 0 26 26"><path d="M7.4 11.4V8.8a5.6 5.6 0 0 1 11.2 0v2.6" fill="none" stroke="#2f9a94" stroke-width="3" stroke-linecap="round"/><rect x="4.2" y="11" width="17.6" height="12.2" rx="4.4" fill="#2f9a94"/><circle cx="13" cy="16.6" r="2.1" fill="#e6f7f3"/><rect x="11.9" y="17.2" width="2.2" height="3.6" rx="1.1" fill="#e6f7f3"/></svg>
        </div>
        <h2 id="lks-title">@@TITLE@@</h2>
        <p class="lks-panel-sub">비밀번호나 패턴으로 열 수 있어요</p>

        <!-- 비밀번호 | 패턴 세그먼트 -->
        <div class="lks-tabs" role="tablist" aria-label="잠금 방식">
          <button type="button" role="tab" class="lks-tab on" data-tab="pin" aria-selected="true" aria-controls="panePin">
            <svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="5" cy="5" r="2.1" fill="currentColor"/><circle cx="13" cy="5" r="2.1" fill="currentColor"/><circle cx="5" cy="13" r="2.1" fill="currentColor"/><circle cx="13" cy="13" r="2.1" fill="currentColor"/></svg>
            비밀번호
          </button>
          <button type="button" role="tab" class="lks-tab" data-tab="pat" aria-selected="false" aria-controls="panePat">
            <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 13 L4 5 L13 5 L13 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4" cy="13" r="2.3" fill="currentColor"/><circle cx="13" cy="13" r="2.3" fill="currentColor"/><circle cx="4" cy="5" r="2.3" fill="currentColor"/><circle cx="13" cy="5" r="2.3" fill="currentColor"/></svg>
            패턴
          </button>
        </div>

        <!-- 비밀번호 입력 -->
        <section class="lks-pane" id="panePin" data-pane="pin" role="tabpanel" aria-label="비밀번호 입력">
          <div class="lks-dots" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
          <div class="lks-pad">
            <button type="button" class="lks-key" data-k="1">1</button>
            <button type="button" class="lks-key" data-k="2">2</button>
            <button type="button" class="lks-key" data-k="3">3</button>
            <button type="button" class="lks-key" data-k="4">4</button>
            <button type="button" class="lks-key" data-k="5">5</button>
            <button type="button" class="lks-key" data-k="6">6</button>
            <button type="button" class="lks-key" data-k="7">7</button>
            <button type="button" class="lks-key" data-k="8">8</button>
            <button type="button" class="lks-key" data-k="9">9</button>
            <button type="button" class="lks-key lks-key-soft" data-k="clear">전체삭제</button>
            <button type="button" class="lks-key" data-k="0">0</button>
            <button type="button" class="lks-key lks-key-del" data-k="del" aria-label="지우기">
              <svg viewBox="0 0 20 18" aria-hidden="true"><path d="M8 2.6 H15.8 a2.5 2.5 0 0 1 2.5 2.5 v7.8 a2.5 2.5 0 0 1 -2.5 2.5 H8 L2.6 9 Z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path d="M10.8 6.5 L14.8 10.5 M14.8 6.5 L10.8 10.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>
              지우기
            </button>
          </div>
        </section>

        <!-- 패턴 입력 -->
        <section class="lks-pane" id="panePat" data-pane="pat" role="tabpanel" aria-label="패턴 입력" hidden>
          <div class="lks-patbox" id="lks-pat">
            <svg class="lks-patsvg" viewBox="0 0 292 292" aria-hidden="true">
              <polyline id="lks-line" points="" fill="none" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>
            </svg>
            <div class="lks-patgrid">
              <div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div>
              <div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div>
              <div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div><div class="lks-patdot"><i></i></div>
            </div>
          </div>
          <p class="lks-patint">점 4개 이상을 이어 그려 주세요</p>
        </section>

        <div class="lks-msg" id="lks-msg" role="status" aria-live="polite"></div>
        <div class="lks-foot">
          <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.2 l1.8 3.7 4 .6 -2.9 2.8 .7 4 -3.6 -1.9 -3.6 1.9 .7 -4 -2.9 -2.8 4 -.6z" fill="#8fd9b8"/></svg>
          부모님만 여실 수 있어요
        </div>
      </div>
    </div>
  </section>
</div>`;

  function lockKindHint(kind) {
    var c = lockCfg();
    if (kind === 'pin' && !c.pin) return '아직 비밀번호를 정하지 않았어요. ⚙️ 설정에서 정할 수 있어요.';
    if (kind === 'pat' && !c.pat) return '아직 패턴을 정하지 않았어요. ⚙️ 설정 → 패턴으로 정할 수 있어요.';
    return '';
  }

  function openLockScene(title, onValue) {
    var root = document.getElementById('modal-root');
    root.innerHTML = LOCK_SCENE_T.replace(/@@TITLE@@/g, esc(title));
    ui.modal = { type: 'lock' };

    var msg = $('#lks-msg', root);
    var tabBtns = $all('.lks-tab', root), panes = $all('.lks-pane', root);
    var cur = lockStartMode() === 'pattern' ? 'pat' : 'pin';
    var errMsg = '';

    function paintMsg() {
      if (errMsg) { msg.textContent = errMsg; msg.classList.remove('hint'); return; }
      var h = lockKindHint(cur);
      msg.textContent = h;
      msg.classList.toggle('hint', !!h);
    }
    function setTab(name) {
      cur = name; errMsg = '';
      tabBtns.forEach(function (t) {
        var on = t.getAttribute('data-tab') === name;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      panes.forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== name; });
      paintMsg();
    }
    tabBtns.forEach(function (t) {
      t.addEventListener('click', function () {
        var to = t.getAttribute('data-tab');
        if (to !== cur) setTab(to);
      });
    });
    $('#lks-close', root).addEventListener('click', closeModal);

    /* 스텔스 키패드 — 누른 숫자는 강조하지 않고 점만 채워진다 */
    var pin = '';
    var dots = $all('.lks-dots span', root);
    function paintDots() { dots.forEach(function (d, i) { d.classList.toggle('on', i < pin.length); }); }
    $all('.lks-key', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-k');
        if (k === 'clear') pin = '';
        else if (k === 'del') pin = pin.slice(0, -1);
        else if (pin.length < 4) pin += k;
        paintDots();
        if (errMsg) { errMsg = ''; paintMsg(); }
        if (pin.length === 4) {
          var v = pin;
          setTimeout(function () {
            if (onValue(v) === false) { pin = ''; paintDots(); errMsg = '비밀번호가 맞지 않아요'; paintMsg(); }
          }, 90);
        }
      });
    });

    /* 3×3 패턴 — 좌표는 시안 SVG(0 0 292 292) 기준, 이은 점 문자열('0-1-2-5')로 검증 */
    var patBox = $('#lks-pat', root), line = $('#lks-line', root), pdots = $all('.lks-patdot', root);
    var PS = 292, HIT_R = 46, path = [], dragging = false;
    var centers = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) {
      return { x: (i % 3 + 0.5) * PS / 3, y: (Math.floor(i / 3) + 0.5) * PS / 3 };
    });
    function patPoint(clientX, clientY) {
      var r = patBox.getBoundingClientRect();
      return { x: (clientX - r.left) * PS / Math.max(1, r.width), y: (clientY - r.top) * PS / Math.max(1, r.height) };
    }
    function patDraw(curPt) {
      var pts = path.map(function (i) { return centers[i].x.toFixed(1) + ',' + centers[i].y.toFixed(1); });
      if (curPt) pts.push(curPt.x.toFixed(1) + ',' + curPt.y.toFixed(1));
      line.setAttribute('points', pts.join(' '));
      pdots.forEach(function (d, i) { d.classList.toggle('on', path.indexOf(i) >= 0); });
    }
    function patReset() { path = []; patDraw(); }
    function patHit(p) {
      var best = -1, bd = 1e9;
      centers.forEach(function (cc, i) {
        var dx = p.x - cc.x, dy = p.y - cc.y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      });
      return bd <= HIT_R * HIT_R ? best : -1;
    }
    function patAdd(i) { if (i >= 0 && path.indexOf(i) < 0) { path.push(i); patDraw(); } }
    patBox.addEventListener('pointerdown', function (e) {
      e.preventDefault(); dragging = true;
      try { patBox.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
      path = []; errMsg = ''; paintMsg();
      var p0 = patPoint(e.clientX, e.clientY);
      patAdd(patHit(p0));
      patDraw(p0);
    });
    patBox.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      e.preventDefault();
      var p = patPoint(e.clientX, e.clientY);
      patAdd(patHit(p));
      patDraw(p);
    });
    function patFinish() {
      if (!dragging) return;
      dragging = false;
      patDraw();
      if (path.length >= 4) {
        var v = path.join('-');
        if (onValue(v) === false) { patReset(); errMsg = '패턴이 맞지 않아요'; paintMsg(); }
      } else if (path.length) {
        patReset(); errMsg = '4개 이상 이어 주세요'; paintMsg();
      }
    }
    patBox.addEventListener('pointerup', patFinish);
    patBox.addEventListener('pointercancel', patFinish);

    paintDots();
    setTab(cur);
  }

  function askLock(title, onOk) {
    function verify(v) {
      if (!lockCheck(v)) return false;
      closeModal();
      onOk();
      return true;
    }
    openLockScene(title, verify);
  }
  function requireLock(onOk) { askLock('설정 잠금', onOk); }

  function requireParentLock(onOk) {
    var c = lockCfg();
    if (!c.pin && !c.pat) {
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
      '<div class="verline"><span>앱 버전</span><b>v' + VERSION + '</b></div>' +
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
  function fillPrintRoot() {
    var st = S.state;
    var root = document.getElementById('print-root');
    var sheet = null, mode = '1';
    if (st.view === 'kid') { sheet = S.findSheet(st.kid.code); mode = (sheet && sheet.print) || '1'; }
    else { var info = resolveParent(); sheet = info.sheet; mode = printMode(); }
    if (!sheet) { root.innerHTML = ''; return; }
    if (mode === '3') {
      root.innerHTML = [1, 2, 3].map(function (n) {
        return renderPage3(sheet, n, { codeText: sheet.code });
      }).join('');
    } else {
      root.innerHTML = renderPage1(sheet, { codeText: sheet.code });
    }
  }
  function printCurrent() {
    var info = resolveParent();
    var sheet = info.sheet;
    if (!sheet) { toast('문제지 발행을 누르면 문제번호가 발급되고 출력할 수 있어요.', 2800); return; }
    var mode = printMode();
    var root = document.getElementById('print-root');
    if (mode === '3') {
      root.innerHTML = [1, 2, 3].map(function (n) { return renderPage3(sheet, n, { codeText: sheet.code }); }).join('');
    } else {
      root.innerHTML = renderPage1(sheet, { codeText: sheet.code });
    }
    setTimeout(function () { window.print(); }, 60);
  }

  /* ============================================================== FIT */
  function fitPaper() {
    $all('.paper-wrap').forEach(function (w) {
      var W = w.clientWidth, H = w.clientHeight;
      if (!W || !H) return;
      var sc = Math.min(W / 794, H / 1123);
      w.style.setProperty('--ps', sc.toFixed(4));
      var sheet = w.querySelector('.sheet');
      if (sheet) {
        sheet.style.left = Math.max(0, (W - 794 * sc) / 2) + 'px';
        sheet.style.top = Math.max(0, (H - 1123 * sc) / 2) + 'px';
      }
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
    else if (st.view === 'kid') { root.innerHTML = kidHTML(); }
    else { root.innerHTML = parentHTML(); bindParent(root); }
    fitPaper();
    fillPrintRoot();
  }

  /* ============================================================== INIT */
  var swReg = null;
  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').then(function (r) { swReg = r; }).catch(function () { /* 오프라인 캐시는 없어도 앱은 동작 */ });
      });
    }
  }

  function init() {
    S.load();
    var st = S.state;
    // v1.1.0 — 348스텝 커리큘럼으로 옮긴다 (예전 단원 선택·문제지 sel 도 새 스텝 id 로)
    if (st.cur !== 3) {
      st.parent.sel = S.normalizeSel(st.parent.sel && st.parent.sel.unitKey ? st.parent.sel : C.DEFAULT);
      st.parent.code = null;
      st.parent.draft = null;
      Object.keys(st.sheets || {}).forEach(function (c) {
        var sh = st.sheets[c];
        if (sh && sh.sel) sh.sel = S.normalizeSel(sh.sel);
      });
      st.cur = 3;
      S.save();
    }
    if (!st.parent.printBy) st.parent.printBy = {};
    var qs = null;
    try { qs = new URLSearchParams(location.search); } catch (e) { /* noop */ }
    var forceKid = !!(qs && (qs.get('mode') === 'kid' || qs.get('kid') === '1'));
    var h = String(location.hash || '').replace('#', '');
    if (st.mode !== 2) {
      st.view = 'kid';
      st.mode = 2;
      S.save();
    }
    // r17 — 어린이 모드가 기본. 루틴 '오늘의 공부'처럼 ?mode=kid 로 들어오면 저장된 마지막 모드와 상관없이 어린이 모드로 시작한다.
    //        해시 없는 새 진입도 어린이 모드 — 부모 모드는 잠금을 거쳐 들어가고 새로고침 때만 #parent 해시로 유지된다.
    var target = forceKid ? 'kid' : ((h === 'kid' || h === 'calendar' || h === 'parent') ? h : 'kid');
    var needLock = (target === 'parent' || target === 'calendar');
    var nextView = needLock ? 'kid' : target;
    if (st.view !== nextView) { st.view = nextView; S.save(); }
    if (needLock || (forceKid && h)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* noop */ }
    }

    if (Object.keys(st.sheets).length === 0) {
      // r12 — 문제지는 `문제지 발행`을 눌렀을 때만 등록한다. 처음 열면 미리보기(draft)만 보여 준다.
      st.parent.code = null;
      S.save();
    }
    if (!st.kid.code || !st.sheets[st.kid.code]) {
      var list = S.listSheets();
      st.kid.code = (st.parent.code && st.sheets[st.parent.code]) ? st.parent.code : (list[0] ? list[0].code : null);
      if (st.kid.code) st.kid.stage = S.kidStageFor(st.sheets[st.kid.code], 1);
    }
    if (st.kid.code && st.sheets[st.kid.code]) kidPos(st.sheets[st.kid.code]);

    render();
    registerSW();
    window.scrollTo(0, 0);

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
    document.getElementById('view-root').addEventListener('click', onKidClick);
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
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { handleKey('next'); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { handleKey('prev'); e.preventDefault(); }
      else if (e.key === 'Tab') { handleKey('field'); e.preventDefault(); }
    });

    SY.onChange(function (r) { if (r && r.ok && r.changed) render(); });
    if (SY.configured()) SY.syncNow().then(function (r) { if (r && r.ok) render(); });
    window.addEventListener('hashchange', function () {
      var hh = String(location.hash || '').replace('#', '');
      if ((hh === 'kid' || hh === 'calendar' || hh === 'parent') && hh !== S.state.view) setView(hh);
    });
    setInterval(function () { if (!document.hidden && SY.configured()) SY.syncNow(); }, 10000);   // r14 — 60초 → 10초
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  M.DEBUG = {
    version: VERSION, render: render, state: function () { return S.state; },
    setPrintMode: function (m) { setPrintMode(m); }, ui: ui, refresh: refreshApp
  };
})();
