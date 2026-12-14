/**
 * Base class for every simulation subsystem in The Matrix.
 *
 * Contributors add new domains by creating `src/sim/<name>/<Name>Sim.js`,
 * subclassing `Subsystem`, and registering an instance via `kernel.register(new MySim())`.
 */
export class Subsystem {
  /**
   * @param {object} config
   * @param {string} config.id          Unique machine identifier (e.g. 'astronomy', 'weather')
   * @param {string} config.label       Human-readable title shown in the HUD telemetry panel
   * @param {number} [config.priority]  Execution order (lower runs earlier; default 100)
   * @param {boolean} [config.enabled]  Whether tick/render run initially (default true)
   */
  constructor({ id, label, priority = 100, enabled = true }) {
    if (!id) throw new Error('Subsystem requires a unique `id`.')
    this.id = id
    this.label = label ?? id
    this.priority = priority
    this.enabled = enabled
    this._initialized = false
  }

  /**
   * Called once when the kernel initializes (may be async for texture/shader/data loading).
   * @param {import('./SimulationKernel.js').KernelContext} ctx
   */
  async init(ctx) {
    void ctx
  }

  /**
   * Fixed-timestep simulation update (default 60 Hz).
   * Write domain state into `worldState.<id>` so downstream subsystems can consume it.
   * @param {number} dt          Fixed simulation delta in seconds
   * @param {object} worldState  Shared live world blackboard
   */
  tick(dt, worldState) {
    void dt
    void worldState
  }

  /**
   * Variable-rate per-frame visual update (sync GPU uniforms, floating-origin transforms, meshes).
   * @param {object} renderer
   * @param {object} scene
   * @param {object} camera
   * @param {object} worldState
   * @param {number} frameDt
   */
  render(renderer, scene, camera, worldState, frameDt) {
    void renderer
    void scene
    void camera
    void worldState
    void frameDt
  }

  /**
   * Return a key-value telemetry object automatically surfaced in the tactical HUD.
   * @returns {Record<string, string | number>}
   */
  getTelemetry() {
    return {}
  }

  /**
   * Release GPU geometries, materials, buffers, and event listeners.
   */
  dispose() {}
}
