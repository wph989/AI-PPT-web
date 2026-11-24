import Dexie from 'dexie'
import { recoveryScope } from './runtime-protocol'

// 身份属于存储命名空间；原环境数据完整保留，当前环境的退出清理不能删除它。
export function recoveryDatabase<T extends Dexie>(
  name: string,
  configure: (db: T) => void
): () => T {
  let database: T | undefined
  return () => {
    if (!database) {
      database = new Dexie(`${recoveryScope()}${name}`) as T
      configure(database)
    }
    return database
  }
}

export const recoverySession = {
  getItem(key: string): string | null {
    return sessionStorage.getItem(`${recoveryScope()}${key}`)
  },
  setItem(key: string, value: string): void {
    sessionStorage.setItem(`${recoveryScope()}${key}`, value)
  },
  removeItem(key: string): void {
    sessionStorage.removeItem(`${recoveryScope()}${key}`)
  },
  keys(): string[] {
    const scope = recoveryScope()
    const keys: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(scope)) keys.push(key.slice(scope.length))
    }
    return keys
  },
  get length(): number {
    return this.keys().length
  },
  key(index: number): string | null {
    return this.keys()[index] ?? null
  },
}

export async function hasOtherRecovery(): Promise<boolean> {
  const scope = recoveryScope()
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i)
    if (key?.startsWith('aippt:') && !key.startsWith(scope)) return true
  }
  // 只检查库是否有记录，不读取或迁移其他环境的私有正文。
  const databases = await indexedDB.databases()
  for (const { name } of databases) {
    if (!name || !name.startsWith('aippt') || name.startsWith(scope)) continue
    const database = new Dexie(name)
    try {
      await database.open()
      if ((await Promise.all(database.tables.map((table) => table.count()))).some(Boolean))
        return true
    } finally {
      database.close()
    }
  }
  return false
}
