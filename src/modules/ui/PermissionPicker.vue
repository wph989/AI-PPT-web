<template>
  <section class="grid gap-2.5" :aria-label="translate('角色权限选择')">
    <label :for="id" class="text-sm font-medium text-foreground">{{
      searchLabel ?? translate('筛选角色权限')
    }}</label>
    <Input
      :id="id"
      v-model="query"
      :disabled="disabled"
      clearable
      :placeholder="translate('按权限名称或代码查找')"
    />
    <p class="text-xs text-muted-foreground tabular-nums">
      {{ translate('已选择') }} {{ modelValue.length }} {{ translate('项权限') }}
    </p>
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
          :aria-label="
            isExpanded
              ? translate('收起{value1}', { value1: item.value.label })
              : translate('展开{value1}', { value1: item.value.label })
          "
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
          :indeterminate="isGroupIndeterminate(item.value)"
          :disabled="disabled"
          class="flex-1 min-w-0"
          @update:model-value="toggleNode(item.value, $event)"
        >
          <span class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span class="text-foreground">{{ item.value.label }}</span>
            <code
              v-if="item.value.code"
              class="rounded bg-secondary px-1.5 py-0.5 font-mono text-supporting text-muted-foreground"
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
import { translate } from './messages'

import { computed, ref, watch } from 'vue'
import { TreeItem, TreeRoot } from 'reka-ui'
import { ChevronRight } from '@lucide/vue'
import type { Permission } from '@aippt/protocol/types'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'

const props = defineProps<{
  id: string
  permissions: Permission[]
  modelValue: string[]
  disabled?: boolean
  searchLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()
const query = ref('')

const groupNames: Record<string, string> = {
  get deck() {
    return translate('演示文稿')
  },
  get authoring() {
    return translate('AI 创作')
  },
  get knowledge() {
    return translate('知识库')
  },
  get source() {
    return translate('资料')
  },
  get template() {
    return translate('模板')
  },
  get asset() {
    return translate('文件与素材')
  },
  get ai() {
    return translate('模型与连接')
  },
  get workspace() {
    return translate('团队与成员')
  },
  get task() {
    return translate('任务')
  },
  get schedule() {
    return translate('定时任务')
  },
  get platform() {
    return translate('平台管理')
  },
  get export() {
    return translate('保存与导出')
  },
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

function isGroupIndeterminate(node: PermissionNode) {
  if (!node.children?.length) return false
  const checkedCount = node.children.filter((child) => selectedSet.value.has(child.id)).length
  return checkedCount > 0 && checkedCount < node.children.length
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
