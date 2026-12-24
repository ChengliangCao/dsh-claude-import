import test from 'node:test'
import assert from 'node:assert/strict'
import {assessDshCompatibility, testedVersions} from '../src/compat.ts'

const complete = {
  session: {checkSessionLog() {}, SESSION_FORMAT_VERSION: 4},
  storageDomain: {defineDomain() {}, domainTable() {}},
  schema: {object() {}},
  zod: {object() {}},
}

test('known versions load without compatibility warnings', () => {
  const result = assessDshCompatibility({version: '0.3.0-rc.5', ...complete})
  assert.equal(result.ok, true)
  assert.equal(result.tested, true)
})

test('unknown versions load only when every required API is present', () => {
  const result = assessDshCompatibility({version: '0.3.0-rc.9', ...complete})
  assert.equal(result.ok, true)
  assert.equal(result.tested, false)
})

test('missing APIs reject the bundle with precise diagnostics', () => {
  const noValidator = assessDshCompatibility({
    version: '0.3.0-rc.9',
    ...complete,
    session: {SESSION_FORMAT_VERSION: 4},
  })
  assert.equal(noValidator.ok, false)
  assert.deepEqual(noValidator.missing, ['checkSessionLog'])

  const noDomain = assessDshCompatibility({
    version: '0.3.0-rc.5',
    ...complete,
    storageDomain: {defineDomain() {}},
  })
  assert.equal(noDomain.ok, false)
  assert.deepEqual(noDomain.missing, ['storageDomain.domainTable'])
})

test('tested version set stays explicit', () => {
  assert.deepEqual([...testedVersions], ['0.3.0-rc.5'])
})
