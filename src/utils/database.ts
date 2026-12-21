import Dexie, { type EntityTable } from 'dexie'
import type { Slide } from '@/types/slides'

interface WritingBoardImage {
  id: string
  dataURL: string
}

interface Snapshot {
  id: number
  index: number
  slides: Slide[]
}

// 这个命名空间专供持有页面锁的临时库，旧版标签页运行时仍可使用自己的历史。
const lockedDatabasePrefix = 'PPTist_locked_'

const db = new Dexie(lockedDatabasePrefix + crypto.randomUUID()) as Dexie & {
  snapshots: EntityTable<Snapshot, 'id'>
  writingBoardImgs: EntityTable<WritingBoardImage, 'id'>
}

db.version(1).stores({
  snapshots: '++id',
  writingBoardImgs: 'id',
})

export { db }

let generation = 0
let pageClosed = false
let initialized: Promise<void> | undefined
let clearing: Promise<void> = Promise.resolve()
const lockName = (name: string) => `aippt-pptist-storage:${name}`

/** 页面锁保护其他活动标签页；崩溃或刷新遗留的临时库在下一次打开时清理。 */
function initializeTemporaryStorage(): Promise<void> {
  if (initialized) return initialized
  initialized = new Promise<void>((resolve, reject) => {
    let releasePage: () => void = () => undefined
    const closed = new Promise<void>((release) => {
      releasePage = release
    })
    const closePage = (event: PageTransitionEvent) => {
      // 进入浏览器前进/后退缓存仍属于活动页面，不能释放它的存储占用。
      if (event.persisted) return
      pageClosed = true
      generation += 1
      db.close()
      releasePage()
    }
    window.addEventListener('pagehide', closePage)
    if (typeof navigator === 'undefined' || !navigator.locks?.request) {
      resolve()
      return
    }
    void navigator.locks
      .request(lockName(db.name), async () => {
        if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
          const databases = await indexedDB.databases()
          for (const { name } of databases) {
            if (!name?.startsWith(lockedDatabasePrefix) || name === db.name) continue
            await navigator.locks.request(lockName(name), { ifAvailable: true }, async (lock) => {
              if (lock) await Dexie.delete(name)
            })
          }
        }
        resolve()
        await closed
      })
      .catch((error: unknown) => {
        window.removeEventListener('pagehide', closePage)
        initialized = undefined
        reject(error)
      })
  })
  return initialized
}

/** 快照和笔迹的异步任务冻结本次打开身份，退出后不能写入下一份文稿。 */
export function capturePptistStorage() {
  const current = generation
  return { isCurrent: () => !pageClosed && current === generation }
}

/** 进入和退出共用串行清理，下一份文稿须等待上次清理完成才初始化动作栈。 */
export function clearPptistStorage(): Promise<void> {
  generation += 1
  const cleared = clearing.then(async () => {
    await initializeTemporaryStorage()
    if (pageClosed) return
    await db.transaction('rw', db.snapshots, db.writingBoardImgs, async () => {
      await db.snapshots.clear()
      await db.writingBoardImgs.clear()
    })
  })
  // 失败仍由本次调用方接收；后续打开继续尝试，不能让一次故障永久阻断清理队列。
  clearing = cleared.catch(() => undefined)
  return cleared
}
