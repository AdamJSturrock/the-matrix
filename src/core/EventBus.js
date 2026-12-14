/**
 * Lightweight EventBus for decoupled inter-subsystem communication.
 * Subsystems emit events (e.g. 'weather:updated', 'telemetry:rideAlong', 'planet:modeChanged')
 * without holding hard references to each other.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map()
  }

  on(event, handler) {
    let set = this._listeners.get(event)
    if (!set) {
      set = new Set()
      this._listeners.set(event, set)
    }
    set.add(handler)
    return () => this.off(event, handler)
  }

  once(event, handler) {
    const wrapper = (payload) => {
      this.off(event, wrapper)
      handler(payload)
    }
    return this.on(event, wrapper)
  }

  off(event, handler) {
    const set = this._listeners.get(event)
    if (!set) return
    set.delete(handler)
    if (set.size === 0) this._listeners.delete(event)
  }

  emit(event, payload) {
    const set = this._listeners.get(event)
    if (!set) return
    for (const handler of set) {
      handler(payload)
    }
  }

  clear() {
    this._listeners.clear()
  }
}
