<template>
  <div class="flex flex-1 flex-col gap-3 p-4 sm:p-5">
    <!-- 访客草稿与云端草稿冲突时的轻量接续提示 -->
    <div
      v-if="guestTopic"
      role="status"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-3.5 py-2 text-supporting text-[var(--status-brand-fg)]"
    >
      <div class="min-w-0 flex-1">
        <span class="font-semibold">{{ translate('workbench.guestConflict') }}</span>
        <span class="ml-1.5 truncate opacity-85">“{{ guestTopic }}”</span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <Button size="xs" variant="teal" @click="creation.resolveGuest(true)">
          {{ translate('workbench.useGuest') }}
        </Button>
        <Button size="xs" variant="ghost" @click="creation.resolveGuest(false)">
          {{ translate('workbench.keepDraft') }}
        </Button>
      </div>
    </div>

    <!-- 已挂载上下文胶囊栏（Context Pills Bar：知识库 / 参考资料 / 品牌母版） -->
    <div
      v-if="sourceCount || template"
      class="flex flex-wrap items-center gap-1.5 px-0.5"
      role="status"
    >
      <span
        v-for="lib in libraries"
        :key="`lib-${lib.id}`"
        class="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-teal-border)] bg-[var(--accent-teal-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent-teal-fg)]"
      >
        <BookOpen class="size-3 shrink-0" aria-hidden="true" />
        <span class="max-w-44 truncate">{{ lib.name }}</span>
      </span>

      <span
        v-for="att in attachments"
        :key="`att-${att.sourceVersionId}`"
        class="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-teal-border)] bg-[var(--accent-teal-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent-teal-fg)]"
      >
        <FileText class="size-3 shrink-0" aria-hidden="true" />
        <span class="max-w-44 truncate">{{ att.title || att.filename }}</span>
      </span>

      <button
        v-if="sourceCount"
        type="button"
        :disabled="sourcesLocked"
        class="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:pointer-events-none"
        @click="creation.clearSources"
      >
        <X class="size-3" aria-hidden="true" />
        {{ translate('workbench.clear') }}
      </button>

      <span
        v-if="template"
        class="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[12px] font-medium text-foreground"
      >
        <LayoutTemplate class="size-3 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
        <span class="max-w-48 truncate">{{
          template.name || translate('workbench.pickTemplate')
        }}</span>
        <button
          type="button"
          :disabled="topicLocked"
          :aria-label="translate('workbench.removeTemplate')"
          class="ml-0.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
          @click="template = undefined"
        >
          <X class="size-3" aria-hidden="true" />
        </button>
      </span>
    </div>

    <!-- 无边框沉浸式主题/大纲输入框 -->
    <label class="sr-only" for="creation-topic">{{ translate('workbench.topicLabel') }}</label>
    <Textarea
      id="creation-topic"
      name="topic"
      v-model="topic"
      :rows="3"
      :autosize="{ minRows: 3, maxRows: 8 }"
      :disabled="topicLocked"
      :maxlength="20000"
      class="flex-1 border-0 bg-transparent px-1 py-0.5 text-[0.96875rem] leading-relaxed shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
      :placeholder="translate('workbench.topicPlaceholder')"
      @keydown="onTopicKeydown"
    />

    <!-- 灵感预设胶囊与实时大纲行数统计（对所有用户在未锁定时开放一键填入） -->
    <div v-if="!topicLocked" class="flex flex-wrap items-center justify-between gap-2 px-0.5">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="mr-0.5 text-[12px] text-muted-foreground">
          {{ translate('workbench.presetLabel') }}
        </span>
        <button
          v-for="preset in presets"
          :key="preset.key"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium transition-colors"
          :class="
            activePresetKey === preset.key && topic.trim() === preset.prompt.trim()
              ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal-fg)] ring-1 ring-[var(--accent-teal-border)] font-semibold'
              : 'bg-secondary/85 text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
          "
          @click="applyPreset(preset.key, preset.prompt)"
        >
          <Sparkles class="size-3 text-[var(--accent-teal)]" aria-hidden="true" />
          <span>{{ preset.label }}</span>
        </button>
      </div>

      <span v-if="topic.trim()" class="text-[12px] font-medium text-muted-foreground tabular-nums">
        {{ topicStatsLabel }}
      </span>
    </div>

    <!-- 异常、跨团队提示与原请求状态条 -->
    <Alert v-if="pending?.sourceConflict" tone="warning" live-role="status" class="my-0">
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

    <Alert v-if="teamConflict" tone="warning" class="my-0">{{
      translate('workbench.differentTeams')
    }}</Alert>
    <p
      v-else-if="teamSelected"
      class="m-0 px-1 text-supporting text-muted-foreground"
      role="status"
    >
      {{ translate('workbench.teamScope') }}
    </p>

    <Alert v-if="error" tone="error" live-role="alert" class="my-0">
      {{ error }}
    </Alert>

    <div
      v-if="pending && !pending.sourceConflict"
      role="status"
      class="flex items-center gap-2 rounded-lg bg-secondary/80 px-3 py-1.5 text-supporting text-[var(--text-secondary)]"
    >
      <span class="size-1.5 rounded-full bg-[var(--accent-teal)]" aria-hidden="true" />
      <span>{{ translate('workbench.pendingCreation') }}</span>
    </div>

    <p v-if="pending?.sourceRejected" class="m-0 text-xs text-muted-foreground" role="status">
      {{ translate('workbench.sourceRejected') }}
    </p>

    <!-- 底部一体化工具与发送坞 -->
    <div
      class="-mx-4 -mb-4 sm:-mx-5 sm:-mb-5 mt-auto flex flex-wrap items-center justify-between gap-2.5 border-t border-border/75 bg-secondary/40 px-4 py-2.5 sm:px-5 rounded-b-2xl"
    >
      <div
        class="flex min-w-0 flex-wrap items-center gap-1.5"
        role="group"
        :aria-label="translate('workbench.creationSourceGroup')"
      >
        <Button
          variant="outline"
          size="sm"
          class="source-picker-button bg-card"
          :aria-label="
            sourceCount
              ? translate('decks.addSourcesSelected', { count: sourceCount })
              : translate('workbench.attachSources')
          "
          :disabled="sourcesLocked || (!!session.me && !canChooseSources)"
          aria-haspopup="dialog"
          @click="openSources"
        >
          <BookOpen class="size-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
          <span>{{ translate('workbench.attachSources') }}</span>
          <Badge v-if="sourceCount" tone="brand" class="ml-0.5 px-1.5 py-0">
            {{ sourceCount }}
          </Badge>
        </Button>

        <Button
          v-if="session.me?.personalActions.includes('template.read')"
          variant="outline"
          size="sm"
          class="bg-card"
          :disabled="topicLocked"
          @click="openTemplate"
        >
          <LayoutTemplate class="size-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
          <span class="max-w-40 truncate">
            {{ template?.name || translate('workbench.pickTemplate') }}
          </span>
        </Button>

        <TemplateEntry
          :show-browse="!session.me?.personalActions.includes('template.read')"
          @browse="emit('browseTemplates')"
        />
      </div>

      <div class="flex shrink-0 items-center gap-2.5">
        <span v-if="!canCreate && session.me" class="text-xs text-muted-foreground">
          {{ translate('workbench.needCreatePermission') }}
        </span>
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
          <span>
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
          </span>
          <ArrowRight class="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <p v-if="session.me && !canChooseSources" class="m-0 text-xs text-muted-foreground">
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
import { ArrowRight, BookOpen, FileText, LayoutTemplate, Sparkles, X } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { useLocale } from './messages'
import { useSession } from '../identity/session'
import SourceSelectionDialog from './SourceSelectionDialog.vue'
import TemplateEntry from './TemplateEntry.vue'
import { useTopicCreation } from './use-topic-creation'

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

const sourceOpen = ref(false),
  sourceTrigger = shallowRef<HTMLElement | null>(null)

function openSources(event: MouseEvent) {
  if (!session.me) {
    emit('requestLogin', {
      trigger: event.currentTarget as HTMLElement,
      intentSummary: isEn.value
        ? 'Sign in to index and attach knowledge base documents.'
        : '登录后即可上传并挂接个人或团队知识库参考资料。',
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
