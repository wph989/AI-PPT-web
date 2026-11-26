import { defineStore } from 'pinia'
import type { IndexableTypeArray } from 'dexie'
import { db, capturePptistStorage } from '@/utils/database'

import { useSlidesStore } from './slides'
import { useMainStore } from './main'

interface SnapshotState {
  snapshotCursor: number
  snapshotLength: number
}

export const useSnapshotStore = defineStore('snapshot', {
  state: (): SnapshotState => ({
    snapshotCursor: -1, // 历史快照指针
    snapshotLength: 0, // 历史快照长度
  }),

  getters: {
    canUndo(state) {
      return state.snapshotCursor > 0
    },
    canRedo(state) {
      return state.snapshotCursor < state.snapshotLength - 1
    },
  },

  actions: {
    async initSnapshotDatabase() {
      const storage = capturePptistStorage()
      const slidesStore = useSlidesStore()

      const newFirstSnapshot = {
        index: slidesStore.slideIndex,
        slides: JSON.parse(JSON.stringify(slidesStore.slides)),
      }
      await db.snapshots.add(newFirstSnapshot)
      if (!storage.isCurrent()) return
      this.snapshotCursor = 0
      this.snapshotLength = 1
    },

    async addSnapshot() {
      const storage = capturePptistStorage()
      const slidesStore = useSlidesStore()
      const snapshot = {
        index: slidesStore.slideIndex,
        slides: JSON.parse(JSON.stringify(slidesStore.slides)),
      }

      // 插入、裁剪和指针更新串行处理；并发编辑不能各自使用同一份旧键集合突破20份上限。
      await db.transaction('rw', db.snapshots, async () => {
        const allKeys = await db.snapshots.orderBy('id').keys()
        if (!storage.isCurrent()) return
        const discarded: IndexableTypeArray =
          this.snapshotCursor >= 0 ? allKeys.slice(this.snapshotCursor + 1) : []
        const retained = allKeys.slice(0, allKeys.length - discarded.length)
        while (retained.length >= 20) discarded.push(retained.shift()!)
        await db.snapshots.add(snapshot)
        if (!storage.isCurrent()) return
        // 撤销后焦点跟随当前页；使用实际保留的上一份快照，避免头部裁剪造成索引偏移。
        if (retained.length)
          await db.snapshots.update(retained.at(-1) as number, { index: snapshot.index })
        await db.snapshots.bulkDelete(discarded as number[])
        if (!storage.isCurrent()) return
        this.snapshotCursor = retained.length
        this.snapshotLength = retained.length + 1
      })
    },

    async unDo() {
      if (this.canUndo) await this.restoreSnapshot(this.snapshotCursor - 1)
    },

    async reDo() {
      if (this.canRedo) await this.restoreSnapshot(this.snapshotCursor + 1)
    },

    async restoreSnapshot(snapshotCursor: number) {
      const storage = capturePptistStorage()
      const slidesStore = useSlidesStore()
      const mainStore = useMainStore()

      // 每份快照包含整稿，只按主键顺序读取目标快照，避免撤销或重做解码整段历史。
      const snapshot = await db.snapshots.orderBy('id').offset(snapshotCursor).first()
      if (!storage.isCurrent() || !snapshot) return
      const { index, slides } = snapshot
      slidesStore.setSlides(slides)
      slidesStore.updateSlideIndex(Math.min(index, slides.length - 1))
      this.snapshotCursor = snapshotCursor
      mainStore.setActiveElementIdList([])
    },
  },
})
