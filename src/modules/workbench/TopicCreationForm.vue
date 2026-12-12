<template>
  <div class="p-4 sm:p-5 space-y-3">
    <label class="sr-only" for="creation-topic">{{ translate('workbench.topicLabel') }}</label>
    <Textarea
      id="creation-topic"
      name="topic"
      ref="topicInput"
      v-model="topic"
      :rows="3"
      :autosize="{ minRows: 3, maxRows: 7 }"
      :disabled="topicLocked"
      :maxlength="20000"
      class="border-0 bg-transparent px-1 py-1 text-[16px] leading-relaxed shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
      :placeholder="translate('workbench.topicPlaceholder')"
      @keydown="onTopicKeydown"
    />

    <p
      v-if="sourceCount"
      :key="sourceNames"
      class="studio-status-text truncate px-1 text-supporting text-muted-foreground"
      :title="sourceNames"
    >
      {{ sourceNames }}
    </p>

    <Alert v-if="pending?.sourceConflict" tone="warning" live-role="status" class="my-2">
      <p>{{ translate('workbench.sourceConflict') }}</p>
      <p v-if="conflictPolicy" class="mt-1">
        {{
          translate('decks.scopeSummary', {
            libraries: conflictPolicy.knowledgeBaseIds.length,
            sources: conflictPolicy.sourceVersionIds.length,
            mode: translate(
              conflictPolicy.mode === 'mixed'
                ? 'workbench.allowWebSources'
                : 'workbench.selectedSourcesOnly'
            ),
          })
        }}
      </p>
    </Alert>

    <Alert v-if="error" tone="error" live-role="alert" class="my-2">
      {{ error }}
    </Alert>

    <Alert v-if="pending" tone="info" live-role="status" class="my-2">
      {{ translate('workbench.pendingCreation') }}
    </Alert>

    <p v-if="pending?.sourceRejected" class="text-xs text-muted-foreground" role="status">
      {{ translate('workbench.sourceRejected') }}
    </p>

    <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/70">
      <div
        class="flex flex-wrap items-center gap-1.5 min-w-0"
        role="group"
        :aria-label="translate('workbench.creationSourceGroup')"
      >
        <Button
          variant="outline"
          size="sm"
          class="source-picker-button"
          :aria-label="
            sourceCount
              ? translate('decks.addSourcesSelected', { count: sourceCount })
              : translate('workbench.attachSources')
          "
          :disabled="sourcesLocked || (!!session.me && !canChooseSources)"
          aria-haspopup="dialog"
          @click="openSources"
        >
          <AppIcon name="plus" />
          {{ translate('workbench.attachSources') }}
        </Button>

        <div v-if="sourceCount" class="flex flex-wrap items-center gap-1.5">
          <span
            :key="sourceCount"
            role="status"
            class="studio-status-text inline-flex items-center gap-1 tabular-nums"
          >
            <Badge tone="brand" effect="outline">{{
              translate('decks.libraryCount', { count: libraries.length })
            }}</Badge>
            <Badge tone="brand" effect="outline">{{
              translate('decks.sourceCount', { count: attachments.length })
            }}</Badge>
          </span>
          <Button variant="link" size="sm" :disabled="sourcesLocked" @click="creation.clearSources">
            {{ translate('workbench.clear') }}
          </Button>
        </div>

        <TemplateEntry @browse="emit('browseTemplates')" />
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span v-if="!canCreate && session.me" class="text-xs text-muted-foreground">{{
          translate('workbench.needCreatePermission')
        }}</span>
        <span
          v-else
          class="hidden sm:inline text-xs text-muted-foreground tabular-nums"
          aria-hidden="true"
        >
          {{ translate('workbench.startShortcut') }}
        </span>
        <Button
          pill
          size="default"
          :loading="busy"
          :disabled="!!session.me && !canStart"
          aria-describedby="creation-availability"
          @click="submit"
        >
          {{
            !session.me
              ? translate('guest.loginToStartAi')
              : busy
                ? translate('workbench.openingStudio')
                : pending?.sourceConflict
                  ? translate('workbench.confirmSources')
                  : pending
                    ? translate('workbench.reconcileCreation')
                    : translate('workbench.startCreation')
          }}
          <AppIcon name="arrow" />
        </Button>
      </div>
    </div>

    <p v-if="session.me && !canChooseSources" class="text-xs text-muted-foreground">
      {{ translate('workbench.needSourcePermission') }}
    </p>
    <p id="creation-availability" class="sr-only">
      {{
        !session.me
          ? translate('workbench.creationHelpAllowed')
          : canCreate
            ? translate('workbench.creationHelpAllowed')
            : translate('workbench.creationHelpDenied')
      }}
    </p>

    <SourceSelectionDialog
      v-if="sourceOpen"
      v-model:attachments="attachments"
      v-model:libraries="libraries"
      :disabled="sourcesLocked"
      :trigger="sourceTrigger"
      @close="sourceOpen = false"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { useLocale } from './messages'
import AppIcon from '../ui/AppIcon.vue'
import { consumeGuestDraft, saveGuestDraft } from '../identity/guest-draft'
import { useSession } from '../identity/session'
import SourceSelectionDialog from './SourceSelectionDialog.vue'
import TemplateEntry from './TemplateEntry.vue'
import { useTopicCreation } from './use-topic-creation'

/**
 * 极简焦点创作条：输入主题/粘贴大纲 + 一行顺手挂接资料与选模板，一键进入工作室。
 */
const emit = defineEmits<{
  open: [deckId: string]
  browseTemplates: []
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()
const { translate } = useLocale()
const session = useSession()
const creation = useTopicCreation((deckId) => emit('open', deckId))
const {
  topic,
  attachments,
  libraries,
  pending,
  busy,
  error,
  conflictPolicy,
  canCreate,
  canChooseSources,
  sourceCount,
  topicLocked,
  sourcesLocked,
  canStart,
} = creation
const sourceNames = computed(() =>
  [
    ...libraries.value.map((item) => item.name),
    ...attachments.value.map((item) => item.title || item.filename),
  ].join(' · ')
)

const topicInput = ref<InstanceType<typeof Textarea>>()
defineExpose({
  /** 把焦点交给主题输入框。 */
  focus: () => topicInput.value?.focus(),
})

const sourceOpen = ref(false),
  sourceTrigger = shallowRef<HTMLElement | null>(null)

function openSources(event: MouseEvent) {
  if (!session.me) {
    saveGuestDraft({ topic: topic.value })
    emit('requestLogin', {
      trigger: event.currentTarget as HTMLElement,
      intentSummary: '登录后即可上传并挂接个人或团队知识库参考资料。',
      preservedTopic: topic.value,
    })
    return
  }
  if (sourcesLocked.value || !canChooseSources.value) return
  sourceTrigger.value = event.currentTarget as HTMLElement
  sourceOpen.value = true
}
function submit(event?: MouseEvent) {
  if (!session.me) {
    saveGuestDraft({ topic: topic.value })
    emit('requestLogin', {
      trigger: (event?.currentTarget as HTMLElement | null) ?? null,
      intentSummary: '登录后立即基于你的主题生成完整演示文稿与演讲备注。',
      preservedTopic: topic.value,
    })
    return
  }
  void creation.start()
}
// 保留 Enter 换行以支持大纲粘贴，仅在 Ctrl/Cmd + Enter 且非输入法组词时直接提交。
function onTopicKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    if (!session.me) submit()
    else if (canStart.value) void creation.start()
  }
}
watch(canChooseSources, (allowed) => {
  if (!allowed) sourceOpen.value = false
})

onMounted(() => {
  const guestDraft = consumeGuestDraft()
  if (guestDraft?.topic && !topic.value.trim()) {
    topic.value = guestDraft.topic
    void nextTick(() => topicInput.value?.focus())
  }
})
</script>
