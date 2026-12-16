// chessground запоминает координаты доски (state.dom.bounds) и сбрасывает их только при resize и scroll окна.
// Если блок над доской меняет высоту (подпись соперника, часы), доска сдвигается, а клики считаются по старым
// координатам: выбирается не та клетка, а то и ходит ранее выбранная фигура. Сбрасываем перед каждым нажатием.
export function freshBounds(el, getCg) {
  const clear = () => getCg()?.state.dom.bounds.clear();
  for (const t of ['mousedown', 'touchstart', 'pointerdown']) el.addEventListener(t, clear, { capture: true, passive: true });
}
