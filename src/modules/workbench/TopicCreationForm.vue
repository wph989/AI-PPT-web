<template>
  <div class="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
    <Alert v-if="guestTopic" tone="info">
      <p>{{ translate('workbench.guestConflict') }}</p>
      <p class="line-clamp-2 break-words">{{ guestTopic }}</p>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" @click="creation.resolveGuest(true)">{{
          translate('workbench.useGuest')
        }}</Button>
        <Button size="sm" variant="ghost" @click="creation.resolveGuest(false)">{{
          translate('workbench.keepDraft')
        }}</Button>
      </div>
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
      class="flex-1 border-0 bg-transparent px-1 py-1 text-[0.96875rem] leading-relaxed shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
      :placeholder="translate('workbench.topicPlaceholder')"
      @keydown="onTopicKeydown"
    />

    <!-- 未登录且尚未输入时提供一键示例简报速填，轻巧胶囊不制造框套框噪音 -->
    <div
      v-if="!session.me && !topicLocked"
      class="flex flex-wrap items-center justify-between gap-2 px-1 pt-0.5"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[0.75rem] text-muted-foreground mr-0.5">{{
          translate('workbench.presetLabel')
        }}</span>
        <button
          v-for="preset in presets"
          :key="preset.key"
          type="button"
          class="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[0.75rem] font-medium transition-[background-color,color,transform,box-shadow] duration-150 ease-out active:scale-[0.97] cursor-pointer"
          :class="
            activePresetKey === preset.key && topic.trim() === preset.prompt.trim()
              ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)] font-semibold'
              : 'bg-secondary/90 text-[var(--text-secondary)] hover:bg-[var(--status-brand-bg)] hover:text-[var(--status-brand-fg)]'
          "
          @click="applyPreset(preset.key, preset.prompt)"
        >
          <Sparkles class="size-3 text-primary" aria-hidden="true" />
          <span>{{ preset.label }}</span>
        </button>
      </div>

      <span
        v-if="topic.trim()"
        class="text-[0.75rem] font-medium text-muted-foreground tabular-nums transition-opacity"
      >
        {{ topicStatsLabel }}
      </span>
    </div>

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

    <div
      class="-mx-4 -mb-4 sm:-mx-5 sm:-mb-5 mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-secondary/35 px-4 py-2.5 sm:px-5 sm:py-3 rounded-b-2xl"
    >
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
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, watch } from 'vue'
import { Sparkles } from '@lucide/vue'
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
 * 焦点创作舱：输入主题或粘贴大纲 + 一行挂接资料与选模板，直达画布工作室。
 */
const emit = defineEmits<{
  open: [deckId: string]
  browseTemplates: []
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()
const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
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

const presets = computed(() => [
  {
    key: 'qbr',
    label: translate('workbench.presetQbr'),
    prompt: translate('workbench.presetQbrPrompt'),
  },
  {
    key: 'arch',
    label: translate('workbench.presetArch'),
    prompt: translate('workbench.presetArchPrompt'),
  },
  {
    key: 'pitch',
    label: translate('workbench.presetPitch'),
    prompt: translate('workbench.presetPitchPrompt'),
  },
])

const activePresetKey = ref<string>('')

const topicStatsLabel = computed(() => {
  const clean = topic.value.trim()
  if (!clean) return ''
  const lines = clean.split('\n').filter((line) => line.trim().length > 0).length
  const chars = clean.length
  return isEn.value
    ? `${lines} outline ${lines === 1 ? 'line' : 'lines'} · ${chars} chars`
    : `${lines} 行要点 · ${chars} 字`
})

function applyPreset(key: string, prompt: string) {
  activePresetKey.value = key
  topic.value = prompt
  void nextTick(() => document.getElementById('creation-topic')?.focus())
}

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
