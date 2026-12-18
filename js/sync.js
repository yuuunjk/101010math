/* 11math · 10·10·10 연산 — 구글 시트(Apps Script 웹 앱) 다기기 동기화
   POST text/plain JSON  →  { action:'sync' | 'ping' | 'get', key, ... }
   Apps Script 쪽(`11math_apps-script`)이 Sheets · Calendar · History 세 시트를 읽고 합쳐 돌려준다. */
(function () {
  'use strict';

  var M = (window.M11 = window.M11 || {});
  var S = M.STORE;
  var timer = null, busy = false, listeners = [];

  function cfg() {
    var st = S.state.settings;
    return { url: String(st.syncUrl || '').trim(), key: String(st.syncKey || '1004').trim() || '1004' };
  }
  function configured() { return !!cfg().url; }

  async function request(url, body) {
    if (!url) throw new Error('Apps Script 주소를 먼저 넣어 주세요.');
    var res;
    try {
      res = await fetch(url, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
      });
    } catch (e) {
      throw new Error('주소에 연결하지 못했어요. 배포 주소와 인터넷을 확인해 주세요.');
    }
    var text = await res.text();
    var data;
    try { data = JSON.parse(text); } catch (e) {
      throw new Error('응답을 읽지 못했어요. 웹 앱 액세스가 "모든 사용자"인지 확인해 주세요.');
    }
    if (!data || !data.ok) throw new Error((data && data.error) || '동기화에 실패했어요.');
    return data;
  }

  function localPayload(extra) {
    return Object.assign({
      action: 'sync',
      device: S.state.deviceId,
      sheets: Object.keys(S.state.sheets).map(function (k) { return S.state.sheets[k]; }),
      deleted: S.state.deletedSheets || {},
      calResets: S.state.calResets || {},
      calendar: S.state.calendar,
      history: (S.state.history || []).slice(-200)
    }, extra || {});
  }

  function emit(r) {
    listeners.forEach(function (fn) { try { fn(r); } catch (e) { /* noop */ } });
  }

  async function ping(url, key) {
    var data = await request(url, { action: 'ping', key: key });
    return data;
  }

  async function syncNow() {
    if (!configured()) return { ok: false, skipped: true };
    if (busy) { schedule(800); return { ok: false, busy: true }; }
    busy = true;
    try {
      var c = cfg();
      var data = await request(c.url, localPayload({ key: c.key }));
      var changed = S.mergeRemote(data);
      S.state.settings.lastSyncAt = Date.now();
      S.state.settings.lastSyncStatus = 'ok';
      S.save();
      emit({ ok: true, changed: changed, data: data });
      return { ok: true, changed: changed, data: data };
    } catch (err) {
      S.state.settings.lastSyncStatus = 'error:' + err.message;
      S.save();
      emit({ ok: false, error: err.message });
      return { ok: false, error: err.message };
    } finally {
      busy = false;
    }
  }

  /** 다른 기기에서 만든 문제번호를 서버에서 하나만 가져온다 */
  async function fetchSheet(code) {
    if (!configured()) return null;
    try {
      var c = cfg();
      var data = await request(c.url, { action: 'get', key: c.key, code: code });
      if (data && data.sheet) {
        S.mergeRemote({ ok: true, sheets: [data.sheet] });
        return data.sheet;
      }
    } catch (e) { /* 없으면 null */ }
    return null;
  }

  function schedule(ms) {
    if (!configured()) return;
    clearTimeout(timer);
    timer = setTimeout(function () { syncNow(); }, ms == null ? 1400 : ms);
  }

  function onChange(fn) { listeners.push(fn); }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && configured()) syncNow();
  });

  M.SYNC = { configured: configured, syncNow: syncNow, ping: ping, fetchSheet: fetchSheet, schedule: schedule, onChange: onChange };
})();
