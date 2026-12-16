<template>
  <div class="p-5 space-y-2">
    <Alert v-if="guestTopic" tone="info">
      <p>{{ translate('workbench.guestConflict') }}</p>
      <p class="line-clamp-2 break-words">{{ guestTopic }}</p>
      <Button size="sm" @click="creation.resolveGuest(true)">{{
        translate('workbench.useGuest')
      }}</Button>
      <Button size="sm" variant="ghost" @click="creation.resolveGuest(false)">{{
        translate('workbench.keepDraft')
      }}</Button>
    </Alert>
    <label class="sr-only" for="creation-topic">{{ translate('workbench.topicLabel') }}</label>
    <Textarea
      id="creation-topic"
      name="topic"
      v-model="topic"
      :rows="3"
      :autosize="{ minRows: 3, maxRows: 7 }"
      :disabled="topicLocked"
      :maxlength="20000"
      class="border-0 bg-transparent px-1 py-1 text-body leading-relaxed shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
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

    <Alert v-if="teamConflict" tone="warning">{{ translate('workbench.differentTeams') }}</Alert>
    <p v-else-if="teamSelected" class="text-supporting text-muted-foreground" role="status">
      {{ translate('workbench.teamScope') }}
    </p>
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

        <Button
          v-if="session.me?.personalActions.includes('template.read')"
          variant="outline"
          size="sm"
          :disabled="topicLocked"
          @click="openTemplate"
        >
          <AppIcon name="layout" /><span class="max-w-44 truncate">{{
            template?.name || translate('workbench.pickTemplate')
          }}</span>
        </Button>
        <Button
          v-if="template"
          variant="link"
          size="sm"
          :disabled="topicLocked"
          @click="template = undefined"
          >{{ translate('workbench.removeTemplate') }}</Button
        >
        <TemplateEntry
          :show-browse="!session.me?.personalActions.includes('template.read')"
          @browse="emit('browseTemplates')"
        />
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

    <TemplateChangePicker
      v-if="templateTrigger"
      creating
      :trigger="templateTrigger"
      @close="templateTrigger = null"
      @selected="selectTemplate"
    />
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
import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { useLocale } from './messages'
import AppIcon from '../ui/AppIcon.vue'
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
  template,
  teamConflict,
  guestTopic,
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
const teamSelected = computed(
  () =>
    template.value?.workspaceId ||
    [...libraries.value, ...attachments.value].some((item) => item.workspaceId)
)
const sourceNames = computed(() =>
  [
    ...libraries.value.map((item) => item.name),
    ...attachments.value.map((item) => item.title || item.filename),
  ].join(' · ')
)

const sourceOpen = ref(false),
  sourceTrigger = shallowRef<HTMLElement | null>(null)

function openSources(event: MouseEvent) {
  if (!session.me) {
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
    emit('requestLogin', {
      trigger: (event?.currentTarget as HTMLElement | null) ?? null,
      intentSummary: translate('workbench.nextStep'),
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

const TemplateChangePicker = defineAsyncComponent(
  () => import('../templates/TemplateChangePicker.vue')
)
const templateTrigger = shallowRef<HTMLElement | null>(null)
function openTemplate(event: MouseEvent) {
  templateTrigger.value = event.currentTarget as HTMLElement
}
function selectTemplate(versionId: string, workspaceId?: string, name?: string) {
  template.value = { versionId, workspaceId, name }
  templateTrigger.value = null
}
</script>
