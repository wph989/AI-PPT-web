<template>
  <div class="source-document-list">
    <p v-if="list.error || error" class="error" role="alert">{{ list.error || error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <form class="resource-toolbar" @submit.prevent="search">
      <label
        >搜索资料<input
          v-model="draft.query"
          :disabled="!!writeLock"
          maxlength="200"
          placeholder="按资料名称搜索"
      /></label>
      <label
        >资料状态<select v-model="draft.state" aria-label="资料状态" :disabled="!!writeLock">
          <option value="">全部状态</option>
          <option v-for="(name, value) in filterStateNames" :key="value" :value="value">
            {{ name }}
          </option>
        </select></label
      >
      <label
        >文件类型<select v-model="draft.fileType" aria-label="文件类型" :disabled="!!writeLock">
          <option value="">全部类型</option>
          <option v-for="type in ['pdf', 'docx', 'pptx', 'txt', 'md']" :key="type" :value="type">
            {{ type.toUpperCase() }}
          </option>
        </select></label
      >
      <ElButton
        :disabled="!!writeLock || !canRead"
        :title="canRead ? lockedTitle('查询资料') : '需要资料读取权限才能查询资料'"
        native-type="submit"
      >
        查询资料</ElButton
      ><ElButton
        native-type="button"
        :disabled="!!writeLock || !canRead"
        :title="canRead ? lockedTitle('刷新资料') : '需要资料读取权限才能刷新资料'"
        @click="refresh"
      >
        刷新资料</ElButton
      ><ElButton
        v-if="Object.values(draft).some(Boolean) || Object.values(list.filters).some(Boolean)"
        native-type="button"
        :disabled="!!writeLock"
        @click="clearFilters"
      >
        清除筛选</ElButton
      ><span class="muted">{{ list.items.length }} 份已加载资料</span>
    </form>
    <ResourceTable class="design-table source-document-table" :data="list.items" hide-empty
      ><SourceColumn width="52" v-if="canManageSources"
        ><template #header>
          <input
            type="checkbox"
            aria-label="选择本页全部资料"
            :checked="allSelected"
            :indeterminate="list.selectedIds.length > 0 && !allSelected"
            :disabled="locked || !selectable.length"
            @change="selectPage"
          /> </template
        ><template #default="{ row: item }">
          <input
            v-model="list.selectedIds"
            type="checkbox"
            :value="item.id"
            :aria-label="`选择资料：${item.title}`"
            :disabled="locked || item.status === 'deleting'"
          /> </template></SourceColumn
      ><SourceColumn min-width="240"
        ><template #header>资料</template
        ><template #default="{ row: item }">
          <span class="source-file-type">{{ item.fileType?.toUpperCase() ?? '文件' }}</span>
          <strong>{{ item.title }}</strong><small>{{ item.assetName }}</small
          ><small v-if="item.failureCode" class="error"
            >{{ item.failureCode }} ·
            {{ item.currentVersionId ? '旧有效版保留' : '未生成有效版' }}</small
          >
        </template></SourceColumn
      ><SourceColumn min-width="160"
        ><template #header>状态</template
        ><template #default="{ row: item }">
          <span class="design-pill" :class="{ failed: item.status === 'failed' }">{{
            stateNames[item.status]
          }}</span>
          <small v-if="item.pendingVersionId"
            >新版{{ item.activeTaskId ? '正在处理' : '处理失败' }}</small
          >
        </template></SourceColumn
      ><SourceColumn min-width="160"
        ><template #header>版本</template
        ><template #default="{ row: item }">
          <span>{{ item.currentVersionId ? '有有效版本' : '尚无有效版本' }}</span>
        </template></SourceColumn
      ><SourceColumn min-width="240"
        ><template #header>操作</template
        ><template #default="{ row: item }">
          <div class="source-actions">
            <TaskLink
              v-if="item.activeTaskId"
              :task-id="item.activeTaskId"
              :can-read="actions.includes('task.read')"
            />
            <ElButton
              :disabled="locked"
              :title="lockedTitle('查看版本')"
              @click="emit('versions', item, $event.currentTarget as HTMLElement)"
              native-type="button"
            >
              查看版本
            </ElButton>
            <ElButton
              :disabled="locked || !canManageSources || item.status === 'deleting'"
              :title="
                !canManageSources
                  ? '需要资料管理权限'
                  : item.status === 'deleting'
                    ? '资料删除处理中'
                    : lockedTitle('重命名')
              "
              @click="rename(item, $event)"
              native-type="button"
            >
              重命名</ElButton
            ><ElButton
              :disabled="
                locked || !!replaceBlock || !!item.activeTaskId || item.status === 'deleting'
              "
              :title="
                replaceBlock ||
                (item.activeTaskId
                  ? '当前资料仍有处理任务，完成后才能替换原件'
                  : item.status === 'deleting'
                    ? '资料删除处理中'
                    : lockedTitle('替换原件'))
              "
              @click="emit('replace', item, $event.currentTarget as HTMLElement)"
              native-type="button"
            >
              替换原件</ElButton
            ><ElButton
              :disabled="locked || !canManageSources || item.status === 'deleting'"
              :title="
                !canManageSources
                  ? '需要资料管理权限才能切换状态'
                  : item.status === 'deleting'
                    ? '资料删除处理中'
                    : lockedTitle('启用或停用资料')
              "
              @click="toggle(item)"
              native-type="button"
            >
              {{ item.enabled === false ? '启用' : '停用' }}
            </ElButton>
            <ElButton
              v-if="item.failureCode || item.status === 'failed'"
              :disabled="locked || !canManageSources || !canRetry"
              :title="
                !canManageSources
                  ? '需要资料管理权限才能重试解析'
                  : !canRetry
                    ? '需要任务控制权限才能重试解析'
                    : lockedTitle('重试解析')
              "
              @click="rowAction(item, 'retry_failed')"
              native-type="button"
            >
              重试解析
            </ElButton>
            <ElButton
              :disabled="locked || !canManageSources || item.status === 'deleting'"
              :title="
                !canManageSources
                  ? '需要资料管理权限'
                  : item.status === 'deleting'
                    ? '资料删除处理中'
                    : lockedTitle('删除') || '先确认资料与引用影响，再受理删除'
              "
              @click="rowAction(item, 'delete')"
              native-type="button"
            >
              删除
            </ElButton>
          </div>
        </template></SourceColumn
      ></ResourceTable
    >
    <SourceRenamePanel
      v-if="renaming"
      :key="renaming.id"
      :source="renaming"
      :workspace-id="knowledge.workspaceId"
      @close="closeRename"
      @changed="renamed"
      @denied="renameDenied"
    />
    <SourceBatchPanel
      ref="batchPanel"
      v-if="canManageSources"
      :knowledge="knowledge"
      :selected="list.selected"
      :can-manage="canManageSources"
      :can-retry="canRetry"
      :can-read-task="actions.includes('task.read')"
      :disabled="!!lockReason || toggling || list.busy || !!renaming"
      @locked="batchLocked = $event"
      @completed="batchCompleted"
    />
    <p v-if="!list.items.length" class="design-empty" role="status">
      {{
        !canRead || readDenied
          ? '当前无法访问资料列表。'
          : list.busy
            ? '正在读取资料…'
            : list.error
              ? '资料读取失败。'
              : Object.values(list.filters).some(Boolean)
                ? '没有匹配的资料，请调整查询。'
                : canUpload
                  ? '暂无资料，上传原件后开始整理。'
                  : '当前知识库暂无资料。'
      }}
    </p>
    <CursorPager
      id="sourcedocuments-page-size"
      :page="list.pageIndex + 1"
      :count="list.items.length"
      :total="list.total"
      v-model:size="list.limit"
      :has-next="!!list.nextCursor"
      :disabled="locked"
      @size="list.resetPage()"
      @previous="list.previous()"
      @next="list.next()"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import { ApiError } from '../shared/api'
import CursorPager from '../ui/CursorPager.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import TaskLink from '../tasks/TaskLink.vue'
import SourceBatchPanel from './SourceBatchPanel.vue'
import SourceRenamePanel from './SourceRenamePanel.vue'
import { patchSource, readSource } from './source-requests'
import { useSourceList } from './use-source-list'

// 知识库的文档列表：筛选、分页、勾选，以及逐份的重命名、启停和批量操作。
const props = defineProps<{
  knowledge: KnowledgeBase
  actions: string[]
  canRead: boolean
  readDenied: boolean
  /** 可以重命名、启停和删除资料。 */
  canManageSources: boolean
  /** 可以添加原件；只影响空列表时的引导文字。 */
  canUpload: boolean
  /** 不能替换原件的原因（权限或上传状态）；空串表示可以。 */
  replaceBlock: string
  /** 工作区里别处有写入在进行或等待核对时的原因；空串表示没有。 */
  lockReason: string
}>()
const emit = defineEmits<{
  /** 本列表自己的写入或待核对（启停、批量、重命名）；空串表示没有。 */
  locked: [reason: string]
  changed: []
  /** 列表读取成功。 */
  loaded: []
  /** 读取或写入失败；是否属于撤权由工作区判断。 */
  failed: [failure: unknown]
  replace: [item: SourceDocument, trigger: HTMLElement]
  versions: [item: SourceDocument, trigger: HTMLElement]
  renamed: [item: SourceDocument]
}>()
const stateNames = {
  processing: '处理中',
  available: '可用',
  failed: '失败',
  disabled: '已停用',
  deleting: '删除中',
}
// 筛选状态来自公开契约；新版失败与旧有效版可用可以同时成立。
const filterStateNames = {
  ready: '可检索',
  processing: '处理中',
  failed: '解析失败',
  disabled: '已停用',
}
const list = reactive(
  useSourceList({
    knowledge: () => props.knowledge,
    canRead: () => props.canRead,
    loaded: () => emit('loaded'),
    failed: (failure) => emit('failed', failure),
  })
)
const draft = reactive({ query: '', state: '', fileType: '' })
const error = ref(''),
  notice = ref(''),
  toggling = ref(false),
  batchLocked = ref(false),
  renaming = ref<SourceDocument | null>(null),
  batchPanel = ref<InstanceType<typeof SourceBatchPanel>>()
let active = true,
  renameTrigger: HTMLElement | null = null
const canRetry = computed(() => props.actions.includes('task.control'))
const ownLock = computed(() => {
  if (toggling.value) return '正在启用或停用资料'
  if (batchLocked.value) return '批量操作还没有结束或等待核对'
  return renaming.value ? '资料重命名还没有保存或取消' : ''
})
// 有写入在进行或等待核对：筛选和逐行操作都先停下，避免在途请求对应的资料被换掉。
const writeLock = computed(() => props.lockReason || ownLock.value)
// 逐行操作和翻页在重读期间也先停下，读到新内容再继续。
const locked = computed(() => !!writeLock.value || list.busy)
const lockedTitle = (action: string) =>
  writeLock.value ? `暂时不能${action}：${writeLock.value}。` : undefined
// 分区切换不卸载批量和重命名面板；切库则须等待原操作完成，避免丢失未确认请求。
watch(ownLock, (reason) => emit('locked', reason), { immediate: true, flush: 'sync' })
// 失去资料管理资格时销毁管理面板，使其在途响应失效，并解除它留下的锁。
watch(
  () => props.canManageSources,
  (allowed) => {
    if (allowed) return
    renaming.value = null
    list.selectedIds = []
    batchLocked.value = false
  },
  { flush: 'sync' }
)
const selectable = computed(() => list.items.filter((item) => item.status !== 'deleting'))
const allSelected = computed(
  () =>
    !!selectable.value.length &&
    selectable.value.every((item) => list.selectedIds.includes(item.id))
)
function selectPage(event: Event) {
  list.selectedIds = (event.target as HTMLInputElement).checked
    ? selectable.value.map((item) => item.id)
    : []
}
function search() {
  if (writeLock.value || !props.canRead) return
  error.value = ''
  list.apply({ ...draft, query: draft.query.trim() })
}
function refresh() {
  if (writeLock.value || !props.canRead) return
  error.value = ''
  void list.load()
}
function clearFilters() {
  Object.assign(draft, { query: '', state: '', fileType: '' })
  search()
}
function fail(failure: unknown) {
  error.value = failure instanceof Error ? failure.message : '资料操作失败'
  emit('failed', failure)
}
function rename(item: SourceDocument, event: Event) {
  if (locked.value || !props.canManageSources) return
  renameTrigger = event.currentTarget as HTMLElement
  renaming.value = item
}
async function closeRename() {
  renaming.value = null
  await nextTick()
  renameTrigger?.focus()
}
async function renamed(item: SourceDocument) {
  list.replace(item)
  notice.value = '资料名称已保存。'
  await closeRename()
  emit('renamed', item)
  emit('changed')
}
async function renameDenied() {
  await closeRename()
  await list.load()
}
// 行内删除和重试复用批量面板的确认与持久回执流程。
async function rowAction(item: SourceDocument, action: 'delete' | 'retry_failed') {
  if (locked.value || !props.canManageSources) return
  list.selectedIds = [item.id]
  await nextTick()
  await batchPanel.value?.choose(action)
}
async function batchCompleted(failedIds: string[]) {
  list.selectedIds = failedIds
  await list.load()
  emit('changed')
}
async function toggle(item: SourceDocument) {
  if (locked.value || !props.canManageSources) return
  toggling.value = true
  error.value = ''
  try {
    const current = await readSource(item.id, props.knowledge.workspaceId)
    if (!active || !props.canManageSources) return
    if (
      current.data.id !== item.id ||
      current.data.knowledgeBaseId !== props.knowledge.id ||
      !current.etag
    )
      throw new Error('资料身份或修订信息不完整，请重新读取。')
    if (current.data.revision !== item.revision) throw new Error('资料已经更新，请刷新后核对。')
    try {
      await patchSource(item.id, props.knowledge.workspaceId, current.etag, {
        enabled: item.enabled === false,
      })
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
      // 没有收到回执时读回当前状态：已经是目标状态就算成功，否则提示核对。
      const actual = (await readSource(item.id, props.knowledge.workspaceId)).data
      if (actual.enabled !== (item.enabled === false))
        throw new Error('启停请求结果尚未确认，请刷新资料核对状态。', { cause: failure })
    }
    if (!active || !props.canManageSources) return
    notice.value = item.enabled === false ? '资料已启用。' : '资料已停用，新检索不会选择该资料。'
    emit('changed')
    await list.load()
  } catch (failure) {
    if (active) fail(failure)
  } finally {
    toggling.value = false
  }
}
onMounted(() => void list.load())
onBeforeUnmount(() => {
  active = false
  emit('locked', '')
})
defineExpose({
  /** 重读当前页。 */
  reload: () => list.load(),
  /** 读取被拒后立即清空已读内容。 */
  clear: () => list.clear(),
})
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const SourceColumn = ElTableColumn<SourceDocument>
</script>
<style scoped>
.source-document-list {
  min-width: 0;
}
.resource-toolbar {
  flex-wrap: wrap;
}
.resource-toolbar label {
  width: 180px;
  flex: 0 1 180px;
}
.source-file-type {
  display: inline-block;
  padding: 2px 7px;
  margin-bottom: 8px;
  color: var(--ui-brand);
  background: #eef3ff;
  border-radius: 4px;
  font-size: 13px;
}
input[type='checkbox'] {
  width: auto;
}
</style>
