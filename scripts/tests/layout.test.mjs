import assert from 'node:assert/strict'
import test from 'node:test'
import { petSizeFor, toolbarScaleFor } from '../../src/shared/layout.ts'

const fit = width => (width - 20) / 314

test('Windows retains mouse and touch display scaling', () => {
  assert.equal(petSizeFor(1, { width: 1920, height: 1080 }, false), 146)
  assert.equal(petSizeFor(10, { width: 3840, height: 2160 }, false), 328)
  assert.equal(petSizeFor(1, { width: 1280, height: 984 }, false), 146 * 1280 / 1920)
  assert.equal(toolbarScaleFor(328, fit(3840), false), 1)
  assert.equal(petSizeFor(1, { width: 360, height: 780 }, true), 146)
  assert.equal(toolbarScaleFor(146, fit(360), true), 146 / 150)
})
