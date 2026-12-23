/* 11math · 10·10·10 연산 — 이 기기 저장소(localStorage) + 문제지·달력 기록 */
(function () {
  'use strict';

  var M = (window.M11 = window.M11 || {});
  var C = M.CURRICULUM, G = M.GEN;
  var KEY = 'm11.state.v1';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function ymKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function shortDate(d) { d = d || new Date(); return String(d.getFullYear()).slice(-2) + pad2(d.getMonth() + 1) + pad2(d.getDate()); }

  /* ---------- 날짜 풀기 — 동기화로 들어온 값이 Date·ISO·문자열·숫자 무엇이든 ---------- */
  function toDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === 'number' && isFinite(v)) {
      var d0 = new Date(v < 1e11 ? v * 1000 : v);
      return isNaN(d0.getTime()) ? null : d0;
    }
    var s = String(v).trim();
    if (!s) return null;
    var m = /^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/.exec(s);
    if (m) {
      var d1 = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0, 0);
      return isNaN(d1.getTime()) ? null : d1;
    }
    var d2 = new Date(s);
    return isNaN(d2.getTime()) ? null : d2;
  }
  /** 어떤 날짜 값이든 'YYYY-MM-DD' 로. 못 풀면 fallback */
  function dkOf(v, fallback) {
    var d = toDate(v);
    if (d) return dateKey(d);
    var s = String(v == null ? '' : v).trim();
    var m = /^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/.exec(s);
    if (m) return m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
    return fallback == null ? '' : fallback;
  }
  /** 어떤 시각 값이든 밀리초 숫자로. 못 풀면 0 */
  function msOf(v) {
    if (typeof v === 'number' && isFinite(v) && v > 0) return v < 1e11 ? Math.round(v * 1000) : Math.round(v);
    var n = Number(v);
    if (String(v == null ? '' : v).trim() !== '' && isFinite(n) && n > 0) return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
    var d = toDate(v);
    return d ? d.getTime() : 0;
  }
  /** 시트에서 받은 문제지의 날짜·시각·숫자 칸을 이 기기 형식으로 맞춘다 */
  function normalizeSheet(s) {
    if (!s || typeof s !== 'object' || !s.code) return s;
    var dk = dkOf(s.date, '');
    if (dk) s.date = dk;
    var c = msOf(s.createdAt); if (c) s.createdAt = c;
    var u = msOf(s.updatedAt); if (u) s.updatedAt = u;
    if (!s.createdAt) s.createdAt = s.updatedAt || 0;
    if (typeof s.seed === 'string') s.seed = Number(s.seed) || 0;
    if (s.sel && typeof s.sel.grade === 'string') s.sel.grade = Number(s.sel.grade) || 0;
    if (!Array.isArray(s.problems)) s.problems = [];
    if (s.print !== '3') s.print = '1';
    return s;
  }
  /** 저장돼 있던 기록의 날짜·달력 키를 한 번 훑어 고친다 (NaN월 NaN일 방지) */
  function healDates() {
    var changed = false;
    Object.keys(state.sheets || {}).forEach(function (k) {
      var s = state.sheets[k]; if (!s) return;
      var dk = dkOf(s.date, '');
      if (dk && s.date !== dk) { s.date = dk; changed = true; }
      var c = msOf(s.createdAt), u = msOf(s.updatedAt);
      if (c && s.createdAt !== c) { s.createdAt = c; changed = true; }
      if (u && s.updatedAt !== u) { s.updatedAt = u; changed = true; }
      if (!s.createdAt && s.updatedAt) { s.createdAt = s.updatedAt; changed = true; }
    });
    var cal = {}, any = false;
    Object.keys(state.calendar || {}).forEach(function (k) {
      var r = state.calendar[k]; if (!r) return;
      var dk = dkOf(k, '');
      if (!dk) { any = true; return; }
      if (dk !== k) { any = true; changed = true; }
      var cur = cal[dk];
      if (!cur || (Number(r.stage) || 0) > (Number(cur.stage) || 0)) cal[dk] = r;
    });
    if (any) state.calendar = cal;
    if (changed) save();
  }

  function freshState() {
    return {
      v: 1,
      deviceId: 'dev-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4),
      view: 'kid',
      parent: { sel: normalizeSel(Object.assign({}, C.DEFAULT)), code: null, draft: null, print: '1', printBy: {} },
      kid: { code: null, stage: 1, focus: 1, field: 'q' },
      calMonth: '',
      settings: { syncUrl: '', syncKey: '1004', lastSyncAt: 0, lastSyncStatus: '' },
      sheets: {},
      deletedSheets: {},
      calResets: {},
      calendar: {},
      history: []
    };
  }

  /** 선택 값 정리 — 예전(v1.0.0) 단원 key 는 새 스텝으로 옮긴다 */
  function normalizeSel(sel) {
    sel = sel || {};
    var key = C.migrateKey(sel.unitKey);
    var u = C.unit(key) || C.unit(C.DEFAULT.unitKey);
    var out = {
      course: u.course || 'A',
      grade: u.grade || 0,
      semester: u.term || '',
      area: sel.area || u.area || '',
      unitKey: u.id || u.key,
      op: sel.op || u.def
    };
    if (!u.ops || u.ops.indexOf(out.op) < 0) out.op = u.def;
    out.carry = '';
    out.rem = '';
    // 문제 형태(세로셈·가로셈·섞어서) — 가로·세로 둘 다 되는 연산 스텝에만
    out.form = (C.formAllowed && C.formAllowed(u)) ? (sel.form === 'h' || sel.form === 'mix' ? sel.form : 'v') : '';
    return out;
  }

  function selKey(sel) {
    sel = normalizeSel(sel);
    return [sel.course, sel.area, sel.grade, sel.semester, sel.unitKey, sel.op, sel.form].join('|');
  }

  var state = freshState();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          var base = freshState();
          state = Object.assign(base, s);
          state.parent = Object.assign(base.parent, s.parent || {});
          state.parent.sel = normalizeSel(state.parent.sel || C.DEFAULT);
          state.kid = Object.assign(base.kid, s.kid || {});
          state.settings = Object.assign(base.settings, s.settings || {});
          state.sheets = s.sheets || {};
          state.deletedSheets = s.deletedSheets || {};
          state.calResets = s.calResets || {};
          state.calendar = s.calendar || {};
          state.history = s.history || [];
        }
      }
    } catch (e) { state = freshState(); }
    healDates();
    return state;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 공간이 없어도 화면은 동작 */ }
  }

  function randomSeed() {
    try {
      var a = new Uint32Array(1);
      crypto.getRandomValues(a);
      return (a[0] ^ (Date.now() & 0xffffffff)) >>> 0 || 1;
    } catch (e) {
      return (Math.floor(Math.random() * 0xfffffffe) + 1) >>> 0;
    }
  }

  function nextCode(sel) {
    var prefix = shortDate(new Date()) + '-' + C.letterFor(sel);
    var max = 0;
    function scan(code) {
      if (!code || String(code).indexOf(prefix) !== 0) return;
      var n = parseInt(String(code).slice(prefix.length), 10);
      if (n > max) max = n;
    }
    Object.keys(state.sheets).forEach(function (k) { scan(k); });
    // 지운 문제지의 번호도 다시 쓰지 않는다 — 지운 기록이 새 문제지를 가리지 않게
    Object.keys(state.deletedSheets || {}).forEach(scan);
    return prefix + (max + 1);
  }

  function createSheet(sel, seed, print) {
    sel = normalizeSel(sel);
    var code = nextCode(sel);
    seed = (seed >>> 0) || randomSeed();
    var now = Date.now();
    var problems = G.generateProblems({
      unitKey: sel.unitKey, op: sel.op, carry: sel.carry, rem: sel.rem, form: sel.form, seed: seed
    });
    var sheet = {
      code: code,
      date: dateKey(new Date()),
      createdAt: now,
      updatedAt: now,
      sel: sel,
      seed: seed,
      print: print === '3' ? '3' : '1',
      problems: problems,
      progress: { stages: {}, finalStage: 0 }
    };
    state.sheets[code] = sheet;
    save();
    return sheet;
  }

  function findSheet(code) {
    code = String(code || '').trim().toUpperCase();
    return state.sheets[code] || null;
  }

  function listSheets() {
    return Object.keys(state.sheets).map(function (k) { return state.sheets[k]; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  function findTodaySheet(sel) {
    var k = selKey(sel), dk = dateKey(new Date()), best = null;
    Object.keys(state.sheets).forEach(function (c) {
      var s = state.sheets[c];
      if (s.date === dk && selKey(s.sel) === k) {
        if (!best || (s.createdAt || 0) > (best.createdAt || 0)) best = s;
      }
    });
    return best;
  }

  function stageOf(sheet, n) {
    var p = sheet.progress || (sheet.progress = { stages: {}, finalStage: 0 });
    if (!p.stages) p.stages = {};
    if (!p.stages[n]) p.stages[n] = { answers: {}, graded: false, correct: 0, wrong: [] };
    return p.stages[n];
  }

  /** 지금까지 열린 단계 (1~3). 앞 단계에서 틀린 게 있으면 다음 단계가 열린다. */
  function unlockedStage(sheet) {
    var p = sheet.progress || {};
    var st = p.stages || {};
    var open = 1;
    for (var s = 1; s <= 2; s++) {
      var x = st[s];
      if (x && x.graded && x.wrong && x.wrong.length > 0) open = s + 1;
    }
    return open;
  }

  /** 어린이 모드에서 지금 보여 줄 단계 */
  function kidStageFor(sheet, want) {
    var maxOpen = unlockedStage(sheet);
    if (want && want >= 1 && want <= maxOpen) return want;
    if (want && want > maxOpen) return maxOpen;
    return 1;
  }

  function touchSheet(sheet) {
    sheet.updatedAt = Date.now();
    save();
  }

  /**
   * 문제지 삭제 — 이 기기 저장소에서 지우고, 지운 번호를 deletedSheets 에 남겨
   * 다른 기기·구글 시트에서 다시 살아나지 않게 한다.
   */
  function deleteSheet(code) {
    code = String(code || '').trim().toUpperCase();
    if (!code || !state.sheets[code]) return false;
    delete state.sheets[code];
    if (!state.deletedSheets) state.deletedSheets = {};
    state.deletedSheets[code] = Date.now();
    if (state.parent.code === code) { state.parent.code = null; state.parent.draft = null; }
    if (state.kid.code === code) {
      var rest = listSheets();
      state.kid.code = (state.parent.code && state.sheets[state.parent.code]) ? state.parent.code : (rest[0] ? rest[0].code : null);
      state.kid.stage = state.kid.code ? kidStageFor(state.sheets[state.kid.code], state.kid.stage || 1) : 1;
      state.kid.focus = (state.kid.stage - 1) * 10 + 1;
      state.kid.field = 'q';
    }
    save();
    return true;
  }

  function isDeleted(code) {
    return !!(state.deletedSheets && state.deletedSheets[String(code || '').trim().toUpperCase()]);
  }

  /**
   * 오늘의 답안 초기화 — 그 문제지의 답안·단계·채점 결과를 지우고 1단계 1번부터 다시 시작한다.
   * 오늘 달력 기록이 이 문제지 것이면 같이 지우고, 동기화가 옛 기록을 되살리지 않게 자국을 남긴다.
   */
  function resetSheet(code) {
    code = String(code || '').trim().toUpperCase();
    var s = state.sheets[code];
    if (!s) return false;
    s.progress = { stages: {}, finalStage: 0 };
    s.updatedAt = Date.now();
    var dk = dateKey(new Date());
    var rec = state.calendar[dk];
    if (rec && String(rec.code || '').toUpperCase() === code) {
      delete state.calendar[dk];
      if (!state.calResets) state.calResets = {};
      state.calResets[dk] = Date.now();
    }
    state.kid.code = code;
    state.kid.stage = 1;
    state.kid.focus = 1;
    state.kid.field = 'q';
    state.parent.code = code;
    state.parent.draft = null;
    save();
    return true;
  }

  /** 달력에 그날 끝낸 단계를 기록한다 — 어느 스텝 문제였는지(unitKey)까지 함께 남긴다 */
  function recordCalendar(dk, stage, code) {
    code = String(code || '').trim().toUpperCase();
    var cur = state.calendar[dk];
    var keepCur = !!cur && (Number(cur.stage) || 0) > stage;
    var winCode = keepCur ? cur.code : code;
    var winSh = state.sheets[winCode];
    var winUnit = keepCur
      ? ((cur.unitKey || (winSh && winSh.sel && winSh.sel.unitKey)) || '')
      : (((winSh && winSh.sel && winSh.sel.unitKey)) || '');
    var next = {
      stage: cur ? Math.max(Number(cur.stage) || 0, stage) : stage,
      code: winCode,
      unitKey: winUnit,
      updatedAt: Date.now()
    };
    state.calendar[dk] = next;
    save();
    return next;
  }

  function addHistory(entry) {
    if (!state.history) state.history = [];
    state.history.push(entry);
    if (state.history.length > 300) state.history = state.history.slice(-300);
    save();
  }

  function sheetStatus(sheet) {
    var p = sheet.progress || {};
    var st = p.stages || {};
    if (p.finalStage) {
      if (p.finalStage === 3) {
        var s3 = st[3];
        return { text: '3단계' + (s3 && s3.correct === 10 ? ' 10/10' : ' 완료'), ok: false, done: 3 };
      }
      return { text: p.finalStage + '단계 10/10', ok: true, done: p.finalStage };
    }
    for (var s = 3; s >= 1; s--) {
      if (st[s] && st[s].graded) {
        return { text: s + '단계 ' + st[s].correct + '/10', ok: st[s].correct === 10, done: 0 };
      }
    }
    return { text: '1단계 채점 전', ok: false, done: 0 };
  }

  /** 그 스텝에서 1단계(1~10번)를 10/10으로 끝낸 날 ("YYYY-MM-DD" → 1)
      — 문제지 발행 날짜(s.date)가 아니라 연산 달력에 기록된 실제로 풀어 통과한 날짜(dk) 기준.
      달력 항목의 unitKey(예전 항목은 문제지 sel.unitKey)로 스텝을 가리고,
      문제지가 남아 있으면 그 문제지 1단계가 10/10인지 확인한다. */
  function stage1PassDays(unitKey) {
    var days = {};
    var sheets = state.sheets || {};
    var cal = state.calendar || {};
    function codeOf(v) { return String(v || '').trim().toUpperCase(); }
    function sheetUnit(code) { var s = sheets[code]; return (s && s.sel && s.sel.unitKey) || ''; }
    function pass1(code) {
      var s = sheets[code];
      var st = (s && s.progress && s.progress.stages) ? s.progress.stages[1] : null;
      return !!(st && st.graded && st.correct === 10);
    }
    // 1) 달력에 기록된 실제 풀이 날짜(dk)가 우선
    Object.keys(cal).forEach(function (dk) {
      var r = cal[dk]; if (!r) return;
      var code = codeOf(r.code);
      if (!code || (Number(r.stage) || 0) < 1) return;
      if ((r.unitKey || sheetUnit(code)) !== unitKey) return;
      if (sheets[code]) {
        // 문제지가 남아 있으면 1단계 10/10 통과가 확인돼야 한다 (초기화 등으로 사라졌으면 세지 않는다)
        if (pass1(code)) days[dk] = 1;
        return;
      }
      // 지워진 문제지 — 달력에 1단계 통과(1)로 기록된 날만 인정
      if ((Number(r.stage) || 0) === 1) days[dk] = 1;
    });
    // 2) 보조 — 달력에 연결이 없는 과거 기록(이 수정 전 데이터 등)은 문제지에서 보충
    Object.keys(sheets).forEach(function (code) {
      var s = sheets[code];
      if (!s || !s.sel || s.sel.unitKey !== unitKey || !pass1(code)) return;
      var c = codeOf(code);
      var inCal = Object.keys(cal).some(function (dk) {
        var r = cal[dk]; return r && codeOf(r.code) === c;
      });
      if (inCal) return;   // 달력에 잡힌 날이 있으면 그 날짜가 기준
      var st = s.progress.stages[1];
      var fb = st.gradedAt ? dkOf(st.gradedAt, '') : '';
      if (!fb) fb = dkOf(s.date, '');
      if (fb) days[fb] = 1;
    });
    return days;
  }

  /** 오늘(오늘 아직 안 했으면 어제)부터 거꾸로 이어진 1단계 통과 연속 일수 */
  function stage1Streak(unitKey) {
    var days = stage1PassDays(unitKey);
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    if (!days[dateKey(d)]) d.setDate(d.getDate() - 1);
    var n = 0, last = '';
    while (days[dateKey(d)]) {
      if (!last) last = dateKey(d);
      n++;
      d.setDate(d.getDate() - 1);
    }
    return { n: n, lastDay: last };
  }

  /** 다른 기기(시트)와 합칠 때 — 더 새로운 쪽을 남긴다 */
  function mergeRemote(remote) {
    if (!remote || !remote.ok) return false;
    var changed = false;
    if (!state.deletedSheets) state.deletedSheets = {};

    /* 지운 문제지 — 다른 기기에서 지운 것도 이 기기에서 지운다 */
    var rd = remote.deleted || null, pairs = [];
    if (rd) {
      if (Array.isArray(rd)) rd.forEach(function (x) { if (x && x.code) pairs.push([x.code, x.ts]); });
      else Object.keys(rd).forEach(function (c) { pairs.push([c, rd[c]]); });
    }
    pairs.forEach(function (pr) {
      var dcode = String(pr[0] || '').trim().toUpperCase();
      if (!dcode) return;
      var dts = Number(pr[1]) || Date.now();
      if (dts > (state.deletedSheets[dcode] || 0)) { state.deletedSheets[dcode] = dts; changed = true; }
      if (state.sheets[dcode]) { delete state.sheets[dcode]; changed = true; }
    });
    if (state.parent.code && !state.sheets[state.parent.code]) { state.parent.code = null; state.parent.draft = null; }
    if (state.kid.code && !state.sheets[state.kid.code]) {
      var rest = listSheets();
      state.kid.code = (state.parent.code && state.sheets[state.parent.code]) ? state.parent.code : (rest[0] ? rest[0].code : null);
      state.kid.stage = state.kid.code ? kidStageFor(state.sheets[state.kid.code], state.kid.stage || 1) : 1;
      state.kid.focus = (state.kid.stage - 1) * 10 + 1;
    }

    (remote.sheets || []).forEach(function (rs) {
      if (!rs || !rs.code) return;
      if (isDeleted(rs.code)) return;   // 지운 문제지는 시트에서 다시 받아 오지 않는다
      normalizeSheet(rs);
      var ls = state.sheets[rs.code];
      if (!ls || (rs.updatedAt || 0) > (ls.updatedAt || 0)) {
        // 원격 문제지가 더 새로우면 그대로 받는다. 로컬에만 있는 진행이 있으면 원격 우선.
        state.sheets[rs.code] = rs;
        changed = true;
      }
    });
    /* 달력 초기화 자국 — 다른 기기에서 초기화한 날은 이 기기 달력에서도 지운다 */
    if (remote.calResets && typeof remote.calResets === 'object') {
      if (!state.calResets) state.calResets = {};
      Object.keys(remote.calResets).forEach(function (dk) {
        var ts = Number(remote.calResets[dk]) || 0;
        if (ts <= 0) return;
        var prev = Number(state.calResets[dk]) || 0;
        if (ts > prev) { state.calResets[dk] = ts; changed = true; }
      });
    }
    Object.keys(state.calendar || {}).forEach(function (dk) {
      var lr = state.calendar[dk]; if (!lr) return;
      var resetAt = Number(state.calResets && state.calResets[dk]) || 0;
      if (resetAt && (Number(lr.updatedAt) || 0) <= resetAt) {
        delete state.calendar[dk];
        changed = true;
      }
    });
    var rc = remote.calendar || {};
    Object.keys(rc).forEach(function (dk) {
      var r = rc[dk]; if (!r) return;
      // 이 기기에서 초기화한 날은 그보다 새로운 기록이 아니면 되살리지 않는다
      var resetAt = (state.calResets && state.calResets[dk]) || 0;
      if (resetAt && (Number(r.updatedAt) || 0) <= resetAt) return;
      var l = state.calendar[dk];
      if (!l) { state.calendar[dk] = Object.assign({}, r); changed = true; return; }
      var rWin = (Number(r.stage) || 0) > (Number(l.stage) || 0);
      var w = rWin ? r : l;
      var ws = state.sheets[w.code];
      var wUnit = w.unitKey || (ws && ws.sel && ws.sel.unitKey) || '';
      var stage = Math.max(Number(l.stage) || 0, Number(r.stage) || 0);
      if (stage !== l.stage || (wUnit && wUnit !== l.unitKey)) {
        state.calendar[dk] = { stage: stage, code: w.code, unitKey: wUnit, updatedAt: Math.max(l.updatedAt || 0, r.updatedAt || 0) };
        changed = true;
      }
    });
    if (Array.isArray(remote.history)) {
      var have = {};
      (state.history || []).forEach(function (h) { if (h && h.id) have[h.id] = 1; });
      var merged = (state.history || []).slice();
      remote.history.forEach(function (h) { if (h && h.id && !have[h.id]) { have[h.id] = 1; merged.push(h); changed = true; } });
      merged.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      state.history = merged.slice(-300);
    }
    if (changed) save();
    return changed;
  }

  M.STORE = {
    KEY: KEY,
    load: load, save: save, freshState: freshState,
    normalizeSel: normalizeSel, selKey: selKey,
    dateKey: dateKey, ymKey: ymKey, shortDate: shortDate, pad2: pad2,
    toDate: toDate, dkOf: dkOf, msOf: msOf, normalizeSheet: normalizeSheet, healDates: healDates,
    randomSeed: randomSeed, nextCode: nextCode, createSheet: createSheet,
    findSheet: findSheet, listSheets: listSheets, findTodaySheet: findTodaySheet,
    stageOf: stageOf, unlockedStage: unlockedStage, kidStageFor: kidStageFor,
    touchSheet: touchSheet, recordCalendar: recordCalendar, addHistory: addHistory,
    sheetStatus: sheetStatus, mergeRemote: mergeRemote,
    deleteSheet: deleteSheet, isDeleted: isDeleted, resetSheet: resetSheet,
    stage1PassDays: stage1PassDays, stage1Streak: stage1Streak
  };

  // state는 항상 최신 객체를 가리킨다
  Object.defineProperty(M.STORE, 'state', { get: function () { return state; } });
})();
