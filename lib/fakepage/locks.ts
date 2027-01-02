/** The browser's locks (navigator.locks), as far as they are used here: each request in its turn, answered in a moment. (A page that goes lets go of what it holds, and of what it waits for.) */
interface Request {
  page: object;
  name: string;
  signal?: AbortSignal | undefined;
  fn: (lock: unknown) => unknown;
  done: (value: unknown) => void;
  fail: (e: unknown) => void;
}

const soon = (fn: () => void): void => void Promise.resolve().then(fn);

export class Locks {
  private held = new Map<string, object>();
  private queue: Request[] = [];

  /** What a page has as navigator.locks. */
  of(page: object): LockManager {
    const request = (name: string, ...rest: [Request['fn']] | [LockOptions, Request['fn']]): Promise<unknown> =>
      new Promise((done, fail) => {
        const fn = rest.at(-1) as Request['fn'];
        const { ifAvailable, signal }: LockOptions = rest.length > 1 ? (rest[0] as LockOptions) : {};
        if (ifAvailable && (this.held.has(name) || this.queue.some((q) => q.name === name))) return soon(() => done(fn(null)));
        this.queue.push({ page, name, signal, fn, done, fail });
        signal?.addEventListener('abort', () => fail(Object.assign(new Error('taken back'), { name: 'AbortError' })));
        soon(() => this.next());
      });
    const query = async (): Promise<LockManagerSnapshot> => ({ held: [...this.held.keys()].map((name) => ({ name })), pending: this.queue.map(({ name }) => ({ name })) });
    return { request, query } as unknown as LockManager;
  }

  private next(): void {
    this.queue = this.queue.filter((q) => !q.signal?.aborted);
    const q = this.queue.find(({ name }) => !this.held.has(name));
    if (!q) return;
    this.queue.splice(this.queue.indexOf(q), 1);
    this.held.set(q.name, q.page);
    const free = (): void => {
      if (this.held.get(q.name) === q.page) this.held.delete(q.name);
      this.next();
    };
    Promise.resolve(q.fn({ name: q.name })).then((value) => (free(), q.done(value)), (e) => (free(), q.fail(e)));
    this.next();
  }

  gone(page: object): void {
    this.queue = this.queue.filter((q) => q.page !== page);
    for (const [name, by] of [...this.held]) if (by === page) this.held.delete(name);
    this.next();
  }
}
