import * as THREE from 'three/webgpu'

const ATLAS_COLS = 4
const ATLAS_ROWS = 2
const TILE_SIZE = 512
const ATLAS_WIDTH = TILE_SIZE * ATLAS_COLS   // 2048
const ATLAS_HEIGHT = TILE_SIZE * ATLAS_ROWS  // 1024

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function clampByte(v) {
  const n = Math.round(v)
  return n < 0 ? 0 : n > 255 ? 255 : n
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/** Deterministic integer hash -> [0, 1) */
function hash2(ix, iy, seed = 0) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = h ^ (h >>> 16)
  return (h >>> 0) / 4294967296
}

/** Seamless tileable 2D value noise over [0, 1) x [0, 1) with integer periods (px, py). */
function tileNoise2D(u, v, px, py, seed) {
  const fx = u * px
  const fy = v * py
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const tx = fx - x0
  const ty = fy - y0
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)

  const ix0 = ((x0 % px) + px) % px
  const ix1 = (ix0 + 1) % px
  const iy0 = ((y0 % py) + py) % py
  const iy1 = (iy0 + 1) % py

  const n00 = hash2(ix0, iy0, seed)
  const n10 = hash2(ix1, iy0, seed)
  const n01 = hash2(ix0, iy1, seed)
  const n11 = hash2(ix1, iy1, seed)

  const nx0 = n00 + (n10 - n00) * sx
  const nx1 = n01 + (n11 - n01) * sx
  return nx0 + (nx1 - nx0) * sy
}

/** Multi-octave tileable fBm noise in [0, 1]. */
function tileFbm2D(u, v, basePx, basePy, octaves, seed) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let px = basePx
  let py = basePy
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise2D(u, v, px, py, seed + o * 97) * amp
    norm += amp
    amp *= 0.5
    px *= 2
    py *= 2
  }
  return norm > 0 ? sum / norm : 0.5
}

function createTileBuffers() {
  const count = TILE_SIZE * TILE_SIZE
  return {
    albedo: new Uint8ClampedArray(count * 4),
    orm: new Uint8ClampedArray(count * 4),
    emissive: new Uint8ClampedArray(count * 4),
    normal: new Uint8ClampedArray(count * 4),
    height: new Float32Array(count),
  }
}

function setPixel(buf, idx, ar, ag, ab, ao, rough, metal, er, eg, eb, h) {
  const p = idx * 4
  buf.albedo[p] = clampByte(ar * 255)
  buf.albedo[p + 1] = clampByte(ag * 255)
  buf.albedo[p + 2] = clampByte(ab * 255)
  buf.albedo[p + 3] = 255

  buf.orm[p] = clampByte(clamp01(ao) * 255)
  buf.orm[p + 1] = clampByte(clamp01(rough) * 255)
  buf.orm[p + 2] = clampByte(clamp01(metal) * 255)
  buf.orm[p + 3] = 255

  buf.emissive[p] = clampByte(er * 255)
  buf.emissive[p + 1] = clampByte(eg * 255)
  buf.emissive[p + 2] = clampByte(eb * 255)
  buf.emissive[p + 3] = 255

  buf.height[idx] = h
}

/**
 * Derive tangent-space OpenGL/Three.js normal map from a tile's seamless height buffer
 * using a 3x3 wrapping Sobel operator so tile boundaries have zero seam artifacts.
 */
function buildSobelNormals(buf, strength = 3.2) {
  const h = buf.height
  const out = buf.normal
  const mask = TILE_SIZE - 1

  for (let y = 0; y < TILE_SIZE; y++) {
    const ym = ((y - 1) & mask) * TILE_SIZE
    const y0 = y * TILE_SIZE
    const yp = ((y + 1) & mask) * TILE_SIZE

    for (let x = 0; x < TILE_SIZE; x++) {
      const xm = (x - 1) & mask
      const xp = (x + 1) & mask

      const tl = h[ym + xm]
      const tc = h[ym + x]
      const tr = h[ym + xp]
      const ml = h[y0 + xm]
      const mr = h[y0 + xp]
      const bl = h[yp + xm]
      const bc = h[yp + x]
      const br = h[yp + xp]

      // +u = +x (right); +v = -y (upward in CanvasTexture with flipY = true)
      const dhdu = (tr + 2 * mr + br) - (tl + 2 * ml + bl)
      const dhdv = (tl + 2 * tc + tr) - (bl + 2 * bc + br)

      let nx = -dhdu * strength
      let ny = -dhdv * strength
      let nz = 1.0
      const invLen = 1 / Math.hypot(nx, ny, nz)
      nx *= invLen
      ny *= invLen
      nz *= invLen

      const p = (y0 + x) * 4
      out[p] = clampByte((nx * 0.5 + 0.5) * 255)
      out[p + 1] = clampByte((ny * 0.5 + 0.5) * 255)
      out[p + 2] = clampByte((nz * 0.5 + 0.5) * 255)
      out[p + 3] = 255
    }
  }
}

/* ============================================================================
 * Tile 0 (col=0, row=0): Modern Blue-Silver Glass Curtain-Wall Skyscraper (4x4)
 * ========================================================================== */
function bakeTile0CurtainWall(buf) {
  const bays = 4
  const bayPx = TILE_SIZE / bays // 128

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE
    const by = Math.floor(v * bays) % bays
    const bv = (v * bays) - Math.floor(v * bays) // 0=floor bottom, 1=ceiling top

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const baySeed = hash2(bx, by, 101)
      const baySeed2 = hash2(bx, by, 211)
      const baySeed3 = hash2(bx, by, 307)

      const brushGrain = tileNoise2D(u, v, 128, 32, 17) - 0.5
      const fineNoise = tileNoise2D(u, v, 64, 64, 29) - 0.5

      // Vertical primary anodized silver mullions + slender center sub-mullion
      const edgeDistU = Math.min(bu, 1 - bu)
      const centerMullion = Math.abs(bu - 0.5) < 0.018
      const isVertMullion = edgeDistU < 0.048 || centerMullion

      // Horizontal floor slab transom & metallic spandrel band (bottom 24% of bay + top 5% cap)
      const isTopTransom = bv > 0.945 || (bv > 0.235 && bv < 0.275)
      const isSpandrel = bv <= 0.235

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (isVertMullion || isTopTransom) {
        // Brushed anodized silver aluminum frame
        const bevel = isVertMullion
          ? smoothstep(0.048, 0.025, edgeDistU) * (centerMullion ? 0.85 : 1.0)
          : 0.9
        const sheen = 0.64 + brushGrain * 0.07 + bevel * 0.06
        ar = sheen * 0.94
        ag = sheen * 0.98
        ab = sheen * 1.04
        ao = 0.84 + bevel * 0.14
        rough = 0.28 + brushGrain * 0.04
        metal = 0.75
        h = centerMullion ? 0.86 : 0.94
      } else if (isSpandrel) {
        // Metallic blue-silver composite spandrel panel with crisp shadow reveal grooves
        const seamDist = Math.min(bv, 0.235 - bv)
        const reveal = smoothstep(0.0, 0.022, seamDist)
        const horizStreak = tileNoise2D(u, v, 16, 128, 43) - 0.5
        const base = (0.34 + horizStreak * 0.05) * (0.72 + 0.28 * reveal)
        ar = base * 0.76
        ag = base * 0.88
        ab = base * 1.04
        ao = 0.62 + 0.34 * reveal
        rough = 0.31 + Math.abs(horizStreak) * 0.07
        metal = 0.78
        h = 0.58 + 0.16 * reveal
      } else {
        // Recessed double-glazed blue-silver vision glass
        const glassU = (bu - 0.048) / (1 - 0.096)
        const glassV = (bv - 0.275) / (0.945 - 0.275)
        const frameAO =
          smoothstep(0.0, 0.07, glassU) *
          smoothstep(0.0, 0.07, 1 - glassU) *
          smoothstep(0.0, 0.07, glassV) *
          smoothstep(0.0, 0.07, 1 - glassV) *
          smoothstep(0.015, 0.045, Math.abs(bu - 0.5))

        // Half-drawn venetian blinds (varied drop per office bay)
        const blindDrop = baySeed < 0.28 ? 0.0 : baySeed < 0.65 ? 0.32 + baySeed2 * 0.26 : 0.64 + baySeed2 * 0.22
        const inBlind = (1 - glassV) < blindDrop
        const slatWave = 0.5 + 0.5 * Math.sin(glassV * Math.PI * 34)

        // Subtle interior ceiling fixture, column, and desk silhouette depth
        const hasColumn = baySeed3 > 0.52 && Math.abs(glassU - (0.28 + baySeed2 * 0.44)) < 0.075
        const deskBand = glassV < 0.24 ? 0.72 : 1.0
        const ceilingStrip = smoothstep(0.82, 0.96, glassV) * (0.45 + 0.55 * Math.sin(glassU * Math.PI))

        // Sky-reflected blue-silver tint with subtle room depth
        const grad = lerp(0.74, 1.12, glassV)
        let gr = 0.14 * grad
        let gg = 0.23 * grad
        let gb = 0.34 * grad

        if (inBlind) {
          const slat = 0.22 + 0.14 * slatWave
          gr = lerp(gr, slat * 0.88, 0.58)
          gg = lerp(gg, slat * 0.93, 0.58)
          gb = lerp(gb, slat * 1.02, 0.58)
        } else {
          if (hasColumn) {
            gr *= 0.62
            gg *= 0.66
            gb *= 0.72
          }
          gr = (gr + ceilingStrip * 0.11) * deskBand
          gg = (gg + ceilingStrip * 0.13) * deskBand
          gb = (gb + ceilingStrip * 0.15) * deskBand
        }

        ar = gr + fineNoise * 0.02
        ag = gg + fineNoise * 0.02
        ab = gb + fineNoise * 0.025
        ao = 0.68 + 0.30 * frameAO
        rough = 0.095 + (inBlind ? 0.035 : 0.0) + Math.abs(fineNoise) * 0.025
        metal = 0.76 + (1 - glassV) * 0.07
        h = 0.24 + (inBlind ? slatWave * 0.03 : 0.0) - (1 - frameAO) * 0.08

        // Emissive office interior illumination (~68% of bays lit, varied warm/neutral/cool)
        if (baySeed > 0.30) {
          const litStrength = (0.48 + baySeed2 * 0.52) * frameAO * (hasColumn ? 0.28 : 1.0) * (glassV < 0.22 ? 0.52 : 1.0)
          const blindAtten = inBlind ? (0.18 + 0.22 * slatWave) : 1.0
          const roomDepth = (0.72 + 0.42 * ceilingStrip) * (0.85 + 0.15 * Math.sin(glassU * Math.PI))
          const e = litStrength * blindAtten * roomDepth

          if (baySeed3 < 0.38) {
            // Warm architectural 3200K office glow
            er = e * 1.0
            eg = e * 0.79
            eb = e * 0.50
          } else if (baySeed3 < 0.72) {
            // Crisp neutral-white 4500K office glow
            er = e * 0.90
            eg = e * 0.94
            eb = e * 0.98
          } else {
            // Cool daylight-LED / screen glow
            er = e * 0.66
            eg = e * 0.84
            eb = e * 1.0
          }
        }
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  void bayPx
  buildSobelNormals(buf, 3.6)
}

/* ============================================================================
 * Tile 1 (col=1, row=0): Dark Bronze / Obsidian Steel High-Rise (4x4)
 * ========================================================================== */
function bakeTile1BronzeSteel(buf) {
  const bays = 4

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE
    const by = Math.floor(v * bays) % bays
    const bv = (v * bays) - Math.floor(v * bays)

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const s1 = hash2(bx, by, 409)
      const s2 = hash2(bx, by, 521)
      const s3 = hash2(bx, by, 613)
      const brush = tileNoise2D(u, v, 32, 128, 71) - 0.5
      const fine = tileNoise2D(u, v, 96, 96, 83) - 0.5

      // Deep projecting vertical I-beam mullions at bay edges + center web flange
      const edgeU = Math.min(bu, 1 - bu)
      const isIBeamFlange = edgeU < 0.055
      const isIBeamRib = edgeU < 0.024
      const isSubMullion = Math.abs(bu - 0.5) < 0.015
      const isSlabBeam = bv < 0.21 || bv > 0.935

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (isIBeamFlange || isSubMullion) {
        const ribBoost = isIBeamRib ? 1.18 : 0.88
        const base = (0.14 + brush * 0.03) * ribBoost
        ar = base * 1.16
        ag = base * 0.96
        ab = base * 0.82
        ao = isIBeamRib ? 0.96 : 0.72
        rough = 0.28 + brush * 0.04
        metal = 0.78
        h = isIBeamRib ? 0.98 : isSubMullion ? 0.80 : 0.84
      } else if (isSlabBeam) {
        // Dark steel horizontal floor-slab trim with bronze reveal line
        const isTrimEdge = Math.abs(bv - 0.20) < 0.018 || bv > 0.95
        const boltLine = Math.abs(bv - 0.10) < 0.012
        const shade = isTrimEdge ? 0.21 : boltLine ? 0.09 : 0.13 + fine * 0.025
        ar = shade * 1.18
        ag = shade * 0.98
        ab = shade * 0.84
        ao = boltLine ? 0.56 : 0.84
        rough = isTrimEdge ? 0.26 : 0.34
        metal = 0.76
        h = isTrimEdge ? 0.86 : boltLine ? 0.54 : 0.72
      } else {
        // Dark smoked obsidian-bronze reflective glass with warm executive interior depth
        const gU = (bu - 0.055) / (1 - 0.11)
        const gV = (bv - 0.21) / (0.935 - 0.21)
        const frameAO =
          smoothstep(0.0, 0.08, gU) *
          smoothstep(0.0, 0.08, 1 - gU) *
          smoothstep(0.0, 0.08, gV) *
          smoothstep(0.0, 0.08, 1 - gV) *
          smoothstep(0.014, 0.042, Math.abs(bu - 0.5))

        const shadeDrop = s1 < 0.36 ? 0.0 : 0.24 + s2 * 0.44
        const inShade = (1 - gV) < shadeDrop
        const slat = 0.5 + 0.5 * Math.sin(gV * Math.PI * 28)

        const warmCeil = smoothstep(0.76, 0.96, gV)
        const silhouette = gV < 0.26 && Math.abs(gU - 0.5) < 0.32 ? 0.55 : 1.0

        // Deep bronze-charcoal glass base
        ar = lerp(0.08, 0.16, gV) + warmCeil * 0.06
        ag = lerp(0.075, 0.145, gV) + warmCeil * 0.04
        ab = lerp(0.08, 0.14, gV) + warmCeil * 0.02
        if (inShade) {
          ar = lerp(ar, 0.19 + slat * 0.05, 0.45)
          ag = lerp(ag, 0.15 + slat * 0.04, 0.45)
          ab = lerp(ab, 0.11 + slat * 0.03, 0.45)
        } else {
          ar *= silhouette
          ag *= silhouette
          ab *= silhouette
        }

        ao = 0.62 + 0.34 * frameAO
        rough = 0.105 + (inShade ? 0.03 : 0.0) + Math.abs(fine) * 0.025
        metal = 0.72 + (1 - gV) * 0.09
        h = 0.20 + (inShade ? slat * 0.02 : 0.0) - (1 - frameAO) * 0.08

        // Warm amber/gold executive office glow
        if (s1 > 0.35) {
          const e =
            (0.45 + s2 * 0.55) *
            frameAO *
            (inShade ? 0.24 + 0.18 * slat : 1.0) *
            (0.70 + 0.45 * warmCeil) *
            silhouette
          const coolAccent = s3 > 0.82 ? 1 : 0
          er = e * (coolAccent ? 0.85 : 1.0)
          eg = e * (coolAccent ? 0.88 : 0.71)
          eb = e * (coolAccent ? 0.94 : 0.36)
        }
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 4.2)
}

/* ============================================================================
 * Tile 2 (col=2, row=0): Art-Deco Carved Limestone Tower (4x4)
 * ========================================================================== */
function bakeTile2ArtDecoLimestone(buf) {
  const bays = 4
  const coursesPerBay = 6
  const totalCourses = bays * coursesPerBay // 24 horizontal ashlar courses

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE
    const by = Math.floor(v * bays) % bays
    const bv = (v * bays) - Math.floor(v * bays)

    const courseFloat = v * totalCourses
    const courseIdx = Math.floor(courseFloat) % totalCourses
    const courseFrac = courseFloat - Math.floor(courseFloat)

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const s1 = hash2(bx, by, 701)
      const s2 = hash2(bx, by, 809)
      const s3 = hash2(bx, by, 911)

      const stoneFbm = tileFbm2D(u, v, 16, 16, 4, 131)
      const streakNoise = tileFbm2D(u, v, 32, 6, 3, 193)

      // Art-Deco vertical limestone piers frame each window bay
      const isWindowSpanU = bu > 0.18 && bu < 0.82
      const isWindowSpanV = bv > 0.28 && bv < 0.88
      const isSpandrelPanel = isWindowSpanU && bv >= 0.06 && bv <= 0.28
      const isWindowOpening = isWindowSpanU && isWindowSpanV

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (!isWindowOpening && !isSpandrelPanel) {
        // Dressed Indiana limestone with ashlar block joints, subtle Art-Deco pier fluting & weathering
        const blockCols = 8
        const blockU = u * blockCols + (courseIdx % 2) * 0.5
        const blockIdx = Math.floor(blockU) % blockCols
        const blockFrac = blockU - Math.floor(blockU)
        const blockTint = (hash2(blockIdx, courseIdx, 277) - 0.5) * 0.08

        const hMortar = smoothstep(0.0, 0.075, courseFrac) * smoothstep(0.0, 0.075, 1 - courseFrac)
        const vMortar = smoothstep(0.0, 0.035, blockFrac) * smoothstep(0.0, 0.035, 1 - blockFrac)
        const mortarMask = Math.min(hMortar, vMortar)

        // Vertical Art-Deco fluted ribs on the main piers between windows
        const edgeU = Math.min(bu, 1 - bu)
        const fluteWave = edgeU < 0.15 ? 0.5 + 0.5 * Math.cos(edgeU * Math.PI * 20) : 0.5
        const fluteHeight = edgeU < 0.15 ? fluteWave * 0.09 : 0

        // Subtle vertical rain weathering streaks below sills & cornice ledges
        const sillWeather = isWindowSpanU && bv < 0.06 ? 1.0 : 0.0
        const weatherDark = (0.06 + sillWeather * 0.10) * smoothstep(0.42, 0.82, streakNoise)

        // Projecting cornice stringcourse at top of each floor (bv > 0.90)
        const isStringcourse = bv > 0.91 && bv < 0.97
        const bevel = isStringcourse ? 0.12 : 0

        const lum = (0.76 + blockTint + (stoneFbm - 0.5) * 0.08 - weatherDark + bevel * 0.35) * (0.72 + 0.28 * mortarMask)
        ar = lum * 1.03
        ag = lum * 0.98
        ab = lum * 0.89
        ao = (0.62 + 0.35 * mortarMask) * (1 - weatherDark * 0.45)
        rough = 0.80 + (1 - mortarMask) * 0.12 + (stoneFbm - 0.5) * 0.06
        metal = 0.03
        h = (0.72 + bevel + fluteHeight + (stoneFbm - 0.5) * 0.04) * (0.76 + 0.24 * mortarMask)
      } else if (isSpandrelPanel) {
        // Recessed decorative dark cast-bronze Art-Deco chevron/fluted spandrel panel
        const spU = (bu - 0.18) / 0.64
        const spV = (bv - 0.06) / 0.22
        const border = smoothstep(0.0, 0.08, spU) * smoothstep(0.0, 0.08, 1 - spU) * smoothstep(0.0, 0.14, spV) * smoothstep(0.0, 0.14, 1 - spV)
        const chevron = Math.abs(((spU * 6) % 1) - 0.5) * 2
        const rib = 0.5 + 0.5 * Math.sin((spV * 4 + chevron * 0.8) * Math.PI * 2)
        const base = (0.16 + rib * 0.08) * (0.65 + 0.35 * border)
        ar = base * 1.02
        ag = base * 0.94
        ab = base * 0.80
        ao = 0.55 + 0.38 * border
        rough = 0.34 + (1 - rib) * 0.08
        metal = 0.68
        h = 0.44 + border * (0.10 + rib * 0.08)
      } else {
        // Deeply recessed dark steel multi-pane Art-Deco window (2x3 muntins)
        const wU = (bu - 0.18) / 0.64
        const wV = (bv - 0.28) / 0.60

        const isOuterFrame = wU < 0.05 || wU > 0.95 || wV < 0.05 || wV > 0.95
        const isVertMuntin = Math.abs(wU - 0.5) < 0.03
        const isHorizMuntin = Math.abs(wV - 0.34) < 0.025 || Math.abs(wV - 0.67) < 0.025

        if (isOuterFrame || isVertMuntin || isHorizMuntin) {
          ar = 0.14
          ag = 0.145
          ab = 0.155
          ao = isOuterFrame ? 0.58 : 0.78
          rough = 0.30
          metal = 0.72
          h = isOuterFrame ? 0.52 : 0.46
        } else {
          const revealAO =
            smoothstep(0.05, 0.18, wU) *
            smoothstep(0.05, 0.18, 1 - wU) *
            smoothstep(0.05, 0.16, wV) *
            smoothstep(0.05, 0.22, 1 - wV)
          const blind = (1 - wV) < (s1 < 0.4 ? 0.18 : 0.45)
          const slat = 0.5 + 0.5 * Math.sin(wV * Math.PI * 30)

          ar = lerp(0.11, 0.20, wV) * (blind ? 1.15 : 1.0)
          ag = lerp(0.13, 0.22, wV) * (blind ? 1.12 : 1.0)
          ab = lerp(0.16, 0.25, wV) * (blind ? 1.05 : 1.0)
          ao = 0.54 + 0.42 * revealAO
          rough = 0.12 + (blind ? 0.03 : 0.0)
          metal = 0.70
          h = 0.16 + (blind ? slat * 0.02 : 0.0)

          if (s1 > 0.36) {
            const e = (0.45 + s2 * 0.52) * revealAO * (blind ? 0.32 + 0.15 * slat : 1.0)
            er = e * 1.0
            eg = e * lerp(0.76, 0.88, s3)
            eb = e * lerp(0.44, 0.68, s3)
          }
        }
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 4.4)
}

/* ============================================================================
 * Tile 3 (col=3, row=0): Brick & Brownstone Apartment (4x4)
 * ========================================================================== */
function bakeTile3BrickApartment(buf) {
  const bays = 4
  const brickRows = 64 // 16 brick courses per floor -> 8px per brick
  const brickCols = 16 // 4 bricks per bay -> 32px per brick

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE
    const by = Math.floor(v * bays) % bays
    const bv = (v * bays) - Math.floor(v * bays)

    const rowF = v * brickRows
    const rowIdx = Math.floor(rowF) % brickRows
    const rowFrac = rowF - Math.floor(rowF)

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const s1 = hash2(bx, by, 1009)
      const s2 = hash2(bx, by, 1103)
      const s3 = hash2(bx, by, 1201)

      const grain = tileFbm2D(u, v, 32, 32, 3, 331)

      // Window geometry inside each 128x128 apartment bay
      const isWinU = bu > 0.22 && bu < 0.78
      const isWinV = bv > 0.24 && bv < 0.80
      const isSill = bu > 0.17 && bu < 0.83 && bv >= 0.17 && bv <= 0.24
      const isLintel = bu > 0.17 && bu < 0.83 && bv >= 0.80 && bv <= 0.90

      // Subtle wrought-iron Juliette balcony rail on lower third of alternating bays
      const hasBalcony = ((bx + by) & 1) === 0
      const inBalconyBox = hasBalcony && bu > 0.19 && bu < 0.81 && bv >= 0.23 && bv <= 0.45
      let isIronRail = false
      if (inBalconyBox) {
        const railTop = bv > 0.425 && bv <= 0.45
        const railMid = bv > 0.385 && bv < 0.402
        const railBot = bv >= 0.23 && bv < 0.252
        const baluster = Math.abs((((bu - 0.19) / 0.62) * 9) % 1 - 0.5) < 0.10
        isIronRail = railTop || railMid || railBot || baluster
      }

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (isIronRail) {
        ar = 0.09
        ag = 0.095
        ab = 0.105
        ao = 0.82
        rough = 0.36
        metal = 0.74
        h = 0.96
      } else if (isSill || isLintel) {
        // Pale carved brownstone/limestone window sill & lintel with keystone
        const stoneNoise = (grain - 0.5) * 0.07
        const keystone = isLintel && Math.abs(bu - 0.5) < 0.055
        const edgeV = isSill ? Math.min(bv - 0.17, 0.24 - bv) : Math.min(bv - 0.80, 0.90 - bv)
        const bevel = smoothstep(0.0, 0.02, edgeV)
        const lum = (0.68 + stoneNoise + (keystone ? 0.05 : 0)) * (0.78 + 0.22 * bevel)
        ar = lum * 1.03
        ag = lum * 0.96
        ab = lum * 0.86
        ao = 0.68 + 0.28 * bevel
        rough = 0.83 + (grain - 0.5) * 0.06
        metal = 0.03
        h = (keystone ? 0.93 : 0.88) * (0.88 + 0.12 * bevel)
      } else if (isWinU && isWinV) {
        // Recessed double-hung wooden/steel sash window with domestic curtains & blinds
        const wU = (bu - 0.22) / 0.56
        const wV = (bv - 0.24) / 0.56

        const isOuterSash = wU < 0.06 || wU > 0.94 || wV < 0.06 || wV > 0.94
        const isMeetingRail = Math.abs(wV - 0.50) < 0.038
        const isMullion = Math.abs(wU - 0.50) < 0.022 || Math.abs(wV - 0.74) < 0.018

        if (isOuterSash || isMeetingRail || isMullion) {
          ar = 0.16
          ag = 0.14
          ab = 0.13
          ao = isOuterSash ? 0.56 : 0.78
          rough = 0.44
          metal = 0.20
          h = isMeetingRail ? 0.52 : 0.44
        } else {
          const revealAO =
            smoothstep(0.06, 0.20, wU) *
            smoothstep(0.06, 0.20, 1 - wU) *
            smoothstep(0.06, 0.18, wV) *
            smoothstep(0.06, 0.24, 1 - wV)

          // Soft side drapes/curtains inside apartment windows
          const curtainWidth = 0.16 + s2 * 0.18
          const inCurtain = wU < curtainWidth || wU > (1 - curtainWidth)
          const fold = 0.5 + 0.5 * Math.sin(wU * Math.PI * 24)
          const upperShade = wV > 0.72 && s3 > 0.45

          ar = lerp(0.09, 0.16, wV)
          ag = lerp(0.10, 0.17, wV)
          ab = lerp(0.13, 0.21, wV)
          if (inCurtain) {
            const c = 0.28 + fold * 0.10
            ar = lerp(ar, c * 1.05, 0.55)
            ag = lerp(ag, c * 0.96, 0.55)
            ab = lerp(ab, c * 0.84, 0.55)
          } else if (upperShade) {
            ar = lerp(ar, 0.24, 0.5)
            ag = lerp(ag, 0.22, 0.5)
            ab = lerp(ab, 0.19, 0.5)
          }

          ao = 0.52 + 0.42 * revealAO
          rough = 0.125 + (inCurtain ? 0.03 : 0.0)
          metal = 0.68
          h = 0.16

          // Cozy warm residential interior glow (~60% lit)
          if (s1 > 0.38) {
            const glow =
              (0.45 + s2 * 0.55) *
              revealAO *
              (inCurtain ? 0.45 + 0.18 * fold : 1.0) *
              (upperShade ? 0.35 : 1.0) *
              (0.75 + 0.30 * (1 - Math.abs(wV - 0.36)))
            er = glow * 1.0
            eg = glow * lerp(0.66, 0.80, s3)
            eb = glow * lerp(0.32, 0.50, s3)
          }
        }
      } else {
        // Crisp running-bond terracotta / red-brown brick masonry with mortar joints
        const stagger = (rowIdx & 1) * 0.5
        const colF = u * brickCols + stagger
        const colIdx = Math.floor(colF) % brickCols
        const colFrac = colF - Math.floor(colF)

        const bh = smoothstep(0.0, 0.18, rowFrac) * smoothstep(0.0, 0.18, 1 - rowFrac)
        const bvJoint = smoothstep(0.0, 0.06, colFrac) * smoothstep(0.0, 0.06, 1 - colFrac)
        const brickMask = Math.min(bh, bvJoint)

        const bRand1 = hash2(colIdx, rowIdx, 557)
        const bRand2 = hash2(colIdx, rowIdx, 643)

        // Subtle cast shadow immediately below window sill
        const underSillShadow = (bu > 0.17 && bu < 0.83 && bv < 0.17 && bv > 0.12)
          ? lerp(0.62, 1.0, (0.17 - bv) / 0.05)
          : 1.0

        // Rich terracotta / brownstone brick palette with occasional darker clinker brick
        const clinker = bRand1 < 0.11 ? 0.72 : 1.0
        const br = (0.48 + (bRand1 - 0.5) * 0.14 + (grain - 0.5) * 0.07) * clinker
        const bg = (0.24 + (bRand2 - 0.5) * 0.08 + (grain - 0.5) * 0.05) * clinker
        const bb = (0.17 + (bRand2 - 0.5) * 0.06 + (grain - 0.5) * 0.04) * clinker

        // Pale weathered lime-sand mortar
        const mr = 0.58 + (grain - 0.5) * 0.07
        const mg = 0.55 + (grain - 0.5) * 0.06
        const mb = 0.49 + (grain - 0.5) * 0.06

        ar = lerp(mr, br, brickMask) * underSillShadow
        ag = lerp(mg, bg, brickMask) * underSillShadow
        ab = lerp(mb, bb, brickMask) * underSillShadow
        ao = (0.56 + 0.40 * brickMask) * underSillShadow
        rough = lerp(0.93, 0.83, brickMask) + (grain - 0.5) * 0.05
        metal = 0.03
        h = lerp(0.52, 0.78 + (bRand1 - 0.5) * 0.05 + (grain - 0.5) * 0.04, brickMask)
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 4.6)
}

/* ============================================================================
 * Tile 4 (col=0, row=1): European Haussmann / Beaux-Arts Stone (4x4)
 * ========================================================================== */
function bakeTile4Haussmann(buf) {
  const bays = 4
  const stoneCourses = 24

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE
    const by = Math.floor(v * bays) % bays
    const bv = (v * bays) - Math.floor(v * bays)

    const cFloat = v * stoneCourses
    const cIdx = Math.floor(cFloat) % stoneCourses
    const cFrac = cFloat - Math.floor(cFloat)

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const s1 = hash2(bx, by, 1409)
      const s2 = hash2(bx, by, 1511)
      const s3 = hash2(bx, by, 1607)
      const grain = tileFbm2D(u, v, 16, 16, 4, 419)

      // Prominent horizontal carved stone cornice molding & dentil course at top of each floor
      const isCornice = bv > 0.88
      const isUnderCorniceShadow = bv > 0.82 && bv <= 0.88

      // Tall French casement window geometry with subtle stone architrave surround
      const isWindow = bu > 0.23 && bu < 0.77 && bv > 0.14 && bv < 0.80
      const isSurround = !isWindow && bu > 0.17 && bu < 0.83 && bv > 0.11 && bv < 0.84

      // Ornate dark wrought-iron Juliette balcony rail across lower third of French windows
      const inBalcony = bu > 0.18 && bu < 0.82 && bv >= 0.13 && bv <= 0.39
      let isJulietteIron = false
      if (inBalcony) {
        const bU = (bu - 0.18) / 0.64
        const bV = (bv - 0.13) / 0.26
        const topRail = bV > 0.90
        const botRail = bV < 0.10
        const midRail = Math.abs(bV - 0.76) < 0.045
        const bars = Math.abs(((bU * 10) % 1) - 0.5) < 0.09
        // Ornate center medallion ring & scroll wave
        const ringR = Math.hypot((bU - 0.5) * 2.2, (bV - 0.44) * 1.1)
        const medallion = Math.abs(ringR - 0.26) < 0.05
        const scroll = bV > 0.76 && bV < 0.90 && Math.abs(Math.sin(bU * Math.PI * 10) * 0.055 + 0.83 - bV) < 0.022
        isJulietteIron = topRail || botRail || midRail || bars || medallion || scroll
      }

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (isJulietteIron) {
        ar = 0.095
        ag = 0.10
        ab = 0.11
        ao = 0.84
        rough = 0.34
        metal = 0.76
        h = 0.98
      } else if (isCornice) {
        // Multi-stepped Beaux-Arts projecting cornice with dentil blocks
        const cV = (bv - 0.88) / 0.12
        const dentil = cV < 0.38 ? (Math.sin(u * Math.PI * 64) > 0 ? 0.08 : -0.05) : 0
        const crownProfile = Math.sin(cV * Math.PI) * 0.14
        const lum = 0.83 + (grain - 0.5) * 0.06 + dentil * 0.6 + crownProfile * 0.3
        ar = lum * 1.02
        ag = lum * 0.98
        ab = lum * 0.90
        ao = 0.78 + cV * 0.20 + dentil * 0.5
        rough = 0.79
        metal = 0.03
        h = 0.84 + crownProfile + dentil
      } else if (isWindow) {
        // Tall French casement window with dark charcoal center mullion & 3-pane horizontal bars
        const wU = (bu - 0.23) / 0.54
        const wV = (bv - 0.14) / 0.66

        const isFrame = wU < 0.055 || wU > 0.945 || wV < 0.045 || wV > 0.955
        const isCenterPost = Math.abs(wU - 0.50) < 0.032
        const isTransom = Math.abs(wV - 0.34) < 0.022 || Math.abs(wV - 0.67) < 0.022

        if (isFrame || isCenterPost || isTransom) {
          ar = 0.13
          ag = 0.135
          ab = 0.145
          ao = isFrame ? 0.56 : 0.78
          rough = 0.32
          metal = 0.55
          h = isCenterPost ? 0.50 : 0.45
        } else {
          const revealAO =
            smoothstep(0.055, 0.18, wU) *
            smoothstep(0.055, 0.18, 1 - wU) *
            smoothstep(0.045, 0.14, wV) *
            smoothstep(0.045, 0.20, 1 - wV)
          const sheerFold = 0.5 + 0.5 * Math.sin(wU * Math.PI * 26)
          const hasSheer = s3 > 0.32

          ar = lerp(0.11, 0.19, wV) + (hasSheer ? 0.06 * sheerFold : 0)
          ag = lerp(0.12, 0.20, wV) + (hasSheer ? 0.055 * sheerFold : 0)
          ab = lerp(0.15, 0.24, wV) + (hasSheer ? 0.045 * sheerFold : 0)
          ao = 0.54 + 0.42 * revealAO
          rough = 0.11 + (hasSheer ? 0.03 : 0.0)
          metal = 0.72
          h = 0.15

          if (s1 > 0.36) {
            const e = (0.48 + s2 * 0.50) * revealAO * (hasSheer ? 0.72 + 0.18 * sheerFold : 1.0)
            er = e * 1.0
            eg = e * 0.77
            eb = e * 0.44
          }
        }
      } else {
        // Warm cream Parisian cut-stone (pierre de taille) with crisp rustication joints
        const bCols = 8
        const bU = u * bCols + (cIdx % 2) * 0.5
        const bIdx = Math.floor(bU) % bCols
        const bFrac = bU - Math.floor(bU)
        const blockVar = (hash2(bIdx, cIdx, 733) - 0.5) * 0.06

        const hJoint = smoothstep(0.0, 0.08, cFrac) * smoothstep(0.0, 0.08, 1 - cFrac)
        const vJoint = smoothstep(0.0, 0.035, bFrac) * smoothstep(0.0, 0.035, 1 - bFrac)
        const jointMask = isSurround ? 1.0 : Math.min(hJoint, vJoint)

        const corniceShadow = isUnderCorniceShadow ? lerp(0.76, 1.0, (0.88 - bv) / 0.06) : 1.0
        const surroundBoost = isSurround ? 0.05 : 0.0

        const lum = (0.82 + blockVar + surroundBoost + (grain - 0.5) * 0.06) * (0.76 + 0.24 * jointMask) * corniceShadow
        ar = lum * 1.02
        ag = lum * 0.98
        ab = lum * 0.89
        ao = (0.68 + 0.30 * jointMask) * corniceShadow
        rough = 0.80 + (1 - jointMask) * 0.10 + (grain - 0.5) * 0.05
        metal = 0.03
        h = (isSurround ? 0.80 : 0.72) * (0.80 + 0.20 * jointMask) + (grain - 0.5) * 0.03
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 4.4)
}

/* ============================================================================
 * Tile 5 (col=1, row=1): Ground-Floor Retail Storefront & Lobby (4 bays x 1)
 * ========================================================================== */
function bakeTile5RetailStorefront(buf) {
  const bays = 4
  const awningPalette = [
    [0.10, 0.24, 0.17], // Deep forest bistro green
    [0.34, 0.11, 0.13], // Classic burgundy wine
    [0.14, 0.16, 0.22], // Architectural slate-navy lobby canopy
    [0.15, 0.20, 0.26], // Deep Parisian blue-charcoal
  ]

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE // 0 = street level bottom, 1 = ground floor ceiling

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE
      const bx = Math.floor(u * bays) % bays
      const bu = (u * bays) - Math.floor(u * bays)

      const granite = tileFbm2D(u, v, 48, 48, 3, 503)
      const fine = tileNoise2D(u, v, 128, 128, 521) - 0.5

      const isPlinth = v < 0.12
      const isTopCornice = v > 0.94
      const isSignFascia = v >= 0.86 && v <= 0.94
      const isAwning = v >= 0.76 && v < 0.86
      const isAwningShadow = v >= 0.68 && v < 0.76
      const edgeU = Math.min(bu, 1 - bu)
      const isPilaster = edgeU < 0.085

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (isTopCornice) {
        // Projecting carved granite/stone entablature cornice separating ground floor from tower
        const cV = (v - 0.94) / 0.06
        const prof = Math.sin(cV * Math.PI)
        const lum = 0.26 + prof * 0.08 + (granite - 0.5) * 0.05
        ar = lum * 1.02
        ag = lum * 1.0
        ab = lum * 0.96
        ao = 0.78 + cV * 0.2
        rough = 0.68
        metal = 0.08
        h = 0.88 + prof * 0.10
      } else if (isPlinth) {
        // Dark polished granite/stone base plinth (bottom 12% height)
        const capMolding = v > 0.105
        const seam = Math.abs(bu - 0.5) < 0.008 || edgeU < 0.008
        const speckle = (granite - 0.5) * 0.08 + fine * 0.05
        const base = (capMolding ? 0.20 : 0.12 + speckle) * (seam ? 0.65 : 1.0)
        ar = base * 0.98
        ag = base * 1.0
        ab = base * 1.06
        ao = (capMolding ? 0.92 : 0.74 + v * 1.2) * (seam ? 0.65 : 1.0)
        rough = capMolding ? 0.36 : 0.42 + Math.abs(fine) * 0.06
        metal = 0.10
        h = capMolding ? 0.88 : seam ? 0.68 : 0.78 + speckle * 0.2
      } else if (isPilaster) {
        // Dark bronze & dressed dark stone pilasters dividing the 4 shops
        const bronzeTrim = edgeU > 0.064
        const flute = 0.5 + 0.5 * Math.cos((edgeU / 0.064) * Math.PI * 3)
        if (bronzeTrim) {
          ar = 0.24 + fine * 0.03
          ag = 0.19 + fine * 0.02
          ab = 0.13 + fine * 0.02
          ao = 0.86
          rough = 0.28
          metal = 0.76
          h = 0.88
        } else {
          const lum = 0.18 + flute * 0.04 + (granite - 0.5) * 0.05
          ar = lum * 1.02
          ag = lum * 1.0
          ab = lum * 0.96
          ao = 0.74 + flute * 0.20
          rough = 0.76
          metal = 0.06
          h = 0.80 + flute * 0.06
        }
      } else if (isSignFascia) {
        // Dark stone/bronze shop signage fascia with subtle warm backlit sign plaque
        const signU = (bu - 0.085) / 0.83
        const signV = (v - 0.86) / 0.08
        const inPlaque = signU > 0.14 && signU < 0.86 && signV > 0.24 && signV < 0.78
        if (inPlaque) {
          const letterNoise = Math.sin(signU * Math.PI * 26) > -0.15 && Math.abs(signV - 0.51) < 0.16
          ar = letterNoise ? 0.78 : 0.14
          ag = letterNoise ? 0.66 : 0.14
          ab = letterNoise ? 0.44 : 0.16
          ao = 0.88
          rough = 0.32
          metal = 0.55
          h = letterNoise ? 0.84 : 0.76
          if (letterNoise) {
            er = 0.75
            eg = 0.58
            eb = 0.30
          }
        } else {
          ar = 0.13 + (granite - 0.5) * 0.03
          ag = 0.13 + (granite - 0.5) * 0.03
          ab = 0.14 + (granite - 0.5) * 0.03
          ao = 0.76
          rough = 0.54
          metal = 0.24
          h = 0.74
        }
      } else if (isAwning) {
        // Crisp projecting striped fabric/metal awning canopy + scalloped valance edge
        const aU = (bu - 0.085) / 0.83
        const aV = (v - 0.76) / 0.10
        const [cr, cg, cb] = awningPalette[bx]
        const stripe = Math.floor(aU * 14) % 2 === 0 ? 1.0 : 0.76
        const rib = 0.5 + 0.5 * Math.cos(aU * Math.PI * 14)
        const isValance = aV < 0.22
        const slopeShade = isValance ? 0.74 : lerp(0.86, 1.18, aV)
        const trimGold = Math.abs(aV - 0.22) < 0.045

        if (trimGold) {
          ar = 0.62
          ag = 0.50
          ab = 0.30
          rough = 0.32
          metal = 0.72
        } else {
          ar = cr * stripe * slopeShade
          ag = cg * stripe * slopeShade
          ab = cb * stripe * slopeShade
          rough = 0.76
          metal = bx === 2 ? 0.45 : 0.08
        }
        ao = isValance ? 0.74 : 0.86 + aV * 0.12
        h = isValance ? 0.90 : 0.92 + (1 - aV) * 0.08 + rib * 0.03
      } else {
        // Tall luminous plate-glass retail shopfront (bay 2 = double-door brass lobby entrance)
        const sU = (bu - 0.085) / 0.83
        const sV = (v - 0.12) / 0.64

        const isLobby = bx === 2
        const isDoorFrame = isLobby
          ? (Math.abs(sU - 0.5) < 0.022 || Math.abs(sU - 0.22) < 0.022 || Math.abs(sU - 0.78) < 0.022 || Math.abs(sV - 0.72) < 0.022)
          : (Math.abs(sU - 0.74) < 0.020 || (sU > 0.74 && Math.abs(sV - 0.76) < 0.022) || sU < 0.025 || sU > 0.975 || sV < 0.025)

        const shadowLedge = isAwningShadow ? lerp(0.46, 0.95, (0.76 - v) / 0.08) : 1.0

        if (isDoorFrame) {
          // Brushed bronze storefront frame
          ar = 0.22 * shadowLedge
          ag = 0.18 * shadowLedge
          ab = 0.13 * shadowLedge
          ao = 0.72 * shadowLedge
          rough = 0.28
          metal = 0.75
          h = 0.58
        } else {
          // Luminous plate glass + richly lit warm retail shelves, pendants & lobby interior
          const glassAO =
            smoothstep(0.025, 0.09, sU) *
            smoothstep(0.025, 0.09, 1 - sU) *
            smoothstep(0.025, 0.09, sV) *
            shadowLedge

          // Pendant lamps hanging from retail ceiling
          const lamp1 = Math.exp(-Math.hypot((sU - 0.26) * 4.5, (sV - 0.80) * 6.0) * 2.2)
          const lamp2 = Math.exp(-Math.hypot((sU - 0.55) * 4.5, (sV - 0.80) * 6.0) * 2.2)
          const lampGlow = clamp01((lamp1 + lamp2) * 0.9)

          // Illuminated horizontal display shelves & merchandise silhouettes
          const shelf1 = Math.abs(sV - 0.28) < 0.022
          const shelf2 = Math.abs(sV - 0.48) < 0.022
          const shelf3 = Math.abs(sV - 0.64) < 0.020
          const isShelf = !isLobby && sU < 0.72 && (shelf1 || shelf2 || shelf3)
          const displayItem = !isLobby && sU < 0.72 && sV > 0.14 && sV < 0.64 &&
            Math.sin(sU * Math.PI * 16 + bx * 2.1) > 0.35 && ((sV * 6) % 1) < 0.62

          // Warm cream/amber interior back wall
          const interiorWarm = lerp(0.42, 0.78, sV) * (displayItem ? 0.65 : 1.0) * (isShelf ? 0.42 : 1.0)
          const tint = bx === 1 ? [1.0, 0.74, 0.46] : bx === 2 ? [1.0, 0.86, 0.62] : [1.0, 0.82, 0.54]

          ar = (0.18 + interiorWarm * 0.45 * tint[0] + lampGlow * 0.30) * shadowLedge
          ag = (0.17 + interiorWarm * 0.42 * tint[1] + lampGlow * 0.26) * shadowLedge
          ab = (0.16 + interiorWarm * 0.36 * tint[2] + lampGlow * 0.18) * shadowLedge

          ao = 0.62 + 0.36 * glassAO
          rough = 0.095 + Math.abs(fine) * 0.02
          metal = 0.74
          h = 0.22 - (isAwningShadow ? 0.04 : 0)

          // Bright welcoming retail shopfront emissive glow
          const eBase = (0.58 + interiorWarm * 0.42 + lampGlow * 0.45) * (0.55 + 0.45 * shadowLedge)
          er = clamp01(eBase * tint[0])
          eg = clamp01(eBase * tint[1] * 0.92)
          eb = clamp01(eBase * tint[2] * 0.80)
        }
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 4.2)
}

/* ============================================================================
 * Tile 6 (col=2, row=1): Commercial Flat Tar-and-Gravel Roof
 * ========================================================================== */
function bakeTile6FlatRoof(buf) {
  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE

      const macro = tileFbm2D(u, v, 8, 8, 4, 601)
      const gravel = tileFbm2D(u, v, 64, 64, 3, 641)
      const grit = tileNoise2D(u, v, 256, 256, 683)

      // 2 recessed glass skylights in opposite quadrants
      const sky1 = u > 0.16 && u < 0.42 && v > 0.56 && v < 0.82
      const sky2 = u > 0.58 && u < 0.84 && v > 0.18 && v < 0.44
      const inSkylight = sky1 || sky2

      // Perimeter light concrete flashing strip along tile border (seamlessly joins into roof walkways)
      const edgeDist = Math.min(u, 1 - u, v, 1 - v)
      const isConcreteFlashing = edgeDist < 0.055

      let ar, ag, ab, ao, rough, metal, er = 0, eg = 0, eb = 0, h

      if (inSkylight) {
        const sU = sky1 ? (u - 0.16) / 0.26 : (u - 0.58) / 0.26
        const sV = sky1 ? (v - 0.56) / 0.26 : (v - 0.18) / 0.26
        const isCurb = sU < 0.09 || sU > 0.91 || sV < 0.09 || sV > 0.91
        const isBar = Math.abs(sU - 0.5) < 0.03 || Math.abs(sV - 0.5) < 0.03

        if (isCurb || isBar) {
          ar = 0.52
          ag = 0.55
          ab = 0.58
          ao = isCurb ? 0.86 : 0.82
          rough = 0.30
          metal = 0.74
          h = isCurb ? 0.92 : 0.78
        } else {
          // Recessed reflective blue-tinted skylight glass with gentle warm interior glow
          const paneAO = smoothstep(0.09, 0.20, sU) * smoothstep(0.09, 0.20, 1 - sU) * smoothstep(0.09, 0.20, sV) * smoothstep(0.09, 0.20, 1 - sV)
          ar = 0.15
          ag = 0.22
          ab = 0.31
          ao = 0.60 + 0.36 * paneAO
          rough = 0.11
          metal = 0.76
          h = 0.30
          er = 0.28 * paneAO
          eg = 0.22 * paneAO
          eb = 0.13 * paneAO
        }
      } else if (isConcreteFlashing) {
        // Light weathered concrete roof-edge flashing / service walkway with expansion joints
        const joint = Math.abs(((u * 8) % 1) - 0.5) > 0.47 || Math.abs(((v * 8) % 1) - 0.5) > 0.47
        const lum = (0.56 + (macro - 0.5) * 0.10 + (gravel - 0.5) * 0.08) * (joint ? 0.72 : 1.0)
        ar = lum * 1.01
        ag = lum * 1.0
        ab = lum * 0.97
        ao = joint ? 0.62 : 0.88
        rough = 0.86 + (gravel - 0.5) * 0.06
        metal = 0.04
        h = joint ? 0.66 : 0.80 + (gravel - 0.5) * 0.05
      } else {
        // Rolled dark bitumen membrane seams every 128px (4 strips across tile)
        const stripFrac = (u * 4) % 1
        const seamDist = Math.min(stripFrac, 1 - stripFrac)
        const isTarSeam = seamDist < 0.032
        const seamRidge = smoothstep(0.032, 0.0, seamDist)

        // Subtle damp weathered puddle / drainage patina near roof center
        const drainDist = Math.hypot(u - 0.5, v - 0.5)
        const puddleMask = smoothstep(0.56, 0.76, macro) * smoothstep(0.42, 0.08, drainDist)

        // Tar-and-gravel dark charcoal-grey aggregate
        const base = 0.19 + (macro - 0.5) * 0.08 + (gravel - 0.5) * 0.09 + (grit - 0.5) * 0.07
        const darkPatina = lerp(base, base * 0.68, puddleMask)
        const tarShade = isTarSeam ? darkPatina * 0.76 : darkPatina

        ar = tarShade * 1.0
        ag = tarShade * 1.01
        ab = tarShade * 1.04
        ao = (0.76 + (gravel - 0.5) * 0.18) * (1 - seamRidge * 0.22)
        rough = isTarSeam
          ? 0.44
          : lerp(0.88 + (grit - 0.5) * 0.08, 0.30, puddleMask)
        metal = isTarSeam ? 0.08 : lerp(0.04, 0.16, puddleMask)
        h = 0.50 + seamRidge * 0.16 + (gravel - 0.5) * 0.12 + (grit - 0.5) * 0.07 - puddleMask * 0.08
      }

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, er, eg, eb, h)
    }
  }
  buildSobelNormals(buf, 3.8)
}

/* ============================================================================
 * Tile 7 (col=3, row=1): Standing-Seam Zinc / Slate Pitched Roof
 * ========================================================================== */
function bakeTile7StandingSeamRoof(buf) {
  const panels = 16 // 32px per standing-seam metal pan (wraps seamlessly at 512)
  const lapRows = 4

  for (let y = 0; y < TILE_SIZE; y++) {
    const v = 1 - (y + 0.5) / TILE_SIZE

    for (let x = 0; x < TILE_SIZE; x++) {
      const u = (x + 0.5) / TILE_SIZE

      const panelFloat = u * panels
      const panelIdx = Math.floor(panelFloat) % panels
      const pU = panelFloat - Math.floor(panelFloat)

      // Horizontal staggered lap joints every 128px, offset half-row on odd panels
      const lapFloat = v * lapRows + (panelIdx & 1) * 0.5
      const lapIdx = Math.floor(lapFloat) % lapRows
      const lapFrac = lapFloat - Math.floor(lapFloat)

      const patina = tileFbm2D(u, v, 12, 12, 4, 751)
      const brushV = tileNoise2D(u, v, 64, 16, 787) - 0.5
      const panelTone = (hash2(panelIdx, lapIdx, 823) - 0.5) * 0.055

      // Crisp folded standing-seam vertical rib centered at pU = 0 / 1
      const seamDist = Math.min(pU, 1 - pU)
      const isRibTop = seamDist < 0.055
      const ribProfile = smoothstep(0.11, 0.045, seamDist)
      const ribCrease = smoothstep(0.18, 0.10, seamDist) * (1 - ribProfile)

      // Subtle oil-canning wave across flat zinc pan + horizontal lap step
      const oilCan = Math.sin(pU * Math.PI) * 0.025
      const lapStep = smoothstep(0.0, 0.03, lapFrac)
      const lapShadow = smoothstep(0.0, 0.06, lapFrac)
      const lapWeather = Math.exp(-lapFrac * 5.5) * 0.05

      // Weathered architectural blue-grey zinc / slate metallic finish
      const base = 0.34 + panelTone + (patina - 0.5) * 0.09 + brushV * 0.03 - lapWeather
      const ribHighlight = isRibTop ? 0.08 : 0.0
      const shade = (base + ribHighlight) * (0.76 + 0.24 * lapShadow) * (1 - ribCrease * 0.22)

      const ar = shade * 0.90
      const ag = shade * 0.97
      const ab = shade * 1.07
      const ao = (0.72 + 0.26 * lapShadow) * (1 - ribCrease * 0.36) + (isRibTop ? 0.06 : 0)
      const rough = clamp01(0.42 + (patina - 0.5) * 0.14 - (isRibTop ? 0.10 : 0))
      const metal = clamp01(0.68 - (patina - 0.5) * 0.10 + (isRibTop ? 0.08 : 0))
      const h = 0.42 + oilCan + ribProfile * 0.46 + (lapStep - 0.5) * 0.08 + (patina - 0.5) * 0.02

      setPixel(buf, y * TILE_SIZE + x, ar, ag, ab, ao, rough, metal, 0, 0, 0, h)
    }
  }
  buildSobelNormals(buf, 5.2)
}

function configureAtlasTexture(tex, colorSpace) {
  tex.colorSpace = colorSpace
  tex.anisotropy = 8
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function createHeadlessFallbackAtlas() {
  const make1x1 = (rgba, colorSpace) => {
    const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
    tex.colorSpace = colorSpace
    tex.minFilter = THREE.LinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.generateMipmaps = false
    tex.needsUpdate = true
    return tex
  }

  const albedoMap = make1x1([180, 184, 190, 255], THREE.SRGBColorSpace)
  const normalMap = make1x1([128, 128, 255, 255], THREE.NoColorSpace)
  const ormMap = make1x1([255, 160, 25, 255], THREE.NoColorSpace)
  const emissiveMap = make1x1([0, 0, 0, 255], THREE.SRGBColorSpace)

  return {
    albedoMap,
    normalMap,
    ormMap,
    emissiveMap,
    cols: ATLAS_COLS,
    rows: ATLAS_ROWS,
    dispose() {
      albedoMap.dispose()
      normalMap.dispose()
      ormMap.dispose()
      emissiveMap.dispose()
    },
  }
}

/**
 * Procedurally bakes a 2048x1024 (4 cols x 2 rows of 512x512 seamless tiles)
 * PBR Architectural Facade & Roof Atlas onto 4 offscreen canvases:
 *   - albedoMap   (SRGBColorSpace)
 *   - normalMap   (NoColorSpace, Sobel-derived tangent-space normals)
 *   - ormMap      (NoColorSpace: R=AO, G=Roughness, B=Metalness)
 *   - emissiveMap (SRGBColorSpace: lit interior windows & warm retail storefronts)
 *
 * Tile layout (row 0 = top half of canvas [v in 0.5..1.0], row 1 = bottom half [v in 0.0..0.5]):
 *   (0,0) Modern Blue-Silver Glass Curtain-Wall Skyscraper
 *   (1,0) Dark Bronze / Obsidian Steel High-Rise
 *   (2,0) Art-Deco Carved Limestone Tower
 *   (3,0) Brick & Brownstone Apartment
 *   (0,1) European Haussmann / Beaux-Arts Stone
 *   (1,1) Ground-Floor Retail Storefront & Lobby
 *   (2,1) Commercial Flat Tar-and-Gravel Roof
 *   (3,1) Standing-Seam Zinc / Slate Pitched Roof
 */
export function createCityFacadeAtlas() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return createHeadlessFallbackAtlas()
  }

  const makeCanvas = () => {
    const c = document.createElement('canvas')
    c.width = ATLAS_WIDTH
    c.height = ATLAS_HEIGHT
    return c
  }

  const albedoCanvas = makeCanvas()
  const normalCanvas = makeCanvas()
  const ormCanvas = makeCanvas()
  const emissiveCanvas = makeCanvas()

  const albedoCtx = albedoCanvas.getContext('2d')
  const normalCtx = normalCanvas.getContext('2d')
  const ormCtx = ormCanvas.getContext('2d')
  const emissiveCtx = emissiveCanvas.getContext('2d')

  if (!albedoCtx || !normalCtx || !ormCtx || !emissiveCtx) {
    return createHeadlessFallbackAtlas()
  }

  const tileBakers = [
    { col: 0, row: 0, bake: bakeTile0CurtainWall },
    { col: 1, row: 0, bake: bakeTile1BronzeSteel },
    { col: 2, row: 0, bake: bakeTile2ArtDecoLimestone },
    { col: 3, row: 0, bake: bakeTile3BrickApartment },
    { col: 0, row: 1, bake: bakeTile4Haussmann },
    { col: 1, row: 1, bake: bakeTile5RetailStorefront },
    { col: 2, row: 1, bake: bakeTile6FlatRoof },
    { col: 3, row: 1, bake: bakeTile7StandingSeamRoof },
  ]

  const tileBuf = createTileBuffers()
  const albedoImg = albedoCtx.createImageData(TILE_SIZE, TILE_SIZE)
  const normalImg = normalCtx.createImageData(TILE_SIZE, TILE_SIZE)
  const ormImg = ormCtx.createImageData(TILE_SIZE, TILE_SIZE)
  const emissiveImg = emissiveCtx.createImageData(TILE_SIZE, TILE_SIZE)

  for (const { col, row, bake } of tileBakers) {
    bake(tileBuf)
    albedoImg.data.set(tileBuf.albedo)
    normalImg.data.set(tileBuf.normal)
    ormImg.data.set(tileBuf.orm)
    emissiveImg.data.set(tileBuf.emissive)

    const ox = col * TILE_SIZE
    const oy = row * TILE_SIZE
    albedoCtx.putImageData(albedoImg, ox, oy)
    normalCtx.putImageData(normalImg, ox, oy)
    ormCtx.putImageData(ormImg, ox, oy)
    emissiveCtx.putImageData(emissiveImg, ox, oy)
  }

  const albedoMap = configureAtlasTexture(new THREE.CanvasTexture(albedoCanvas), THREE.SRGBColorSpace)
  const normalMap = configureAtlasTexture(new THREE.CanvasTexture(normalCanvas), THREE.NoColorSpace)
  const ormMap = configureAtlasTexture(new THREE.CanvasTexture(ormCanvas), THREE.NoColorSpace)
  const emissiveMap = configureAtlasTexture(new THREE.CanvasTexture(emissiveCanvas), THREE.SRGBColorSpace)

  return {
    albedoMap,
    normalMap,
    ormMap,
    emissiveMap,
    cols: ATLAS_COLS,
    rows: ATLAS_ROWS,
    dispose() {
      albedoMap.dispose()
      normalMap.dispose()
      ormMap.dispose()
      emissiveMap.dispose()
    },
  }
}
