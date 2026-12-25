<template>
  <div class="flex min-h-full flex-col">
    <!-- Tinted Sky-Amber Gallery Header -->
    <header class="studio-subhero-sky border-b border-border py-[var(--workspace-top)]">
      <div class="workspace-frame flex flex-wrap items-center justify-between gap-4">
        <div class="stagger-in space-y-1" style="--stagger: 0">
          <div class="flex items-center gap-2.5">
            <h1 class="workspace-title">
              {{ isEn ? 'Template Gallery' : '模板画廊' }}
            </h1>
            <CapabilityBadge tone="sky">16:9</CapabilityBadge>
          </div>
          <p class="text-[12.5px] text-muted-foreground">
            {{
              isEn
                ? 'Select a structured master layout and color palette to anchor your AI deck generation.'
                : '预览模板的版式和配色，选用后可带入 AI 起稿。'
            }}
          </p>
        </div>

        <div class="stagger-in flex flex-wrap items-center gap-2" style="--stagger: 1">
          <div class="relative w-60">
            <Search
              class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              v-model="query"
              :aria-label="isEn ? 'Search templates' : '搜索模板'"
              type="search"
              :placeholder="isEn ? 'Search templates or style…' : '搜索模板名称、用途或风格…'"
              class="h-8.5 w-full rounded-xl border border-border bg-card/95 pl-8 pr-3 text-[12.5px] text-foreground shadow-2xs outline-none transition-all focus:border-sky-600 focus:ring-3 focus:ring-sky-500/12"
              @keydown.enter="resetAndLoad()"
            />
          </div>

          <Button
            v-if="session.me"
            size="sm"
            class="h-8.5 text-[12.5px]"
            @click="openImportModal()"
          >
            <Upload class="size-3.5" />
            {{ isEn ? 'Import PPTX Template' : '导入 PPTX 母版' }}
          </Button>
        </div>
      </div>

      <!-- Quick Style Filter Chips -->
      <div
        class="workspace-frame stagger-in mt-4 flex flex-wrap items-center gap-1.5"
        style="--stagger: 2"
      >
        <button
          v-for="pill in stylePills"
          :key="pill.value"
          type="button"
          :class="[
            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-all active:scale-95',
            activeStyleChip === pill.value
              ? 'border-sky-700 bg-sky-700 text-white shadow-2xs dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950'
              : 'border-slate-900/[0.08] bg-white/80 text-muted-foreground hover:border-sky-600/35 hover:bg-white hover:text-foreground dark:border-white/[0.1] dark:bg-white/[0.05]',
          ]"
          :aria-pressed="activeStyleChip === pill.value"
          @click="applyStyleChip(pill.value)"
        >
          <span>{{ pill.label }}</span>
        </button>
      </div>
    </header>

    <div class="workspace-frame flex-1 space-y-5 py-[var(--workspace-top)]">
      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

      <div
        v-if="loading && !templates.length"
        class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
      >
        <Skeleton v-for="i in 4" :key="i" class="aspect-video w-full rounded-2xl" />
      </div>

      <div
        v-else-if="!templates.length"
        class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
      >
        <LayoutTemplate class="size-7 text-sky-600 dark:text-sky-400" />
        <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
          {{
            query.trim()
              ? isEn
                ? 'No matching templates'
                : '没有匹配的演示模板'
              : isEn
                ? 'No published templates'
                : '暂无演示模板'
          }}
        </p>
        <div class="mt-3 flex items-center gap-2">
          <button
            v-if="query || activeStyleChip"
            type="button"
            class="cursor-pointer rounded-lg border border-border bg-card px-3 py-1 text-[12px] font-medium text-foreground hover:bg-secondary"
            @click="applyStyleChip('')"
          >
            {{ isEn ? 'Clear filters' : '清空筛选条件' }}
          </button>
          <Button v-else-if="session.me" size="sm" @click="openImportModal()">
            <Plus class="size-3.5" />
            {{ isEn ? 'Upload PPTX' : '导入第一套母版' }}
          </Button>
        </div>
      </div>

      <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        <article
          v-for="(tpl, idx) in templates"
          :key="tpl.id"
          v-spotlight
          :style="{ '--stagger': Math.min(idx + 2, 10) }"
          class="stagger-in spring-lift group flex flex-col overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-card shadow-[var(--shadow-card)] hover:border-sky-600/35 hover:shadow-[var(--shadow-bento)] dark:border-white/[0.09]"
        >
          <div
            class="relative aspect-video w-full cursor-pointer overflow-hidden border-b border-border bg-secondary"
            @click="openInspectModal(tpl)"
          >
            <div
              class="h-full w-full transition-transform duration-500 ease-[var(--ease-apple)] group-hover:scale-[1.04]"
            >
              <TemplateCover
                v-if="tpl.publishedVersionId || tpl.revision > 0"
                :template="tpl"
                :workspace-id="tpl.workspaceId ?? undefined"
                :can-read="true"
                :guest="!session.me"
              />
              <div
                v-else
                class="flex h-full items-center justify-center bg-gradient-to-br from-sky-50 to-teal-50 text-[12.5px] font-medium text-muted-foreground dark:from-slate-900 dark:to-teal-950/40"
              >
                {{ tpl.name }}
              </div>
            </div>

            <div
              class="absolute inset-0 flex items-center justify-center gap-2 bg-slate-950/36 opacity-0 backdrop-blur-[2px] transition-opacity duration-220 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              <button
                v-if="tpl.publishedVersionId"
                type="button"
                class="inline-flex translate-y-2 cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-[12px] font-semibold text-slate-950 shadow-lg transition-transform duration-250 ease-[var(--ease-spring)] group-hover:translate-y-0"
                @click.stop="store.composeWithTemplate(tpl.publishedVersionId!, tpl.name)"
              >
                <Sparkles class="size-3.5 text-teal-600" />
                {{ isEn ? 'Use Template' : '选用此模板' }}
              </button>
              <button
                type="button"
                class="inline-flex translate-y-2 cursor-pointer items-center gap-1 rounded-xl border border-white/30 bg-slate-900/75 px-3 py-1.5 text-[12px] font-medium text-white backdrop-blur-md transition-transform duration-250 ease-[var(--ease-spring)] group-hover:translate-y-0"
                @click.stop="openInspectModal(tpl)"
              >
                <Sliders class="size-3.5" />
                {{ isEn ? 'Details' : '详情' }}
              </button>
            </div>
          </div>

          <div class="flex items-start justify-between gap-2 px-3.5 py-3">
            <div class="min-w-0">
              <button
                type="button"
                class="block max-w-full cursor-pointer truncate text-left text-[13.5px] font-semibold text-foreground hover:text-sky-700 dark:hover:text-sky-300"
                :title="tpl.name"
                @click="openInspectModal(tpl)"
              >
                {{ tpl.name }}
              </button>
              <div class="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                {{ tpl.catalogMetadata?.style || 'Modern Studio' }} ·
                {{ tpl.catalogMetadata?.purpose || '16:9' }}
              </div>
            </div>
            <CapabilityBadge
              class="mt-0.5 shrink-0"
              :tone="tpl.status === 'published' ? 'emerald' : 'zinc'"
              dot
            >
              {{
                tpl.status === 'published'
                  ? isEn
                    ? 'Published'
                    : '已发布'
                  : tpl.status === 'inactive'
                    ? isEn
                      ? 'Inactive'
                      : '已停用'
                    : isEn
                      ? 'Draft'
                      : '解析草稿'
              }}
            </CapabilityBadge>
          </div>
        </article>
      </div>

      <PaginationBar
        :page="pageIndex + 1"
        :page-size="pageSize"
        :total="totalCount"
        :has-next="!!nextCursor"
        :disabled="loading"
        @update:pageSize="
          (s) => {
            pageSize = s
            resetAndLoad()
          }
        "
        @first="
          () => {
            pageIndex = 0
            loadTemplates()
          }
        "
        @prev="
          () => {
            if (pageIndex > 0) {
              pageIndex -= 1
              loadTemplates()
            }
          }
        "
        @next="
          () => {
            if (nextCursor) {
              cursors[pageIndex + 1] = nextCursor
              pageIndex += 1
              loadTemplates()
            }
          }
        "
      />
    </div>

    <!-- Import PPTX Template Modal -->
    <Dialog
      :open="importOpen"
      :title="isEn ? 'Import 16:9 PPTX Master Template' : '导入 16:9 PPTX 版式母版'"
      show-close
      class="max-w-[480px]"
      @dismiss="importOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitImportTemplate">
        <div class="space-y-1">
          <label :for="`${formId}-name`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Template Name' : '模板名称' }}
          </label>
          <Input
            :id="`${formId}-name`"
            v-model="importDraft.name"
            autofocus
            required
            maxlength="100"
            :placeholder="isEn ? 'e.g. Executive Pitch Blue' : '例如：深海青高管战略汇报母版'"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label :for="`${formId}-purpose`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Scenario / Purpose' : '适用场景' }}
            </label>
            <Input
              :id="`${formId}-purpose`"
              v-model="importDraft.purpose"
              maxlength="60"
              :placeholder="isEn ? 'Pitch / Executive' : '战略汇报 / 商业路演'"
            />
          </div>
          <div class="space-y-1">
            <label :for="`${formId}-style`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Visual Style' : '视觉风格' }}
            </label>
            <Input
              :id="`${formId}-style`"
              v-model="importDraft.style"
              maxlength="60"
              :placeholder="isEn ? 'Clean Editorial' : '极简商务 / 科技流光'"
            />
          </div>
        </div>

        <div class="space-y-1">
          <label :for="`${formId}-file`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'PPTX File' : '选择本地 .pptx 母版文件' }}
          </label>
          <input
            :id="`${formId}-file`"
            type="file"
            accept=".pptx"
            required
            class="block w-full cursor-pointer rounded-lg border border-border bg-secondary/35 p-2 text-xs text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-card file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
            @change="onPickTemplateFile"
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" @click="importOpen = false">
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button
            type="submit"
            :disabled="importing || !importDraft.file || !importDraft.name.trim()"
          >
            {{ importing ? (isEn ? 'Uploading…' : '上传解析中…') : isEn ? 'Upload' : '上传并解析' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <!-- Template Detail & Management Modal -->
    <Dialog
      :open="!!inspectedTpl"
      :title="inspectedTpl?.name || ''"
      show-close
      size="lg"
      class="max-w-[660px]"
      @dismiss="inspectedTpl = null"
    >
      <div v-if="inspectedTpl" class="space-y-4 pt-1">
        <div
          class="aspect-video w-full overflow-hidden rounded-2xl border border-border bg-secondary"
        >
          <TemplateCover
            v-if="inspectedTpl.publishedVersionId || inspectedTpl.revision > 0"
            :template="inspectedTpl"
            :workspace-id="inspectedTpl.workspaceId ?? undefined"
            :can-read="true"
            :guest="!session.me"
          />
        </div>

        <!-- Catalog Metadata Form (Authenticated Owners) -->
        <form
          v-if="session.me"
          class="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-secondary/25 p-3.5 sm:grid-cols-3"
          @submit.prevent="saveCatalogMeta()"
        >
          <div class="space-y-1">
            <label
              :for="`${formId}-catalog-purpose`"
              class="text-[11.5px] font-medium text-muted-foreground"
            >
              {{ isEn ? 'Scenario' : '适用用途' }}
            </label>
            <Input
              :id="`${formId}-catalog-purpose`"
              v-model="metaDraft.purpose"
              size="sm"
              maxlength="60"
            />
          </div>
          <div class="space-y-1">
            <label
              :for="`${formId}-catalog-style`"
              class="text-[11.5px] font-medium text-muted-foreground"
            >
              {{ isEn ? 'Style' : '设计风格' }}
            </label>
            <Input
              :id="`${formId}-catalog-style`"
              v-model="metaDraft.style"
              size="sm"
              maxlength="60"
            />
          </div>
          <div class="flex items-end justify-end gap-1.5">
            <Button size="sm" variant="outline" type="submit" :disabled="savingMeta">
              {{ savingMeta ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Update Tags' : '保存标签' }}
            </Button>
          </div>
        </form>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div v-if="session.me" class="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="savingMeta"
              @click="toggleTemplateActive(inspectedTpl)"
            >
              {{
                inspectedTpl.status === 'inactive'
                  ? isEn
                    ? 'Activate'
                    : '重新启用'
                  : isEn
                    ? 'Deactivate'
                    : '停用模板'
              }}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="text-destructive hover:bg-destructive/10"
              :disabled="savingMeta"
              @click="deleteTemplate(inspectedTpl)"
            >
              <Trash2 class="size-3.5" />
              {{ isEn ? 'Delete' : '删除' }}
            </Button>
          </div>
          <div v-else />

          <div class="flex items-center gap-2">
            <Button variant="outline" size="sm" @click="inspectedTpl = null">
              {{ isEn ? 'Close' : '关闭' }}
            </Button>
            <Button
              v-if="inspectedTpl.publishedVersionId"
              size="sm"
              @click="useInspectedTemplate(inspectedTpl)"
            >
              <Sparkles class="size-3.5" />
              {{ isEn ? 'Use Template' : '选用此模板起稿' }}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { LayoutTemplate, Plus, Search, Sliders, Sparkles, Trash2, Upload } from '@lucide/vue'
import type { Accepted, Task, Template, TemplateList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { pollWhile } from '@/modules/shared/wait-until'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import TemplateCover from '@/modules/templates/TemplateCover.vue'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'
import { useStudioStore } from '../state/studio-store'

const store = useStudioStore()
const formId = useId()
const session = useSession()
const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const templates = ref<Template[]>([])
const loading = ref(false)
const errorMsg = ref('')
const noticeMsg = ref('')
const query = ref('')
const activeStyleChip = ref('')
const pageSize = ref(12)
const pageIndex = ref(0)
const totalCount = ref<number | null>(null)
const nextCursor = ref<string | null>(null)
let cursors: (string | null)[] = [null]

// Import modal state
const importOpen = ref(false)
const importing = ref(false)
const importDraft = reactive<{ name: string; purpose: string; style: string; file: File | null }>({
  name: '',
  purpose: '战略汇报',
  style: '现代流光',
  file: null,
})

// Detail modal state
const inspectedTpl = ref<Template | null>(null)
const savingMeta = ref(false)
const metaDraft = reactive({ purpose: '', style: '' })

const stylePills = computed(() => [
  { value: '', label: isEn.value ? 'All Layouts' : '全部风格' },
  { value: isEn.value ? 'Pitch' : '路演', label: isEn.value ? 'Pitch Deck' : '商业路演' },
  { value: isEn.value ? 'Executive' : '汇报', label: isEn.value ? 'Executive' : '战略汇报' },
  { value: isEn.value ? 'Tech' : '技术', label: isEn.value ? 'Architecture' : '技术白皮书' },
  { value: isEn.value ? 'Product' : '产品', label: isEn.value ? 'Product Launch' : '产品发布' },
])

function scopeParam() {
  const wsId = activeScope.value === 'personal' ? undefined : activeScope.value
  return wsId ? { workspaceId: wsId } : {}
}

function applyStyleChip(val: string) {
  activeStyleChip.value = val
  query.value = val
  resetAndLoad()
}

function openImportModal() {
  importDraft.name = ''
  importDraft.purpose = isEn.value ? 'Executive Review' : '战略汇报'
  importDraft.style = isEn.value ? 'Modern Studio' : '现代商务'
  importDraft.file = null
  importOpen.value = true
}

function onPickTemplateFile(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0] ?? null
  importDraft.file = f
  if (f && !importDraft.name.trim()) {
    importDraft.name = f.name.replace(/\.pptx$/i, '')
  }
}

async function submitImportTemplate() {
  if (!importDraft.file || !importDraft.name.trim() || importing.value) return
  importing.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const file = importDraft.file
    const sha256 = await fileSha256(file)
    const wsId = activeScope.value === 'personal' ? null : activeScope.value
    const uploadRecord: AssetUpload = {
      input: {
        purpose: 'template',
        filename: file.name,
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        sizeBytes: file.size,
        sha256,
        visibility: wsId ? 'workspace' : 'private',
        workspaceId: wsId,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
    }
    const advance = () =>
      advanceUpload(uploadRecord, file, {
        persist: () => Promise.resolve(),
        check: () => undefined,
        purpose: 'template',
        changedText: '模板文件内容已变更，请重新选择上传。',
        ...(wsId ? { workspaceId: wsId } : {}),
      })
    let upload = await advance()
    if (upload.status === 'verifying') {
      upload = await pollWhile(upload, advance, (s) => s.status === 'verifying', 30000)
    }
    if (upload.status !== 'ready' || !upload.assetId) {
      throw new Error(
        upload.failure?.message ??
          (isEn.value
            ? 'Template upload verification failed.'
            : '模板原件校验未完成，请稍后刷新查看')
      )
    }
    const accepted = await api.request<Accepted>('/templates', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Accepted',
      ...scopeParam(),
      body: {
        name: importDraft.name.trim(),
        assetId: upload.assetId,
        aspectRatio: '16:9',
        visibility: wsId ? 'workspace' : 'private',
        workspaceId: wsId,
        catalogMetadata: {
          purpose: importDraft.purpose.trim() || '通用汇报',
          style: importDraft.style.trim() || '现代商务',
        },
      },
    })
    // 短轮询等待后台版式解析任务收束，使导入后画廊可直接展示发布状态
    const readValidationTask = async () =>
      (
        await api.request<Task>(`/tasks/${accepted.data.taskId}`, {
          schema: 'Task',
          ...scopeParam(),
        })
      ).data
    await readValidationTask()
      .then((initial) => pollWhile(initial, readValidationTask, (t) => !isTaskFinished(t), 12000))
      .catch(() => undefined)

    importOpen.value = false
    noticeMsg.value = isEn.value
      ? 'Template imported and layout parsing updated.'
      : 'PPTX 母版已导入并完成版式解析登记'
    resetAndLoad()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '导入 PPTX 母版失败'
  } finally {
    importing.value = false
  }
}

function openInspectModal(tpl: Template) {
  inspectedTpl.value = tpl
  metaDraft.purpose = tpl.catalogMetadata?.purpose || '战略汇报'
  metaDraft.style = tpl.catalogMetadata?.style || '现代商务'
}

function useInspectedTemplate(tpl: Template) {
  if (!tpl.publishedVersionId) return
  inspectedTpl.value = null
  store.composeWithTemplate(tpl.publishedVersionId, tpl.name)
}

async function saveCatalogMeta() {
  const target = inspectedTpl.value
  if (!target || savingMeta.value) return
  savingMeta.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Template>(`/templates/${target.id}`, {
      schema: 'Template',
      ...scopeParam(),
    })
    const updated = await api.request<Template>(`/templates/${target.id}/catalog`, {
      method: 'PUT',
      etag: fresh.etag ?? undefined,
      schema: 'Template',
      ...scopeParam(),
      body: {
        purpose: metaDraft.purpose.trim() || '通用汇报',
        style: metaDraft.style.trim() || '现代简洁',
      },
    })
    inspectedTpl.value = updated.data
    await loadTemplates()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存目录标签失败'
  } finally {
    savingMeta.value = false
  }
}

async function toggleTemplateActive(tpl: Template) {
  savingMeta.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Template>(`/templates/${tpl.id}`, {
      schema: 'Template',
      ...scopeParam(),
    })
    const updated =
      tpl.status === 'inactive'
        ? await api.request<Template>(`/templates/${tpl.id}/activation`, {
            method: 'POST',
            etag: fresh.etag ?? undefined,
            schema: 'Template',
            ...scopeParam(),
          })
        : await api.request<Template>(`/templates/${tpl.id}/deactivation`, {
            method: 'POST',
            idempotencyKey: crypto.randomUUID(),
            etag: fresh.etag ?? undefined,
            schema: 'Template',
            body: { reason: isEn.value ? 'Deactivated by curator' : '管理员手动停用模板' },
            ...scopeParam(),
          })
    inspectedTpl.value = updated.data
    await loadTemplates()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '切换模板状态失败'
  } finally {
    savingMeta.value = false
  }
}

async function deleteTemplate(tpl: Template) {
  savingMeta.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Template>(`/templates/${tpl.id}`, {
      schema: 'Template',
      ...scopeParam(),
    })
    await api.request(`/templates/${tpl.id}`, {
      method: 'DELETE',
      etag: fresh.etag ?? undefined,
      ...scopeParam(),
    })
    inspectedTpl.value = null
    await loadTemplates()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '删除模板失败'
  } finally {
    savingMeta.value = false
  }
}

async function loadTemplates() {
  loading.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(pageSize.value) })
    if (query.value.trim()) params.set('query', query.value.trim())
    const cur = cursors[pageIndex.value]
    if (cur) params.set('cursor', cur)

    if (!session.me) {
      const res = await api.request<TemplateList>(`/public/templates?${params}`, {
        schema: 'TemplateList',
      })
      templates.value = res.data.items
      nextCursor.value = res.data.nextCursor
      totalCount.value = res.data.totalCount ?? null
    } else {
      const res = await api.request<TemplateList>(`/templates?${params}`, {
        schema: 'TemplateList',
        ...scopeParam(),
      })
      templates.value = res.data.items
      nextCursor.value = res.data.nextCursor
      totalCount.value = res.data.totalCount ?? null
    }
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '读取模板画廊失败'
  } finally {
    loading.value = false
  }
}

function resetAndLoad() {
  pageIndex.value = 0
  cursors = [null]
  void loadTemplates()
}

watch(
  () => [session.me?.user.id, activeScope.value],
  () => resetAndLoad()
)

onMounted(() => void loadTemplates())
</script>
