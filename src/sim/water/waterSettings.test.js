import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_WATER_SETTINGS,
  applyWaterSettings,
  createWaterSettings,
  normalizeWaterSettings,
  parseWaterUrlParams,
  writeWaterUrlParams,
} from './waterSettings.js'

test('Classic stays the default water style', () => {
  assert.deepEqual(createWaterSettings(), { style: 'classic', clarity: 1, waves: 1 })
  assert.equal(DEFAULT_WATER_SETTINGS.style, 'classic')
})

test('normalizeWaterSettings clamps tuning and rejects unknown styles', () => {
  assert.deepEqual(normalizeWaterSettings({ style: 'Sierra', clarity: 9, waves: -2 }), {
    style: 'sierra',
    clarity: 1.6,
    waves: 0,
  })
  assert.equal(normalizeWaterSettings({ style: 'lava' }).style, 'classic')
  assert.equal(normalizeWaterSettings({ style: 'lava' }, { style: 'sierra', clarity: 1, waves: 1 }).style, 'sierra')
  assert.equal(normalizeWaterSettings({ clarity: Number.NaN }).clarity, 1)
})

test('applyWaterSettings mutates in place so worldState.water keeps its identity', () => {
  const water = createWaterSettings()
  const same = applyWaterSettings(water, { style: 'sierra', clarity: 0.6 })
  assert.equal(same, water)
  assert.deepEqual(water, { style: 'sierra', clarity: 0.6, waves: 1 })
  applyWaterSettings(water, { style: 'classic' })
  assert.equal(water.style, 'classic')
  assert.equal(water.clarity, 0.6)
})

test('URL permalinks round-trip Sierra settings and omit Classic defaults', () => {
  const empty = writeWaterUrlParams(new URLSearchParams(), createWaterSettings())
  assert.equal(empty.toString(), '')

  const params = writeWaterUrlParams(new URLSearchParams(), { style: 'sierra', clarity: 1.25, waves: 0.4 })
  assert.equal(params.get('waterStyle'), 'sierra')
  assert.equal(params.get('clarity'), '125')
  assert.equal(params.get('waves'), '40')

  const parsed = parseWaterUrlParams(new URLSearchParams(params.toString()))
  assert.deepEqual(normalizeWaterSettings(parsed), { style: 'sierra', clarity: 1.25, waves: 0.4 })
})

test('parseWaterUrlParams ignores junk and clamps out-of-range percentages', () => {
  assert.equal(parseWaterUrlParams(new URLSearchParams('lat=1&lon=2')), null)
  assert.equal(parseWaterUrlParams(new URLSearchParams('waterStyle=ocean')), null)
  assert.deepEqual(parseWaterUrlParams(new URLSearchParams('waterStyle=sierra&clarity=900&waves=abc')), {
    style: 'sierra',
    clarity: 1.6,
  })
})
