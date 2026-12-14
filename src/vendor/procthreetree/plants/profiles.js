// Height (m), half-spread relative to height, stem count, leaf length
// relative to a 10 m specimen, colours, leaf form and inflorescence.
export function shrub(height, spread, branches, leafSize, leaf, tips, shape, bloom, lift = 0.64) {
  return { height, spread, branches, leafSize, leaf, tips, shape, bloom, lift }
}

// Width is the half-width of a blade card relative to its length. The
// profile only follows a species while the user retains its native shape.
export const simple = (width, form, ribs, teeth = 0, bend = 0) => ({ width, form, ribs, teeth, bend })
export const spray = (width, pairs, rise, tuft = 1) => ({ width, pairs, rise, tuft })
export const pinnate = (width, pairs, pinnae = 0, terminal = true) => ({
  width,
  pairs,
  pinnae,
  terminal,
})
