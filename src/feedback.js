// Звук ходов (синтез через WebAudio, без файлов) и тактильный отклик.
let ctx = null;

// iOS запускает звук только после жеста пользователя: вызываем на каждом касании.
export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, { type = 'triangle', gain = 0.18, at = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

let hapticLabel = null;
function haptic(strong) {
  if (navigator.vibrate) { navigator.vibrate(strong ? [20, 40, 20] : 15); return; }
  // shortcut: в Safari нет Vibration API; клик по <input switch> даёт тактильный отклик на iOS 18+,
  // на старых iOS просто ничего не происходит.
  if (!hapticLabel) {
    hapticLabel = document.createElement('label');
    hapticLabel.className = 'haptic';
    hapticLabel.innerHTML = '<input type="checkbox" switch>';
    document.body.appendChild(hapticLabel);
  }
  hapticLabel.click();
}

// m: verbose-ход chess.js
export function moveFeedback(m) {
  const check = /[+#]/.test(m.san);
  if (check) {
    tone(660, 0.09);
    tone(990, 0.12, { at: 0.09 });
  } else if (m.captured) {
    tone(180, 0.12, { gain: 0.3 });
  } else {
    tone(420, 0.06);
  }
  haptic(check || !!m.captured);
}
