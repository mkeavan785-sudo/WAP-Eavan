/* WAP-Eavan · cloneRack.js
   一键克隆整库（外挂模块）：在当前四向库右侧「隔 2 个网格」位置生成一个外观完全一致的静态副本。
   - 不改动 WAP.state.cfg / sim 状态机 / 路线 / 设备账本；副本只是视觉展示，不参与仿真。
   - 用 THREE.Object3D.clone(true) 复制当前 rackRoot / simRoot / 设备根组，共享材质与贴图。
   - 副本挂在独立的 cloneRoot（modelRoot 的子组），可再次克隆、可一键清空。
   - 触发入口：右下角悬浮按钮「⧉ 复制整库」，与原顶栏复制/粘贴按钮无耦合。 */
(function (global) {
  'use strict';
  var WAP = global.WAP = global.WAP || {};
  var D = global.document;
  var T = global.THREE;
  var C = { copies: [], root: null };
  var CELL = 2.0, GAP_CELLS = 2;   // 与设备网格一致：隔 2 格 ≈ 4 m

  function $(id) { return D.getElementById(id); }
  function toast(msg) { if (WAP.ui && WAP.ui.toast) WAP.ui.toast(msg); }

  function ensureRoot() {
    var S = WAP.scene && WAP.scene.S;
    if (!S || !S.modelRoot) return null;
    if (!C.root || C.root.parent !== S.modelRoot) {
      C.root = new T.Group();
      C.root.name = 'cloneRoot';
      S.modelRoot.add(C.root);
    }
    return C.root;
  }

  /* 找设备根组：modelRoot 下带 equipment 标记的 Group（避免误抓 rackRoot/simRoot） */
  function equipmentRoot() {
    var S = WAP.scene && WAP.scene.S;
    if (!S || !S.modelRoot) return null;
    var found = null;
    S.modelRoot.children.forEach(function (g) {
      if (found || g === S.rackRoot || g === S.simRoot || g === S.handleRoot || g === C.root) return;
      if (g.type === 'Group' && g.children.length) {
        var tagged = false;
        for (var i = 0; i < g.children.length; i++) {
          if (g.children[i].userData && g.children[i].userData.kind === 'equipment') { tagged = true; break; }
        }
        if (tagged) found = g;
      }
    });
    return found;
  }

  function libraryWidth() {
    var g = WAP.state && WAP.state.geom;
    // 用设备网格的包围盒更可靠；退化时用库体长度
    var S = WAP.scene && WAP.scene.S;
    var w = g && g.len ? g.len : 40;
    if (S && S.rackRoot) {
      try {
        var b = new T.Box3().setFromObject(S.rackRoot);
        if (isFinite(b.max.x - b.min.x) && b.max.x - b.min.x > 1) w = b.max.x - b.min.x;
      } catch (e) {}
    }
    return w;
  }

  function cloneOnce() {
    var S = WAP.scene && WAP.scene.S;
    var root = ensureRoot();
    if (!S || !root) { toast('场景尚未就绪'); return null; }
    var eqRoot = equipmentRoot();

    var copy = new T.Group();
    copy.name = 'warehouseCopy#' + (C.copies.length + 1);

    // 货架本体 + 运行仿真视觉（车/货）+ 设备，都做静态视觉副本
    [S.rackRoot, S.simRoot, eqRoot].forEach(function (src) {
      if (!src) return;
      try {
        var c = src.clone(true);
        // 清理交互标记，避免副本被当作真实设备拾取
        c.traverse(function (o) {
          if (o.userData) { delete o.userData.devId; delete o.userData.liftId; }
        });
        copy.add(c);
      } catch (e) {}
    });

    // 位置：原库右侧，间隔 2 个网格；多份副本依次向右排列
    var step = libraryWidth() + CELL * GAP_CELLS;
    var n = C.copies.length;
    copy.position.x = step * (n + 1);
    root.add(copy);
    C.copies.push(copy);

    // 视角稍微拉远，保证两个库都在画面内
    try {
      var g = WAP.state.geom;
      WAP.scene.fit([g.len * (n + 2.4), g.top, g.tot]);
    } catch (e) {}

    toast('已在右侧生成第 ' + (n + 1) + ' 个库副本（静态展示）');
    updateButtons();
    return copy;
  }

  function clearCopies() {
    var root = ensureRoot();
    if (!root) return;
    while (root.children.length) {
      var c = root.children[0];
      root.remove(c);
      try { c.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); } catch (e) {}
    }
    C.copies = [];
    toast('已清除全部库副本');
    updateButtons();
  }

  function updateButtons() {
    var b = $('btnClearCopy');
    if (b) b.hidden = !C.copies.length;
    var n = $('cloneCount');
    if (n) { n.hidden = !C.copies.length; n.textContent = '副本 ' + C.copies.length; }
  }

  function init() {
    var b = $('btnCloneRack');
    if (b) b.addEventListener('click', cloneOnce);
    var c = $('btnClearCopy');
    if (c) c.addEventListener('click', clearCopies);
    updateButtons();
  }

  WAP.cloneRack = { init: init, clone: cloneOnce, clear: clearCopies,
    get count() { return C.copies.length; } };
})(window);
