/** 游标分页接口的一页。 */
export interface CursorPage<T> {
  items: T[]
  nextCursor: string | null
}

/** 接在列表地址后面的游标参数；第一页不带。 */
export const cursorQuery = (cursor: string | null) =>
  cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''

/** 逐页读完一个游标列表。只用于条目有限、必须完整才能使用的目录（权限、可分配角色）。 */
export async function readAllPages<T>(read: (cursor: string | null) => Promise<CursorPage<T>>) {
  const items: T[] = []
  let cursor: string | null = null
  do {
    const page: CursorPage<T> = await read(cursor)
    items.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  return items
}

/** 把下一页接在已有条目后面。两次读取之间列表有变动时，同一条可能出现在相邻两页，按标识去重。 */
export function appendPage<T>(known: T[], next: T[], key: (item: T) => string) {
  const seen = new Set(known.map(key))
  return [...known, ...next.filter((item) => !seen.has(key(item)))]
}
