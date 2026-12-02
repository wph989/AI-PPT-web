<template>
  <section class="grid gap-2.5" aria-label="角色权限选择">
    <label :for="id" class="text-sm font-medium text-foreground">{{ searchLabel }}</label>
    <Input
      :id="id"
      v-model="query"
      :disabled="disabled"
      clearable
      placeholder="按权限名称或代码查找"
    />
    <p class="text-xs text-muted-foreground tabular-nums">已选择 {{ modelValue.length }} 项权限</p>
    <TreeRoot
      v-slot="{ flattenItems }"
      v-model:expanded="expandedKeys"
      :items="filteredNodes"
      :get-key="(item) => item.id"
      :get-children="(item) => item.children"
      :disabled="disabled"
      class="max-h-[380px] overflow-y-auto rounded-xl border border-border bg-card p-2 space-y-0.5 select-none"
    >
      <TreeItem
        v-for="item in flattenItems"
        :key="item._id"
        v-slot="{ isExpanded, handleToggle }"
        :value="item.value"
        :level="item.level"
        class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring"
        :style="{ paddingLeft: `${(item.level - 1) * 18 + 8}px` }"
        @select.prevent
      >
        <button
          v-if="item.hasChildren"
          type="button"
          class="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground cursor-pointer"
          :aria-label="isExpanded ? `收起${item.value.label}` : `展开${item.value.label}`"
          @click.stop="handleToggle()"
        >
          <ChevronRight
            class="size-3.5 transition-transform"
            :class="isExpanded && 'rotate-90'"
            aria-hidden="true"
          />
        </button>
        <span v-else class="w-5 shrink-0" />

        <Checkbox
          :model-value="isNodeChecked(item.value)"
          :disabled="disabled"
          class="flex-1 min-w-0"
          @update:model-value="toggleNode(item.value, $event)"
        >
          <span class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span class="text-foreground">{{ item.value.label }}</span>
            <code
              v-if="item.value.code"
              class="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
            >
              {{ item.value.code }}
            </code>
          </span>
        </Checkbox>
      </TreeItem>
    </TreeRoot>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { TreeItem, TreeRoot } from 'reka-ui'
import { ChevronRight } from '@lucide/vue'
import type { Permission } from '@aippt/protocol/types'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'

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
  children?: PermissionNode[]
}

const allNodes = computed<PermissionNode[]>(() => {
  const groups = new Map<string, PermissionNode>()
  for (const permission of props.permissions) {
    const prefix = permission.code.split('.')[0]!
    let group = groups.get(prefix)
    if (!group) {
      group = {
        id: `group:${prefix}`,
        label: groupNames[prefix] ?? prefix,
        children: [],
      }
      groups.set(prefix, group)
    }
    group.children!.push({
      id: permission.id,
      label: permission.name,
      code: permission.code,
    })
  }
  return [...groups.values()]
})

const filteredNodes = computed<PermissionNode[]>(() => {
  const term = query.value.trim().toLocaleLowerCase()
  if (!term) return allNodes.value
  return allNodes.value
    .map((group) => {
      const groupMatch = group.label.toLocaleLowerCase().includes(term)
      if (groupMatch) return group
      const children = (group.children ?? []).filter((child) =>
        `${child.label} ${child.code ?? ''}`.toLocaleLowerCase().includes(term)
      )
      return children.length ? { ...group, children } : null
    })
    .filter((item): item is PermissionNode => item !== null)
})

const expandedKeys = ref<string[]>([])
watch(
  allNodes,
  (groups) => {
    expandedKeys.value = groups.map((g) => g.id)
  },
  { immediate: true }
)

const selectedSet = computed(() => new Set(props.modelValue))

function isNodeChecked(node: PermissionNode) {
  if (node.children?.length) {
    return node.children.every((child) => selectedSet.value.has(child.id))
  }
  return selectedSet.value.has(node.id)
}

function toggleNode(node: PermissionNode, checked: boolean) {
  if (props.disabled) return
  const next = new Set(props.modelValue)
  if (node.children?.length) {
    for (const child of node.children) {
      if (checked) next.add(child.id)
      else next.delete(child.id)
    }
  } else if (checked) {
    next.add(node.id)
  } else {
    next.delete(node.id)
  }
  const allowed = new Set(props.permissions.map((p) => p.id))
  emit(
    'update:modelValue',
    [...next].filter((id) => allowed.has(id))
  )
}
</script>
