import test from 'node:test'
import assert from 'node:assert/strict'
import {assessDshCompatibility, testedVersions} from '../src/compat.ts'

const complete = {
  session: {Session: {create() {}}, SESSION_FORMAT_VERSION: 4},
  storageDomain: {defineDomain() {}, domainTable() {}},
  schema: {object() {}},
  zod: {object() {}},
}

test('known versions load without compatibility warnings', () => {
  for (const version of ['0.2.2-rc.3', '0.2.2-rc.5']) {
    const result = assessDshCompatibility({version, ...complete})
    assert.equal(result.ok, true)
    assert.equal(result.tested, true)
  }
})

test('unknown versions load only when every required API is present', () => {
  const result = assessDshCompatibility({version: '0.2.2-rc.9', ...complete})
  assert.equal(result.ok, true)
  assert.equal(result.tested, false)
})

test('missing APIs reject the bundle with precise diagnostics', () => {
  const noSession = assessDshCompatibility({
    version: '0.2.2-rc.9',
    ...complete,
    session: {Session: {}, SESSION_FORMAT_VERSION: 4},
  })
  assert.equal(noSession.ok, false)
  assert.deepEqual(noSession.missing, ['Session.create'])

  const noDomain = assessDshCompatibility({
    version: '0.2.2-rc.3',
    ...complete,
    storageDomain: {defineDomain() {}},
  })
  assert.equal(noDomain.ok, false)
  assert.deepEqual(noDomain.missing, ['storageDomain.domainTable'])
})

test('tested version set stays explicit', () => {
  assert.deepEqual([...testedVersions], ['0.2.2-rc.3', '0.2.2-rc.5'])
})
