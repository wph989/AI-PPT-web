import { expect, test, type Page } from '@playwright/test'

const storageModule = '/src/utils/database.ts'

async function openStoragePage(page: Page) {
  await page.route('**/storage-check', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body></body></html>',
    })
  )
  await page.goto('/storage-check')
}

async function initializeStorage(page: Page) {
  return page.evaluate(async (source) => {
    const storage = await import(source)
    await storage.clearPptistStorage()
    return storage.db.name as string
  }, storageModule)
}

async function createDatabase(page: Page, name: string) {
  await page.evaluate(
    (databaseName) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(databaseName, 1)
        request.onupgradeneeded = () =>
          request.result.createObjectStore('records', { keyPath: 'id' })
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const database = request.result
          const transaction = database.transaction('records', 'readwrite')
          transaction.objectStore('records').put({ id: 'kept', value: '应保留的恢复记录' })
          transaction.onerror = () => reject(transaction.error)
          transaction.oncomplete = () => {
            database.close()
            resolve()
          }
        }
      }),
    name
  )
}

test('临时库回收保留其他活动标签页及正式恢复记录，关闭标签页后才回收原库', async ({
  page,
  context,
}) => {
  await openStoragePage(page)
  const activeName = await initializeStorage(page)
  await page.evaluate(async (source) => {
    const { db } = await import(source)
    await db.snapshots.add({ index: 0, slides: [] })
  }, storageModule)
  const orphanName = 'PPTist_locked_00000000-0000-4000-8000-000000000001'
  const recoveryName = 'aippt:test:editor-recovery'
  await createDatabase(page, orphanName)
  await createDatabase(page, recoveryName)
  const other = await context.newPage()
  await openStoragePage(other)
  const otherName = await initializeStorage(other)
  const names = await other.evaluate(async () =>
    (await indexedDB.databases()).map(({ name }) => name)
  )
  expect(names).toContain(activeName)
  expect(names).toContain(recoveryName)
  expect(names).not.toContain(orphanName)
  expect(
    await page.evaluate(
      async (source) => (await import(source)).db.snapshots.count(),
      storageModule
    )
  ).toBe(1)
  await page.close()
  const next = await context.newPage()
  await openStoragePage(next)
  await initializeStorage(next)
  const afterClose = await next.evaluate(async () =>
    (await indexedDB.databases()).map(({ name }) => name)
  )
  expect(afterClose).not.toContain(activeName)
  expect(afterClose).toContain(otherName)
  expect(afterClose).toContain(recoveryName)
})

test('新版回收临时库时保留仍打开的旧版标签页历史和笔迹', async ({ page, context }) => {
  await openStoragePage(page)
  await page.evaluate(async (source) => {
    await import(source)
    const dexieSource = '/node_modules/.vite/deps/dexie.js'
    const { default: Dexie } = await import(dexieSource)
    // 模拟部署切换前已打开的编辑器：旧库沿用原命名和 Dexie 连接，没有页面锁。
    const name = 'PPTist_legacy1234_' + Date.now()
    const legacy = new Dexie(name)
    legacy.version(1).stores({ snapshots: '++id', writingBoardImgs: 'id' })
    await legacy.snapshots.add({ index: 0, slides: [{ id: 'legacy-page', elements: [] }] })
    await legacy.writingBoardImgs.put({ id: 'legacy-page', dataURL: 'data:image/png;base64,old' })
    Object.assign(window, {
      readLegacyPptistStorage: async () => ({
        opened: legacy.isOpen(),
        snapshots: await legacy.snapshots.count(),
        ink: (await legacy.writingBoardImgs.get('legacy-page'))?.dataURL,
      }),
    })
  }, storageModule)
  const other = await context.newPage()
  await openStoragePage(other)
  await initializeStorage(other)
  const oldState = await page.evaluate(() =>
    (
      window as unknown as { readLegacyPptistStorage: () => Promise<unknown> }
    ).readLegacyPptistStorage()
  )
  expect(oldState).toEqual({ opened: true, snapshots: 1, ink: 'data:image/png;base64,old' })
})

test('关闭工作台清除快照及笔迹，失效的异步任务不能继续使用原打开身份', async ({ page }) => {
  await openStoragePage(page)
  await initializeStorage(page)
  const result = await page.evaluate(async (source) => {
    const storage = await import(source)
    await storage.db.snapshots.add({ index: 0, slides: [] })
    await storage.db.writingBoardImgs.put({ id: 'page-a', dataURL: 'data:image/png;base64,old' })
    const previous = storage.capturePptistStorage()
    await Promise.all([storage.clearPptistStorage(), storage.clearPptistStorage()])
    return {
      oldIdentity: previous.isCurrent(),
      snapshots: await storage.db.snapshots.count(),
      ink: await storage.db.writingBoardImgs.count(),
      newIdentity: storage.capturePptistStorage().isCurrent(),
    }
  }, storageModule)
  expect(result).toEqual({ oldIdentity: false, snapshots: 0, ink: 0, newIdentity: true })
})

test('刷新后清理原页面临时库，保留正式恢复库', async ({ page }) => {
  await openStoragePage(page)
  const previous = await initializeStorage(page)
  const recoveryName = 'aippt:test:export-recovery'
  await createDatabase(page, recoveryName)
  await page.reload()
  const current = await initializeStorage(page)
  expect(current).not.toBe(previous)
  const names = await page.evaluate(async () =>
    (await indexedDB.databases()).map(({ name }) => name)
  )
  expect(names).not.toContain(previous)
  expect(names).toContain(current)
  expect(names).toContain(recoveryName)
})

test('原生快照并发写入保持20份上限，退出后的迟到撤销不能覆盖新文稿', async ({ page }) => {
  await openStoragePage(page)
  await initializeStorage(page)
  const result = await page.evaluate(async (source) => {
    const storage = await import(source)
    const piniaSource = '/node_modules/.vite/deps/pinia.js'
    const snapshotSource = '/src/store/snapshot.ts'
    const slidesSource = '/src/store/slides.ts'
    const { createPinia } = await import(piniaSource)
    const { useSnapshotStore } = await import(snapshotSource)
    const { useSlidesStore } = await import(slidesSource)
    const pinia = createPinia()
    const snapshots = useSnapshotStore(pinia)
    const slides = useSlidesStore(pinia)
    slides.setSlides([{ id: 'old-page', elements: [] }])
    slides.updateSlideIndex(0)
    await snapshots.initSnapshotDatabase()
    await Promise.all(Array.from({ length: 30 }, () => snapshots.addSnapshot()))
    slides.setSlides([{ id: 'latest-page', elements: [] }])
    await snapshots.addSnapshot()
    const count = await storage.db.snapshots.count()
    await snapshots.unDo()
    const undone = slides.slides[0].id
    await snapshots.reDo()
    const redone = slides.slides[0].id
    const saved = await storage.db.snapshots.orderBy('id').offset(18).first()
    const originalOrder = storage.db.snapshots.orderBy
    let release: (value: unknown) => void = () => undefined
    const delayed = new Promise((resolve) => {
      release = resolve
    })
    storage.db.snapshots.orderBy = () => ({ offset: () => ({ first: () => delayed }) })
    const undo = snapshots.unDo()
    await storage.clearPptistStorage()
    slides.setSlides([{ id: 'new-page', elements: [] }])
    await snapshots.initSnapshotDatabase()
    release(saved)
    await undo
    storage.db.snapshots.orderBy = originalOrder
    return {
      count,
      undone,
      redone,
      current: slides.slides[0].id,
      cursor: snapshots.snapshotCursor,
      length: snapshots.snapshotLength,
    }
  }, storageModule)
  expect(result).toEqual({
    count: 20,
    undone: 'old-page',
    redone: 'latest-page',
    current: 'new-page',
    cursor: 0,
    length: 1,
  })
})
