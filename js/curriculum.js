/* 11math · 10·10·10 연산 — 초등 1~6학년 학년/학기/단원별 연산 목록
   각 단원(unit)은 그 단원을 대비해 연습할 연산 생성기(base)와 고를 수 있는 연산 유형(ops)을 가진다.
   base.kind
     addsub1 : 한 자리 수 덧셈·뺄셈 (가로셈)
     addsub  : 두 자리 이상 덧셈·뺄셈 (세로셈)  digits=자릿수, oneDigit=한 자리 수를 더하고 뺌
     mul     : 곱셈  form = table | 2x1 | 3x1 | 2x2 | 3x2 | 4x2
     div     : 나눗셈 form = 2x1 | 3x1 | 3x2 | 4x2  (세로셈, `)` 곡선 + 위 가로줄 기호)
     muldiv  : 곱셈과 나눗셈 섞음 (big=true → 네 자리 수)
     mixed   : 자연수의 혼합 계산
     dec     : 소수  form = addsub | mul | mul2 | div | div2
     frac    : 분수  form = addsub | mul | div  (분모는 그대로 두고 분자만 답하는 형식)
*/
(function () {
  'use strict';

  var M = (window.M11 = window.M11 || {});

  function U(o) { return o; }

  var UNITS = [
    /* ------------------------------------------------ 1학년 */
    U({ grade: 1, term: '1학기', key: 'g1-1-add', name: '덧셈과 뺄셈',
      type: '한 자리 수 덧셈과 뺄셈', base: { kind: 'addsub1' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '가로셈 · 한 자리' }),
    U({ grade: 1, term: '1학기', key: 'g1-1-50', name: '50까지의 수',
      type: '두 자리 수 ± 한 자리 수', base: { kind: 'addsub', digits: 2, oneDigit: true, lockCarry: 'none' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '세로셈 · 두 자리' }),

    U({ grade: 1, term: '2학기', key: 'g1-2-100', name: '100까지의 수',
      type: '두 자리 수 ± 한 자리 수', base: { kind: 'addsub', digits: 2, oneDigit: true },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),
    U({ grade: 1, term: '2학기', key: 'g1-2-add1', name: '덧셈과 뺄셈(1)',
      type: '두 자리 수 ± 한 자리 수 (받아올림 없이)', base: { kind: 'addsub', digits: 2, oneDigit: true, lockCarry: 'none' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '세로셈 · 두 자리' }),
    U({ grade: 1, term: '2학기', key: 'g1-2-add2', name: '덧셈과 뺄셈(2)',
      type: '두 자리 수 ± 한 자리 수', base: { kind: 'addsub', digits: 2, oneDigit: true },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),
    U({ grade: 1, term: '2학기', key: 'g1-2-add3', name: '덧셈과 뺄셈(3)',
      type: '두 자리 수 ± 두 자리 수', base: { kind: 'addsub', digits: 2 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),

    /* ------------------------------------------------ 2학년 (두 자리 수 범위) */
    U({ grade: 2, term: '1학기', key: 'g2-1-add', name: '덧셈과 뺄셈',
      type: '두 자리 수 ± 한 자리 수', base: { kind: 'addsub', digits: 2, oneDigit: true },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),
    U({ grade: 2, term: '2학기', key: 'g2-2-add', name: '덧셈과 뺄셈',
      type: '두 자리 수 ± 두 자리 수', base: { kind: 'addsub', digits: 2 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),
    U({ grade: 2, term: '2학기', key: 'g2-1-mul', name: '곱셈구구',
      type: '곱셈구구', base: { kind: 'mul', form: 'table' },
      ops: ['mul'], def: 'mul', opt: null, fmt: '가로셈 · 곱셈구구' }),
    U({ grade: 2, term: '2학기', key: 'g2-length', name: '길이 재기',
      type: '두 자리 수 덧셈과 뺄셈', base: { kind: 'addsub', digits: 2 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),
    U({ grade: 2, term: '2학기', key: 'g2-2-time', name: '시각과 시간',
      type: '두 자리 수 덧셈과 뺄셈', base: { kind: 'addsub', digits: 2 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 두 자리' }),

    /* ------------------------------------------------ 3학년 */
    U({ grade: 3, term: '1학기', key: 'g3-1-add', name: '덧셈과 뺄셈',
      type: '세 자리 수 덧셈과 뺄셈', base: { kind: 'addsub', digits: 3 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 3자리' }),
    U({ grade: 3, term: '1학기', key: 'g3-1-div', name: '나눗셈',
      type: '(두 자리 수) ÷ (한 자리 수)', base: { kind: 'div', form: '2x1' },
      ops: ['div'], def: 'div', opt: 'rem', fmt: '세로셈 · 나눗셈' }),
    U({ grade: 3, term: '1학기', key: 'g3-1-mul', name: '곱셈',
      type: '(두 자리 수) × (한 자리 수)', base: { kind: 'mul', form: '2x1' },
      ops: ['mul'], def: 'mul', opt: null, fmt: '세로셈 · 곱셈' }),
    U({ grade: 3, term: '1학기', key: 'g3-1-time', name: '길이와 시간',
      type: '네 자리 수 덧셈과 뺄셈', base: { kind: 'addsub', digits: 4 },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: 'carry', fmt: '세로셈 · 4자리' }),

    U({ grade: 3, term: '2학기', key: 'g3-2-mul', name: '곱셈',
      type: '(두 자리 수) × (두 자리 수)', base: { kind: 'mul', form: '2x2' },
      ops: ['mul'], def: 'mul', opt: null, fmt: '세로셈 · 곱셈' }),
    U({ grade: 3, term: '2학기', key: 'g3-2-div', name: '나눗셈',
      type: '(세 자리 수) ÷ (한 자리 수)', base: { kind: 'div', form: '3x1', sample: '261217-B1' },
      ops: ['div'], def: 'div', opt: 'rem', fmt: '세로셈 · 나눗셈' }),

    /* ------------------------------------------------ 4학년 */
    U({ grade: 4, term: '1학기', key: 'g4-1-muldiv', name: '곱셈과 나눗셈',
      type: '(세 자리 수) × (두 자리 수) · (세 자리 수) ÷ (두 자리 수)',
      typeByOp: { mul: '(세 자리 수) × (두 자리 수)', div: '(세 자리 수) ÷ (두 자리 수)' },
      base: { kind: 'muldiv', big: false },
      ops: ['mul', 'div', 'mixed'], def: 'mixed', opt: 'rem', fmt: '세로셈 · 곱셈·나눗셈' }),

    U({ grade: 4, term: '2학기', key: 'g4-2-decadd', name: '소수의 덧셈과 뺄셈',
      type: '소수 덧셈과 뺄셈', base: { kind: 'dec', form: 'addsub' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '가로셈 · 소수' }),
    U({ grade: 4, term: '2학기', key: 'g4-2-fracadd', name: '분수의 덧셈과 뺄셈',
      type: '같은 분모 분수 덧셈과 뺄셈', base: { kind: 'frac', form: 'addsub' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '가로셈 · 분수' }),

    /* ------------------------------------------------ 5학년 */
    U({ grade: 5, term: '1학기', key: 'g5-1-mixed', name: '자연수의 혼합 계산',
      type: '혼합 계산', base: { kind: 'mixed' },
      ops: ['mixed'], def: 'mixed', opt: null, fmt: '가로셈 · 혼합' }),
    U({ grade: 5, term: '1학기', key: 'g5-1-gcdlcm', name: '약수와 배수',
      type: '최대공약수 · 최소공배수', base: { kind: 'gcdlcm' },
      ops: ['gcd', 'lcm', 'gcdlcm'], def: 'gcdlcm', opt: null, fmt: '가로셈 · 약수와 배수' }),
    U({ grade: 5, term: '1학기', key: 'g5-1-fracadd', name: '분수의 덧셈과 뺄셈',
      type: '분수 덧셈과 뺄셈', base: { kind: 'frac', form: 'addsub' },
      ops: ['add', 'sub', 'addsub'], def: 'addsub', opt: null, fmt: '가로셈 · 분수' }),

    U({ grade: 5, term: '2학기', key: 'g5-2-fracmul', name: '분수의 곱셈',
      type: '(분수) × (자연수)', base: { kind: 'frac', form: 'mul' },
      ops: ['mul'], def: 'mul', opt: null, fmt: '가로셈 · 분수' }),
    U({ grade: 5, term: '2학기', key: 'g5-2-decmul', name: '소수의 곱셈',
      type: '(소수) × (소수)', base: { kind: 'dec', form: 'mul2' },
      ops: ['mul'], def: 'mul', opt: null, fmt: '가로셈 · 소수' }),

    /* ------------------------------------------------ 6학년 */
    U({ grade: 6, term: '1학기', key: 'g6-1-ratio', name: '비와 비율',
      type: '비율 · 백분율', base: { kind: 'ratio' },
      ops: ['ratio_dec', 'ratio_frac', 'percent', 'ratioall'], def: 'ratioall', opt: null, fmt: '가로셈 · 비와 비율' }),
    U({ grade: 6, term: '1학기', key: 'g6-1-fracdiv', name: '분수의 나눗셈',
      type: '(분수) ÷ (자연수)', base: { kind: 'frac', form: 'div' },
      ops: ['div'], def: 'div', opt: null, fmt: '가로셈 · 분수' }),
    U({ grade: 6, term: '1학기', key: 'g6-1-decdiv', name: '소수의 나눗셈',
      type: '(소수) ÷ (자연수)', base: { kind: 'dec', form: 'div' },
      ops: ['div'], def: 'div', opt: null, fmt: '가로셈 · 소수' }),

    U({ grade: 6, term: '2학기', key: 'g6-2-fracdiv', name: '분수의 나눗셈',
      type: '(분수) ÷ (분수)', base: { kind: 'frac', form: 'div2' },
      ops: ['div'], def: 'div', opt: null, fmt: '가로셈 · 분수' }),
    U({ grade: 6, term: '2학기', key: 'g6-2-decdiv', name: '소수의 나눗셈',
      type: '(소수) ÷ (소수)', base: { kind: 'dec', form: 'div2' },
      ops: ['div'], def: 'div', opt: null, fmt: '가로셈 · 소수' }),
    U({ grade: 6, term: '2학기', key: 'g6-2-prop', name: '비례식과 비례배분',
      type: '비례식 · 비례배분', base: { kind: 'prop' },
      ops: ['prop_eq', 'prop_share', 'propall'], def: 'propall', opt: null, fmt: '가로셈 · 비례식' }),
    U({ grade: 6, term: '2학기', key: 'g6-2-circle', name: '원의 둘레와 넓이',
      type: '원주 · 원의 넓이', base: { kind: 'circle' },
      ops: ['circle_round', 'circle_area', 'circleall'], def: 'circleall', opt: null, fmt: '가로셈 · 원주율 3.14' })
  ];

  var BY_KEY = {};
  UNITS.forEach(function (u) { BY_KEY[u.key] = u; });

  var CHIPS = [
    { key: 'add', label: '덧셈' },
    { key: 'sub', label: '뺄셈' },
    { key: 'addsub', label: '섞어서' },
    { key: 'mul', label: '곱셈' },
    { key: 'div', label: '나눗셈' },
    { key: 'mixed', label: '혼합' }
  ];

  /* 단원별로 다른 연산 유형 칩 — 그 단원에 맞는 것만 보여 준다 */
  var UNIT_CHIPS = {
    gcdlcm: [{ key: 'gcd', label: '최대공약수' }, { key: 'lcm', label: '최소공배수' }, { key: 'gcdlcm', label: '섞어서' }],
    ratio: [{ key: 'ratio_dec', label: '비율(소수)' }, { key: 'ratio_frac', label: '비율(분수)' }, { key: 'percent', label: '백분율' }, { key: 'ratioall', label: '섞어서' }],
    prop: [{ key: 'prop_eq', label: '비례식' }, { key: 'prop_share', label: '비례배분' }, { key: 'propall', label: '섞어서' }],
    circle: [{ key: 'circle_round', label: '원주' }, { key: 'circle_area', label: '넓이' }, { key: 'circleall', label: '섞어서' }]
  };

  function chipsFor(u) {
    if (!u) return CHIPS;
    return UNIT_CHIPS[u.base.kind] || CHIPS;
  }
  function chipLabel(key) {
    var all = CHIPS.concat(UNIT_CHIPS.gcdlcm, UNIT_CHIPS.ratio, UNIT_CHIPS.prop, UNIT_CHIPS.circle), out = '';
    all.forEach(function (c) { if (c.key === key) out = c.label; });
    return out;
  }

  /* 문제 형태 — 가로·세로 둘 다 되는 자연수 사칙연산 단원만 */
  function formAllowed(u) {
    if (!u) return false;
    var k = u.base.kind;
    if (k === 'addsub') return true;
    if (k === 'mul') return u.base.form !== 'table';
    if (k === 'div') return true;
    if (k === 'muldiv') return true;
    return false;
  }
  function formLabel(sel) {
    var f = sel && sel.form;
    return f === 'h' ? '가로셈' : (f === 'mix' ? '섞어서' : '세로셈');
  }
  /** 단원의 형태 표시 — "세로셈 · 3자리" 처럼 앞의 형태만 골라진 값으로 */
  function fmtFor(sel, u) {
    u = u || unit(sel && sel.unitKey);
    if (!u) return '';
    if (!formAllowed(u)) return u.fmt;
    var i = u.fmt.indexOf(' · ');
    var rest = i >= 0 ? u.fmt.slice(i + 3) : u.fmt;
    return formLabel(sel) + ' · ' + rest;
  }

  var SEMESTERS = ['1학기', '2학기', '1·2학기'];
  var GRADES = [1, 2, 3, 4, 5, 6];

  var DEFAULT = {
    grade: 3, semester: '1학기', unitKey: 'g3-1-add',
    op: 'addsub', carry: 'with', rem: 'mix'
  };

  function unit(key) { return BY_KEY[key] || null; }

  function unitSemesterText(u, semester) {
    if (semester === '1학기' || semester === '2학기') return semester;
    return u.term === 'both' ? '1·2학기' : u.term;
  }

  /** 선택한 학년·학기에 나오는 단원 목록 */
  function unitsFor(grade, semester) {
    return UNITS.filter(function (u) {
      if (u.grade !== grade) return false;
      if (semester === '1·2학기') return true;
      return u.term === semester || u.term === 'both';
    });
  }

  /** 한 단원을 3일 연속 통과했을 때 이어서 볼 단원 — 같은 학기 목록 다음, 없으면 전체 순서 다음 */
  function nextUnit(sel) {
    sel = sel || {};
    var cur = unit(sel.unitKey);
    if (!cur) return null;
    var list = unitsFor(sel.grade || cur.grade, sel.semester || '1·2학기');
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === cur.key) {
        if (i < list.length - 1) return list[i + 1];
        break;
      }
    }
    for (var j = 0; j < UNITS.length - 1; j++) {
      if (UNITS[j].key === cur.key) return UNITS[j + 1];
    }
    return null;
  }

  /** 다음 단원으로 옮길 때의 선택 값 (학년·학기까지 그 단원에 맞춘다) */
  function nextSel(sel) {
    var nx = nextUnit(sel);
    if (!nx) return null;
    var sem = (sel && sel.semester) || '1·2학기';
    if (sem !== '1·2학기') {
      var list = unitsFor(nx.grade, sem), has = false;
      for (var i = 0; i < list.length; i++) if (list[i].key === nx.key) has = true;
      if (!has) sem = nx.term === 'both' ? '1·2학기' : nx.term;
    }
    return defaultsFor(nx.grade, sem, nx.key, sel);
  }

  /** 학년·학기·단원·유형을 고를 때 기본 선택으로 맞출 값 */
  function defaultsFor(grade, semester, unitKey, prev) {
    var list = unitsFor(grade, semester);
    var u = null;
    for (var i = 0; i < list.length; i++) if (list[i].key === unitKey) u = list[i];
    if (!u) u = list[0];
    var op = u.def;
    if (prev && u.ops.indexOf(prev.op) >= 0) op = prev.op;
    var carry = 'with';
    if (prev && (prev.carry === 'with' || prev.carry === 'mix' || prev.carry === 'none')) carry = prev.carry;
    var rem = 'mix';
    if (prev && (prev.rem === 'with' || prev.rem === 'mix' || prev.rem === 'none')) rem = prev.rem;
    var form = 'v';
    if (prev && (prev.form === 'v' || prev.form === 'h' || prev.form === 'mix')) form = prev.form;
    return { grade: grade, semester: semester, unitKey: u.key, op: op, carry: carry, rem: rem, form: form };
  }

  function carryMode(sel, u) {
    if (u.base.lockCarry) return u.base.lockCarry;
    return sel.carry || 'with';
  }

  function typeShort(sel) {
    var u = unit(sel.unitKey);
    if (!u) return '';
    var t = u.type;
    if (u.typeByOp && u.typeByOp[sel.op]) t = u.typeByOp[sel.op];
    if (u.base.kind === 'gcdlcm') {
      return sel.op === 'gcd' ? '최대공약수 구하기' : sel.op === 'lcm' ? '최소공배수 구하기' : '최대공약수 · 최소공배수';
    }
    if (u.base.kind === 'ratio') {
      return sel.op === 'percent' ? '백분율 구하기' : sel.op === 'ratio_frac' ? '비율(분수) 구하기' : sel.op === 'ratio_dec' ? '비율(소수) 구하기' : '비율 · 백분율';
    }
    if (u.base.kind === 'prop') {
      return sel.op === 'prop_eq' ? '비례식 빈 칸' : sel.op === 'prop_share' ? '비례배분' : '비례식 · 비례배분';
    }
    if (u.base.kind === 'circle') {
      return sel.op === 'circle_round' ? '원주 구하기' : sel.op === 'circle_area' ? '원의 넓이 구하기' : '원주 · 원의 넓이';
    }
    if (u.base.kind === 'addsub' || u.base.kind === 'addsub1' || u.base.kind === 'dec' || u.base.kind === 'frac') {
      if (sel.op === 'add' && t.indexOf('덧셈과 뺄셈') >= 0) t = t.replace('덧셈과 뺄셈', '덧셈');
      else if (sel.op === 'sub' && t.indexOf('덧셈과 뺄셈') >= 0) t = t.replace('덧셈과 뺄셈', '뺄셈');
    } else if (u.base.kind === 'muldiv' && sel.op === 'mixed') {
      t = u.type;
    }
    return t;
  }

  function typeFull(sel) {
    var u = unit(sel.unitKey);
    if (!u) return '';
    var t = typeShort(sel);
    if (u.base.kind === 'addsub' && !u.base.oneDigit) {
      var cm = carryMode(sel, u);
      if (cm === 'with') t += ' (받아올림·내림 있음)';
      else if (cm === 'none') t += ' (받아올림·내림 없음)';
      else t += ' (받아올림·내림 섞어서)';
    } else if (u.base.kind === 'addsub' && u.base.oneDigit && u.opt === 'carry') {
      var cm2 = carryMode(sel, u);
      if (cm2 === 'with') t += ' (받아올림·내림 있음)';
      else if (cm2 === 'none') t += ' (받아올림·내림 없음)';
      else t += ' (받아올림·내림 섞어서)';
    } else if (u.base.kind === 'div' || (u.base.kind === 'muldiv' && (sel.op === 'div' || sel.op === 'mixed'))) {
      if (sel.op === 'div' || sel.op === 'mixed') {
        var rm = sel.rem || 'mix';
        if (rm === 'with') t += ' · 나머지 있음';
        else if (rm === 'none') t += ' · 나머지 없음';
        else t += ' · 나머지 있음/없음';
      }
    }
    return t;
  }

  function optTag(sel) {
    var u = unit(sel.unitKey);
    if (!u) return '';
    if (u.opt === 'carry') {
      var cm = carryMode(sel, u);
      return '받아올림·내림 ' + (cm === 'with' ? '포함' : cm === 'none' ? '미포함' : '섞어서');
    }
    if (u.opt === 'rem' && (sel.op === 'div' || sel.op === 'mixed' || u.base.kind === 'div')) {
      var rm = sel.rem || 'mix';
      return rm === 'with' ? '나머지 있음' : rm === 'none' ? '나머지 없음' : '나머지 있음/없음';
    }
    var c = null;
    CHIPS.concat(UNIT_CHIPS.gcdlcm, UNIT_CHIPS.ratio, UNIT_CHIPS.prop, UNIT_CHIPS.circle).forEach(function (ch) { if (ch.key === sel.op) c = ch; });
    return c ? c.label : '';
  }

  function letterFor(sel) {
    var u = unit(sel.unitKey);
    if (!u) return 'A';
    var k = u.base.kind;
    if (k === 'addsub' || k === 'addsub1') return 'A';
    if (k === 'div') return 'B';
    if (k === 'mul') return 'C';
    if (k === 'gcdlcm') return 'E';
    if (k === 'ratio') return 'F';
    if (k === 'prop') return 'G';
    if (k === 'circle') return 'H';
    return 'D';
  }

  M.CURRICULUM = {
    UNITS: UNITS, BY_KEY: BY_KEY, CHIPS: CHIPS, SEMESTERS: SEMESTERS, GRADES: GRADES, DEFAULT: DEFAULT,
    unit: unit, unitsFor: unitsFor, nextUnit: nextUnit, nextSel: nextSel,
    defaultsFor: defaultsFor, carryMode: carryMode,
    typeShort: typeShort, typeFull: typeFull, optTag: optTag, letterFor: letterFor,
    chipsFor: chipsFor, chipLabel: chipLabel, formAllowed: formAllowed, formLabel: formLabel, fmtFor: fmtFor,
    unitSemesterText: unitSemesterText
  };
})();
