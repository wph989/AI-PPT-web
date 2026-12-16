<template>
  <div class="inline-flex flex-wrap items-center gap-1.5">
    <Button v-if="showBrowse" variant="ghost" size="sm" @click="emit('browse')">
      <AppIcon name="layout" />
      {{ translate('decks.browseTemplates') }}
      <AppIcon name="arrow" />
    </Button>
    <Button v-if="canImport" variant="ghost" size="sm" @click="open">
      <AppIcon name="upload" />
      {{ translate('decks.importBrandTemplate') }}
    </Button>
    <div v-if="receipt" class="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <span role="status">{{ translate('decks.templateAccepted') }}</span>
      <TaskLink
        :task-id="receipt.taskId"
        :can-read="canReadTask"
        :label="translate('decks.validationTask')"
      />
    </div>
    <TemplateImportPanel v-if="importing" @close="close" @accepted="receipt = $event" />
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, defineAsyncComponent, nextTick, ref, shallowRef } from 'vue'
import type { Accepted } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import { asyncView } from '../ui/async-view'

/** 工作台上的模板入口：去模板库挑选，或直接导入一份品牌模板。 */
defineProps<{ showBrowse: boolean }>()
const emit = defineEmits<{ browse: [] }>()
const session = useSession()
const allows = (actions: string[]) =>
  actions.every((action) => session.me?.personalActions.includes(action))
const canImport = computed(() =>
  allows(['template.read', 'template.create', 'asset.create', 'asset.owner'])
)
const canReadTask = computed(() => allows(['task.read']))

const importing = ref(false),
  receipt = shallowRef<Accepted | null>(null)
let trigger: HTMLElement | null = null

function open(event: MouseEvent) {
  if (!canImport.value) return
  trigger = event.currentTarget as HTMLElement
  receipt.value = null
  importing.value = true
}
function close() {
  importing.value = false
  void nextTick(() => trigger?.focus())
}

const TemplateImportPanel = asyncView(() => import('../templates/TemplateImportPanel.vue'), {
  get label() {
    return translate('decks.templateImport')
  },
  onDismiss: close,
})
const TaskLink = defineAsyncComponent(() => import('../tasks/TaskLink.vue'))
</script>
