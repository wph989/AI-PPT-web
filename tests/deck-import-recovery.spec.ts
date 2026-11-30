import { expect, test } from '@playwright/test'
import { fixtureProtocolHeaders, fixtureRecoveryKey } from './protocol-fixture'

test('旧标签页只能清理原导入，另一页刷新后仍可读取新记录', async ({ page, context }) => {
  // 两页共用真实 IndexedDB；空白宿主页隔离编辑器初始化，只核对恢复记录的跨页事务。
  await context.route('**/import-recovery-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>导入恢复测试</title><script type="module" src="/@vite/env"></script>',
    })
  )
  await page.goto('/import-recovery-test')
  await page.evaluate(async (headers) => {
    const path = '/src/modules/shared/runtime-protocol.ts'
    const { clientRuntime } = await import(/* @vite-ignore */ path)
    clientRuntime.observe(new Headers(headers), true)
  }, fixtureProtocolHeaders)
  const remove = (key: string) =>
    page.evaluate(async (expectedKey) => {
      const path = '/src/modules/exports/deck-import-recovery.ts'
      const { removeDeckImport } = await import(/* @vite-ignore */ path)
      return removeDeckImport('owner', expectedKey)
    }, key)
  // 首次访问建立正式表结构；没有记录时清理可安全重试。
  expect(await remove('first')).toBe(true)
  const other = await context.newPage()
  await other.goto('/import-recovery-test')
  const database = fixtureRecoveryKey('aippt-deck-import-recovery')
  const record = { ownerId: 'owner', importKey: 'second', uploadId: 'new-upload' }
  await other.evaluate(
    async ({ database, record }) => {
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(database)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const transaction = db.transaction('imports', 'readwrite')
          transaction.objectStore('imports').put(record)
          transaction.oncomplete = () => {
            db.close()
            resolve()
          }
          transaction.onabort = () => {
            db.close()
            reject(transaction.error)
          }
        }
      })
    },
    { database, record }
  )

  expect(await remove('first')).toBe(false)
  await other.reload()
  const saved = () =>
    other.evaluate(async (database) => {
      return new Promise((resolve, reject) => {
        const open = indexedDB.open(database)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const read = db.transaction('imports').objectStore('imports').get('owner')
          read.onsuccess = () => {
            db.close()
            resolve(read.result ?? null)
          }
          read.onerror = () => {
            db.close()
            reject(read.error)
          }
        }
      })
    }, database)
  expect(await saved()).toEqual(record)
  expect(await remove('second')).toBe(true)
  expect(await saved()).toBeNull()
})
