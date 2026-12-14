// Join quarter circles with matching tangents at the cell boundaries. Use
// the same field for relief and texture so the channels survive decimation.
const { sin, cos, abs, floor, hypot, max, min, PI } = Math
export function coralChannels(seed, count) {
  const columns = count * 2
  const phase = seed * 0.013
  const maze = Array.from({ length: columns * count }, (_, i) => sin(i * 124.71 + seed) > 0)
  return (u, t) => {
    const a = u * PI * 2 + phase
    const x = u * columns + 0.17 * cos(29 * t + sin(6 * a))
    const y = t * (count - 1) + 0.23 * cos(5 * a + sin(t * 16)) + 0.37
    const flip = maze[floor(y) * columns + ((floor(x) + columns) % columns)]
    const dx = x - floor(x),
      dy = flip ? y - floor(y) : 1 - y + floor(y)
    const dist = min(hypot(dx, dy), hypot(1 - dx, 1 - dy))
    const ridge = 0.5 + 0.5 * cos((dist - 0.5) * PI * 2.5)
    const groove = 1 - 0.56 * max(0, 1 - abs(dist - 0.5) * 13)
    return ridge * groove * min(1, max(0, 7 * t))
  }
}
