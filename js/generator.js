/* 11math · 10·10·10 연산 — 시드 기반 문제 생성기 (v1.1.0 · 348스텝)
   같은 문제번호(code) → 같은 시드(seed) → 어느 기기에서 열어도 똑같은 30문제.

   문제 모양 (화면·인쇄·채점이 함께 읽는 약속)
     { k:'v',  a:348, o:'+', b:275, ans:623 }            세로셈 덧셈·뺄셈·곱셈
     { k:'h',  e:'12 + 3 × 4', ans:24 }                  가로셈 (혼합·구구단·비율·도형)
     { k:'h',  e:'3/8 + 2/8', ansN:5, ansD:8, fr:1 }     분수 (답을 분수로)
     { k:'h',  e:'0.3 + 1.25', ans:'1.55', dec:1 }       소수 (값 비교)
     { k:'dv', dvd:84, dvs:3, q:28, r:0 }                나눗셈 (몫 q, 나머지 r)
     p.suf  : 답 뒤에 붙는 단위 ('%','cm','°' …)
     p.note : 문제 아래 작은 조건 ('반올림하여 소수 첫째 자리까지' …)
     p.two  : 한 줄에 다 들어가지 않는 긴 문장 문제 (인쇄지 두 줄)
     p.f    : 세로셈(v)·가로셈(h) — '섞어서'를 고르면 문제마다 다르다

   설계서(work/bappa_curriculum_spec.md) 1.2 생성기 18종을 그대로 옮기고,
   v1.0.0 의 예전 생성기 12종(addsub·mul·div·mixed·dec·frac·gcdlcm·ratio·prop·circle)은
   예전 단원(Legacy) 호환을 위해 그대로 남긴다.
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
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ------------------------------------------------- 수 도우미 */
  function digitsArr(n) {
    var out = [], s = String(Math.abs(n));
    for (var i = s.length - 1; i >= 0; i--) out.push(+s[i]);
    return out;
  }
  function nDigits(n) { return String(Math.abs(n)).length; }
  function gcdOf(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function lcmOf(a, b) { return (a / gcdOf(a, b)) * b; }

  /** 덧셈 받아올림 — 자리별 (설계서 1.2 carry 정의) */
  function carryAdd(a, b) {
    var da = digitsArr(a), db = digitsArr(b), n = Math.max(da.length, db.length);
    var c = 0, count = 0, cols = [];
    for (var i = 0; i < n; i++) {
      var s = (da[i] || 0) + (db[i] || 0) + c;
      c = s >= 10 ? 1 : 0;
      if (c) { count++; cols.push(i); }
    }
    return { count: count, cols: cols };
  }

  /** 뺄셈 받아내림 — 빌려야만 뺄 수 있는 자리 수 */
  function borrowSub(a, b) {
    var da = digitsArr(a), db = digitsArr(b), n = Math.max(da.length, db.length);
    var borrow = 0, count = 0, cols = [];
    for (var i = 0; i < n; i++) {
      var d = (da[i] || 0) - borrow;
      if (d < (db[i] || 0)) { borrow = 1; count++; cols.push(i); }
      else borrow = 0;
    }
    return { count: count, cols: cols };
  }

  /** 곱셈 받아올림 — 부분곱마다 이어지는 올림 횟수 (마지막 남은 수는 세지 않는다) */
  function carryMul(a, b) {
    var da = digitsArr(a), db = digitsArr(b);
    var count = 0, cols = [];
    for (var i = 0; i < db.length; i++) {
      var d = db[i];
      if (!d) continue;
      var c = 0;
      for (var j = 0; j < da.length; j++) {
        var s = da[j] * d + c;
        if (s >= 10) { c = Math.floor(s / 10); count++; cols.push(j + i); }
        else c = 0;
      }
    }
    return { count: count, cols: cols };
  }

  /** 값 범위를 3등분 — 1묶음(1~10번)은 쉽게, 3묶음(21~30번)은 어렵게 (설계서 1.4·1.5) */
  function thirds(lo, hi, band) {
    if (hi <= lo) return [lo, hi];
    var n = hi - lo + 1;
    if (n <= 3) return band >= 2 ? [hi, hi] : [lo + band, lo + band];
    var step = n / 3;
    var a = Math.round(lo + step * band);
    var b = band === 2 ? hi : Math.round(lo + step * (band + 1)) - 1;
    a = clamp(a, lo, hi); b = clamp(b, a, hi);
    return [a, b];
  }

  /** 스펙 값 → 이 묶음에서 쓸 [lo,hi] */
  function spanOf(spec, band) {
    if (typeof spec === 'number') return [spec, spec];
    if (Array.isArray(spec)) {
      if (spec.length === 2 && typeof spec[0] === 'number' && typeof spec[1] === 'number') {
        return band < 0 ? [spec[0], spec[1]] : thirds(spec[0], spec[1], band);
      }
      return null;
    }
    if (spec && typeof spec === 'object' && spec.range) {
      return band < 0 ? [spec.range[0], spec.range[1]] : thirds(spec.range[0], spec.range[1], band);
    }
    return null;
  }
  /** 숫자·범위 → 이 묶음의 값 */
  function valOf(rng, spec, band) {
    if (typeof spec === 'number') return spec;
    var sp = spanOf(spec, band);
    if (sp) return ri(rng, sp[0], sp[1]);
    if (Array.isArray(spec)) return pick(rng, spec);
    return spec;
  }
  /** 자릿수(d) 또는 범위 → 이 묶음의 값 */
  function numOf(rng, spec, band) {
    if (typeof spec === 'number') {
      if (spec <= 1) return ri(rng, 1, 9);
      var lo = Math.pow(10, spec - 1), hi = Math.pow(10, spec) - 1;
      var sp = band < 0 ? [lo, hi] : thirds(lo, hi, band);
      return ri(rng, sp[0], sp[1]);
    }
    return valOf(rng, spec, band);
  }

  function numStr(intVal, places) {
    var neg = intVal < 0;
    var s = String(Math.abs(intVal));
    if (places > 0) {
      while (s.length <= places) s = '0' + s;
      s = s.slice(0, -places) + '.' + s.slice(-places);
      s = s.replace(/0+$/, '').replace(/\.$/, '');
      if (s === '') s = '0';
    }
    return (neg ? '-' : '') + s;
  }
  function placesStr(intVal, places) {
    var s = String(Math.abs(intVal));
    if (places > 0) {
      while (s.length <= places) s = '0' + s;
      s = s.slice(0, -places) + '.' + s.slice(-places);
    }
    return (intVal < 0 ? '-' : '') + s;
  }

  /* 덧셈·뺄셈의 자리올림/내림을 소수 자리까지 세기 */
  function carryAddScaled(a, b) { return carryAdd(a, b); }
  function borrowSubScaled(a, b) { return borrowSub(a, b); }

  /* 분수 값 */
  function F(n, d) { return { n: n, d: d }; }
  function fAdd(x, y) { return F(x.n * y.d + y.n * x.d, x.d * y.d); }
  function fSub(x, y) { return F(x.n * y.d - y.n * x.d, x.d * y.d); }
  function fMul(x, y) { return F(x.n * y.n, x.d * y.d); }
  function fDiv(x, y) { return F(x.n * y.d, x.d * y.n); }
  function fVal(x) { return x.n / x.d; }
  function fRed(x) { var g = gcdOf(x.n, x.d); return F(x.n / g, x.d / g); }
  function fStr(x) {
    if (x.d === 1) return String(x.n);
    return x.n + '/' + x.d;
  }
  /** 대분수·진분수 표기 (문제 식에 쓸 때) */
  function mixedStr(w, n, d) {
    if (!w) return n + '/' + d;
    if (!n) return String(w);
    return w + ' ' + n + '/' + d;
  }

  /* --------------------------------------------------------- 문제 모양 */
  function V(p, form, rng) {
    // p: {a,o,b,ans}
    if (form === 'h') return { k: 'h', e: p.a + ' ' + p.o + ' ' + p.b, ans: p.ans };
    p.k = 'v';
    p.f = form === 'mix' ? (rng() < 0.5 ? 'h' : 'v') : 'v';
    // 섞어서에서 가로셈으로 뽑힌 문제도 식(e)을 같이 남긴다 — 어린이 모드 가로셈 식에 그대로 쓴다
    if (p.f === 'h') p.e = p.a + ' ' + p.o + ' ' + p.b;
    return p;
  }
  function H(e, ans) { return { k: 'h', e: e, ans: ans }; }

  /* ================================================================ INT_ADD */
  function gIntAdd(rng, P, band) {
    var form = P.form || 'v';
    var wantCarry = P.carry != null ? P.carry : null;
    var wantCols = P.carryCols || null;
    var carryNA = (P.sumMin === 10 && P.sumMax === 10);
    for (var t = 0; t < 4000; t++) {
      var a, b;
      if (P.zeroEither && rng() < 0.8) {
        var r = rng();
        if (r < 0.5) { a = 0; b = numOf(rng, P.b, band); }
        else { b = 0; a = numOf(rng, P.a, band); }
      } else {
        a = numOf(rng, P.a, band);
        b = numOf(rng, P.b, band);
        if (P.aUnitZero && a % 10 !== 0) continue;
        if (P.bUnitZero && b % 10 !== 0) continue;
        if (P.zeroA === 'middle' && !(nDigits(a) >= 3 && Math.floor(a / 10) % 10 === 0)) continue;
        if (P.zeroA === 'units' && a % 10 !== 0) continue;
        if (!P.zeroA && !P.zeroB && !P.zeroEither && (a === 0 || b === 0)) continue;
        if (P.zeroB === 'middle' && !(nDigits(b) >= 3 && Math.floor(b / 10) % 10 === 0)) continue;
        if (P.zeroB === 'units' && b % 10 !== 0) continue;
      }
      var sum = a + b;
      if (P.sumMin != null && sum < P.sumMin) continue;
      if (P.sumMax != null && sum > P.sumMax) continue;
      var relax = !!P._relax;
      var cc = carryAdd(a, b);
      if (wantCarry != null && !relax) {
        var sp = spanOf(wantCarry, band) || [wantCarry, wantCarry];
        if (cc.count < sp[0] || cc.count > sp[1]) continue;
      }
      if (wantCols && !relax) {
        var same = cc.cols.length === wantCols.length && cc.cols.every(function (v, i) { return v === wantCols[i]; });
        if (!same) continue;
      }
      var pp = V({ a: a, o: '+', b: b, ans: sum }, form, rng);
      if (relax || carryNA) pp.relaxed = true;
      return pp;
    }
    return null;
  }

  /* ================================================================ INT_SUB */
  function gIntSub(rng, P, band) {
    var form = P.form || 'v';
    var wantBorrow = P.borrow != null ? P.borrow : null;
    var wantCols = P.borrowCols || null;
    var diffMin = P.diffMin != null ? P.diffMin : 1;
    for (var t = 0; t < 4000; t++) {
      var a, b;
      if (P.zeroEither && rng() < 0.8) {
        var r = rng();
        if (r < 0.5) { a = numOf(rng, P.a, band); b = 0; }
        else { b = 0; a = numOf(rng, P.a, band); }
      } else {
        a = numOf(rng, P.a, band);
        b = numOf(rng, P.b, band);
      }
      if (P.ordered === false && a < b) { var sw = a; a = b; b = sw; }
      if (a <= b) continue;
      if (a - b < diffMin) continue;
      if (P.bUnitZero && b % 10 !== 0) continue;
      if (P.zeroA === 'middle' && !(nDigits(a) >= 3 && Math.floor(a / 10) % 10 === 0)) continue;
      if (P.zeroA === 'units' && a % 10 !== 0) continue;
      if (!P.zeroA && !P.zeroB && !P.zeroEither && (a === 0 || b === 0)) continue;
      var relaxS = !!P._relax;
      var bb = borrowSub(a, b);
      if (wantBorrow != null && !relaxS) {
        var sp = spanOf(wantBorrow, band) || [wantBorrow, wantBorrow];
        if (bb.count < sp[0] || bb.count > sp[1]) continue;
      }
      if (wantCols && !relaxS) {
        var same = bb.cols.length === wantCols.length && bb.cols.every(function (v, i) { return v === wantCols[i]; });
        if (!same) continue;
      }
      var p = V({ a: a, o: '−', b: b, ans: a - b }, form, rng);
      if (relaxS) p.relaxed = true;
      if (P.verify) p.verify = { a: a, b: b, ans: a - b };
      return p;
    }
    return null;
  }

  /* ================================================================ INT_MUL */
  function gIntMul(rng, P, band) {
    var form = P.form || 'v';
    for (var t = 0; t < 4000; t++) {
      var a = numOf(rng, P.a, band);
      var b = numOf(rng, P.b, band);
      if (P.aUnitZero && a % 10 !== 0) continue;
      if (P.bZero) {
        b = Math.round(b / 10) * 10;
        if (b < 10) continue;
      }
      if (P.partial === 2 && b < 10) continue;
      if (P.partial === 1 && b >= 10 && !P.bZero) continue;
      if (a < 2 || b < 2) continue;
      var relaxM = !!P._relax;
      var cm = carryMul(a, b);
      if (P.carry != null && !relaxM) {
        var sp = spanOf(P.carry, band) || [P.carry, P.carry];
        if (cm.count < sp[0] || cm.count > sp[1]) continue;
      }
      if (P.carryCols && !relaxM) {
        var same = cm.cols.length === P.carryCols.length && cm.cols.every(function (v, i) { return v === P.carryCols[i]; });
        if (!same) continue;
      }
      var pm = V({ a: a, o: '×', b: b, ans: a * b }, form, rng);
      if (relaxM) pm.relaxed = true;
      return pm;
    }
    return null;
  }

  /* ================================================================ INT_DIV */
  function dropDownFlag(dvd, dvs) {
    var s = String(dvd), rem = 0, flag = false;
    for (var i = 0; i < s.length; i++) {
      var cur = rem * 10 + (+s[i]);
      var qd = Math.floor(cur / dvs);
      rem = cur - qd * dvs;
      if (i < s.length - 1 && rem > 0) flag = true;
    }
    return flag;
  }

  function gIntDiv(rng, P, band) {
    var form = P.form || 'v';
    for (var t = 0; t < 8000; t++) {
      var dvs;
      if (P.dvsUnitZero) dvs = ri(rng, 1, 9) * 10;
      else dvs = numOf(rng, P.dvs, band);
      if (dvs < 2) continue;
      var q;
      if (P.qDigits != null) {
        var qd = valOf(rng, P.qDigits, band);
        if (qd <= 1) q = ri(rng, 2, 9);
        else q = ri(rng, Math.pow(10, qd - 1), Math.pow(10, qd) - 1);
      } else {
        q = ri(rng, 2, 99);
      }
      var r = 0;
      if (P.rem === 'nonzero') r = ri(rng, 1, dvs - 1);
      var dvd = dvs * q + r;
      if (P.dvdUnitZero && dvd % 10 !== 0) continue;
      var relaxD = !!P._relax;
      if (!relaxD && P.qZero === false && String(q).indexOf('0') >= 0) continue;
      if (!relaxD && P.qZero === true && String(q).indexOf('0') < 1) continue;
      if (Array.isArray(P.dvd) && P.dvd.length === 1) {
        // dvd:['gugu'] — 곱셈구구 범위에서의 나눗셈
        if (dvd > 81 || q > 9) continue;
      } else if (typeof P.dvd === 'number') {
        if (nDigits(dvd) !== P.dvd) continue;
      } else if (P.dvd != null && P.dvd.range) {
        // 'dvd:2~3' 은 자릿수 범위 — 2~3자리 수
        var dgLo = P.dvd.range[0], dgHi = P.dvd.range[1];
        var dg = band <= 0 ? dgLo : (band >= 2 ? dgHi : Math.round((dgLo + dgHi) / 2));
        if (nDigits(dvd) !== dg) continue;
      } else if (P.dvd != null) {
        var dsp = spanOf(P.dvd, band);
        var lo = dsp ? dsp[0] : 2, hi = dsp ? dsp[1] : 99;
        if (dvd < lo || dvd > hi) continue;
      } else {
        if (nDigits(dvd) < 2 || nDigits(dvd) > 3) continue;
      }
      if (P.dvs !== undefined && typeof P.dvs === 'number' && P.dvs > 1) {
        if (nDigits(dvs) !== P.dvs) continue;
      }
      if (!relaxD && P.dropDown === true && !dropDownFlag(dvd, dvs)) continue;
      if (!relaxD && P.dropDown === false && dropDownFlag(dvd, dvs)) continue;
      var p = { k: 'dv', dvd: dvd, dvs: dvs, q: q, r: r };
      if (relaxD) p.relaxed = true;
      if (form === 'h') p.f = 'h'; else p.f = form === 'mix' ? (rng() < 0.5 ? 'h' : 'v') : 'v';
      return p;
    }
    return null;
  }

  /* ================================================================ GUGU */
  function gGugu(rng, P, band) {
    var dans;
    if (P.asRepeatedAdd && Array.isArray(P.dan) && P.dan.length === 2) {
      dans = []; for (var d = P.dan[0]; d <= P.dan[1]; d++) dans.push(d);
    } else if (Array.isArray(P.dan)) {
      dans = P.dan.slice();
    } else if (typeof P.dan === 'number') {
      dans = [P.dan];
    } else {
      dans = [2, 3, 4, 5, 6, 7, 8, 9];
    }
    if (P.tableFill) {
      var tdan = pick(rng, dans.filter(function (x) { return x >= 2; }));
      if (!tdan) tdan = ri(rng, 2, 9);
      var k = ri(rng, 3, 9);
      return { k: 'h', e: '곱셈표에서 ' + tdan + '단의 ' + k + '번째 수', ans: tdan * k, note: '곱셈구구' };
    }
    if (P.asRepeatedAdd) {
      var n = valOf(rng, P.asRepeatedAdd, band);
      var base = pick(rng, dans.filter(function (x) { return x >= 1; })) || ri(rng, 2, 9);
      var parts = [];
      for (var i = 0; i < n; i++) parts.push(base);
      return { k: 'h', e: parts.join(' + '), ans: base * n, note: '같은 수를 ' + n + '번 더했어요' };
    }
    var dan = pick(rng, dans);
    var m = dan === 0 ? ri(rng, 2, 9) : ri(rng, 1, 9);
    return { k: 'h', e: dan + ' × ' + m, ans: dan * m };
  }

  /* ============================================================ FRAC_ADDSUB */
  /** 분수 부분이 기약분수가 되도록 분자를 고른다 (4/6 같은 표기를 내지 않는다) */
  function coprimeNum(rng, d, lo) {
    var cands = [];
    for (var n = (lo || 1); n < d; n++) if (gcdOf(n, d) === 1) cands.push(n);
    if (!cands.length) return 1;
    return pick(rng, cands);
  }
  function buildOperand(rng, kind, denMax, den) {
    var d = den || ri(rng, 2, Math.max(3, denMax || 12));
    if (kind === 'unit') return { whole: 0, n: 1, d: d, v: F(1, d) };
    if (kind === 'nat') {
      var w0 = ri(rng, 1, 5);
      return { whole: w0, n: 0, d: 1, v: F(w0, 1) };
    }
    if (kind === 'improper') {
      var n1 = d + coprimeNum(rng, d, 1);
      return { whole: 0, n: n1, d: d, v: F(n1, d) };
    }
    if (kind === 'mixed') {
      var w = ri(rng, 1, 3), n2 = coprimeNum(rng, d, 1);
      return { whole: w, n: n2, d: d, v: F(w * d + n2, d) };
    }
    var n3 = coprimeNum(rng, d, 1);
    return { whole: 0, n: n3, d: d, v: F(n3, d) };
  }

  function gFracAddSub(rng, P, band) {
    var denMax = P.denMax || 12;
    // 분수와 소수가 섞인 계산 — 분수를 소수로 바꾸어 더한다 (소수로 답)
    if (P.mixedDec) {
      for (var tm = 0; tm < 800; tm++) {
        var dm = pick(rng, [2, 4, 5, 8, 10]);
        var nm = coprimeNum(rng, dm, 1);
        var pm = ri(rng, 1, 2);
        var kInt = ri(rng, Math.pow(10, pm - 1) * 2, Math.pow(10, pm + 1) - 1);
        var tot = fAdd(F(nm, dm), F(kInt, Math.pow(10, pm)));
        // dm 이 2·5 의 곱이므로 분모는 1000 을 나눈다 — 소수 셋째 자리까지 정확
        var scaled = tot.n * 1000 / tot.d;
        if (Math.abs(scaled - Math.round(scaled)) > 1e-9) continue;
        scaled = Math.round(scaled);
        if (scaled <= 0 || scaled >= 100000) continue;
        return {
          k: 'h', e: nm + '/' + dm + ' + ' + placesStr(kInt, pm),
          note: '분수를 소수로 바꾸어 계산해요', ans: numStr(scaled, 3), dec: 1
        };
      }
      return null;
    }
    for (var t = 0; t < 3000; t++) {
      var d1 = ri(rng, 2, denMax), d2 = d1;
      if (P.den === 'lcm') {
        d1 = ri(rng, 2, Math.min(9, denMax));
        d2 = ri(rng, 2, Math.min(9, denMax));
        if (d1 === d2) continue;
        if (d1 % d2 === 0 || d2 % d1 === 0) continue;   // 통분이 꼭 필요한 짝
      } else if (P.den === 'multiple') {
        d1 = ri(rng, 2, Math.min(6, denMax));
        d2 = d1 * ri(rng, 2, 3);
        if (d2 > denMax * 2) continue;
      }
      var l = buildOperand(rng, P.l || 'proper', denMax, d1);
      var r = buildOperand(rng, P.r || 'proper', denMax, d2);
      var op = P.op === 'add' ? 'add' : (P.op === 'sub' ? 'sub' : (rng() < 0.5 ? 'add' : 'sub'));
      var val = op === 'add' ? fAdd(l.v, r.v) : fSub(l.v, r.v);
      if (val.n <= 0) continue;
      var isMixed = (l.whole > 0 || r.whole > 0);
      if (op === 'add') {
        if (P.carry === 1) {
          if (!isMixed) continue;
          var fracSum = F(l.n * r.d + r.n * l.d, l.d * r.d);
          if (fracSum.n < fracSum.d) continue;      // 분수끼리 합이 1을 넘어야 받아올림
        } else if (P.carry === 0) {
          var fs2 = F(l.n * r.d + r.n * l.d, l.d * r.d);
          if (fs2.n >= fs2.d && (l.whole || r.whole)) continue;
        }
      } else {
        if (P.borrow === 1) {
          if (!(l.whole > 0)) continue;
          if (l.n * r.d >= r.n * l.d) continue;      // 빌려야만 뺄 수 있는 짝
        } else if (P.borrow === 0) {
          if (l.whole > 0 && l.n * r.d < r.n * l.d) continue;
        }
        if (fVal(val) <= 0) continue;
      }
      if (P.res === 'proper' && fVal(val) >= 1) continue;
      if (P.res === 'improper' && fVal(val) < 1) continue;
      if (P.res === 'mixed' && fVal(val) < 1) continue;
      // 문제 식 — 대분수는 'w n/d' 로
      var e = mixedStr(l.whole, l.n, l.d) + (op === 'add' ? ' + ' : ' − ') + mixedStr(r.whole, r.n, r.d);
      return { k: 'h', e: e, ansN: val.n, ansD: val.d, fr: 1 };
    }
    return null;
  }

  /* =========================================================== FRAC_MULDIV */
  function gFracMulDiv(rng, P, band) {
    var denMax = P.denMax || 12;
    var natMax = P.natMax || 9;
    for (var t = 0; t < 4000; t++) {
      var d1 = ri(rng, 2, denMax), d2 = P.den === 'same' ? d1 : ri(rng, 2, denMax);
      if (P.den === 'lcm' && (d1 === d2 || d1 % d2 === 0 || d2 % d1 === 0)) continue;
      var l = buildOperand(rng, P.l || 'proper', denMax, d1);
      var r;
      if (P.r === 'nat') {
        var k = ri(rng, 2, natMax);
        r = { whole: 0, n: k, d: 1, v: F(k, 1), nat: k };
      } else if (P.r === 'unit') {
        r = { whole: 0, n: 1, d: d2, v: F(1, d2) };
      } else {
        r = buildOperand(rng, P.r || 'proper', denMax, d2);
      }
      var op = P.op === 'div' ? 'div' : (P.op === 'mul' ? 'mul' : (rng() < 0.5 ? 'mul' : 'div'));
      if (P.op === 'div' && P.exactN === true) {
        if (P.r !== 'nat' || l.n % r.n !== 0) continue;
      }
      if (P.op === 'div' && P.exactN === false) {
        if (P.r !== 'nat' || l.n % r.n === 0) continue;
      }
      if (op === 'div' && P.den === 'same' && P.r === 'unit') {
        // 분모가 같은 (진분수)÷(단위분수) → 몫은 자연수
        var q = l.n;
        if (q < 2) continue;
        return { k: 'h', e: l.n + '/' + l.d + ' ÷ 1/' + l.d, ans: q };
      }
      var val = op === 'mul' ? fMul(l.v, r.v) : fDiv(l.v, r.v);
      if (val.n <= 0) continue;
      if (P.reduce === 'none') {
        // 약분 없이 분자끼리·분모끼리 — 미리 약분되는 짝이면 안 된다
        if (op === 'mul') {
          if (gcdOf(l.n, r.d) > 1 || gcdOf(r.n, l.d) > 1) continue;
        } else {
          if (gcdOf(l.n, r.n) > 1) continue;
        }
      } else if (P.reduce === 'before') {
        if (op === 'mul') {
          if (gcdOf(l.n, r.d) === 1 && gcdOf(r.n, l.d) === 1) continue;
        } else {
          if (gcdOf(l.n, r.n) === 1) continue;
        }
      }
      if (P.count === 3) {
        var t3 = buildOperand(rng, 'proper', denMax, 0);
        var three = fMul(val, t3.v);
        if (three.n <= 0) continue;
        return {
          k: 'h',
          e: mixedStr(l.whole, l.n, l.d) + (op === 'mul' ? ' × ' : ' ÷ ') + mixedStr(r.whole, r.n, r.d) + ' × ' + t3.n + '/' + t3.d,
          ansN: three.n, ansD: three.d, fr: 1
        };
      }
      var e2 = mixedStr(l.whole, l.n, l.d) + (op === 'mul' ? ' × ' : ' ÷ ') +
        (r.nat != null ? r.nat : mixedStr(r.whole, r.n, r.d));
      return { k: 'h', e: e2, ansN: val.n, ansD: val.d, fr: 1 };
    }
    return null;
  }

  /* ============================================================= FRAC_CONV */
  function gFracConv(rng, P, band) {
    var denMax = P.denMax || 12;
    var mode = P.mode;
    if (mode === 'classify') {
      var d0 = ri(rng, 2, denMax), kindIdx = ri(rng, 1, 3), w, n;
      var cn = '진분수 1 · 가분수 2 · 대분수 3';
      if (kindIdx === 1) { n = ri(rng, 1, d0 - 1); return { k: 'h', two: 1, e: n + '/' + d0 + ' 은 어느 분수일까?', ans: 1, note: cn }; }
      if (kindIdx === 2) { n = d0 + ri(rng, 0, d0); return { k: 'h', two: 1, e: n + '/' + d0 + ' 은 어느 분수일까?', ans: 2, note: cn }; }
      w = ri(rng, 1, 4); n = ri(rng, 1, d0 - 1);
      return { k: 'h', two: 1, e: w + ' ' + n + '/' + d0 + ' 은 어느 분수일까?', ans: 3, note: cn };
    }
    if (mode === 'to_improper' || mode === 'mixed_improper') {
      if (mode === 'mixed_improper' && rng() < 0.5) {
        var dd = ri(rng, 2, denMax), nn = dd + ri(rng, 1, dd - 1);
        return { k: 'h', e: nn + '/' + dd + ' 를 대분수로', ansN: nn, ansD: dd, fr: 1 };
      }
      var d1 = ri(rng, 2, denMax), w1 = ri(rng, 1, 4), n1 = ri(rng, 1, d1 - 1);
      return { k: 'h', e: w1 + ' ' + n1 + '/' + d1 + ' 를 가분수로', ansN: w1 * d1 + n1, ansD: d1, fr: 1 };
    }
    if (mode === 'to_mixed') {
      var d2 = ri(rng, 2, denMax), n2 = d2 + ri(rng, 1, 3 * d2);
      var w2 = Math.floor(n2 / d2), r2 = n2 - w2 * d2;
      if (!r2) return { k: 'h', e: (n2 + d2) + '/' + d2 + ' 를 대분수로', ansN: n2 + d2, ansD: d2, fr: 1 };
      return { k: 'h', e: n2 + '/' + d2 + ' 를 대분수로', ansN: n2, ansD: d2, fr: 1 };
    }
    if (mode === 'reduce') {
      var d3 = ri(rng, 2, Math.max(3, Math.floor(denMax / 2))), baseM = ri(rng, 2, 4);
      var m1 = ri(rng, 1, d3 - 1);
      var n3 = m1 * baseM, d4 = d3 * baseM;
      var red3 = fRed(F(n3, d4));
      return { k: 'h', e: n3 + '/' + d4 + ' 를 약분하면', ansN: red3.n, ansD: red3.d, fr: 1 };
    }
    if (mode === 'common_den') {
      var d5 = ri(rng, 2, Math.min(6, denMax)), n5 = ri(rng, 1, d5 - 1);
      var mul = ri(rng, 2, 4), d6 = d5 * mul;
      return { k: 'h', e: n5 + '/' + d5 + ' = □/' + d6, ans: n5 * mul };
    }
    // 크기 비교 — 왼쪽이 크면 1 · 같으면 2 · 오른쪽이 크면 3
    var den = ri(rng, 2, denMax);
    var a1 = ri(rng, 1, den - 1), b1 = ri(rng, 1, den - 1);
    if (mode === 'compare_same_den') {
      if (a1 === b1) b1 = b1 === 1 ? 2 : 1;
      return compareProblem(a1 + '/' + den, b1 + '/' + den, a1 - b1);
    }
    var dA = den, dB = ri(rng, 2, denMax);
    if (dB === dA) dB = dA + 1;
    var aA = ri(rng, 1, dA - 1), aB = ri(rng, 1, dB - 1);
    var vA = aA * dB, vB = aB * dA;
    if (vA === vB) aB = (aB % (dB - 1)) + 1;
    return compareProblem(aA + '/' + dA, aB + '/' + dB, aA * dB - aB * dA);
  }
  function gcf(a, b) { return gcdOf(a, b); }
  function continue0() { return null; }
  function compareProblem(left, right, diff) {
    return {
      k: 'h', two: 1, e: left + ' 와 ' + right + ' 중 큰 수는?',
      note: '왼쪽이 크면 1 · 같으면 2 · 오른쪽이 크면 3',
      ans: diff > 0 ? 1 : (diff < 0 ? 3 : 2)
    };
  }

  /* =========================================================== DEC_ADDSUB */
  function gDecAddSub(rng, P, band) {
    var pL = valOf(rng, P.placesL != null ? P.placesL : 1, band);
    var pR = valOf(rng, P.placesR != null ? P.placesR : pL, band);
    pL = clamp(pL, 0, 3); pR = clamp(pR, 0, 3);
    var pMax = Math.max(pL, pR);
    var scale = Math.pow(10, pMax);
    for (var t = 0; t < 3000; t++) {
      var aOwn = ri(rng, Math.pow(10, pL - 1) * 2, Math.pow(10, pL + 1) - 1);
      var bOwn = ri(rng, Math.pow(10, pR - 1) * 2, Math.pow(10, pR + 1) - 1);
      var aI = aOwn * Math.pow(10, pMax - pL);
      var bI = bOwn * Math.pow(10, pMax - pR);
      var maxV = 999 * scale;
      var op = P.op === 'add' ? 'add' : (P.op === 'sub' ? 'sub' : (rng() < 0.5 ? 'add' : 'sub'));
      var res, cc;
      if (op === 'add') {
        res = aI + bI;
        if (res > maxV) continue;
        cc = carryAdd(aI, bI);
        if (P.carry != null) {
          var sp = spanOf(P.carry, band) || [P.carry, P.carry];
          if (cc.count < sp[0] || cc.count > sp[1]) continue;
        }
      } else {
        if (aI <= bI) continue;
        res = aI - bI;
        cc = borrowSub(aI, bI);
        if (P.borrow != null) {
          var sp2 = spanOf(P.borrow, band) || [P.borrow, P.borrow];
          if (cc.count < sp2[0] || cc.count > sp2[1]) continue;
        }
      }
      // 문제는 각 수의 소수 자리를 그대로 보여 준다 (1.5 + 0.25)
      var e = placesStr(aOwn, pL) + (op === 'add' ? ' + ' : ' − ') + placesStr(bOwn, pR);
      return { k: 'h', e: e, ans: numStr(res, pMax), dec: 1 };
    }
    return null;
  }

  /* ============================================================== DEC_MUL */
  function gDecMul(rng, P, band) {
    var pL = valOf(rng, P.l != null ? P.l : 1, band);
    var isNat = P.r === 'nat';
    var pR = isNat ? 0 : valOf(rng, P.r != null ? P.r : 1, band);
    pL = clamp(pL, 1, 3); pR = clamp(pR, 0, 2);
    for (var t = 0; t < 3000; t++) {
      var aI = ri(rng, Math.pow(10, pL - 1) * 2, Math.pow(10, pL + 1) - 1);
      var bI = isNat ? ri(rng, 2, 9) : ri(rng, Math.pow(10, pR - 1) * 2, Math.pow(10, pR + 1) - 1);
      if (!isNat) bI = ri(rng, Math.max(2, Math.pow(10, pR) * 1), Math.pow(10, pR + 1) - 1);
      var res = aI * bI;
      if (P.trailZero === 0 && res % 10 === 0) continue;
      var e = numStr(aI, pL) + ' × ' + (isNat ? bI : numStr(bI, pR));
      return { k: 'h', e: e, ans: numStr(res, pL + pR), dec: 1 };
    }
    return null;
  }

  /* ============================================================== DEC_DIV */
  function gDecDiv(rng, P, band) {
    var form = P.form || 'dec_by_nat';
    var places = valOf(rng, P.places != null ? P.places : 1, band);
    places = clamp(places, 1, 3);
    if (form === 'dec_by_nat') {
      for (var t = 0; t < 4000; t++) {
        var dvs = ri(rng, 2, 9);
        var pq = P.dropZero ? Math.min(3, places + 1) : places;
        var Q = ri(rng, Math.pow(10, pq - 1) * 2, Math.pow(10, pq + 1) - 1);
        var dvdI = dvs * Q;
        var dvdPlaces = pq;
        if (dvdI < Math.pow(10, dvdPlaces - 1)) continue;
        var gt1 = Q >= Math.pow(10, pq);
        if (P.quotient === 'gt1' && !gt1) continue;
        if (P.quotient === 'lt1' && gt1) continue;
        var e = placesStr(dvdI, dvdPlaces) + ' ÷ ' + dvs;
        return { k: 'h', e: e, ans: numStr(Q, pq), dec: 1 };
      }
      return null;
    }
    if (form === 'nat_by_nat') {
      for (var t2 = 0; t2 < 3000; t2++) {
        var dv = ri(rng, 2, 9), qn = ri(rng, 2, 40);
        var dvd2 = dv * qn;
        if (dvd2 < 10) continue;
        return { k: 'h', e: dvd2 + ' ÷ ' + dv, ans: numStr(qn, 0), dec: 1 };
      }
      return null;
    }
    if (form === 'nat_by_dec') {
      for (var t3 = 0; t3 < 3000; t3++) {
        var pR = valOf(rng, P.placesR != null ? P.placesR : 1, band);
        pR = clamp(pR, 1, 2);
        var bI = ri(rng, Math.pow(10, pR) * 2, Math.pow(10, pR + 1) - 1);
        var q3 = ri(rng, 2, 20);
        var a3 = q3 * bI;
        if (a3 < 10) continue;
        // 자연수 ÷ 소수 — 몫은 q3 × 10^pR (예: 1056 ÷ 6.6 = 160)
        return { k: 'h', e: numStr(a3, 0) + ' ÷ ' + numStr(bI, pR), ans: String(q3 * Math.pow(10, pR)), dec: 1 };
      }
      return null;
    }
    // dec_by_dec
    for (var t4 = 0; t4 < 5000; t4++) {
      var pL = valOf(rng, P.placesL != null ? P.placesL : 1, band);
      var pR2 = valOf(rng, P.placesR != null ? P.placesR : 1, band);
      pL = clamp(pL, 1, 2); pR2 = clamp(pR2, 1, 2);
      if (P.mixedPlaces && pL === pR2) continue;
      var bI2 = ri(rng, Math.pow(10, pR2), Math.pow(10, pR2 + 1) - 1);
      if (P.round === 'int') {
        // 몫을 자연수까지만 구하고 남는 수를 답한다
        var qI4 = ri(rng, 2, 20);
        var remI = ri(rng, 1, bI2 - 1);
        var aI4 = qI4 * bI2 + remI;
        return {
          k: 'dv', f: 'h', dec: 1, dvd: numStr(aI4, pR2), dvs: numStr(bI2, pR2),
          q: String(qI4), r: numStr(remI, pR2)
        };
      }
      if (P.round && typeof P.round === 'object') {
        // 반올림 — 몫이 그 자리에서 떨어지지 않는 나눗셈
        var pRnd = valOf(rng, P.round, band);
        var aI3 = ri(rng, Math.pow(10, pR2) * 2, Math.pow(10, pR2 + 2) - 1);
        var qReal = aI3 / bI2;
        if (!isFinite(qReal) || qReal < 0.1 || qReal > 99) continue;
        var sc = Math.pow(10, pRnd);
        // 정수끼리 반올림 — 0.575 같은 값이 0.5749999 로 내려가지 않게
        var scaled = (aI3 * sc) / bI2;
        if (Math.abs(scaled - Math.round(scaled)) < 1e-9) continue;
        var rounded = Math.round(scaled + 1e-9) / sc;
        return {
          k: 'h', e: numStr(aI3, pR2) + ' ÷ ' + numStr(bI2, pR2),
          note: '반올림하여 소수 ' + (pRnd === 1 ? '첫째' : '둘째') + ' 자리까지',
          ans: String(rounded), dec: 1
        };
      }
      var qPlaces = 0;
      var qI = ri(rng, 2, 30);
      var aI2, qStr;
      if (qPlaces > 0) {
        var qI3 = ri(rng, Math.pow(10, qPlaces - 1) * 2, Math.pow(10, qPlaces + 1) - 1);
        aI2 = qI3 * bI2 / Math.pow(10, qPlaces);
        if (Math.abs(aI2 - Math.round(aI2)) > 1e-9) continue;
        aI2 = Math.round(aI2);
        qStr = numStr(qI3, qPlaces);
      } else {
        aI2 = qI * bI2;
        qStr = String(qI);
      }
      return {
        k: 'h', e: numStr(aI2, pR2) + ' ÷ ' + numStr(bI2, pR2),
        ans: qStr, dec: 1
      };
    }
    return null;
  }

  /* ============================================================= DEC_CONV */
  function gDecConv(rng, P, band) {
    var mode = P.mode;
    var places = clamp(valOf(rng, P.places != null ? P.places : 1, band), 0, 3);
    if (mode === 'frac_dec' || mode === 'frac_to_dec') {
      if (mode === 'frac_dec' && rng() < 0.5) {
        var p = Math.max(1, places);
        var n0 = ri(rng, 1, 9), num = ri(rng, 1, Math.pow(10, p) - 1);
        var dec = numStr(num, p);
        if (num % Math.pow(10, p - 1) === 0 && rng() < 0.5) dec = numStr(num, p);
        return { k: 'h', e: dec + ' 를 분수로', ansN: num, ansD: Math.pow(10, p), fr: 1 };
      }
      var p2 = Math.max(1, places);
      var n2 = ri(rng, 1, Math.pow(10, p2) - 1);
      return { k: 'h', e: n2 + '/' + Math.pow(10, p2) + ' 를 소수로', ans: numStr(n2, p2), dec: 1 };
    }
    if (mode === 'dec_to_frac') {
      var p3 = Math.max(1, places);
      var n3 = ri(rng, 1, Math.pow(10, p3) - 1);
      return { k: 'h', e: numStr(n3, p3) + ' 를 분수로', ansN: n3, ansD: Math.pow(10, p3), fr: 1 };
    }
    if (mode === 'place_value') {
      var p4 = Math.max(1, places);
      var n4 = ri(rng, 1, Math.pow(10, p4 + 1) - 1);
      var s4 = placesStr(n4, p4);
      var names = ['일', '소수 첫째', '소수 둘째', '소수 셋째'];
      var idx = ri(rng, 0, p4);
      var digitsAfter = s4.replace('.', '');
      var charIdx = idx === 0 ? digitsAfter.length - 1 - p4 : p4 - idx;
      var digitVal = +digitsAfter.charAt(charIdx);
      return { k: 'h', e: s4 + '에서 ' + names[idx] + ' 자리 숫자', ans: digitVal, note: '자릿값을 묻는 문제' };
    }
    if (mode === 'compare') {
      var p5 = Math.max(1, places);
      var x = ri(rng, 1, Math.pow(10, p5 + 1) - 1), y = ri(rng, 1, Math.pow(10, p5 + 1) - 1);
      if (x === y) y = x + 1;
      return compareProblem(numStr(x, p5), numStr(y, p5), x - y);
    }
    if (mode === 'shift') {
      var p6 = Math.max(1, places);
      var times = (P.times === '10/100' || P.times == null) ? pick(rng, [10, 100, 1000]) : (Array.isArray(P.times) ? pick(rng, P.times) : P.times);
      if (rng() < 0.35) {
        // 나누기 — 소수점이 왼쪽으로 (10으로 나누면 한 자리)
        var n6c = ri(rng, 2, Math.pow(10, p6 + 1) - 1);
        var shiftDigits = String(times).length - 1;
        var newP = p6 + shiftDigits;
        return { k: 'h', e: numStr(n6c, p6) + ' ÷ ' + times + ' = □', ans: numStr(n6c, newP), dec: 1 };
      }
      var n6 = ri(rng, 1, Math.pow(10, p6 + 1) - 1);
      var shift2 = String(times).length - 1;
      return { k: 'h', e: numStr(n6, p6) + ' × ' + times + ' = □', ans: numStr(n6 * Math.pow(10, shift2), p6), dec: 1 };
    }
    if (mode === 'round_up' || mode === 'round_down' || mode === 'round_half' || mode === 'round_all') {
      var mode2 = mode === 'round_all' ? pick(rng, ['round_up', 'round_down', 'round_half']) : mode;
      var digit = (P.digit && typeof P.digit === 'object') ? pick(rng, [10, 100, 1000]) : (P.digit || pick(rng, [10, 100, 1000]));
      var digitName = digit === 10 ? '십' : digit === 100 ? '백' : '천';
      var n7 = ri(rng, Math.round(digit * 1.2), digit * 9);
      var out;
      if (mode2 === 'round_up') out = Math.ceil(n7 / digit) * digit;
      else if (mode2 === 'round_down') out = Math.floor(n7 / digit) * digit;
      else out = Math.round(n7 / digit) * digit;
      var word = mode2 === 'round_up' ? '올림' : mode2 === 'round_down' ? '버림' : '반올림';
      return { k: 'h', e: n7 + ' 을 ' + word + '하여 ' + digitName + '의 자리까지', ans: out };
    }
    // 소수 올림·버림·반올림
    var p8 = Math.max(1, clamp(places, 1, 2));
    var n8 = ri(rng, Math.pow(10, p8) * 2, Math.pow(10, p8 + 1) - 1);
    var mode3 = mode === 'round_all' ? pick(rng, ['round_updown_dec', 'round_half_dec']) : mode;
    var res8;
    if (mode3 === 'round_half_dec') res8 = Math.round(n8 / 10) * 10;
    else res8 = (mode === 'round_down') ? Math.floor(n8 / 10) * 10 : Math.ceil(n8 / 10) * 10;
    var word3 = mode3 === 'round_half_dec' ? '반올림' : (mode === 'round_down' ? '버림' : '올림');
    return { k: 'h', e: numStr(n8, p8) + ' 을 ' + word3 + '하여 소수 첫째 자리까지', ans: numStr(res8, p8 - 1 <= 0 ? 0 : p8 - 1), dec: 1 };
  }

  /* ================================================================ MIXED */
  var MIX_TPL = [
    { need: ['+'], build: function (r) { var a = ri(r, 2, 9), b = ri(r, 2, 9), c = ri(r, 1, 9); return { e: a + ' + ' + b + ' + ' + c, v: a + b + c }; } },
    { need: ['-'], build: function (r) { var b = ri(r, 2, 9), c = ri(r, 1, 8), a = ri(r, b + c + 1, b + c + 20); return { e: a + ' − ' + b + ' − ' + c, v: a - b - c }; } },
    { need: ['+', '-'], build: function (r) { var a = ri(r, 2, 30), b = ri(r, 2, 30), c = ri(r, 1, 9); return { e: a + ' + ' + b + ' − ' + c, v: a + b - c }; } },
    { need: ['+', '-'], build: function (r) { var a = ri(r, 10, 60), b = ri(r, 1, 9), c = ri(r, 1, 9); return { e: a + ' − ' + b + ' + ' + c, v: a - b + c }; } },
    { need: ['×', '+'], build: function (r) { var a = ri(r, 2, 9), b = ri(r, 2, 9), c = ri(r, 2, 30); return { e: a + ' × ' + b + ' + ' + c, v: a * b + c }; } },
    { need: ['×', '+'], build: function (r) { var a = ri(r, 2, 30), b = ri(r, 2, 9), c = ri(r, 2, 9); return { e: a + ' + ' + b + ' × ' + c, v: a + b * c }; } },
    { need: ['×', '-'], build: function (r) { var a = ri(r, 2, 9), b = ri(r, 2, 9), c = ri(r, 1, Math.max(1, a * b - 2)); return { e: a + ' × ' + b + ' − ' + c, v: a * b - c }; } },
    { need: ['×', '-'], build: function (r) { var b = ri(r, 2, 9), c = ri(r, 2, 9), a = ri(r, b * c + 1, b * c + 30); return { e: a + ' − ' + b + ' × ' + c, v: a - b * c }; } },
    { need: ['÷', '+'], build: function (r) { var b = ri(r, 2, 9), q = ri(r, 2, 9), c = ri(r, 2, 30); return { e: (q * b) + ' ÷ ' + b + ' + ' + c, v: q + c }; } },
    { need: ['÷', '×'], build: function (r) { var b = ri(r, 2, 9), q = ri(r, 2, 9), c = ri(r, 2, 9); return { e: (q * b) + ' ÷ ' + b + ' × ' + c, v: q * c }; } },
    { need: ['÷', '+'], build: function (r) { var c = ri(r, 2, 9), q = ri(r, 2, 9), a = ri(r, 2, 40); return { e: a + ' + ' + (q * c) + ' ÷ ' + c, v: a + q }; } },
    { need: ['÷', '-'], build: function (r) { var c = ri(r, 2, 9), q = ri(r, 2, 9), a = ri(r, q + 1, q + 40); return { e: a + ' − ' + (q * c) + ' ÷ ' + c, v: a - q }; } },
    { need: ['+', '×'], paren: true, build: function (r) { var a = ri(r, 2, 20), b = ri(r, 2, 20), c = ri(r, 2, 9); return { e: '(' + a + ' + ' + b + ') × ' + c, v: (a + b) * c }; } },
    { need: ['-', '×'], paren: true, build: function (r) { var b = ri(r, 2, 9), c = ri(r, 2, 9), a = ri(r, b + 1, b + 20); return { e: '(' + a + ' − ' + b + ') × ' + c, v: (a - b) * c }; } },
    { need: ['×', '+'], paren: true, build: function (r) { var a = ri(r, 2, 9), b = ri(r, 2, 20), c = ri(r, 2, 20); return { e: a + ' × (' + b + ' + ' + c + ')', v: a * (b + c) }; } }
  ];
  // '(' a + b ')' ÷ c 는 나누어떨어져야 하므로 따로 만든다
  MIX_TPL.push({
    need: ['+', '÷'], paren: true,
    build: function (r) {
      var c = ri(r, 2, 9), q = ri(r, 2, 9), s = q * c;
      var a = ri(r, 1, s - 1), b = s - a;
      return { e: '(' + a + ' + ' + b + ') ÷ ' + c, v: q };
    }
  });

  function gMixed(rng, P, band) {
    var natMax = valOf(rng, P.natMax != null ? P.natMax : 20, band);
    var allowed = P.ops || ['+', '×'];
    var paren = P.paren === 1;
    if (P.makeTen) {
      for (var t0 = 0; t0 < 200; t0++) {
        var a0 = ri(rng, 1, 9), b0 = 10 - a0, c0 = ri(rng, 1, 9);
        if (a0 + b0 + c0 > (P.sumMax || 19)) continue;
        return { k: 'h', e: a0 + ' + ' + b0 + ' + ' + c0, ans: a0 + b0 + c0 };
      }
      return null;
    }
    var tpls = MIX_TPL.filter(function (tp) {
      if (tp.need.some(function (o) { return allowed.indexOf(o) < 0; })) return false;
      if (paren && !tp.paren) return false;
      if (!paren && tp.paren) return false;
      return true;
    });
    if (!tpls.length) return null;
    // 연산을 여러 개 허용한 스텝은 필요한 연산이 많은 템플릿부터 쓴다
    var maxNeed = Math.max.apply(null, tpls.map(function (tp) { return tp.need.length; }));
    tpls = tpls.filter(function (tp) { return tp.need.length === maxNeed; });
    for (var t = 0; t < 400; t++) {
      var tp = pick(rng, tpls);
      var r = tp.build(rng);
      if (r.v < 0 && P.noNeg) continue;
      if (r.v > 999) continue;
      // 피연산자가 natMax 를 넘지 않게 (natMax 가 작은 1학년 문제)
      var nums = String(r.e).match(/\d+/g) || [];
      var over = nums.some(function (x) { return +x > Math.max(natMax, 19); });
      if (over) continue;
      return { k: 'h', e: r.e, ans: r.v };
    }
    return null;
  }

  /* ================================================================ NUMTH */
  function josaNum(n, withPat, withoutPat) {
    var d = String(n).slice(-1);
    if (withPat === '으로') return n + ('1245789'.indexOf(d) >= 0 ? '로' : '으로');
    return n + ('2459'.indexOf(d) >= 0 ? withoutPat : withPat);
  }
  function divisorsOf(n) {
    var out = [];
    for (var i = 1; i <= n; i++) if (n % i === 0) out.push(i);
    return out;
  }
  function gNumTh(rng, P, band) {
    var mode = P.mode;
    var numMax = P.numMax || 60;
    if (mode === 'divisors') {
      var n = ri(rng, 12, numMax);
      var ds = divisorsOf(n);
      return { k: 'h', two: 1, e: n + '의 약수는 모두 몇 개일까', ans: ds.length, note: '약수의 개수' };
    }
    if (mode === 'multiples') {
      var base = ri(rng, 2, P.numMax || 9);
      var k = P.count || 3;
      return { k: 'h', two: 1, e: base + '의 배수를 작은 수부터 ' + k + '개 쓸 때 마지막 수', ans: base * k };
    }
    for (var t = 0; t < 800; t++) {
      var g = ri(rng, 2, 12), m = ri(rng, 2, Math.max(3, Math.floor(numMax / g))), nn = ri(rng, 2, Math.max(3, Math.floor(numMax / g)));
      if (m === nn || gcdOf(m, nn) !== 1) continue;
      var a = g * m, b = g * nn;
      if (a > numMax || b > numMax) continue;
      return {
        k: 'h', two: 1,
        e: josaNum(a, '과', '와') + ' ' + b + '의 ' + (mode === 'lcm' ? '최소공배수' : '최대공약수'),
        ans: mode === 'lcm' ? lcmOf(a, b) : g
      };
    }
    return null;
  }

  /* ============================================================= EQUATION */
  function gEquation(rng, P, band) {
    var form = P.form || 'plus_right';
    var dom = P.domain || 'nat';
    if (form === '□+b=10') {
      var b10 = ri(rng, 1, 9);
      return { k: 'h', e: '□ + ' + b10 + ' = 10', ans: 10 - b10 };
    }
    if (form === '10+□=c') {
      var c10 = P.c != null ? valOf(rng, P.c, band) : ri(rng, 11, 19);
      return { k: 'h', e: '10 + □ = ' + c10, ans: c10 - 10 };
    }
    var a, b, c, ans, e;
    if (form === '□+b=c' || form === 'plus_left') {
      var cMax = P.c != null ? valOf(rng, P.c, band) : 9;
      b = ri(rng, 1, Math.max(1, cMax - 1)); ans = ri(rng, 1, cMax - b); c = ans + b;
      return { k: 'h', e: '□ + ' + b + ' = ' + c, ans: ans };
    }
    if (form === 'a+□=c' || form === 'plus_right') {
      if (dom === 'frac/dec') {
        var d = ri(rng, 2, 12), n1 = ri(rng, 1, d - 1), n2 = ri(rng, 1, d - 1);
        var tot = fAdd(F(n1, d), F(n2, d));
        return { k: 'h', e: n1 + '/' + d + ' + □ = ' + fStr(tot), ansN: n2, ansD: d, fr: 1 };
      }
      var cMax2 = P.c != null ? valOf(rng, P.c, band) : 9;
      a = ri(rng, 1, Math.max(1, cMax2 - 1)); ans = ri(rng, 1, cMax2 - a); c = a + ans;
      return { k: 'h', e: a + ' + □ = ' + c, ans: ans };
    }
    if (form === 'a-□=c' || form === 'sub_right') {
      if (dom === 'frac/dec') {
        var d2 = ri(rng, 2, 12), n3 = ri(rng, 2, d2 - 1), n4 = ri(rng, 1, n3 - 1);
        return { k: 'h', e: n3 + '/' + d2 + ' − □ = ' + fStr(fSub(F(n3, d2), F(n4, d2))), ansN: n4, ansD: d2, fr: 1 };
      }
      a = ri(rng, 3, 19); ans = ri(rng, 1, a - 1); c = a - ans;
      return { k: 'h', e: a + ' − □ = ' + c, ans: ans };
    }
    if (form === '□-b=c' || form === 'sub_left') {
      b = ri(rng, 1, 9); c = ri(rng, 1, 9); ans = b + c;
      return { k: 'h', e: '□ − ' + b + ' = ' + c, ans: ans };
    }
    if (form === 'dvs×q+r=dvd') {
      var dv3 = ri(rng, 2, 9), q3 = ri(rng, 2, 9), r3 = ri(rng, 1, dv3 - 1);
      var known = rng() < 0.5;
      if (known) return { k: 'h', e: dv3 + ' × ' + q3 + ' + □ = ' + (dv3 * q3 + r3), ans: r3 };
      return { k: 'h', e: '□ × ' + q3 + ' + ' + r3 + ' = ' + (dv3 * q3 + r3), ans: dv3 };
    }
    if (form === 'plus_left/sub_right' && dom === 'frac/dec') {
      var dd = ri(rng, 2, 12);
      if (rng() < 0.5) {
        var nA = ri(rng, 1, dd - 1), nB = ri(rng, 1, dd - 1);
        var sumA = fAdd(F(nA, dd), F(nB, dd));
        return { k: 'h', e: '□ + ' + nB + '/' + dd + ' = ' + fStr(sumA), ansN: nA, ansD: dd, fr: 1 };
      }
      var nC = ri(rng, 2, dd - 1), nD = ri(rng, 1, nC - 1);
      return { k: 'h', e: nC + '/' + dd + ' − □ = ' + fStr(fSub(F(nC, dd), F(nD, dd))), ansN: nD, ansD: dd, fr: 1 };
    }
    if (form === 'a×□=b' || form === 'a×□=c' || form === 'mul_right') {
      var m1 = ri(rng, 2, 9), m2 = ri(rng, 2, 9);
      return { k: 'h', e: m1 + ' × □ = ' + m1 * m2, ans: m2 };
    }
    if (form === '□×b=c' || form === 'mul_left') {
      var m3 = ri(rng, 2, 9), m4 = ri(rng, 2, 9);
      return { k: 'h', e: '□ × ' + m3 + ' = ' + m3 * m4, ans: m4 };
    }
    if (form === 'div_right') {
      var dv = ri(rng, 2, 9), q = ri(rng, 2, 9);
      return { k: 'h', e: (dv * q) + ' ÷ □ = ' + q, ans: dv };
    }
    if (form === 'div_rem') {
      var dv2 = ri(rng, 2, 9), q2 = ri(rng, 2, 9), r2 = ri(rng, 1, dv2 - 1);
      return { k: 'h', e: '□ ÷ ' + dv2 + ' = ' + q2 + ' … ' + r2, ans: dv2 * q2 + r2 };
    }
    if (form === 'a×b=□') {
      var m5 = ri(rng, 2, 9), m6 = ri(rng, 1, 9);
      return { k: 'h', e: m5 + ' × ' + m6 + ' = □', ans: m5 * m6 };
    }
    if (form === 'mixed') {
      var x = ri(rng, 2, 9), y = ri(rng, 2, 9), z = ri(rng, 2, 5);
      return { k: 'h', e: '(□ + ' + y + ') × ' + z + ' = ' + (x + y) * z, ans: x };
    }
    if (form === 'paren') {
      var p1 = ri(rng, 2, 9), p2 = ri(rng, 2, 9), p3 = ri(rng, 2, 30);
      return { k: 'h', e: '□ + ' + p1 + ' × ' + p2 + ' = ' + (p3 + p1 * p2), ans: p3 };
    }
    if (form === 'two_unknown') {
      var s = ri(rng, 2, 20);
      if (s % 2) s++;
      return { k: 'h', e: '□ + □ = ' + s, ans: s / 2, note: '두 □에 같은 수를 써요' };
    }
    return null;
  }

  /* =========================================================== UNIT_CALC */
  var UNIT_INFO = {
    length: { big: 'm', small: 'cm', base: 100 },
    time: { big: '시간', small: '분', base: 60 },
    volume: { big: 'L', small: 'mL', base: 1000 },
    weight: { big: 'kg', small: 'g', base: 1000 }
  };
  function gUnitCalc(rng, P, band) {
    var info = UNIT_INFO[P.unit || 'length'];
    var base = P.base || info.base;
    var op = P.op === 'add' ? 'add' : (P.op === 'sub' ? 'sub' : (rng() < 0.5 ? 'add' : 'sub'));
    for (var t = 0; t < 2000; t++) {
      var aB = ri(rng, 1, 9), aS = ri(rng, 1, base - 1);
      var bB = ri(rng, 1, 9), bS = ri(rng, 1, base - 1);
      var bigTotal, smallSum;
      if (op === 'add') {
        smallSum = aS + bS;
        var carry = smallSum >= base;
        if (P.carry === 1 && !carry) continue;
        if (P.carry === 0 && carry) continue;
        bigTotal = aB + bB + (carry ? Math.floor(smallSum / base) : 0);
        smallSum = smallSum % base;
        return {
          k: 'h', two: 1,
          e: aB + info.big + ' ' + aS + info.small + ' + ' + bB + info.big + ' ' + bS + info.small,
          ans: bigTotal * base + smallSum, suf: info.small
        };
      }
      // 뺄셈 — 앞 수가 커야
      var aTot = aB * base + aS, bTot = bB * base + bS;
      if (aTot <= bTot) continue;
      var needBorrow = aS < bS;
      if (P.carry === 1 && !needBorrow) continue;
      if (P.carry === 0 && needBorrow) continue;
      return {
        k: 'h', two: 1,
        e: aB + info.big + ' ' + aS + info.small + ' − ' + bB + info.big + ' ' + bS + info.small,
        ans: aTot - bTot, suf: info.small
      };
    }
    return null;
  }

  /* ================================================================ RATIO */
  function gRatio(rng, P, band) {
    var numMax = P.numMax || 50;
    var mode = P.mode;
    if (mode === 'rate_frac/dec') mode = rng() < 0.5 ? 'rate_frac' : 'rate_dec';
    if (mode === 'rate_frac') {
      var b1 = ri(rng, 2, numMax), a1 = ri(rng, 1, b1 - 1);
      var f = fRed(F(a1, b1));
      return { k: 'h', e: a1 + ' : ' + b1 + '의 비율(분수)', ansN: f.n, ansD: f.d, fr: 1 };
    }
    if (mode === 'rate_dec') {
      for (var t = 0; t < 300; t++) {
        var b2 = pick(rng, [2, 4, 5, 8, 10, 20, 25, 50]), a2 = ri(rng, 1, b2 - 1);
        var v = a2 / b2;
        if (Math.abs(v * 1000 - Math.round(v * 1000)) > 1e-9) continue;
        return { k: 'h', e: a2 + ' : ' + b2 + '의 비율(소수)', ans: String(Math.round(v * 1000) / 1000), dec: 1 };
      }
      return null;
    }
    if (mode === 'percent') {
      for (var t2 = 0; t2 < 300; t2++) {
        var b3 = pick(rng, [2, 4, 5, 10, 20, 25, 50]), a3 = ri(rng, 1, b3 - 1);
        if ((100 * a3) % b3 !== 0) continue;
        return { k: 'h', e: a3 + ' : ' + b3 + '의 비율(%)', ans: (100 * a3) / b3, suf: '%' };
      }
      return null;
    }
    if (mode === 'simplest') {
      var g = ri(rng, 2, 9), m1 = ri(rng, 2, 6), m2 = ri(rng, 2, 6);
      if (m1 === m2) m2++;
      var a4 = g * m1, b4 = g * m2;
      return { k: 'h', e: a4 + ' : ' + b4 + ' = □ : ' + m2, ans: m1 };
    }
    if (mode === 'proportion') {
      var a5 = ri(rng, 2, 9), b5 = ri(rng, 2, 9), k = ri(rng, 2, 5);
      if (a5 === b5) b5++;
      return { k: 'h', e: a5 + ' : ' + b5 + ' = ' + (a5 * k) + ' : □', ans: b5 * k };
    }
    // share — 전체를 주어진 비로 나눈 앞/뒤의 수
    for (var t3 = 0; t3 < 400; t3++) {
      var m3 = ri(rng, 1, 5), n3 = ri(rng, 1, 5);
      if (m3 === n3) continue;
      var times = Math.floor(numMax / (m3 + n3));
      if (times < 2) continue;
      var total = (m3 + n3) * times;
      var front = rng() < 0.5;
      return {
        k: 'h', two: 1,
        e: josaNum(total, '을', '를') + ' ' + m3 + ' : ' + josaNum(n3, '으로', '로') + ' 나눈 ' + (front ? '앞' : '뒤') + '의 수',
        ans: front ? m3 * times : n3 * times
      };
    }
    return null;
  }

  /* ================================================================= GEOM */
  function gGeom(rng, P, band) {
    var mode = P.mode, max = P.max || 20;
    if (mode === 'angle_add') {
      var a = ri(rng, 10, Math.min(170, max - 5)), b = ri(rng, 5, Math.min(max - a, 170));
      if (b < 1) return null;
      return { k: 'h', e: a + '° + ' + b + '°', ans: a + b, suf: '°' };
    }
    if (mode === 'angle_sub') {
      var a2 = ri(rng, 30, max), b2 = ri(rng, 5, a2 - 5);
      return { k: 'h', e: a2 + '° − ' + b2 + '°', ans: a2 - b2, suf: '°' };
    }
    if (mode === 'triangle_angle') {
      var x = ri(rng, 20, 120), y = ri(rng, 20, 150 - x > 20 ? 150 - x : 120);
      if (x + y >= 176) return null;
      return { k: 'h', two: 1, e: '삼각형의 두 각이 ' + x + '°, ' + y + '°일 때 나머지 한 각', ans: 180 - x - y, suf: '°' };
    }
    if (mode === 'quad_angle') {
      var q1 = ri(rng, 60, 140), q2 = ri(rng, 60, 140), q3 = ri(rng, 40, 120);
      if (q1 + q2 + q3 >= 350) return null;
      return { k: 'h', two: 1, e: '사각형의 세 각이 ' + q1 + '°, ' + q2 + '°, ' + q3 + '°일 때 나머지 한 각', ans: 360 - q1 - q2 - q3, suf: '°' };
    }
    if (mode === 'area_rect_para') {
      var w = ri(rng, 2, max), h = ri(rng, 2, max);
      if (rng() < 0.5) return { k: 'h', two: 1, e: '가로 ' + w + 'cm, 세로 ' + h + 'cm인 직사각형의 넓이', ans: w * h, suf: 'cm²' };
      return { k: 'h', two: 1, e: '밑변 ' + w + 'cm, 높이 ' + h + 'cm인 평행사변형의 넓이', ans: w * h, suf: 'cm²' };
    }
    if (mode === 'area_tri_rhombus_trap') {
      var kind = pick(rng, ['tri', 'rhombus', 'trap']);
      if (kind === 'tri') {
        var b1 = ri(rng, 2, max), h1 = ri(rng, 2, max);
        if ((b1 * h1) % 2) h1++;
        return { k: 'h', two: 1, e: '밑변 ' + b1 + 'cm, 높이 ' + h1 + 'cm인 삼각형의 넓이', ans: (b1 * h1) / 2, suf: 'cm²' };
      }
      if (kind === 'rhombus') {
        var d1 = ri(rng, 2, max), d2 = ri(rng, 2, max);
        if ((d1 * d2) % 2) d2++;
        return { k: 'h', two: 1, e: '두 대각선이 ' + d1 + 'cm, ' + d2 + 'cm인 마름모의 넓이', ans: (d1 * d2) / 2, suf: 'cm²' };
      }
      var up = ri(rng, 2, max), dn = ri(rng, 3, max + 4), ht = ri(rng, 2, max);
      if (((up + dn) * ht) % 2) ht++;
      return { k: 'h', two: 1, e: '윗변 ' + up + 'cm, 아랫변 ' + dn + 'cm, 높이 ' + ht + 'cm인 사다리꼴의 넓이', ans: ((up + dn) * ht) / 2, suf: 'cm²' };
    }
    if (mode === 'average') {
      var n = valOf(rng, P.n || 3, band);
      var arr = [], sum = 0;
      for (var i = 0; i < n; i++) { var v = ri(rng, 1, max); arr.push(v); sum += v; }
      var avg = sum / n;
      var intRes = Math.abs(avg - Math.round(avg)) < 1e-9;
      if (P.intResult === false && intRes) arr[n - 1] += 1, sum += 1, avg = sum / n;
      return {
        k: 'h', two: 1, e: arr.join(', ') + '의 평균',
        ans: Math.abs(avg - Math.round(avg)) < 1e-9 ? Math.round(avg) : String(Math.round(avg * 100) / 100),
        dec: Math.abs(avg - Math.round(avg)) < 1e-9 ? 0 : 1
      };
    }
    if (mode === 'box_volume') {
      var x1 = ri(rng, 2, max), y1 = ri(rng, 2, max), z1 = ri(rng, 2, max);
      return { k: 'h', two: 1, e: '가로 ' + x1 + 'cm, 세로 ' + y1 + 'cm, 높이 ' + z1 + 'cm인 직육면체의 부피', ans: x1 * y1 * z1, suf: 'cm³' };
    }
    if (mode === 'box_surface') {
      var x2 = ri(rng, 2, max), y2 = ri(rng, 2, max), z2 = ri(rng, 2, max);
      return { k: 'h', two: 1, e: '가로 ' + x2 + 'cm, 세로 ' + y2 + 'cm, 높이 ' + z2 + 'cm인 직육면체의 겉넓이', ans: 2 * (x2 * y2 + y2 * z2 + z2 * x2), suf: 'cm²' };
    }
    var pi = 3.14;
    if (mode === 'circle_circum') {
      var r1 = ri(rng, 1, Math.min(15, max));
      var useD = rng() < 0.5;
      var val1 = useD ? (r1 * 2) * pi : r1 * 2 * pi;
      return {
        k: 'h', two: 1,
        e: (useD ? '지름 ' + (r1 * 2) + 'cm' : '반지름 ' + r1 + 'cm') + '인 원의 둘레',
        note: '원주율 3.14', ans: String(Math.round(val1 * 100) / 100), dec: 1, suf: 'cm'
      };
    }
    if (mode === 'circle_area') {
      var r2b = ri(rng, 1, Math.min(15, max));
      var useD2 = rng() < 0.4;
      var rad = r2b;
      return {
        k: 'h', two: 1,
        e: (useD2 ? '지름 ' + (rad * 2) + 'cm' : '반지름 ' + rad + 'cm') + '인 원의 넓이',
        note: '원주율 3.14', ans: String(Math.round(rad * rad * pi * 100) / 100), dec: 1, suf: 'cm²'
      };
    }
    return null;
  }

  /* ============================================================== DEC_MIX */
  function gDecMix(rng, P, band) {
    var which = ri(rng, 1, 3);
    if (which === 1) return gDecAddSub(rng, { op: 'add/sub', placesL: 1, placesR: 2, carry: { range: [0, 1] } }, band);
    if (which === 2) return gDecMul(rng, { l: 1, r: 'nat' }, band);
    return gDecDiv(rng, { form: 'dec_by_nat', places: 1, rem: 'zero' }, band);
  }

  /* ======================================================= 스텝 → 문제 하나 */
  var KIND_FN = {
    INT_ADD: gIntAdd, INT_SUB: gIntSub, INT_MUL: gIntMul, INT_DIV: gIntDiv,
    GUGU: gGugu, FRAC_ADDSUB: gFracAddSub, FRAC_MULDIV: gFracMulDiv, FRAC_CONV: gFracConv,
    DEC_ADDSUB: gDecAddSub, DEC_MUL: gDecMul, DEC_DIV: gDecDiv, DEC_CONV: gDecConv,
    MIXED: gMixed, NUMTH: gNumTh, EQUATION: gEquation, UNIT_CALC: gUnitCalc,
    RATIO: gRatio, GEOM: gGeom, DEC_MIX: gDecMix,
    'DEC_ADDSUB+DIV+MUL': gDecMix
  };

  /** 스텝 + 선택값 + 묶음 → 문제 하나 */
  function makeStepProblem(step, sel, rng, band) {
    var gen = step.gen;
    var P = {};
    for (var k in gen.p) if (Object.prototype.hasOwnProperty.call(gen.p, k)) P[k] = gen.p[k];
    // 연산을 고를 수 있는 스텝 — 고른 연산으로 바꾼다
    if (P.op && (P.op === 'add/sub' || gen.kind === 'FRAC_ADDSUB' || gen.kind === 'DEC_ADDSUB')) {
      if (sel && sel.op === 'add') P.op = 'add';
      else if (sel && sel.op === 'sub') P.op = 'sub';
      else if (sel && sel.op === 'addsub') P.op = 'add/sub';
    }
    // 문제 형태 — 스텝 기본값을 고른 값이 덮는다
    if (sel && (sel.form === 'v' || sel.form === 'h' || sel.form === 'mix')) P.form = sel.form;
    var fn = KIND_FN[gen.kind];
    if (!fn) return null;
    var b = band || 0;
    var p = fn(rng, P, b);
    if (!p && b !== 1) p = fn(rng, P, 1);      // 묶음 좁히기를 풀고 가운데 범위
    if (!p && b !== -1) p = fn(rng, P, -1);    // 범위 전체
    if (!p) {
      // 설계서 1.6 — 이 스텝에서는 조건 자체가 성립하지 않는다(예: 두 자리 받아내림 2회).
      // 조건을 풀고 한 문제만 내보낸다.
      var P2 = {};
      for (var kk in P) if (Object.prototype.hasOwnProperty.call(P, kk)) P2[kk] = P[kk];
      P2._relax = true;
      p = fn(rng, P2, -1);
      if (p) p.relaxed = true;
    }
    return p;
  }

  /* ======================================================== 예전 생성기 (v1.0.0) */
  function hasCarryAdd(a, b) { return carryAdd(a, b).count > 0; }
  function hasBorrowSub(a, b) { return borrowSub(a, b).count > 0; }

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
  function genSmall(rng, op) {
    if (op === 'add') {
      var a = ri(rng, 1, 8), b = ri(rng, 1, 9 - a);
      return { k: 'h', e: a + ' + ' + b, ans: a + b };
    }
    var x = ri(rng, 2, 9), y = ri(rng, 1, x - 1);
    return { k: 'h', e: x + ' − ' + y, ans: x - y };
  }
  function genMul(rng, form) {
    var a, b;
    if (form === 'table') { a = ri(rng, 2, 9); b = ri(rng, 1, 9); return { k: 'h', e: a + ' × ' + b, ans: a * b }; }
    if (form === '2x1') { a = ri(rng, 11, 99); b = ri(rng, 2, 9); }
    else if (form === '3x1') { a = ri(rng, 111, 999); b = ri(rng, 2, 9); }
    else if (form === '2x2') { a = ri(rng, 12, 99); b = ri(rng, 11, 99); }
    else if (form === '3x2') { a = ri(rng, 112, 989); b = ri(rng, 12, 98); }
    else if (form === '4x2') { a = ri(rng, 1112, 9789); b = ri(rng, 12, 98); }
    else { a = ri(rng, 12, 99); b = ri(rng, 2, 9); }
    return { k: 'v', a: a, o: '×', b: b, ans: a * b };
  }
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
    var dv = dlo; var dv2 = dv * 3;
    return { k: 'dv', dvd: dv2, dvs: dv, q: 3, r: 0 };
  }
  function genMixed(rng) {
    var f = ri(rng, 1, 8), a, b, c, ans, e, q;
    for (var t = 0; t < 200; t++) {
      if (f === 1) { a = ri(rng, 110, 480); b = ri(rng, 12, 29); c = ri(rng, 2, 9); ans = a + b * c; e = a + ' + ' + b + ' × ' + c; }
      else if (f === 2) { a = ri(rng, 12, 38); b = ri(rng, 2, 9); c = ri(rng, 11, 89); ans = a * b + c; e = a + ' × ' + b + ' + ' + c; }
      else if (f === 3) { a = ri(rng, 13, 39); b = ri(rng, 3, 9); c = ri(rng, 11, Math.max(12, Math.min(89, a * b - 5))); ans = a * b - c; e = a + ' × ' + b + ' − ' + c; }
      else if (f === 4) { a = ri(rng, 12, 48); b = ri(rng, 12, 48); c = ri(rng, 2, 9); ans = (a + b) * c; e = '(' + a + ' + ' + b + ') × ' + c; }
      else if (f === 5) { a = ri(rng, 42, 98); b = ri(rng, 11, a - 10); c = ri(rng, 2, 9); ans = (a - b) * c; e = '(' + a + ' − ' + b + ') × ' + c; }
      else if (f === 6) { b = ri(rng, 2, 9); q = ri(rng, 2, 14); a = q * b; c = ri(rng, 11, 59); ans = q + c; e = a + ' ÷ ' + b + ' + ' + c; }
      else if (f === 7) { b = ri(rng, 2, 9); q = ri(rng, 3, 14); a = q * b; c = ri(rng, 2, 9); ans = q * c; e = a + ' ÷ ' + b + ' × ' + c; }
      else { c = ri(rng, 2, 9); q = ri(rng, 3, 15); b = q * c; a = ri(rng, 11, 79); ans = a + q; e = a + ' + ' + b + ' ÷ ' + c; }
      if (ans >= 0) return { k: 'h', e: e, ans: ans };
    }
    return { k: 'h', e: '2 + 3 × 4', ans: 14 };
  }
  function fmtFix(v, p) {
    var s = String(Math.abs(v));
    if (p > 0) { while (s.length <= p) s = '0' + s; s = s.slice(0, -p) + '.' + s.slice(-p); }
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
      if (rng() < 0.4) {
        for (var t2 = 0; t2 < 200; t2++) {
          var dp = pick(rng, [1, 1, 1, 2]);
          var A6 = ri(rng, 11, 99), d6 = ri(rng, 3, 7);
          var v6 = (A6 / 10) / d6;
          var sc = dp === 1 ? 10 : 100;
          if (Math.abs(v6 * sc - Math.round(v6 * sc)) < 1e-9) continue;
          var r6 = Math.round(v6 * sc) / sc;
          return { k: 'h', e: fmtTrim(A6, 1) + ' ÷ ' + d6, note: '반올림하여 소수 ' + (dp === 1 ? '첫째' : '둘째') + ' 자리까지', ans: String(r6), dec: 1 };
        }
      }
      var Q = ri(rng, 3, 120), d = ri(rng, 2, 9);
      var Dvd = Q * d;
      return { k: 'h', e: fmtTrim(Dvd, 1) + ' ÷ ' + d, ans: fmtTrim(Q, 1), dec: 1 };
    }
    var D5 = pick(rng, [2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 24, 25, 35]);
    var q5 = ri(rng, 2, 12);
    var dvd5 = q5 * D5;
    return { k: 'h', e: fmtTrim(dvd5, 1) + ' ÷ ' + fmtTrim(D5, 1), ans: String(q5), dec: 1 };
  }
  function genFrac(rng, form, op) {
    if (form === 'addsub') {
      var d = ri(rng, 4, 12), a, b;
      if (op === 'add') {
        a = ri(rng, 1, d - 1); b = ri(rng, 1, d - 1);
        return { k: 'h', e: a + '/' + d + ' + ' + b + '/' + d, ansN: a + b, ansD: d, fr: 1 };
      }
      a = ri(rng, 2, d - 1); b = ri(rng, 1, a - 1);
      return { k: 'h', e: a + '/' + d + ' − ' + b + '/' + d, ansN: a - b, ansD: d, fr: 1 };
    }
    if (form === 'mul') {
      var d2 = ri(rng, 3, 9), a2 = ri(rng, 1, d2 - 1), n2 = ri(rng, 2, 5);
      return { k: 'h', e: a2 + '/' + d2 + ' × ' + n2, ansN: a2 * n2, ansD: d2, fr: 1 };
    }
    if (form === 'div') {
      var d3 = ri(rng, 3, 12), a3 = ri(rng, 1, d3 - 1), n3 = ri(rng, 2, 6);
      return { k: 'h', e: a3 + '/' + d3 + ' ÷ ' + n3, ansN: a3, ansD: d3 * n3, fr: 1 };
    }
    var dB = ri(rng, 2, 9), bB = ri(rng, 1, dB - 1);
    var dA = ri(rng, 2, 9), aA = 0;
    var maxA = Math.min(dA - 1, Math.floor((dA * bB - 1) / dB));
    if (maxA >= 1) aA = ri(rng, 1, maxA);
    else { dA = dB + 1; aA = ri(rng, 1, Math.min(dA - 1, bB)); }
    return { k: 'h', e: aA + '/' + dA + ' ÷ ' + bB + '/' + dB, ansN: aA * dB, ansD: dA * bB, fr: 1 };
  }
  function josaNumLegacy(n, withPat, withoutPat) { return josaNum(n, withPat, withoutPat); }
  function genGcdLcm(rng, mode) {
    var want = (mode === 'gcd' || mode === 'lcm') ? mode : (rng() < 0.5 ? 'gcd' : 'lcm');
    for (var t = 0; t < 800; t++) {
      var g = ri(rng, 2, 12), m = ri(rng, 2, 8), n = ri(rng, 2, 8);
      if (m === n || gcdOf(m, n) !== 1) continue;
      var a = g * m, b = g * n;
      if (a > 96 || b > 96) continue;
      return { k: 'h', e: josaNumLegacy(a, '과', '와') + ' ' + b + '의 ' + (want === 'gcd' ? '최대공약수' : '최소공배수'), ans: want === 'gcd' ? g : lcmOf(a, b) };
    }
    return { k: 'h', e: '6와 8의 최대공약수', ans: 2 };
  }
  function genRatio(rng, mode) {
    var want = mode === 'percent' ? 'pct' : mode === 'ratio_dec' ? 'dec' : mode === 'ratio_frac' ? 'frac' : pick(rng, ['dec', 'dec', 'pct', 'pct', 'frac']);
    if (want === 'pct') {
      for (var t = 0; t < 200; t++) {
        var b1 = pick(rng, [2, 4, 5, 10, 20, 25, 50]), a1 = ri(rng, 1, b1 - 1);
        if ((100 * a1) % b1 !== 0) continue;
        return { k: 'h', e: a1 + ' : ' + b1 + '의 비율(%)', ans: (100 * a1) / b1, suf: '%' };
      }
      return { k: 'h', e: '4 : 5의 비율(%)', ans: 80, suf: '%' };
    }
    if (want === 'dec') {
      for (var t2 = 0; t2 < 200; t2++) {
        var b2 = pick(rng, [2, 4, 5, 10, 20, 25, 50]), a2 = ri(rng, 1, b2 - 1);
        var v = a2 / b2, s = String(Math.round(v * 1000) / 1000);
        if (s.length > 6) continue;
        return { k: 'h', e: a2 + ' : ' + b2 + '의 비율(소수)', ans: s, dec: 1 };
      }
      return { k: 'h', e: '3 : 5의 비율(소수)', ans: '0.6', dec: 1 };
    }
    var b3 = ri(rng, 2, 9), a3 = ri(rng, 1, b3 - 1);
    return { k: 'h', e: a3 + ' : ' + b3 + '의 비율(분수)', ansN: a3, ansD: b3, fr: 1 };
  }
  function genProp(rng, mode) {
    var want = (mode === 'prop_eq' || mode === 'prop_share') ? mode : (rng() < 0.5 ? 'prop_eq' : 'prop_share');
    if (want === 'prop_eq') {
      for (var t = 0; t < 400; t++) {
        var a = ri(rng, 2, 9), b = ri(rng, 2, 9);
        if (a === b) continue;
        var k = ri(rng, 2, 5), c = a * k, d = b * k;
        if (d > 99) continue;
        return { k: 'h', e: a + ' : ' + b + ' = ' + c + ' : □', ans: d };
      }
      return { k: 'h', e: '2 : 3 = 6 : □', ans: 9 };
    }
    for (var t2 = 0; t2 < 400; t2++) {
      var m = ri(rng, 1, 5), n = ri(rng, 1, 5);
      if (m === n) continue;
      var tms = ri(rng, 2, 6), total = (m + n) * tms;
      if (total > 90) continue;
      var front = rng() < 0.5;
      return { k: 'h', two: 1, e: josaNum(total, '을', '를') + ' ' + m + ' : ' + josaNum(n, '으로', '로') + ' 나눈 ' + (front ? '앞' : '뒤') + '의 수', ans: front ? m * tms : n * tms };
    }
    return { k: 'h', e: '20을 2 : 3으로 나눌 때 앞의 수', ans: 8 };
  }
  function num2(v) { return String(Math.round(v * 100) / 100); }
  function genCircle(rng, mode) {
    var want = (mode === 'circle_round' || mode === 'circle_area') ? mode : (rng() < 0.5 ? 'circle_round' : 'circle_area');
    var pi = rng() < 0.78 ? 3.14 : 3.1;
    if (want === 'circle_round') {
      var useD = rng() < 0.5, rr = ri(rng, 1, 12);
      var round = useD ? (rr * 2) * pi : rr * 2 * pi;
      return { k: 'h', e: (useD ? '지름 ' + (rr * 2) + 'cm' : '반지름 ' + rr + 'cm') + ' 원의 둘레', note: '원주율 ' + pi, ans: num2(round), dec: 1, suf: 'cm' };
    }
    var useD2 = rng() < 0.4, r2 = ri(rng, 1, 12);
    var rad = r2, d2 = r2 * 2;
    return { k: 'h', e: (useD2 ? '지름 ' + d2 + 'cm' : '반지름 ' + rad + 'cm') + ' 원의 넓이', note: '원주율 ' + pi, ans: num2(rad * rad * pi), dec: 1, suf: 'cm²' };
  }

  /* -------------------------------------------------- 예전 단원 문제 만들기 */
  function resolveOp(u, sel, rng) {
    if (sel.op === 'addsub') return rng() < 0.5 ? 'add' : 'sub';
    if (sel.op === 'mixed') return u.base.kind === 'muldiv' ? (rng() < 0.5 ? 'mul' : 'div') : 'mixed';
    return sel.op;
  }
  function layoutOf(sel, rng) {
    var f = sel && sel.form;
    if (f === 'h') return 'h';
    if (f === 'mix') return rng() < 0.5 ? 'h' : 'v';
    return 'v';
  }
  function makeLegacyProblem(u, sel, rng) {
    var kind = u.base.kind, op = resolveOp(u, sel, rng), p = null;
    var carry = C.carryMode(sel, u);
    var rem = sel.rem === 'with' || sel.rem === 'none' ? sel.rem : 'mix';
    if (kind === 'addsub1') return genSmall(rng, op);
    if (kind === 'addsub') {
      var d = u.base.digits, lay = layoutOf(sel, rng);
      if (u.base.oneDigit) {
        if (op === 'add') { var r1 = genAddOneDigitB(rng, d, carry); p = { k: 'v', a: r1.a, o: '+', b: r1.b, ans: r1.ans }; }
        else { var r2 = genSubOneDigitB(rng, d, carry); p = { k: 'v', a: r2.a, o: '−', b: r2.b, ans: r2.ans }; }
      } else {
        if (op === 'add') { var r3 = genAdd(rng, d, carry); p = { k: 'v', a: r3.a, o: '+', b: r3.b, ans: r3.ans }; }
        else { var r4 = genSub(rng, d, carry); p = { k: 'v', a: r4.a, o: '−', b: r4.b, ans: r4.ans }; }
      }
      p.f = lay;
      return p;
    }
    if (kind === 'mul') { var mp = genMul(rng, u.base.form); if (mp.k === 'v') mp.f = layoutOf(sel, rng); return mp; }
    if (kind === 'div') { var dp = genDiv(rng, u.base.form, rem); dp.f = layoutOf(sel, rng); return dp; }
    if (kind === 'muldiv') {
      if (op === 'mul') { var m2 = genMul(rng, u.base.big ? '4x2' : '3x2'); m2.f = layoutOf(sel, rng); return m2; }
      var d3 = genDiv(rng, u.base.big ? '4x2' : '3x2', rem); d3.f = layoutOf(sel, rng); return d3;
    }
    if (kind === 'mixed') return genMixed(rng);
    if (kind === 'dec') return genDec(rng, u.base.form, op);
    if (kind === 'frac') return genFrac(rng, u.base.form, op);
    if (kind === 'gcdlcm') return genGcdLcm(rng, op);
    if (kind === 'ratio') return genRatio(rng, op);
    if (kind === 'prop') return genProp(rng, op);
    if (kind === 'circle') return genCircle(rng, op);
    return null;
  }

  /* ------------------------------------------------ 30문제 만들기 (시드) */
  function pkey(p) {
    if (p.k === 'v') return 'v|' + p.a + p.o + p.b;
    if (p.k === 'h') return 'h|' + p.e + (p.note ? '|' + p.note : '');
    return 'dv|' + p.dvd + '/' + p.dvs + '=' + p.q + ',' + p.r;
  }

  /** 세로셈 자료(a·o·b)로 만들어진 가로셈 문제에 식(e)이 빠져 있으면 채워 준다 */
  function withHorizExpr(p) {
    if (p && p.k === 'v' && p.f === 'h' && (p.e == null || p.e === '')) p.e = p.a + ' ' + p.o + ' ' + p.b;
    return p;
  }

  function generateProblems(cfg) {
    var u = C.unit(cfg.unitKey);
    if (!u) throw new Error('없는 단원: ' + cfg.unitKey);
    var rng = mulberry32((cfg.seed >>> 0) || 1);
    var out = [], seen = {}, guard = 0;
    var isStep = !!u.gen;
    var fail = 0, miss = 0;
    // 1) 서로 다른 문제로 30개 (문제 종류가 적은 스텝은 여기서 못 채운다)
    while (out.length < 30 && guard < 9000) {
      guard++;
      var band = Math.min(2, Math.floor(out.length / 10));
      var p = isStep ? makeStepProblem(u, cfg, rng, band) : makeLegacyProblem(u, cfg, rng);
      if (!p) { fail++; miss++; if (fail > 400 || miss > 400) break; continue; }
      withHorizExpr(p);
      var k = pkey(p);
      if (seen[k]) { miss++; if (miss > 400) break; continue; }
      seen[k] = 1;
      miss = 0;
      p.no = out.length + 1;
      p.band = band + 1;
      out.push(p);
    }
    // 2) 30가지가 안 되는 스텝(1학년 '모아 3·4·5 만들기' 등)은 같은 문제를 다시 내어
    //    한 장을 채운다 — 빈칸을 내지 않는 것이 우선 (설계서 1.6 폴백)
    while (out.length < 30) {
      var band2 = Math.min(2, Math.floor(out.length / 10));
      var p2 = isStep ? makeStepProblem(u, cfg, rng, band2) : makeLegacyProblem(u, cfg, rng);
      if (!p2) { fail++; if (fail > 900) throw new Error('문제를 만들지 못했어요 (' + u.id + ')'); continue; }
      withHorizExpr(p2);
      p2.no = out.length + 1;
      p2.band = band2 + 1;
      p2.dup = true;
      out.push(p2);
    }
    if (out.length < 30) throw new Error('문제를 30개 만들지 못했어요 (' + u.id + ')');
    return out;
  }

  /* --------------------------------------------------- 보기·채점 도우미 */
  function stmt(p) {
    if (p.k === 'v') return p.a + ' ' + p.o + ' ' + p.b;
    if (p.k === 'dv') {
      if (p.f === 'h' || p.dec) return p.dvd + ' ÷ ' + p.dvs;
      return p.dvd + ' ÷ ' + p.dvs;
    }
    if (p.k === 'h') return p.e + (p.suf ? ' (' + p.suf + ')' : '');
    return '';
  }
  function fracText(n, d) {
    var r = reduceFrac(n, d);
    n = r[0]; d = r[1];
    if (d === 1) return String(n);
    if (n < d) return n + '/' + d;
    var w = Math.floor(n / d), rem = n - w * d;
    return rem ? (w + ' ' + rem + '/' + d) : String(w);
  }
  function answerOf(p) {
    if (p.k === 'dv') return { q: String(p.q), r: String(p.r == null ? 0 : p.r) };
    if (p.fr) { var f = fracOf(p); return fracText(f[0], f[1]); }
    return String(p.ans);
  }
  function normNum(s) {
    s = String(s == null ? '' : s).trim().replace(/,/g, '');
    if (!/^\d{1,7}(\.\d{1,4})?$/.test(s)) return null;
    return parseFloat(s);
  }
  function normInt(s) {
    s = String(s == null ? '' : s).trim();
    if (!/^\d{1,7}$/.test(s)) return null;
    return parseInt(s, 10);
  }
  function reduceFrac(n, d) {
    var g = gcdOf(Math.abs(n), Math.abs(d)) || 1;
    return [n / g, d / g];
  }
  /**
   * 쓴 답을 분수로 읽는다 — '1 2/3'(대분수) / '3/4'(분수) / '2'(자연수)
   * → [분자, 분모, 종류, 대분수 정수부, 대분수 분자]
   */
  function parseMixed(s) {
    s = String(s == null ? '' : s).trim().replace(/\s+/g, ' ');
    var m = /^(\d{1,3}) (\d{1,3})\s*\/\s*(\d{1,3})$/.exec(s);
    if (m) {
      var w = +m[1], n = +m[2], d = +m[3];
      if (!d) return null;
      return [w * d + n, d, 'mixed', w, n];
    }
    m = /^(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(s);
    if (m) { var n2 = +m[1], d2 = +m[2]; return d2 ? [n2, d2, 'frac'] : null; }
    m = /^(\d{1,4})$/.exec(s);
    if (m) return [+m[1], 1, 'int'];
    return null;
  }
  function parseFrac(s) {
    s = String(s == null ? '' : s).trim();
    var m = /^(\d{1,4})\s*\/\s*(\d{1,4})$/.exec(s);
    if (m) { var n = +m[1], d = +m[2]; return d ? [n, d] : null; }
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

  /**
   * 분수 채점 — 값이 같으면 정답. 단 분수 부분은 기약분수여야 한다.
   * 대분수로 써도 되고 가분수로 써도 된다(설계서 1.3).
   */
  function fracAnswerOk(p, s) {
    var got = parseMixed(s);
    if (!got) return false;
    var f0 = fracOf(p), low = reduceFrac(f0[0], f0[1]);
    var vn = low[0], vd = low[1];
    if (vd === 1) return got[2] === 'int' && got[0] === vn;
    if (got[1] !== vd) {
      // 값이 같아도 분모가 다르면 약분 전 표기 — 오답
      return false;
    }
    return got[0] === vn;
  }

  function check(p, input) {
    if (p.k === 'dv') {
      var q = normNum(input && input.q);
      if (q === null || Math.abs(q - Number(p.q)) > 1e-6) return false;
      var rs = String((input && input.r) || '').trim();
      var r = rs === '' ? 0 : normNum(rs);
      if (r === null) return false;
      return Math.abs(r - Number(p.r || 0)) < 1e-6;
    }
    var s = String(input == null ? '' : input).trim();
    if (s === '') return false;
    if (p.fr) return fracAnswerOk(p, s);
    if (p.dec) {
      if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return false;
      var v = parseFloat(s);
      return Math.abs(v - parseFloat(p.ans)) < 1e-6;
    }
    var n = normInt(s);
    return n !== null && n === p.ans;
  }

  function display(p, val) { return String(val == null ? '' : val); }

  /* ------------------------------------------------------- 테스트용 훅 */
  function debugMake(stepId, seed, band) {
    var u = C.unit(stepId);
    var rng = mulberry32((seed >>> 0) || 1);
    return makeStepProblem(u, { op: u.def, form: '' }, rng, band || 0);
  }

  M.GEN = {
    hashSeed: hashSeed, mulberry32: mulberry32, generateProblems: generateProblems,
    stmt: stmt, answerOf: answerOf, check: check, normInt: normInt, normNum: normNum, display: display,
    parseFrac: parseFrac, parseMixed: parseMixed, reduceFrac: reduceFrac, fracEq: fracEq, fracOf: fracOf,
    gcdOf: gcdOf, lcmOf: lcmOf,
    carryAdd: carryAdd, borrowSub: borrowSub, carryMul: carryMul, dropDownFlag: dropDownFlag,
    makeStepProblem: makeStepProblem, debugMake: debugMake, KIND_FN: KIND_FN
  };
})();
