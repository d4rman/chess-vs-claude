// Stockfish (однопоточный lite WASM) в Web Worker, общение по UCI.
import { parseScore } from './logic.js';

export class EngineError extends Error {}

export class Engine {
  constructor(url) {
    this.url = url;
    this.queue = Promise.resolve();
    this.pending = null;
    this.ready = null;
  }

  #post(cmd) { this.worker.postMessage(cmd); }

  // Шлёт команду и ждёт строку, на которой until() вернёт true.
  #send(cmd, until, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new EngineError('Движок не ответил вовремя'));
      }, timeoutMs);
      this.pending = { until, lines: [], resolve, reject, timer };
      if (cmd) this.#post(cmd);
    });
  }

  #onLine(line) {
    const p = this.pending;
    if (!p) return;
    p.lines.push(line);
    if (p.until(line)) {
      clearTimeout(p.timer);
      this.pending = null;
      p.resolve(p.lines);
    }
  }

  start() {
    if (this.ready) return this.ready;
    this.worker = new Worker(this.url);
    this.worker.onmessage = (e) => this.#onLine(String(e.data));
    this.worker.onerror = (e) => {
      const p = this.pending;
      this.pending = null;
      if (p) { clearTimeout(p.timer); p.reject(new EngineError('Движок не загрузился: ' + (e.message || 'ошибка воркера'))); }
    };
    this.ready = this.#send('uci', (l) => l === 'uciok', 30000)
      .then(() => this.#send('isready', (l) => l === 'readyok', 30000))
      .catch((e) => { this.reset(); throw e; });
    return this.ready;
  }

  reset() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.pending = null;
  }

  // Все запросы к движку идут по очереди
  #run(fn) {
    const job = this.queue.then(fn, fn);
    this.queue = job.catch(() => {});
    return job;
  }

  // -> {uci:'e2e4', score:{cp}|{mate}, pvs:[{score, uci}]} ; оценки от стороны, которая ходит
  search(fen, { skill = 20, elo = null, movetime, multipv = 1 }) {
    return this.#run(async () => {
      await this.start();
      if (elo) {
        this.#post('setoption name UCI_LimitStrength value true');
        this.#post(`setoption name UCI_Elo value ${elo}`);
      } else {
        this.#post('setoption name UCI_LimitStrength value false');
        this.#post(`setoption name Skill Level value ${skill}`);
      }
      this.#post(`setoption name MultiPV value ${multipv}`);
      this.#post(`position fen ${fen}`);
      let lines;
      try {
        lines = await this.#send(`go movetime ${movetime}`, (l) => l.startsWith('bestmove'), movetime + 15000);
      } catch (e) {
        this.reset(); // завис: убиваем воркер, следующий запрос поднимет новый
        throw e;
      }
      const best = lines[lines.length - 1].split(' ')[1];
      const pvs = [];
      for (const l of lines) {
        const score = parseScore(l);
        if (!score || / (upper|lower)bound /.test(l)) continue; // у граничных оценок вариант обрезан
        const n = +(l.match(/ multipv (\d+)/)?.[1] || 1);
        const line = l.match(/ pv (.+)$/)?.[1].trim().split(' ') || [];
        pvs[n - 1] = { score, uci: line[0] || null, line };
      }
      return { uci: best === '(none)' ? null : best, score: pvs[0]?.score || null, pvs: pvs.filter(Boolean) };
    });
  }

  evaluate(fen, movetime) {
    return this.search(fen, { skill: 20, movetime }).then((r) => r.score);
  }
}
