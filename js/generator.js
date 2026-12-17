/* 11math · 10·10·10 연산 — 시드 기반 문제 생성기
   같은 문제번호(code) → 같은 시드(seed) → 어느 기기에서 열어도 똑같은 30문제.
   문제 모양
     { k:'v',  a:348, o:'+', b:275, ans:623 }          세로셈 덧셈·뺄셈·곱셈
     { k:'h',  e:'12 + 3 × 4', ans:24 }                가로셈 (곱셈구구·혼합·소수)
     { k:'h',  e:'3/8 + 2/8', ans:5, suf:'/8', fr:1 }  분수 (분모는 그대로, 분자만 답)
     { k:'dv', dvd:84, dvs:3, q:28, r:0 }              나눗셈 세로셈 (몫 q, 나머지 r)
*/
(function () {
  'use strict';

  var M = (window.M11 = window.M11 || {});
  var C = M.CURRICULUM;

  /* ------------------------------------------------------------ RNG */
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function ri(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

  function hasCarryAdd(a, b) {
    while (a > 0 || b > 0) {
      if ((a % 10) + (b % 10) >= 10) return true;
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return false;
  }

  function hasBorrowSub(a, b) {
    var borrow = 0, any = false;
    while (a > 0 || b > 0) {
      var da = a % 10, db = b % 10;
      if (da - borrow < db) { borrow = 1; any = true; }
      else borrow = 0;
      a = Math.floor(a / 10); b = Math.floor(b / 10);
    }
    return any;
  }

  /* ------------------------------------------------- addsub (세로셈) */
  function genAdd(rng, digits, mode) {
    var hi = Math.pow(10, digits) - 1, lo = Math.pow(10, digits - 1);
    for (var t = 0; t < 4000; t++) {
      var a = ri(rng, lo, hi), b = ri(rng, lo, hi);
      var s = a + b;
      if (s > hi) continue;
      var hc = hasCarryAdd(a, b);
      if (mode === 'with' && !hc) continue;
      if (mode === 'none' && hc) continue;
      return { a: a, b: b, ans: s };
    }
    return { a: lo, b: lo, ans: lo + lo };
  }

  function genSub(rng, digits, mode) {
    var hi = Math.pow(10, digits) - 1, lo = Math.pow(10, digits - 1);
    for (var t = 0; t < 4000; t++) {
      var a = ri(rng, lo + 1, hi), b = ri(rng, lo, a - 1);
      if (a - b < lo) continue;
      var hb = hasBorrowSub(a, b);
      if (mode === 'with' && !hb) continue;
      if (mode === 'none' && hb) continue;
      return { a: a, b: b, ans: a - b };
    }
    return { a: hi, b: lo, ans: hi - lo };
  }

  function genAddOneDigitB(rng, digits, mode) {
    var hi = Math.pow(10, digits) - 1, lo = Math.pow(10, digits - 1);
    for (var t = 0; t < 4000; t++) {
      var a = ri(rng, lo, hi - 1), b = ri(rng, 1, 9);
      if (a + b > hi) continue;
      var hc = (a % 10) + b >= 10;
      if (mode === 'with' && !hc) continue;
      if (mode === 'none' && hc) continue;
      return { a: a, b: b, ans: a + b };
    }
    return { a: lo, b: 1, ans: lo + 1 };
  }

  function genSubOneDigitB(rng, digits, mode) {
    var hi = Math.pow(10, digits) - 1, lo = Math.pow(10, digits - 1);
    for (var t = 0; t < 4000; t++) {
      var a = ri(rng, lo + 9, hi), b = ri(rng, 1, 9);
      if (a - b < lo) continue;
      var hb = (a % 10) < b;
      if (mode === 'with' && !hb) continue;
      if (mode === 'none' && hb) continue;
      return { a: a, b: b, ans: a - b };
    }
    return { a: lo + 9, b: 1, ans: lo + 8 };
  }

  /* --------------------------------------------------- 한 자리 수 (가로) */
  function genSmall(rng, op) {
    if (op === 'add') {
      var a = ri(rng, 1, 8), b = ri(rng, 1, 9 - a);
      return { k: 'h', e: a + ' + ' + b, ans: a + b };
    }
    var x = ri(rng, 2, 9), y = ri(rng, 1, x - 1);
    return { k: 'h', e: x + ' − ' + y, ans: x - y };
  }

  /* ------------------------------------------------------------- mul */
  function genMul(rng, form) {
    var a, b;
    if (form === 'table') {
      a = ri(rng, 2, 9); b = ri(rng, 1, 9);
      return { k: 'h', e: a + ' × ' + b, ans: a * b };
    }
    if (form === '2x1') { a = ri(rng, 11, 99); b = ri(rng, 2, 9); }
    else if (form === '3x1') { a = ri(rng, 111, 999); b = ri(rng, 2, 9); }
    else if (form === '2x2') { a = ri(rng, 12, 99); b = ri(rng, 11, 99); }
    else if (form === '3x2') { a = ri(rng, 112, 989); b = ri(rng, 12, 98); }
    else if (form === '4x2') { a = ri(rng, 1112, 9789); b = ri(rng, 12, 98); }
    else { a = ri(rng, 12, 99); b = ri(rng, 2, 9); }
    return { k: 'v', a: a, o: '×', b: b, ans: a * b };
  }

  /* ------------------------------------------------------------- div */
  function genDiv(rng, form, remMode) {
    var lo, hi, dlo, dhi;
    if (form === '2x1') { lo = 10; hi = 99; dlo = 2; dhi = 9; }
    else if (form === '3x1') { lo = 100; hi = 999; dlo = 2; dhi = 9; }
    else if (form === '3x2') { lo = 100; hi = 999; dlo = 11; dhi = 49; }
    else if (form === '4x2') { lo = 1000; hi = 9999; dlo = 12; dhi = 49; }
    else { lo = 10; hi = 99; dlo = 2; dhi = 9; }
    for (var t = 0; t < 4000; t++) {
      var dvs = ri(rng, dlo, dhi), dvd, q, r;
      if (remMode === 'none') {
        var qmin = Math.ceil(lo / dvs), qmax = Math.floor(hi / dvs);
        if (qmax < qmin + 1) continue;
        q = ri(rng, Math.max(qmin, 2), qmax);
        dvd = q * dvs; r = 0;
      } else {
        dvd = ri(rng, lo, hi); q = Math.floor(dvd / dvs); r = dvd % dvs;
        if (q < 2) continue;
        if (remMode === 'with' && r === 0) continue;
      }
      if (q < 2) continue;
      return { k: 'dv', dvd: dvd, dvs: dvs, q: q, r: r };
    }
    // fallback
    var dv = dlo; var dv2 = dv * 3;
    return { k: 'dv', dvd: dv2, dvs: dv, q: 3, r: 0 };
  }

  /* ----------------------------------------------------------- mixed */
  function genMixed(rng) {
    var forms = [1, 2, 3, 4, 5, 6, 7, 8];
    var f = pick(rng, forms), a, b, c, ans, e;
    if (f === 1) { // a + b × c
      a = ri(rng, 110, 480); b = ri(rng, 12, 29); c = ri(rng, 2, 9);
      ans = a + b * c; e = a + ' + ' + b + ' × ' + c;
    } else if (f === 2) { // a × b + c
      a = ri(rng, 12, 38); b = ri(rng, 2, 9); c = ri(rng, 11, 89);
      ans = a * b + c; e = a + ' × ' + b + ' + ' + c;
    } else if (f === 3) { // a × b − c
      a = ri(rng, 13, 39); b = ri(rng, 3, 9); c = ri(rng, 11, Math.min(89, a * b - 5));
      ans = a * b - c; e = a + ' × ' + b + ' − ' + c;
    } else if (f === 4) { // (a + b) × c
      a = ri(rng, 12, 48); b = ri(rng, 12, 48); c = ri(rng, 2, 9);
      ans = (a + b) * c; e = '(' + a + ' + ' + b + ') × ' + c;
    } else if (f === 5) { // (a − b) × c
      a = ri(rng, 42, 98); b = ri(rng, 11, a - 10); c = ri(rng, 2, 9);
      ans = (a - b) * c; e = '(' + a + ' − ' + b + ') × ' + c;
    } else if (f === 6) { // a ÷ b + c
      b = ri(rng, 2, 9); var q1 = ri(rng, 2, 14); a = q1 * b; c = ri(rng, 11, 59);
      ans = q1 + c; e = a + ' ÷ ' + b + ' + ' + c;
    } else if (f === 7) { // a ÷ b × c
      b = ri(rng, 2, 9); var q2 = ri(rng, 3, 14); a = q2 * b; c = ri(rng, 2, 9);
      ans = q2 * c; e = a + ' ÷ ' + b + ' × ' + c;
    } else { // a + b ÷ c
      c = ri(rng, 2, 9); var q3 = ri(rng, 3, 15); b = q3 * c; a = ri(rng, 11, 79);
      ans = a + q3; e = a + ' + ' + b + ' ÷ ' + c;
    }
    return { k: 'h', e: e, ans: ans };
  }

  /* --------------------------------------------------------- decimal */
  function fmtFix(v, p) {
    var s = String(Math.abs(v));
    if (p > 0) {
      while (s.length <= p) s = '0' + s;
      s = s.slice(0, -p) + '.' + s.slice(-p);
    }
    return s;
  }
  function fmtTrim(v, p) {
    var s = fmtFix(v, p);
    if (p > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  function genDec(rng, form, op) {
    if (form === 'addsub') {
      if (op === 'add') {
        for (var t = 0; t < 500; t++) {
          var p = pick(rng, [1, 2]);
          var lim = p === 1 ? 999 : 9999;
          var A = ri(rng, p === 1 ? 15 : 150, lim), B = ri(rng, p === 1 ? 15 : 150, lim);
          if (A + B > lim) continue;
          return { k: 'h', e: fmtFix(A, p) + ' + ' + fmtFix(B, p), ans: fmtTrim(A + B, p), dec: 1 };
        }
      }
      var p2 = pick(rng, [1, 2]);
      var lim2 = p2 === 1 ? 999 : 9999;
      var A2 = ri(rng, p2 === 1 ? 30 : 300, lim2), B2 = ri(rng, p2 === 1 ? 15 : 150, A2 - 1);
      return { k: 'h', e: fmtFix(A2, p2) + ' − ' + fmtFix(B2, p2), ans: fmtTrim(A2 - B2, p2), dec: 1 };
    }
    if (form === 'mul') {
      var A3 = ri(rng, 2, 99), n = ri(rng, 2, 9);
      return { k: 'h', e: fmtFix(A3, 1) + ' × ' + n, ans: fmtTrim(A3 * n, 1), dec: 1 };
    }
    if (form === 'mul2') {
      var A4 = ri(rng, 2, 99), B4 = ri(rng, 2, 99);
      return { k: 'h', e: fmtFix(A4, 1) + ' × ' + fmtFix(B4, 1), ans: fmtTrim(A4 * B4, 2), dec: 1 };
    }
    if (form === 'div') {
      var Q = ri(rng, 3, 120), d = ri(rng, 2, 9);
      var Dvd = Q * d; // 소수 첫째 자리까지
      return { k: 'h', e: fmtTrim(Dvd, 1) + ' ÷ ' + d, ans: fmtTrim(Q, 1), dec: 1 };
    }
    // div2: 소수 ÷ 소수 → 답은 자연수
    var D5 = pick(rng, [2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 24, 25, 35]);
    var q5 = ri(rng, 2, 12);
    var dvd5 = q5 * D5;
    return { k: 'h', e: fmtTrim(dvd5, 1) + ' ÷ ' + fmtTrim(D5, 1), ans: String(q5), dec: 1 };
  }

  /* ---------------------------------------------------------- fraction */
  /* 답은 ansN/ansD (약분 전 그대로) 로 두고, 채점은 값의 동치로 한다.
     예) 3/8 + 2/8 → 5/8, 6/8 ÷ 3 → 6/24(=1/4) */
  function genFrac(rng, form, op) {
    if (form === 'addsub') {
      var d = ri(rng, 3, 12), a, b;
      if (op === 'add') {
        a = ri(rng, 1, d - 1); b = ri(rng, 1, Math.max(1, d - a));
        return { k: 'h', e: a + '/' + d + ' + ' + b + '/' + d, ansN: a + b, ansD: d, fr: 1 };
      }
      a = ri(rng, 2, d - 1); b = ri(rng, 1, a - 1);
      return { k: 'h', e: a + '/' + d + ' − ' + b + '/' + d, ansN: a - b, ansD: d, fr: 1 };
    }
    if (form === 'mul') {
      // (분수) × (자연수) — 답이 1을 넘지 않게 (대분수 입력 없이 기약분수로 답할 수 있게)
      var d2 = ri(rng, 3, 12), a2 = ri(rng, 1, Math.max(1, Math.floor(d2 / 2)));
      var n2 = ri(rng, 2, Math.min(5, Math.max(2, Math.floor(d2 / a2))));
      return { k: 'h', e: a2 + '/' + d2 + ' × ' + n2, ansN: a2 * n2, ansD: d2, fr: 1 };
    }
    if (form === 'div') {
      // (분수) ÷ (자연수)
      var d3 = ri(rng, 3, 12), a3 = ri(rng, 1, d3 - 1), n3 = ri(rng, 2, 6);
      return { k: 'h', e: a3 + '/' + d3 + ' ÷ ' + n3, ansN: a3, ansD: d3 * n3, fr: 1 };
    }
    // div2: (분수) ÷ (분수) — 둘 다 진분수, 몫도 1보다 작게 (기약분수로 답할 수 있게)
    var dB = ri(rng, 2, 9), bB = ri(rng, 1, dB - 1);
    var dA = ri(rng, 2, 9), aA = 0;
    var maxA = Math.min(dA - 1, Math.floor((dA * bB - 1) / dB));
    if (maxA >= 1) aA = ri(rng, 1, maxA);
    else { dA = dB + 1; aA = ri(rng, 1, Math.min(dA - 1, bB)); }
    return { k: 'h', e: aA + '/' + dA + ' ÷ ' + bB + '/' + dB, ansN: aA * dB, ansD: dA * bB, fr: 1 };
  }

  /* ------------------------------------------------- problem of one */
  function resolveOp(u, sel, rng) {
    if (sel.op === 'addsub') return rng() < 0.5 ? 'add' : 'sub';
    if (sel.op === 'mixed') return u.base.kind === 'muldiv' ? (rng() < 0.5 ? 'mul' : 'div') : 'mixed';
    return sel.op;
  }

  function makeProblem(u, sel, rng) {
    var kind = u.base.kind, op = resolveOp(u, sel, rng), p = null;
    var carry = C.carryMode(sel, u);
    var rem = sel.rem === 'with' || sel.rem === 'none' ? sel.rem : 'mix';

    if (kind === 'addsub1') {
      return genSmall(rng, op);
    }
    if (kind === 'addsub') {
      var d = u.base.digits;
      if (u.base.oneDigit) {
        if (op === 'add') { var r1 = genAddOneDigitB(rng, d, carry); p = { k: 'v', a: r1.a, o: '+', b: r1.b, ans: r1.ans }; }
        else { var r2 = genSubOneDigitB(rng, d, carry); p = { k: 'v', a: r2.a, o: '−', b: r2.b, ans: r2.ans }; }
      } else {
        if (op === 'add') { var r3 = genAdd(rng, d, carry); p = { k: 'v', a: r3.a, o: '+', b: r3.b, ans: r3.ans }; }
        else { var r4 = genSub(rng, d, carry); p = { k: 'v', a: r4.a, o: '−', b: r4.b, ans: r4.ans }; }
      }
      return p;
    }
    if (kind === 'mul') return genMul(rng, u.base.form);
    if (kind === 'div') return genDiv(rng, u.base.form, rem);
    if (kind === 'muldiv') {
      if (op === 'mul') return genMul(rng, u.base.big ? '4x2' : '3x2');
      return genDiv(rng, u.base.big ? '4x2' : '3x2', rem);
    }
    if (kind === 'mixed') return genMixed(rng);
    if (kind === 'dec') return genDec(rng, u.base.form, op);
    if (kind === 'frac') return genFrac(rng, u.base.form, op);
    return null;
  }

  function pkey(p) {
    if (p.k === 'v') return 'v|' + p.a + p.o + p.b;
    if (p.k === 'h') return 'h|' + p.e;
    return 'dv|' + p.dvd + '/' + p.dvs + '=' + p.q + ',' + p.r;
  }

  /** 시드 → 30문제 (1~30번) */
  function generateProblems(cfg) {
    var u = C.unit(cfg.unitKey);
    if (!u) throw new Error('없는 단원: ' + cfg.unitKey);
    var rng = mulberry32((cfg.seed >>> 0) || 1);
    var out = [], seen = {}, guard = 0;
    while (out.length < 30 && guard < 12000) {
      guard++;
      var p = makeProblem(u, cfg, rng);
      if (!p) continue;
      var k = pkey(p);
      if (seen[k]) continue;
      seen[k] = 1;
      p.no = out.length + 1;
      out.push(p);
    }
    if (out.length < 30) throw new Error('문제를 30개 만들지 못했어요 (' + u.key + ')');
    return out;
  }

  /* --------------------------------------------------- 보기·채점 도우미 */
  function stmt(p) {
    if (p.k === 'v') return p.a + ' ' + p.o + ' ' + p.b;
    if (p.k === 'h') return p.e;
    if (p.k === 'dv') return p.dvd + ' ÷ ' + p.dvs;
    return '';
  }

  function answerOf(p) {
    if (p.k === 'dv') return { q: String(p.q), r: String(p.r) };
    if (p.k === 'h' && p.fr) { var f = fracOf(p); return f[0] + '/' + f[1]; }
    return String(p.ans);
  }

  function normInt(s) {
    s = String(s == null ? '' : s).trim();
    if (!/^\d{1,7}$/.test(s)) return null;
    return parseInt(s, 10);
  }

  /** '3/4' 또는 '2' → [분자, 분모] (값의 동치 비교용) */
  function parseFrac(s) {
    s = String(s == null ? '' : s).trim();
    var m = /^(\d{1,4})\s*\/\s*(\d{1,4})$/.exec(s);
    if (m) {
      var n = +m[1], d = +m[2];
      return d ? [n, d] : null;
    }
    m = /^(\d{1,7})$/.exec(s);
    if (m) return [+m[1], 1];
    return null;
  }
  function fracEq(a, b) { return a && b && a[1] && b[1] && a[0] * b[1] === b[0] * a[1]; }
  function fracOf(p) {
    if (p.ansN != null && p.ansD != null) return [p.ansN, p.ansD];
    if (p.suf) return [p.ans, parseInt(String(p.suf).replace('/', ''), 10)];
    return [p.ans, 1];
  }

  function check(p, input) {
    if (p.k === 'dv') {
      var q = normInt(input && input.q);
      if (q === null || q !== p.q) return false;
      var rs = String((input && input.r) || '').trim();
      var r = rs === '' ? 0 : normInt(rs);
      return r === p.r;
    }
    var s = String(input == null ? '' : input).trim();
    if (s === '') return false;
    if (p.k === 'h' && p.dec) {
      if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return false;
      var v = parseFloat(s);
      return Math.abs(v - parseFloat(p.ans)) < 1e-6;
    }
    if (p.k === 'h' && p.fr) {
      var got = null;
      if (s.indexOf('/') >= 0) got = parseFrac(s);
      else {
        var only = normInt(s);
        if (only === null) return false;
        // 새 문제는 자연수 답, 예전 문제지(ans + '/8')는 분자만 쓴 것으로 본다
        got = (p.ansN != null) ? [only, 1] : [only, p.suf ? parseInt(String(p.suf).replace('/', ''), 10) : 1];
      }
      return !!got && fracEq(got, fracOf(p));
    }
    var n = normInt(s);
    return n !== null && n === p.ans;
  }

  /** 답안 칸에 보여 줄 글자 */
  function display(p, val) {
    val = String(val == null ? '' : val);
    if (p.k === 'h' && p.dec) return val;
    return val;
  }

  M.GEN = {
    hashSeed: hashSeed, mulberry32: mulberry32, generateProblems: generateProblems,
    stmt: stmt, answerOf: answerOf, check: check, normInt: normInt, display: display,
    parseFrac: parseFrac, fracEq: fracEq, fracOf: fracOf
  };
})();
