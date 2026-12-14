// Paint the inflorescence directly into each cutout. Coordinates are tile
// fractions, with the culm ending at (x,y). Keep the seed stream per tile.
const { sin, cos, PI } = Math
const tint = (c, s) => c.map((v) => v * s)
export function seedHead({ stroke, dot }, s, rng, x, y, dir, c) {
  const { form, length: l, arch, spikelets: n } = s
  const sign = dir > 0 ? 1 : -1
  const pale = tint(c, 1.23),
    dark = tint(c, 0.65)
  const stalk = (a, b, u, v) => stroke(a, b, u, v, 0.0017, 0.00072, dark, c)
  if (form === 'buffel' || form === 'sevan') {
    // Buffel has a cylindrical brush of bristly burrs. Sevan has a
    // slender, jointed raceme with the spikelets pressed against it.
    let u = x,
      v = y
    const buffel = form === 'buffel'
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n
      const a = dir * 0.36 + sign * arch * t
      const dx = sin(a),
        dy = cos(a)
      stalk(u, v, u + (dx * l) / n, v + (dy * l) / n)
      u += (dx * l) / n
      v += (dy * l) / n
      const side = i % 2 ? -1 : 1
      const w = (buffel ? 0.017 : 0.005) * (0.64 + 0.5 * rng()) * side
      const h = buffel ? 0.013 : 0.019
      const tipX = u + dx * h + dy * w
      const tipY = v + dy * h - dx * w
      stroke(u, v, tipX, tipY, 0.004, 0.0013, c, pale)
      if (buffel) {
        for (let j = 0; j < 3; j++) {
          const angle = a + side * (0.38 + rng())
          stroke(u, v, u + sin(angle) * 0.025, v + cos(angle) * 0.025, 0.0014, 0.0003, c, pale)
        }
      }
    }
    return
  }
  if (form === 'comb' || form === 'spokes' || form === 'twin') {
    const comb = form === 'comb'
    const arms = comb ? n : form === 'twin' ? 2 : n
    for (let k = 0; k < arms; k++) {
      const a = comb
        ? sign * (1.24 + 0.59 * rng())
        : (k / (arms - 1) - 0.5) * (form === 'twin' ? 0.62 : 2.42) + dir * 0.39
      let u = x,
        v = y + k * (comb ? 0.048 : 0)
      if (comb && k) stalk(x, y, u, v)
      for (let i = 0; i < 14; i++) {
        const b = a + (sign * (comb ? -0.47 : 0.3) * i) / 14
        const dx = (sin(b) * l) / 14,
          dy = (cos(b) * l) / 14
        stalk(u, v, u + dx, v + dy)
        u += dx
        v += dy
        const side = comb ? -sign : i % 2 ? 1 : -1
        const h = (comb ? 0.045 : form === 'twin' ? 0.033 : 0.014) * (0.63 + 0.42 * rng())
        stroke(u, v, u + cos(b) * side * h + dx, v - sin(b) * side * h + dy, 0.0036, 0.0005, c, pale)
      }
    }
    return
  }
  if (form === 'bunny' || form === 'flameBlade') {
    const r = form === 'bunny' ? l : l * 0.65
    for (let i = 0; i < n; i++) {
      const a = i * 2.4
      const h = (i / n) * 0.138
      const u = x + h * dir * 0.37
      stroke(u, y + h, u + cos(a) * r * sin((PI * i) / n) ** 0.62, y + h + r, 0.005, 0.001, c, pale)
    }
    return
  }
  let lastX = x,
    lastY = y
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n,
      side = i % 2 ? 1 : -1
    const sway = sign * arch * t * t
    const u = x + 0.165 * (dir * 0.38 * t + sway)
    const v = y + 0.19 * t * (1 - arch * t * 0.91)
    stalk(lastX, lastY, u, v)
    lastX = u
    lastY = v
    const tone = tint(c, 0.76 + 0.41 * rng() + 0.12 * t)
    const reach = l * (1 - 0.49 * t) * (0.56 + 0.53 * rng())
    if (form === 'oats' || form === 'pendant' || form === 'pennant') {
      // Flat scales overlap on either side of the grain. Sideoats grama
      // has short branches all hanging on the same side.
      const a = u + (form === 'pennant' ? sign * 0.022 : side * reach)
      const b = v - (form === 'pennant' ? 0.014 : 0.022 + 0.034 * rng())
      stalk(u, v, a, b)
      const scale = form === 'oats' ? 0.054 : form === 'pendant' ? 0.032 : 0.022
      for (let j = 0; j < 6; j++) {
        const f = j / 6,
          w = scale * (form === 'pendant' ? 0.52 : form === 'oats' ? 0.35 : 0.21) * (1 - f)
        stroke(
          a,
          b - scale * f,
          a + (j % 2 ? 1 : -1) * w,
          b - scale * (f + 0.4),
          0.005,
          0.002,
          dark,
          tone,
        )
      }
    } else if (
      form === 'spray' ||
      form === 'tier' ||
      form === 'feather' ||
      form === 'waterfall' ||
      form === 'needleFan'
    ) {
      const dx = side * reach,
        dy = reach * (form === 'waterfall' ? -0.81 : 1)
      const a = u + dx,
        b = v + dy
      stalk(u, v, a, b)
      for (let j = 1; j <= 4; j++) {
        const xx = u + dx * j * 0.25,
          yy = v + dy * j * 0.25
        if (form === 'spray') dot(xx, yy, 0.0037, tone)
        else if (form === 'tier')
          stroke(xx, yy, xx + side * 0.021, yy + 0.033, 0.004, 0.0007, dark, tone)
        else {
          const h = form === 'waterfall' ? -0.069 : form === 'needleFan' ? 0.093 : 0.053
          stroke(xx, yy, xx + dx * 0.4, yy + h, 0.0028, 0.0003, tone, pale)
        }
      }
    } else if (form === 'trident' || form === 'rye' || form === 'whip' || form === 'brome') {
      const a = u + side * reach * 0.36,
        b = v + (form === 'whip' ? -0.4 : form === 'rye' ? 0.12 : 0.54) * reach
      stroke(u, v, a, b, form === 'brome' ? 0.006 : 0.003, 0.001, dark, tone)
      const awns = form === 'trident' ? 3 : 1
      for (let k = 0; k < awns; k++)
        stroke(
          a,
          b,
          a + (k - 1) * reach * 0.48 + side * reach * 0.7,
          b + reach * (form === 'rye' ? 0.13 : form === 'whip' ? -0.5 : 0.81),
          0.0014,
          0.0003,
          pale,
        )
    } else {
      const a = u + (form === 'crest' ? sign : side) * reach,
        b = v + reach * 0.62
      stalk(u, v, a, b)
      const tuft = form === 'flocks'
      for (let k = 0; k < (tuft ? 8 : 4); k++) {
        const off = (rng() - 0.5) * (tuft ? 0.032 : 0.012)
        stroke(
          a,
          b,
          a + off,
          b + (form === 'tassel' ? 0.045 : 0.019) * rng(),
          0.0037,
          0.0006,
          tone,
          pale,
        )
      }
    }
  }
}
