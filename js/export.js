/* WAP-Eavan · export.js
   导出交付包：把当前场景固化为「可独立播放的演示网页」并打包为 zip。
   设计原则：
   - 完全外挂，不改动 sim.js 运动状态机，也不改任何既有模块内部逻辑；
   - 复用 sceneClear.snapshot() 的整库序列化结果；
   - 独立 HTML 内联 three.js + 全部模块 + CSS，注入快照与演示模式脚本；
   - 演示模式隐藏全部编辑 UI，进入即循环播放仿真，鼠标/触摸可 360° 旋转与缩放；
   - ZIP 为纯前端实现（store 模式 + CRC32），无第三方依赖、离线可用。 */
(function (global) {
  'use strict';
  var WAP = global.WAP = global.WAP || {};
  var D = global.document;
  var E = { busy: false, snap: null };

  var SRC = [
    'vendor/three.min.js',
    'js/core.js', 'js/physics.js', 'js/materials.js', 'js/scene.js', 'js/rack.js',
    'js/handles.js', 'js/transform.js', 'js/sim.js', 'js/equipment.js', 'js/routes.js',
    'js/flow.js', 'js/terminals.js', 'js/carrier.js', 'js/pallets.js', 'js/ui.js',
    'js/ambient.js', 'js/sceneClear.js', 'js/device.js', 'js/app.js'
  ];

  function $(id) { return D.getElementById(id); }
  function toast(msg) { if (WAP.ui && WAP.ui.toast) WAP.ui.toast(msg); }
  function esc(s) { return String(s).replace(/<\/script/gi, '<\\/script'); }

  /* ---------- 快照 ---------- */
  function snapshot() {
    var snap = null;
    try { snap = WAP.sceneClear && WAP.sceneClear.snapshot ? WAP.sceneClear.snapshot() : null; } catch (e) {}
    if (!snap) {
      var st = WAP.state || {};
      snap = { _kind: 'wap-eavan-warehouse', _v: 1, _at: Date.now(),
        cfg: JSON.parse(JSON.stringify(st.cfg || {})), overrides: st.overrides || {},
        cargoOverrides: st.cargoOverrides || {}, cargoClassOverrides: st.cargoClassOverrides || {},
        shuttleColors: st.shuttleColors || {}, devices: null, routes: null,
        loop: WAP.flow && WAP.flow.loop };
    }
    return snap;
  }

  /* ---------- 读取源码（同源 fetch；失败时给出明确提示） ---------- */
  function fetchText(url) {
    return global.fetch(url).then(function (r) {
      if (!r.ok) throw new Error('读取 ' + url + ' 失败（' + r.status + '）');
      return r.text();
    });
  }
  function loadSources() {
    var tasks = [fetchText('index.html'), fetchText('css/style.css')];
    SRC.forEach(function (p) { tasks.push(fetchText(p)); });
    return global.Promise.all(tasks).then(function (arr) {
      return { html: arr[0], css: arr[1], js: arr.slice(2) };
    });
  }

  /* ---------- 演示模式：内联样式 ---------- */
  var DEMO_CSS = [
    'html,body{height:100%;margin:0;overflow:hidden;background:#eef2f8}',
    '.app{height:100dvh;display:block;position:relative}',
    '.topbar,.statusbar,.side-dock,.orbit-tools,.view-bar,.model-panel,',
    '.tf-hud,.viewport-tip,.sel-card,.ctx-panel,.dev-panel,.drag-hud,.nav-control,',
    '.loading,.toast{display:none!important}',
    '.viewport{position:absolute!important;inset:0;width:100%!important;height:100%!important;border:0!important;background:transparent!important}',
    '#c{width:100%!important;height:100%!important;touch-action:none;cursor:grab}',
    '#c:active{cursor:grabbing}',
    '.demo-brand{position:absolute;left:22px;top:20px;z-index:9;display:flex;align-items:center;gap:10px;',
    '  font-family:"Microsoft YaHei",sans-serif;pointer-events:none;text-shadow:0 1px 6px rgba(255,255,255,.7)}',
    '.demo-brand .mk{width:30px;height:30px;border-radius:8px;background:#1565C0;color:#fff;',
    '  display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}',
    '.demo-brand .tt{font-size:15px;font-weight:700;color:#1A237E}',
    '.demo-brand .sb{font-size:11px;color:#616161}',
    '.demo-hint{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);z-index:9;',
    '  font-family:"Microsoft YaHei",sans-serif;font-size:12px;color:#37474f;',
    '  background:rgba(255,255,255,.78);border:1px solid #dbe4f0;border-radius:20px;',
    '  padding:7px 16px;pointer-events:none;white-space:nowrap}',
    '.demo-pill{position:absolute;right:20px;top:20px;z-index:9;font-family:"Microsoft YaHei",sans-serif;',
    '  font-size:11px;color:#1565C0;background:rgba(255,255,255,.8);border:1px solid #dbe4f0;',
    '  border-radius:20px;padding:6px 13px;pointer-events:none}'
  ].join('\n');

  /* ---------- 演示模式：内联脚本（在 app.js 之后执行） ---------- */
  /* 快照注入脚本：必须在所有模块之前执行，让 core.load / equipment.load 读到场景 */
  function seedScript(snap) {
    return `<script>(function(){var LS=window.localStorage,s=${JSON.stringify(snap)};try{
if(s.cfg)LS.setItem("wap-eavan.config.v1",JSON.stringify(s.cfg));
if(s.overrides)LS.setItem("wap-eavan.overrides.v1",JSON.stringify(s.overrides));
if(s.cargoOverrides)LS.setItem("wap-eavan.cargo-overrides.v1",JSON.stringify(s.cargoOverrides));
if(s.cargoClassOverrides)LS.setItem("wap-eavan.cargo-class-overrides.v1",JSON.stringify(s.cargoClassOverrides));
if(s.shuttleColors)LS.setItem("wap-eavan.shuttle-colors.v1",JSON.stringify(s.shuttleColors));
if(s.devices)LS.setItem("wap-eavan.equipment.v2",JSON.stringify(s.devices));
if(s.routes)LS.setItem("wap-eavan.routes.v3",JSON.stringify(s.routes));
LS.setItem("wap-eavan.flow.v1",JSON.stringify({loop:true}));
LS.setItem("wap-eavan.device.v1","pc");
}catch(e){}})();</script>`;
  }

  function demoScript(snap, name) {
    var payload = JSON.stringify(snap);
    var label = String(name).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `
(function(){
  window.__DEMO_ERRORS__=[];
  window.addEventListener('error',function(e){window.__DEMO_ERRORS__.push(String(e.message||'error')+' @ '+(e.filename||'')+':'+(e.lineno||''));});
  var snap=${payload};
  function ui(){
    var app=document.querySelector(".app");if(!app){setTimeout(ui,60);return;}
    app.insertAdjacentHTML("afterbegin",'<div class="demo-brand"><span class="mk">E</span><span><span class="tt">Eavan-立库仿真系统</span><br><span class="sb">${label} · 演示场景</span></span></div><div class="demo-pill">● 仿真循环播放中</div><div class="demo-hint">拖拽旋转视角 360° · 滚轮 / 双指缩放 · 右键 / Shift 拖拽平移</div>');
  }
  function boot(){
    if(!(window.WAP&&window.WAP.app&&window.WAP.app.ready)){setTimeout(boot,80);return;}
    var W=window.WAP;
    try{W.equipment&&W.equipment.load&&W.equipment.load();}catch(e){}
    try{W.routes&&W.routes.load&&W.routes.load();}catch(e){}
    try{W.app.commit&&W.app.commit();}catch(e){}
    try{W.flow&&W.flow.setLoop&&W.flow.setLoop(true);}catch(e){}
    try{W.sim&&W.sim.play&&W.sim.play();}catch(e){}
    setTimeout(function(){try{var g=W.state.geom;W.scene.fit([g.len,g.top,g.tot]);}catch(e){}},300);
    setTimeout(function(){var h=document.querySelector(".demo-hint");if(h)h.style.opacity="0.35";},9000);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ui);else ui();
  boot();
})();`;
  }

  /* ---------- 组装单文件 HTML ---------- */
  function buildHTML(src, snap, name) {
    var html = src.html;
    /* 去掉外链 resource，全部内联 */
    html = html.replace(/<link[^>]+rel="stylesheet"[^>]*>/i, '<style>\n' + src.css + '\n</style>');
    html = html.replace(/<link rel="icon"[^>]*>/i, '');
    /* 注入演示样式（body 结束前） */
    html = html.replace('</head>', '<style>\n' + DEMO_CSS + '\n</style>\n' + seedScript(snap) + '\n</head>');
    /* 移除原脚本标签，按原顺序内联源码 */
    html = html.replace(/<script src="[^"]+"><\/script>/gi, '');
    var inline = '';
    src.js.forEach(function (code) {
      inline += '<script>\n' + esc(code) + '\n</script>\n';
    });
    /* export.js 不在演示页运行；演示脚本置于所有模块之后 */
    inline += '<script>\n' + demoScript(snap, name) + '\n</script>';
    html = html.replace('</body>', inline + '\n</body>');
    /* 标题 */
    html = html.replace(/<title>[^<]*<\/title>/i, '<title>' + esc(name) + ' · Eavan 立库演示</title>');
    return html;
  }

  /* ---------- 预览截图（WebGL 画布需即时读取） ---------- */
  function previewPNG() {
    return new global.Promise(function (resolve) {
      try {
        var S = WAP.scene && WAP.scene.S;
        var canvas = S && S.canvas;
        if (!canvas || !S.renderer) { resolve(null); return; }
        global.requestAnimationFrame(function () {
          try {
            S.renderer.render(S.scene, S.camera);
            resolve(canvas.toDataURL('image/png'));
          } catch (e) { resolve(null); }
        });
      } catch (e) { resolve(null); }
    });
  }
  function dataURLBytes(dataUrl) {
    if (!dataUrl) return null;
    var i = dataUrl.indexOf(',');
    if (i < 0) return null;
    var bin = global.atob(dataUrl.slice(i + 1));
    var out = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
    return out;
  }

  /* ---------- ZIP（store 模式，含 CRC32） ---------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function enc(str) { return new TextEncoder().encode(str); }
  function zipStore(files) {
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc(f.name), data = f.data, crc = crc32(data);
      var lfh = new Uint8Array(30 + name.length), v = new DataView(lfh.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
      v.setUint16(8, 0, true); v.setUint16(10, 0, true); v.setUint16(12, 0, true);
      v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true);
      v.setUint16(26, name.length, true); v.setUint16(28, 0, true);
      lfh.set(name, 30);
      parts.push(lfh, data);
      var cdh = new Uint8Array(46 + name.length), cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
      cdh.set(name, 46);
      central.push(cdh);
      offset += lfh.length + data.length;
    });
    var cdSize = central.reduce(function (s, b) { return s + b.length; }, 0);
    var eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    return new Blob(parts.concat(central, [eocd]), { type: 'application/zip' });
  }

  /* ---------- 下载 ---------- */
  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = D.createElement('a');
    a.href = url; a.download = filename;
    D.body.appendChild(a); a.click();
    global.setTimeout(function () { D.body.removeChild(a); URL.revokeObjectURL(url); }, 800);
  }
  function baseName() {
    var c = (WAP.state && WAP.state.cfg) || {};
    var d = new Date(), p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return 'Eavan演示_' + (c.bays || 0) + '列' + (c.levels || 0) + '层_' +
      d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }

  /* ---------- 使用说明 ---------- */
  function readme(snap, name) {
    var c = snap.cfg || {}, nDev = (snap.devices && snap.devices.devices) ? snap.devices.devices.length : 0;
    var nRoute = (snap.routes && snap.routes.routes) ? snap.routes.routes.length : 0;
    return [
      'Eavan-立库仿真系统 · 客户演示交付包',
      '====================================',
      '',
      '场景名称：' + name,
      '导出时间：' + new Date().toLocaleString('zh-CN'),
      '库体规模：' + (c.bays || 0) + ' 列 × ' + (c.levels || 0) + ' 层',
      '设备数量：' + nDev + ' 台',
      '路线数量：' + nRoute + ' 条',
      '',
      '【文件说明】',
      '1. ' + name + '.html  —— 独立演示网页（双击即可在浏览器打开，无需联网、无需安装）',
      '2. scene.json      —— 场景数据备份，可在系统中通过「粘贴整库」恢复',
      '3. preview.png     —— 导出时的场景预览图',
      '4. README.txt      —— 本说明',
      '',
      '【演示网页操作】',
      '- 打开后自动循环播放仿真动画，无需点击播放；',
      '- 鼠标左键拖拽 / 单指拖动：360° 旋转视角；',
      '- 滚轮 / 双指捏合：缩放；',
      '- 右键拖拽 / Shift+拖拽：平移视角；',
      '- 编辑功能（建模、设备、路线面板）在演示网页中不显示。',
      '',
      '【兼容性】',
      '支持 Chrome / Edge / Firefox / Safari 等现代浏览器；电脑、平板、手机均可查看。',
      '首次打开需要浏览器支持 WebGL（绝大多数设备默认支持）。'
    ].join('\n');
  }

  /* ---------- 主流程 ---------- */
  function doExport(kind) {
    if (E.busy) { toast('正在生成，请稍候…'); return; }
    E.busy = true;
    var btn = $('exportConfirm');
    if (btn) { btn.disabled = true; btn.textContent = '正在生成…'; }
    var snap = snapshot();
    var name = baseName();
    toast('正在打包场景资源…');

    global.Promise.all([loadSources(), previewPNG()]).then(function (res) {
      var src = res[0], preview = res[1];
      var htmlStr = buildHTML(src, snap, name);
      var htmlBytes = enc(htmlStr);
      var jsonBytes = enc(JSON.stringify(snap, null, 2));
      var readmeBytes = enc(readme(snap, name));
      if (kind === 'html') {
        download(new Blob([htmlBytes], { type: 'text/html;charset=utf-8' }), name + '.html');
      } else if (kind === 'json') {
        download(new Blob([jsonBytes], { type: 'application/json;charset=utf-8' }), name + '.json');
      } else {
        var files = [
          { name: name + '.html', data: htmlBytes },
          { name: 'scene.json', data: jsonBytes },
          { name: 'README.txt', data: readmeBytes }
        ];
        var pv = dataURLBytes(preview);
        if (pv) files.push({ name: 'preview.png', data: pv });
        download(zipStore(files), name + '.zip');
      }
      toast('已生成 ' + (kind === 'zip' ? '交付压缩包' : kind === 'html' ? '演示网页' : '场景数据') + ' · 请查看浏览器下载');
      closeModal();
    }).catch(function (err) {
      toast('导出失败：' + (err && err.message ? err.message : err));
    }).then(function () {
      E.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '生成并下载'; }
    });
  }

  /* ---------- 模态框 ---------- */
  function openModal() {
    var mask = $('exportMask'); if (!mask) return;
    var snap = snapshot();
    var c = snap.cfg || {};
    var nDev = (snap.devices && snap.devices.devices) ? snap.devices.devices.length : 0;
    var nRoute = (snap.routes && snap.routes.routes) ? snap.routes.routes.length : 0;
    var info = $('expInfo');
    if (info) info.textContent = '当前场景：' + (c.bays || 0) + ' 列 × ' + (c.levels || 0) + ' 层 · ' +
      nDev + ' 台设备 · ' + nRoute + ' 条路线';
    mask.hidden = false;
  }
  function closeModal() { var m = $('exportMask'); if (m) m.hidden = true; }

  function init() {
    var b = $('btnExportPack');
    if (b) b.addEventListener('click', openModal);
    var x = $('exportCancelTop'); if (x) x.addEventListener('click', closeModal);
    var c = $('exportCancel'); if (c) c.addEventListener('click', closeModal);
    var m = $('exportMask');
    if (m) m.addEventListener('click', function (e) { if (e.target === m) closeModal(); });
    var ok = $('exportConfirm');
    if (ok) ok.addEventListener('click', function () {
      var sel = D.querySelector('input[name="expKind"]:checked');
      doExport(sel ? sel.value : 'zip');
    });
  }

  WAP.export = { init: init, snapshot: snapshot, buildHTML: buildHTML, zipStore: zipStore, open: openModal };
})(window);
