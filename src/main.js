import * as THREE from 'three/webgpu'
import { SimulationKernel } from './core/SimulationKernel.js'
import { CameraRig } from './core/CameraRig.js'
import { Hud } from './ui/Hud.js'

// Core Living-World Subsystems (drop in a new folder under src/sim/<name>/ and register in one line!)
import { AstronomySim } from './sim/astronomy/AstronomySim.js'
import { PlanetSystem } from './sim/planet/PlanetSystem.js'
import { WeatherSim } from './sim/weather/WeatherSim.js'
import { HorizonGrassSystem } from './sim/flora/HorizonGrassSystem.js'
import { LiveTelemetrySim } from './sim/telemetry/LiveTelemetrySim.js'
import { CrowdSim } from './sim/agents/CrowdSim.js'

async function bootstrap() {
  const viewportEl = document.getElementById('viewport')
  const hudEl = document.getElementById('hud-root')

  // WebGPU Renderer (Three.js r187 automatically falls back to WebGL2 if WebGPU is unavailable)
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    logarithmicDepthBuffer: true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  viewportEl.appendChild(renderer.domElement)

  await renderer.init()

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.25,
    12_000_000,
  )

  // Assemble the modular SimulationKernel and register all subsystems in one line each
  const kernel = new SimulationKernel({ renderer, scene, camera })
  kernel
    .register(new AstronomySim())
    .register(new PlanetSystem())
    .register(new WeatherSim())
    .register(new HorizonGrassSystem())
    .register(new LiveTelemetrySim())
    .register(new CrowdSim())

  await kernel.init()

  // Floating-origin Earth-to-Street camera rig & tactical HUD
  const cameraRig = new CameraRig(camera, renderer.domElement, kernel)
  const hud = new Hud(hudEl, kernel, cameraRig)

  // Expose clean debug handle on window for live inspection & scripting
  window.__THE_MATRIX__ = { kernel, cameraRig, hud, THREE }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // Start the fixed-timestep simulation + WebGPU render loop
  kernel.start(
    (frameDt) => {
      cameraRig.update(frameDt)
    },
    () => {
      hud.refresh(false)
    },
  )
}

bootstrap().catch((err) => {
  console.error('[The Matrix] Bootstrap failed:', err)
  const hudEl = document.getElementById('hud-root')
  if (hudEl) {
    hudEl.innerHTML = `<div class="hud-panel" style="padding:16px;margin:auto;max-width:480px;font-family:monospace;color:#fca5a5;">
      <strong>THE MATRIX — Initialization Error</strong><br/><br/>${String(err?.message ?? err)}
    </div>`
  }
})
