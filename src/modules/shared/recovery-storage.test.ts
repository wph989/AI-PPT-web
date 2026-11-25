import { afterEach, expect, test, vi } from 'vitest'
const runtime = vi.hoisted(() => ({ scope: 'aippt:environment-a:' }))
vi.mock('./runtime-protocol', () => ({ recoveryScope: () => runtime.scope }))
import { recoverySession } from './recovery-storage'
import { clearAuthoringRecovery } from '../authoring/authoring-recovery'

afterEach(() => vi.unstubAllGlobals())

test('一次键快照清理指定账号，保留其他账号和环境的恢复记录', () => {
  const values = new Map([
    [`${runtime.scope}aippt:authoring-revision:owner-a:deck-a`, 'a'],
    [`${runtime.scope}aippt:authoring-revision:owner-b:deck-b`, 'b'],
    ['aippt:environment-b:aippt:authoring-revision:owner-a:deck-a', 'c'],
  ])
  const key = vi.fn((index: number) => [...values.keys()][index] ?? null)
  vi.stubGlobal('sessionStorage', {
    get length() {
      return values.size
    },
    key,
    getItem: (name: string) => values.get(name) ?? null,
    removeItem: (name: string) => values.delete(name),
  })
  clearAuthoringRecovery('owner-a')
  expect(key).toHaveBeenCalledTimes(3)
  expect([...values.values()]).toEqual(['b', 'c'])
  expect(recoverySession.keys()).toEqual(['aippt:authoring-revision:owner-b:deck-b'])
})
