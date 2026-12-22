/**
 * Per-key FIFO async serializer to prevent overlapping requests on the same session.
 */
export class SessionQueue {
  constructor() {
    /** @type {Map<string, Promise<void>>} */
    this._tails = new Map()
  }

  /**
   * Run `fn` exclusively for `key`.
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  run(key, fn) {
    const prev = this._tails.get(key) || Promise.resolve()
    let release
    const next = new Promise((resolve) => {
      release = resolve
    })
    const chained = prev.then(() => next)
    this._tails.set(key, chained)

    return prev.then(async () => {
      try {
        return await fn()
      } finally {
        release()
        if (this._tails.get(key) === chained) {
          this._tails.delete(key)
        }
      }
    })
  }
}
