import { GenerationError } from "./input";

type Waiter = { enter: () => void };

export class GenerationQueue {
  private running = false;
  private readonly waiters: Waiter[] = [];

  async run(signal: AbortSignal, onQueued: () => void, task: () => Promise<void>): Promise<void> {
    signal.throwIfAborted();
    if (this.running) {
      onQueued();
      await new Promise<void>((resolve, reject) => {
        const waiter: Waiter = {
          enter: () => {
            signal.removeEventListener("abort", abort);
            resolve();
          },
        };
        const abort = () => {
          const index = this.waiters.indexOf(waiter);
          if (index !== -1) this.waiters.splice(index, 1);
          reject(signal.reason);
        };
        this.waiters.push(waiter);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      });
    }
    this.running = true;
    try {
      signal.throwIfAborted();
      await task();
    } finally {
      const next = this.waiters.shift();
      if (next) next.enter();
      else this.running = false;
    }
  }
}

const hour = 60 * 60 * 1000;
export class GenerationLimit {
  private readonly attempts = new Map<string, number[]>();
  private nextSweep = 0;

  /** Counts one research run against the address. Returns a refund for a run that turned out not to research. */
  admit(ip: string, now = Date.now()): () => void {
    if (now >= this.nextSweep) {
      for (const [key, times] of this.attempts) {
        if (times[times.length - 1] <= now - hour) this.attempts.delete(key);
      }
      this.nextSweep = now + 60_000;
    }
    const recent = (this.attempts.get(ip) || []).filter((time) => time > now - hour);
    if (recent.length >= 5) throw new GenerationError("Up to five new guide runs are allowed per hour. Saved guides do not count. Try again later.", true);
    recent.push(now);
    this.attempts.set(ip, recent);
    return () => {
      const times = this.attempts.get(ip);
      const index = times?.indexOf(now) ?? -1;
      if (times && index !== -1) times.splice(index, 1);
    };
  }
}
