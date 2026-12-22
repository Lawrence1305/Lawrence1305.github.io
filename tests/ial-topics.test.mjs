import test from 'node:test'
import assert from 'node:assert/strict'
import { primaryTopic } from '../projects/ial-studio/topics.js'

const topic = (u, text, tags, extra = {}) =>
  primaryTopic({ u, text, tags, ...extra })
test('FP2 uses actual order, not general solution or a repeated first derivative', () => {
  const tags = ['FP2.4', 'FP2.5']
  assert.equal(
    topic(
      'FP2',
      'Find the general solution of the differential equation dy/dx + 2y = x².',
      tags,
    ),
    'FP2.4',
  )
  assert.equal(
    topic(
      'FP2',
      'Solve d²y/dx² + 2 dy/dx = 0 and solve a first order equation.',
      tags,
    ),
    'FP2.5',
  )
  assert.equal(
    topic(
      'FP2',
      'Obtain a Taylor series solution of d²y/dx² + dy/dx = y.',
      tags,
    ),
    'FP2.6',
  )
})
test('sitting and variant distinguish different questions with the same number', () => {
  const q = (date, v, n) => topic('FP2', '', ['FP2.5', 'FP2.4'], { date, v, n })
  assert.equal(q('2026-06', '', 4), 'FP2.4')
  assert.equal(q('2026-06', 'A', 4), 'FP2.5')
  assert.equal(q('2026-06', 'A', 7), 'FP2.4')
  assert.equal(q('2021-01', '', 4), 'FP2.4')
  assert.equal(q('2021-01', '', 5), 'FP2.6')
  assert.equal(q('2021-01', '', 6), 'FP2.5')
})
test('only the latest supported topic is selected', () => {
  assert.equal(topic('P1', 'Find dy/dx and d²y/dx²', ['P1.5', 'P1.4']), 'P1.4')
  assert.equal(
    topic('P1', 'Find dy/dx and integrate y', ['P1.4', 'P1.5']),
    'P1.5',
  )
  assert.equal(
    topic('P4', 'Express in partial fractions and integrate', ['P4.2']),
    'P4.6',
  )
  assert.equal(
    topic('S2', 'Use a normal approximation to test the hypothesis', [
      'S2.1',
      'S2.3',
    ]),
    'S2.4',
  )
  assert.equal(
    topic('FP1', 'Use standard summations for all positive integers', [
      'FP1.8',
      'FP1.7',
    ]),
    'FP1.7',
  )
})
