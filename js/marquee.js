/* WAP-Eavan · marquee.js
   设备鼠标框选 + 批量删除（外挂模块，不改动 sim.js / equipment.js 内部状态机）。
   触发：工具栏「框选」按钮进入模式，或任意时刻 Shift + 左键拖拽。
   判定：把每台设备中心点（世界坐标）投影到视口像素，落在框内即选中。
   高亮：给选中设备的 group 加描边盒（THREE.BoxHelper），不改动设备自身材质。 */
(function (global) {
  'use strict';
  var WAP = global.WAP = global.WAP || {};
  var D = global.document;
  var T = global.THREE;
  var M = { active: false, dragging: false, sx: 0, sy: 0, ids: [], helpers: [] };
  var box = null, bar = null, cnt = null, btn = null;

  function $(id) { return D.getElementById(id); }
  function toast(msg) { if (WAP.ui && WAP.ui.toast) WAP.ui.toast(msg); }
  function localPoint(e) {
    var host = WAP.scene && WAP.scene.S && WAP.scene.S.container;
    var r = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /* ---------- 视觉：选框矩形 ---------- */
  function paintRect(x1, y1, x2, y2) {
    if (!box) return;
    var l = Math.min(x1, x2), t = Math.min(y1, y2);
    var w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    box.style.left = l + 'px'; box.style.top = t + 'px';
    box.style.width = w + 'px'; box.style.height = h + 'px';
  }
  function showBar(n) {
    if (!bar) return;
    bar.hidden = false;
    if (cnt) cnt.textContent = '已选 ' + n + ' 台设备' + (n ? ' · 按 Delete 删除' : '');
  }
  function hideBar() { if (bar) bar.hidden = true; }

  /* ---------- 高亮盒 ---------- */
  function clearHelpers() {
    M.helpers.forEach(function (h) { try { WAP.scene.S.scene.remove(h); h.geometry && h.geometry.dispose(); } catch (e) {} });
    M.helpers = [];
  }
  function addHelpers(ids) {
    clearHelpers();
    var S = WAP.scene && WAP.scene.S;
    if (!S || !S.modelRoot) return;
    ids.forEach(function (id) {
      var g = null;
      S.modelRoot.traverse(function (o) {
        if (!g && o.userData && o.userData.devId === id && o.type === 'Group') g = o;
      });
      if (!g) {
        S.modelRoot.traverse(function (o) {
          if (!g && o.userData && o.userData.devId === id) g = o;
        });
      }
      if (!g) return;
      try {
        var h = new T.BoxHelper(g, 0xff9800);
        h.material.depthTest = false;
        S.scene.add(h);
        M.helpers.push(h);
      } catch (e) {}
    });
  }

  /* ---------- 投影判定 ---------- */
  function hitTest(x1, y1, x2, y2) {
    var S = WAP.scene && WAP.scene.S;
    if (!S || !WAP.equipment || !WAP.equipment.devices) return [];
    var l = Math.min(x1, x2), r = Math.max(x1, x2);
    var t = Math.min(y1, y2), b = Math.max(y1, y2);
    var out = [];
    var list = WAP.equipment.devices || [];   // 设备对象数组（含 group / cellKey）
    list.forEach(function (d) {
      var p = null;
      // 优先用设备 group 的世界包围盒中心，最贴近实际可见位置
      if (d.group) {
        try {
          var b = new T.Box3().setFromObject(d.group);
          if (!b.isEmpty()) p = b.getCenter(new T.Vector3());
        } catch (e) {}
      }
      if (!p) p = new T.Vector3(0, 1, 0);
      var s = WAP.scene.project(p);
      if (s.x >= l && s.x <= r && s.y >= t && s.y <= b) out.push(d.id);
    });
    return out;
  }

  /* ---------- 框选生命周期 ---------- */
  function onDown(e) {
    if (e.button !== 0 || (!e.shiftKey && !M.active)) return false;
    if (e.altKey) return false; // Alt 约定只旋转视角
    M.dragging = true;
    var p = localPoint(e);
    M.sx = p.x; M.sy = p.y;
    if (box) { box.hidden = false; paintRect(M.sx, M.sy, M.sx, M.sy); }
    return true;
  }
  function onMove(e) {
    if (!M.dragging) return false;
    var p = localPoint(e);
    paintRect(M.sx, M.sy, p.x, p.y);
    return true;
  }
  function onUp(e) {
    if (!M.dragging) return false;
    M.dragging = false;
    if (box) box.hidden = true;
    var p = localPoint(e);
    var moved = Math.abs(p.x - M.sx) + Math.abs(p.y - M.sy);
    if (moved < 6) { // 单击：清空选择
      M.ids = []; clearHelpers(); hideBar();
      return true;
    }
    M.ids = hitTest(M.sx, M.sy, p.x, p.y);
    addHelpers(M.ids);
    showBar(M.ids.length);
    if (M.ids.length) toast('已框选 ' + M.ids.length + ' 台设备');
    // Shift 拖拽是一次性的，不强制留在框选模式
    return true;
  }

  /* ---------- 批量删除 ---------- */
  function removeSelected() {
    if (!M.ids.length) { toast('请先框选设备'); return; }
    var ids = M.ids.slice();
    var n = WAP.equipment.removeMany ? WAP.equipment.removeMany(ids) : 0;
    M.ids = []; clearHelpers(); hideBar();
    toast('已删除 ' + n + ' 台设备');
  }
  function clearSelection() {
    M.ids = []; clearHelpers(); hideBar();
  }

  /* ---------- 模式切换 ---------- */
  function setActive(on) {
    M.active = !!on;
    var S = WAP.scene && WAP.scene.S;
    if (S) S.marquee = M.active;
    if (btn) {
      btn.classList.toggle('is-on', M.active);
      btn.setAttribute('aria-pressed', M.active ? 'true' : 'false');
    }
    if (WAP.scene && WAP.scene.setMode) WAP.scene.setMode(M.active ? 'rotate' : 'rotate');
    toast(M.active ? '框选模式：左键拖拽框选设备（再点按钮退出）' : '已退出框选模式');
  }

  function init() {
    box = $('marqueeBox'); bar = $('marqueeBar'); cnt = $('marqueeCount'); btn = $('btnMarquee');
    var S = WAP.scene && WAP.scene.S;
    if (!S) return;
    S.onMarqueeDown = onDown;
    S.onMarqueeMove = onMove;
    S.onMarqueeUp = onUp;
    if (btn) btn.addEventListener('click', function () { setActive(!M.active); });
    var clr = $('marqueeClear'); if (clr) clr.addEventListener('click', clearSelection);
    var del = $('marqueeDelete'); if (del) del.addEventListener('click', removeSelected);
    global.addEventListener('keydown', function (e) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        var t = e.target && e.target.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
        if (M.ids.length) { e.preventDefault(); removeSelected(); }
      }
      if (e.key === 'Escape') { if (M.active) setActive(false); clearSelection(); }
    });
  }

  WAP.marquee = {
    init: init, setActive: setActive, clear: clearSelection, removeSelected: removeSelected,
    get selected() { return M.ids.slice(); }, get active() { return M.active; }
  };
})(window);
