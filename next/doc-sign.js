/*
 * ===== 版本紀錄（最新在最上面）=====
 * 檔名：doc-sign.js（員工端「文件簽署」）｜放在 GitHub Pages：mountaintown-liff，由 app.html 載入
 * 2026-12-27-02  下載改用 app.html 的 openExternal（員工系統搬出 LINE，平常不載入 LINE 元件）
 * 2026-12-27-01  05:20  新建（負責人 12/27「可以寫」）：文件清單、看全文、同意電子簽署、手寫簽名、改簽紙本、下載
 *                       後端 staff：docList／docOpen／docSign／docPaper。PDF 用 lib/pdf.min.js（pdf.js 3.11.174，放在同一個 repo）顯示。
 * 這個檔案是公開的：不含員工資料，文件登入後才由後端提供（5 分鐘臨時連結）。
 * 用到 app.html 的：staffCall、show、toast、esc、inLineApp、openExternal
 * ====================================
 */
(function () {
  'use strict';
  var CSS = '.ds-page{background:#fff;margin:0 auto 10px;box-shadow:0 1px 4px rgba(0,0,0,.18);display:block}' +
    '.ds-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;background:#ddd;padding:8px 0;border-radius:8px}' +
    '.ds-pad{width:100%;height:190px;border:2px dashed #c9b5aa;border-radius:10px;background:#fff;touch-action:none;display:block}' +
    '.ds-agree{display:flex;gap:10px;align-items:flex-start;font-size:15px;line-height:1.6;margin-bottom:12px}' +
    '.ds-agree input{width:22px;height:22px;margin-top:2px;flex:none;accent-color:var(--green)}';
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  function el(id) { return document.getElementById(id); }
  function addScreen(id, back, title) {
    var d = document.createElement('div'); d.className = 'screen'; d.id = id;
    d.innerHTML = '<div class="header"><div class="header-wrap"><button class="back">‹</button><div class="header-title">' + title + '</div></div></div><div class="content" id="' + id + 'Body"></div>';
    d.querySelector('.back').onclick = back;
    document.body.insertBefore(d, el('toast'));
  }
  addScreen('sDocs', function () { show('sMenu'); }, '文件簽署');
  addScreen('sDoc', function () { openDocs(); }, '文件');

  var cur = null, seq = 0, busyDoc = false, pad = null;
  function day(iso) { return iso ? new Date(iso).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' }) : ''; }
  var TAG = { sent: ['待簽署', 'warn'], signed: ['已簽署', 'ok'], paper: ['改簽紙本', 'blue'], paper_done: ['紙本已簽', 'ok'], 'void': ['已作廢', 'gray'] };

  // 首頁：有文件待簽時顯示提示卡
  window.loadDocBanner = async function () {
    try {
      var r = await staffCall('docList'), b = el('docBanner');
      if (!b || r.error) return;
      b.style.display = r.pending > 0 ? '' : 'none';
      b.innerHTML = '✍️ 你有 <b>' + r.pending + '</b> 份文件等你簽署，點這裡查看 ›';
    } catch (e) {}
  };
  window.openDocs = async function () {
    cur = null; seq++;
    show('sDocs');
    var box = el('sDocsBody');
    box.innerHTML = '<div class="card" style="text-align:center;color:#999">讀取中…</div>';
    try {
      var r = await staffCall('docList');
      if (r.error) throw new Error(r.error);
      if (!r.docs.length) { box.innerHTML = '<div class="card" style="text-align:center;color:#999">目前沒有文件</div>'; loadDocBanner(); return; }
      box.innerHTML = '<div class="card">' + r.docs.map(function (d) {
        var t = TAG[d.status] || ['', 'gray'];
        return '<div class="ps-item" data-id="' + esc(d.doc_id) + '"><div><div style="font-size:15px;font-weight:500">' + esc(d.title) + '</div><div class="ps-sub">' +
          (d.status === 'sent' ? day(d.sent_at) + ' 收到' : d.signed_at ? day(d.signed_at) + ' 簽署' : day(d.paper_at) + ' 選擇紙本') + '・' + d.pages + ' 頁</div></div><span class="badge ' + t[1] + '">' + t[0] + '</span></div>';
      }).join('') + '</div><div class="hint" style="text-align:center">只有你和負責人看得到你的文件。</div>';
      [].forEach.call(box.querySelectorAll('.ps-item'), function (x) { x.onclick = function () { openDoc(x.getAttribute('data-id')); }; });
      loadDocBanner();
    } catch (e) { box.innerHTML = '<div class="card">讀取失敗：' + esc(e.message || e) + '</div>'; }
  };

  var libP = null;
  function lib() {
    if (window.pdfjsLib) return Promise.resolve();
    if (!libP) libP = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '../lib/pdf.min.js';
      s.onload = function () { pdfjsLib.GlobalWorkerOptions.workerSrc = '../lib/pdf.worker.min.js'; ok(); };
      s.onerror = function () { libP = null; s.remove(); no(new Error('讀取閱讀器失敗，請檢查網路')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  async function openDoc(id) {
    var my = ++seq;
    show('sDoc'); window.scrollTo(0, 0);
    var box = el('sDocBody');
    box.innerHTML = '<div class="card" style="text-align:center;color:#999">讀取文件中…</div>';
    try {
      var r = await staffCall('docOpen', { doc_id: id });
      if (r.error) throw new Error(r.error);
      await lib();
      var pdf = await pdfjsLib.getDocument({ url: r.url, isEvalSupported: false }).promise;
      if (my !== seq) return;
      cur = { r: r, pdf: pdf, zoom: 1, read: false };
      var need = r.status === 'sent';
      box.innerHTML = '<div style="font-size:16px;font-weight:600;margin:0 2px 4px">' + esc(r.title) + '</div>' +
        (need ? '<div class="hint" style="margin:0 2px 8px">請看完全文，看到最後就可以簽名。</div>' : '') +
        '<div class="btn-row" style="margin:0 0 8px"><button class="btn btn-secondary" id="dsZoom">放大</button><button class="btn btn-secondary" id="dsDl">下載</button></div>' +
        '<div class="ds-wrap" id="dsPages"></div><div id="dsEnd" style="height:1px"></div><div id="dsSign" style="margin-top:12px"></div>';
      el('dsZoom').onclick = function () { cur.zoom = cur.zoom === 1 ? 1.8 : 1; this.textContent = cur.zoom === 1 ? '放大' : '縮回'; drawPages(); };
      el('dsDl').onclick = download;
      await drawPages();
      if (my !== seq) return;
      if (need) watchEnd(); else doneBox();
    } catch (e) { if (my === seq) box.innerHTML = '<div class="card">讀取失敗：' + esc(e.message || e) + '<button class="btn btn-secondary" onclick="openDocs()">回文件清單</button></div>'; }
  }
  var drawNo = 0;
  async function drawPages() {
    var no = ++drawNo, c = cur, wrap = el('dsPages');
    var w = Math.floor((wrap.clientWidth || 340) * c.zoom), dpr = Math.min(window.devicePixelRatio || 1, c.zoom > 1 ? 1.5 : 2), list = [];
    var frag = document.createDocumentFragment();
    for (var i = 1; i <= c.pdf.numPages; i++) {
      var pg = await c.pdf.getPage(i); if (no !== drawNo || c !== cur) return;
      var v0 = pg.getViewport({ scale: 1 }), cv = document.createElement('canvas');
      cv.className = 'ds-page'; cv.style.width = w + 'px'; cv.style.height = Math.round(w * v0.height / v0.width) + 'px';
      frag.appendChild(cv); list.push([pg, cv, w / v0.width * dpr]);
    }
    wrap.innerHTML = ''; wrap.appendChild(frag);
    for (var j = 0; j < list.length; j++) {
      if (no !== drawNo || c !== cur) return;
      var v = list[j][0].getViewport({ scale: list[j][2] }), k = list[j][1];
      k.width = v.width; k.height = v.height;
      await list[j][0].render({ canvasContext: k.getContext('2d'), viewport: v }).promise;
    }
  }
  function watchEnd() {
    el('dsSign').innerHTML = '<div class="hint" style="text-align:center">往下滑到文件最後，就會出現簽名欄</div>';
    var c = cur, io = new IntersectionObserver(function (en) {
      if (c !== cur) { io.disconnect(); return; }
      if (en.some(function (x) { return x.isIntersecting; })) { io.disconnect(); signBox(); }
    });
    io.observe(el('dsEnd'));
  }
  function signBox() {
    var r = cur.r, n = r.spots.length;
    el('dsSign').innerHTML = '<div class="card"><label class="ds-agree"><input type="checkbox" id="dsAgree"><span>' + esc(r.consent) + '</span></label>' +
      '<div class="label">請用手指在框內簽名（全名）' + (n > 1 ? '，會放在這份文件的 ' + n + ' 個簽名欄' : '') + '</div><canvas class="ds-pad" id="dsPad"></canvas>' +
      '<div class="btn-row"><button class="btn btn-secondary" id="dsClear">重簽</button><button class="btn btn-primary" id="dsOk" disabled>確認簽署</button></div>' +
      '<div class="hint">簽署日期會自動填今天。系統會記錄簽署時間、登入方式和文件指紋（用來證明內容沒被改過）。</div></div>' +
      '<div class="card"><div style="font-size:14px;color:#555;line-height:1.7">不想用電子方式簽，可以改簽紙本，負責人會印出來給你。對內容有疑問，請先問負責人再簽。</div>' +
      '<input class="input" id="dsNote" maxlength="200" placeholder="想說明的話（選填）" style="margin-top:8px"><button class="btn btn-secondary" id="dsPaper">我要簽紙本</button></div>';
    pad = makePad(el('dsPad'), ready);
    el('dsAgree').onchange = ready;
    el('dsClear').onclick = function () { pad.clear(); ready(); };
    el('dsOk').onclick = submit;
    var armed = false;
    el('dsPaper').onclick = function () {
      if (!armed) { armed = true; this.textContent = '再按一次，確定改簽紙本'; return; }
      paper(this);
    };
  }
  function ready() { el('dsOk').disabled = busyDoc || !(el('dsAgree').checked && pad.ok()); }

  // 簽名板：回傳裁切好的透明底 PNG
  function makePad(cv, onChange) {
    var dpr = Math.max(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight, g = cv.getContext('2d');
    cv.width = W * dpr; cv.height = H * dpr; g.scale(dpr, dpr); g.lineWidth = 2.8; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#111';
    var last = null, len = 0, b = null;
    function pt(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function grow(p) { b = b ? [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])] : [p[0], p[1], p[0], p[1]]; }
    cv.onpointerdown = function (e) { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} last = pt(e); grow(last); };
    cv.onpointermove = function (e) {
      if (!last) return; e.preventDefault();
      var p = pt(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke();
      len += Math.hypot(p[0] - last[0], p[1] - last[1]); grow(p); last = p;
    };
    cv.onpointerup = cv.onpointercancel = function () { last = null; onChange(); };
    return {
      ok: function () { return len > 60; },
      clear: function () { g.clearRect(0, 0, W, H); len = 0; b = null; },
      png: function () {
        var m = 6, x = Math.max(0, b[0] - m), y = Math.max(0, b[1] - m), w = Math.min(W, b[2] + m) - x, h = Math.min(H, b[3] + m) - y, o = document.createElement('canvas');
        o.width = w * dpr; o.height = h * dpr; o.getContext('2d').drawImage(cv, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, w * dpr, h * dpr);
        return o.toDataURL('image/png').split(',')[1];
      }
    };
  }
  async function submit() {
    if (busyDoc) return;
    var btn = el('dsOk'); busyDoc = true; btn.disabled = true; btn.textContent = '簽署中…';
    try {
      var r = await staffCall('docSign', { doc_id: cur.r.doc_id, sha: cur.r.sha, agree: el('dsAgree').checked, signature: pad.png() });
      if (r.error) throw new Error(r.error);
      toast('✅ 已簽署' + (r.left ? '，還有 ' + r.left + ' 份' : '，全部簽完了'), 3500);
      busyDoc = false; openDocs();
    } catch (e) { busyDoc = false; toast('❌ ' + (e.message || e), 5000); if (el('dsOk')) { btn.textContent = '確認簽署'; ready(); } }
  }
  async function paper(btn) {
    if (busyDoc) return; busyDoc = true; btn.disabled = true;
    try {
      var r = await staffCall('docPaper', { doc_id: cur.r.doc_id, note: el('dsNote').value });
      if (r.error) throw new Error(r.error);
      toast('已通知負責人準備紙本', 3500); busyDoc = false; openDocs();
    } catch (e) { busyDoc = false; btn.disabled = false; toast('❌ ' + (e.message || e), 5000); }
  }
  function doneBox() {
    var s = cur.r.status, t = s === 'paper' ? '你選擇簽紙本，負責人會印出來給你簽。' : s === 'void' ? '這份文件已作廢，不再有效。' : '這份文件已在 ' + day(cur.r.signed_at) + ' 簽署完成。';
    el('dsSign').innerHTML = '<div class="card" style="text-align:center;font-size:14px;color:#555">' + t + '</div>';
  }
  // 下載：LINE 裡不能直接存檔，改用手機瀏覽器打開；連結 5 分鐘有效，所以每次重新拿
  async function download() {
    try {
      var inLine = inLineApp(), w = inLine ? null : window.open('', '_blank');
      var r = await staffCall('docOpen', { doc_id: cur.r.doc_id });
      if (r.error) { if (w) w.close(); throw new Error(r.error); }
      if (inLine) openExternal(r.download);
      else if (w) w.location.href = r.download; else location.href = r.download;
    } catch (e) { toast('❌ ' + (e.message || e), 4000); }
  }
  if (el('sMenu') && el('sMenu').classList.contains('active')) loadDocBanner();   // 這個檔比登入慢載入時補讀一次
})();
