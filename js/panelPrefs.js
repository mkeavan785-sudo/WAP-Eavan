/* WAP-Eavan · panelPrefs.js
   面板可删除（本次会话）：用户主动关闭某类面板后，不再因选中对象而自动弹出。
   - 不删除数据，只记录"用户已关闭"的偏好；顶栏按钮主动点击仍可打开。
   - 包装 WAP.ui.showCell / showDeviceDock / WAP.ctx.open；
     包装 sceneClear/equipment 里对面板的调用点由这些入口统一覆盖。 */
(function (global) {
  'use strict';
  var WAP = global.WAP = global.WAP || {};
  var P = { dismissed: {} };
  var KEY = 'wap-eavan.panel-dismissed.v1';

  function load() {
    try { P.dismissed = JSON.parse(global.sessionStorage.getItem(KEY) || '{}') || {}; } catch (e) { P.dismissed = {}; }
  }
  function save() {
    try { global.sessionStorage.setItem(KEY, JSON.stringify(P.dismissed)); } catch (e) {}
  }
  function isOff(kind) { return !!P.dismissed[kind]; }
  function dismiss(kind, alsoHide) {
    P.dismissed[kind] = true; save();
    if (alsoHide) try { alsoHide(); } catch (e) {}
  }
  function allow(kind) { delete P.dismissed[kind]; save(); }

  function init() {
    load();
    var ui = WAP.ui, ctx = WAP.ctx;
    if (!ui || !ctx) return;

    /* 关闭按钮：记录偏好 */
    [['selClose', 'cell', function () { ui.hideCell(); }],
     ['dpClose', 'device', function () { if (WAP.equipment) WAP.equipment.deselect(); }],
     ['ctxClose', 'ctx', function () { ctx.close(); }],
     ['mpClose', 'model', function () { var m = WAP.transform && WAP.transform.setActive; if (m) m(false); }]
    ].forEach(function (x) {
      var el = document.getElementById(x[0]);
      if (el) el.addEventListener('click', function () { dismiss(x[1], x[2]); });
    });

    /* 物理 HUD 浮层：关闭后本次会话不再自动显示 */
    var phClose = document.getElementById('phHudClose');
    if (phClose) phClose.addEventListener('click', function () {
      document.documentElement.dataset.physHudOff = '1';
      var h = document.getElementById('physHud'); if (h) h.hidden = true;
      dismiss('phys');
    });

    /* 选中对象触发的自动打开：若该类已关闭则拦下 */
    var origShowCell = ui.showCell;
    ui.showCell = function (id) { if (isOff('cell')) return; return origShowCell.apply(ui, arguments); };
    var origDevDock = ui.showDeviceDock;
    if (origDevDock) ui.showDeviceDock = function (on) {
      if (on && isOff('device')) return;
      return origDevDock.apply(ui, arguments);
    };
    var origOpen = ctx.open;
    ctx.open = function (type, screen) { if (isOff('ctx')) return; return origOpen.apply(ctx, arguments); };

    /* 顶栏主动入口：视为"用户明确要打开"，清除该类关闭标记 */
    [['btnEquip', 'ctx'], ['btnRoutes', 'ctx'], ['btnSim', 'ctx'], ['btnExportPack', 'ctx']].forEach(function (x) {
      var b = document.getElementById(x[0]);
      if (b) b.addEventListener('click', function () { allow(x[1]); });
    });
  }

  WAP.panelPrefs = { init: init, isOff: isOff, dismiss: dismiss, allow: allow,
    reset: function () { P.dismissed = {}; save(); } };
})(window);
