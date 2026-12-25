// CatMaster CR-0039（v1.16.0）：拖曳 3D 貓人搬動視窗的主行程邏輯（獨立成純模組，可在 Node 直接單元測試）
// 渲染程序在 pointerdown 命中貓人後開始拖曳：win:dragStart 記下游標與視窗起點；
// 之後每次 pointermove 送 win:dragMove（主行程以螢幕游標位移算出新位置並 setPosition）；
// 放開時 win:dragEnd → 立即存檔新位置（不再等 shellUi 的 600ms debounce）。
function computeDragPosition(startWin, startCursor, cursor) {
  return {
    x: Math.round(startWin[0] + (cursor.x - startCursor.x)),
    y: Math.round(startWin[1] + (cursor.y - startCursor.y)),
  };
}

function attachDragIpc(ipcMain, { BrowserWindow, screen, onEnd } = {}) {
  let session = null;
  ipcMain.on('win:dragStart', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w || w.isDestroyed()) return;
    const [wx, wy] = w.getPosition();
    const c = screen.getCursorScreenPoint();
    session = { wc: e.sender, win: [wx, wy], cursor: { x: c.x, y: c.y } };
  });
  ipcMain.on('win:dragMove', (e) => {
    if (!session || session.wc !== e.sender) return;
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w || w.isDestroyed()) return;
    const pos = computeDragPosition(session.win, session.cursor, screen.getCursorScreenPoint());
    w.setPosition(pos.x, pos.y, false);
  });
  ipcMain.on('win:dragEnd', (e) => {
    if (!session || session.wc !== e.sender) return;
    session = null;
    try { onEnd?.(); } catch {}
  });
  return { active: () => !!session };
}

module.exports = { computeDragPosition, attachDragIpc };
