import { expect, test, type Page } from '@playwright/test'
import type { SourceUpload } from '../src/modules/knowledge/source-upload'

type UploadWindow = Window & { upload: SourceUpload }
const ownerId = '70000000-0000-4000-8000-000000000001'
const knowledgeId = '70000000-0000-4000-8000-000000000002'
const assetId = '70000000-0000-4000-8000-000000000003'

async function prepare(page: Page, title: string) {
  // 两个页面共享真实IndexedDB，但使用独立内存快照，复现标签页之间的竞争。
  await page.route('**/upload-recovery-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>上传恢复测试</title>' })
  )
  await page.goto('/upload-recovery-test')
  await page.evaluate(
    async ({ ownerId, knowledgeId, title }) => {
      const { sourceDigest } = await import('/src/modules/knowledge/source-upload.ts')
      const blob = new Blob([title], { type: 'text/plain' })
      ;(window as UploadWindow).upload = {
        ownerId,
        knowledgeId,
        workspaceId: null,
        blob,
        title,
        replacing: null,
        input: {
          purpose: 'source',
          filename: `${title}.txt`,
          mimeType: 'text/plain',
          sizeBytes: blob.size,
          sha256: await sourceDigest(blob),
          visibility: 'private',
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
        sourceKey: crypto.randomUUID(),
      }
    },
    { ownerId, knowledgeId, title }
  )
}

async function write(page: Page, operation: 'save' | 'remove' = 'save') {
  return page.evaluate(async (operation) => {
    const recovery = await import('/src/modules/knowledge/source-upload-recovery.ts')
    const state = (window as UploadWindow).upload
    try {
      if (operation === 'save') await recovery.saveSourceUpload(state, () => true)
      else await recovery.removeSourceUpload(state, () => true)
      return null
    } catch (failure) {
      return (failure as Error).name
    }
  }, operation)
}

async function read(page: Page, restore = false) {
  return page.evaluate(
    async ({ ownerId, knowledgeId, restore }) => {
      const recovery = await import('/src/modules/knowledge/source-upload-recovery.ts')
      const state = await recovery.readSourceUpload(ownerId, knowledgeId, null)
      if (restore && state) (window as UploadWindow).upload = state
      return state ? { ...state, blob: await state.blob.text() } : null
    },
    { ownerId, knowledgeId, restore }
  )
}

test('双标签同时保存只接受一个上传，另一标签不能覆盖或删除原件', async ({ page, context }) => {
  const other = await context.newPage()
  await Promise.all([prepare(page, '原件甲'), prepare(other, '原件乙')])
  const results = await Promise.all([write(page), write(other)])
  expect(results.filter((result) => result === null)).toHaveLength(1)
  expect(results.filter((result) => result === 'SourceUploadConflictError')).toHaveLength(1)
  const winner = results[0] === null ? page : other
  const loser = results[0] === null ? other : page
  const original = await read(winner)
  expect(original?.blob).toBe(original?.title)
  expect(await write(loser, 'remove')).toBe('SourceUploadConflictError')
  expect(await read(loser)).toEqual(original)
})

test('同一上传的旧快照不能回退进度、误删未知请求或恢复已结束记录', async ({ page, context }) => {
  const other = await context.newPage()
  await Promise.all([prepare(page, '原件甲'), prepare(other, '原件乙')])
  expect(await write(page)).toBeNull()
  await read(other, true)
  await page.evaluate((assetId) => {
    const state = (window as UploadWindow).upload
    state.source = { assetId, title: state.title }
    state.sourceAttempted = true
  }, assetId)
  expect(await write(page)).toBeNull()
  expect(await write(other)).toBe('SourceUploadConflictError')
  expect(await write(other, 'remove')).toBe('SourceUploadConflictError')
  expect((await read(other))?.sourceAttempted).toBe(true)
  await page.evaluate((assetId) => {
    ;(window as UploadWindow).upload.accepted = {
      requestId: assetId,
      resourceId: assetId,
      taskId: assetId,
      statusUrl: `/api/v1/tasks/${assetId}`,
      resourceUrl: `/api/v1/source-documents/${assetId}`,
    }
  }, assetId)
  expect(await write(page)).toBeNull()
  expect(await write(page, 'remove')).toBeNull()
  expect(await write(other)).toBe('SourceUploadConflictError')
  expect(await read(other)).toBeNull()
  // 新上传占位后，旧上传的迟到清理仍不能删除它。
  await prepare(other, '新原件')
  expect(await write(other)).toBeNull()
  expect(await write(page, 'remove')).toBe('SourceUploadConflictError')
  expect((await read(other))?.blob).toBe('新原件')
})

test('旧版IndexedDB记录升级后保留原件与请求身份，清理后拒绝迟到写回', async ({ page }) => {
  await prepare(page, '旧原件')
  const originalKey = await page.evaluate(async () => {
    const state = (window as UploadWindow).upload
    // Dexie的版本1对应原生IndexedDB版本10，构造升级前真实记录。
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('aippt-source-upload', 10)
      request.onupgradeneeded = () => {
        const table = request.result.createObjectStore('uploads', {
          keyPath: ['ownerId', 'knowledgeId'],
        })
        table.createIndex('ownerId', 'ownerId')
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const transaction = request.result.transaction('uploads', 'readwrite')
        transaction.objectStore('uploads').put(state)
        transaction.oncomplete = () => {
          request.result.close()
          resolve()
        }
        transaction.onabort = () => reject(transaction.error)
      }
    })
    return state.sourceKey
  })
  expect(await read(page, true)).toMatchObject({
    sourceKey: originalKey,
    blob: '旧原件',
    recoveryRevision: 1,
  })
  expect(await write(page)).toBeNull()
  await page.evaluate(async (ownerId) => {
    const recovery = await import('/src/modules/knowledge/source-upload-recovery.ts')
    await recovery.clearSourceUploads(ownerId)
  }, ownerId)
  expect(await write(page)).toBe('SourceUploadConflictError')
  expect(await read(page)).toBeNull()
})
