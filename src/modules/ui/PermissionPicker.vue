<template>
  <section class="permission-picker" aria-label="角色权限选择">
    <label :for="id">{{ searchLabel }}</label>
    <ElInput
      :id="id"
      v-model="query"
      :disabled="disabled"
      clearable
      placeholder="按权限名称或代码查找"
    />
    <p class="permission-count">已选择 {{ modelValue.length }} 项权限</p>
    <ElTree
      ref="tree"
      :data="nodes"
      node-key="id"
      show-checkbox
      default-expand-all
      :expand-on-click-node="false"
      :default-checked-keys="modelValue"
      :filter-node-method="filterNode"
      @check="checked"
    >
      <template #default="{ data }"
        ><span class="permission-node"
          ><span>{{ data.label }}</span
          ><code v-if="data.code">{{ data.code }}</code></span
        ></template
      >
    </ElTree>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElInput, ElTree, type TreeInstance, type FilterNodeMethodFunction } from 'element-plus'
import type { Permission } from '@aippt/protocol/types'
const props = withDefaults(
  defineProps<{
    id: string
    permissions: Permission[]
    modelValue: string[]
    disabled?: boolean
    searchLabel?: string
  }>(),
  { searchLabel: '筛选角色权限' }
)
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()
const tree = ref<TreeInstance>()
const query = ref('')
const groupNames: Record<string, string> = {
  deck: '演示文稿',
  authoring: 'AI 创作',
  knowledge: '知识库',
  source: '资料',
  template: '模板',
  asset: '文件与素材',
  ai: '模型与连接',
  workspace: '团队与成员',
  task: '任务',
  schedule: '定时任务',
  platform: '平台管理',
  export: '保存与导出',
}
type PermissionNode = {
  id: string
  label: string
  code?: string
  disabled: boolean
  children?: PermissionNode[]
}
const nodes = computed(() => {
  const groups = new Map<string, PermissionNode>()
  for (const permission of props.permissions) {
    const prefix = permission.code.split('.')[0]!
    let group = groups.get(prefix)
    if (!group) {
      group = {
        id: `group:${prefix}`,
        label: groupNames[prefix] ?? prefix,
        disabled: !!props.disabled,
        children: [],
      }
      groups.set(prefix, group)
    }
    group.children!.push({
      id: permission.id,
      label: permission.name,
      code: permission.code,
      disabled: !!props.disabled,
    })
  }
  return [...groups.values()]
})
const filterNode: FilterNodeMethodFunction = (value, data) =>
  !value ||
  `${data.label} ${data.code ?? ''}`
    .toLocaleLowerCase()
    .includes(String(value).trim().toLocaleLowerCase())
function checked(_node: PermissionNode, state: { checkedKeys: (string | number)[] }) {
  if (props.disabled) return
  const allowed = new Set(props.permissions.map((permission) => permission.id))
  // 目录分组只参与勾选交互；提交仍使用服务端注册的权限身份。
  emit(
    'update:modelValue',
    state.checkedKeys.map(String).filter((id) => allowed.has(id))
  )
}
watch(query, (value) => tree.value?.filter(value))
watch(
  () => [props.modelValue, nodes.value] as const,
  async () => {
    await nextTick()
    tree.value?.setCheckedKeys(props.modelValue)
    tree.value?.filter(query.value)
  },
  { deep: true }
)
</script>
<style scoped>
.permission-picker {
  display: grid;
  gap: 10px;
}
.permission-count {
  margin: 0;
  color: var(--ui-muted);
  font-size: 13px;
}
.permission-picker :deep(.el-tree) {
  max-height: 420px;
  padding: 8px;
  overflow: auto;
  border: 1px solid var(--ui-border);
  border-radius: 6px;
}
.permission-picker :deep(.el-tree-node__content) {
  min-height: 38px;
  height: auto;
}
.permission-node {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  padding: 5px 0;
  font-size: 15px;
}
.permission-node code {
  color: var(--ui-muted);
  font:
    12px/1.6 Consolas,
    monospace;
}
</style>
