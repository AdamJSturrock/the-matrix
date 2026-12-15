import { parseMvtTile } from './mvtWorker.js'

function toTransferBuffer(bytes) {
  if (!bytes) return new ArrayBuffer(0)
  if (bytes instanceof ArrayBuffer) return bytes
  if (ArrayBuffer.isView(bytes)) {
    if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
      return bytes.buffer
    }
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  }
  return new ArrayBuffer(0)
}

/**
 * Off-main-thread Web Worker pool for OpenFreeMap MVT (`.pbf`) decoding & Earcut pre-triangulation.
 *
 * - Uses ES module Web Workers (`type: 'module'`) with zero-copy `ArrayBuffer` transfer and
 *   round-robin + least-busy dispatch in browsers.
 * - Seamlessly falls back to synchronous in-process decoding in headless Node / environments
 *   where `typeof Worker === 'undefined'`.
 */
export class MvtWorkerPool {
  constructor({ size = 2 } = {}) {
    this._size = Math.max(1, Math.floor(Number(size) || 2))
    this._slots = []
    this._rr = 0
    this._nextId = 1
    this._disposed = false
    this._workerMode = false
    this._fallbackPending = new Set()

    if (typeof Worker !== 'undefined') {
      try {
        for (let i = 0; i < this._size; i++) {
          const worker = new Worker(new URL('./mvtWorker.js', import.meta.url), {
            type: 'module',
          })
          const slot = {
            index: i,
            worker,
            inFlight: 0,
            pending: new Map(),
          }
          worker.onmessage = (event) => this._handleMessage(slot, event)
          worker.onerror = (event) => this._handleError(slot, event)
          this._slots.push(slot)
        }
        this._workerMode = this._slots.length > 0
      } catch {
        // Terminate any partially spawned workers and fall back cleanly to synchronous mode
        for (let i = 0; i < this._slots.length; i++) {
          try {
            this._slots[i].worker.terminate()
          } catch {
            // ignore cleanup errors
          }
        }
        this._slots = []
        this._workerMode = false
      }
    }
  }

  get size() {
    return this._size
  }

  get isWorkerMode() {
    return this._workerMode
  }

  get isDisposed() {
    return this._disposed
  }

  get pendingCount() {
    if (!this._workerMode) return this._fallbackPending.size
    let total = 0
    for (let i = 0; i < this._slots.length; i++) {
      total += this._slots[i].pending.size
    }
    return total
  }

  /**
   * Parse and pre-triangulate an OpenFreeMap `.pbf` tile buffer.
   * Resolves with `{ tx, ty, buildings, roads, waters, floraPolys }`.
   */
  parseTile(bytes, tx = 0, ty = 0) {
    if (this._disposed) {
      return Promise.reject(new Error('MvtWorkerPool has been disposed'))
    }

    if (!this._workerMode) {
      return new Promise((resolve, reject) => {
        const job = { reject, cancelled: false }
        this._fallbackPending.add(job)
        Promise.resolve().then(() => {
          if (job.cancelled || this._disposed) {
            this._fallbackPending.delete(job)
            return
          }
          this._fallbackPending.delete(job)
          try {
            resolve(parseMvtTile(bytes, tx, ty))
          } catch (err) {
            reject(err)
          }
        })
      })
    }

    const slot = this._pickSlot()
    const id = this._nextId++
    const buffer = toTransferBuffer(bytes)
    const transfer = buffer.byteLength > 0 ? [buffer] : []

    return new Promise((resolve, reject) => {
      slot.pending.set(id, { resolve, reject })
      slot.inFlight++
      try {
        slot.worker.postMessage({ id, buffer, tx, ty }, transfer)
      } catch (err) {
        slot.pending.delete(id)
        slot.inFlight = Math.max(0, slot.inFlight - 1)
        reject(err)
      }
    })
  }

  _pickSlot() {
    const count = this._slots.length
    let chosenIdx = this._rr % count
    let minFlight = this._slots[chosenIdx].inFlight

    // Round-robin starting at `_rr`, preferring the least-busy worker when under load
    for (let offset = 1; offset < count; offset++) {
      const idx = (this._rr + offset) % count
      const inFlight = this._slots[idx].inFlight
      if (inFlight < minFlight) {
        minFlight = inFlight
        chosenIdx = idx
      }
    }

    this._rr = (chosenIdx + 1) % count
    return this._slots[chosenIdx]
  }

  _handleMessage(slot, event) {
    const data = event?.data
    if (!data || typeof data.id === 'undefined') return
    const entry = slot.pending.get(data.id)
    if (!entry) return

    slot.pending.delete(data.id)
    slot.inFlight = Math.max(0, slot.inFlight - 1)

    if (data.ok) {
      entry.resolve(data.result)
    } else {
      entry.reject(new Error(data.error || 'MVT worker parse failed'))
    }
  }

  _handleError(slot, event) {
    const message = event?.message || 'MVT worker crashed'
    const err = new Error(message)
    for (const entry of slot.pending.values()) {
      entry.reject(err)
    }
    slot.pending.clear()
    slot.inFlight = 0
  }

  dispose() {
    if (this._disposed) return
    this._disposed = true

    const err = new Error('MvtWorkerPool disposed')
    for (const job of this._fallbackPending) {
      job.cancelled = true
      job.reject(err)
    }
    this._fallbackPending.clear()

    for (let i = 0; i < this._slots.length; i++) {
      const slot = this._slots[i]
      for (const entry of slot.pending.values()) {
        entry.reject(err)
      }
      slot.pending.clear()
      slot.inFlight = 0
      try {
        slot.worker.terminate()
      } catch {
        // ignore termination errors
      }
    }
    this._slots = []
  }
}
