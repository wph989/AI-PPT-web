<template>
  <div class="grid items-start gap-4 lg:grid-cols-[248px_minmax(0,1fr)]" :aria-busy="busy">
    <!-- Left Rail: Cherry Studio Provider Switcher -->
    <aside
      class="flex flex-col rounded-xl border border-border bg-card overflow-hidden"
      :aria-label="translate('服务商导航')"
    >
      <div class="p-2 border-b border-border space-y-2">
        <button
          type="button"
          :aria-current="selectedId === 'all' ? 'page' : undefined"
          :disabled="interactionLocked"
          :class="[
            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50',
            selectedId === 'all'
              ? 'bg-secondary font-semibold text-foreground'
              : 'font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
          ]"
          @click="selectAllModels"
        >
          <span class="flex items-center gap-2 min-w-0">
            <Layers class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="truncate">{{ translate('全部模型') }}</span>
          </span>
          <Badge tone="neutral" class="text-[10px]">{{ translate('总览') }}</Badge>
        </button>

        <div class="flex items-center gap-1.5">
          <div class="relative min-w-0 flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              v-model="providerSearch"
              size="sm"
              clearable
              class="h-7 pl-8 text-[12px]"
              :aria-label="translate('筛选服务商')"
              :placeholder="translate('搜索服务商…')"
            />
          </div>
          <Button
            id="providers-create"
            variant="outline"
            size="icon-xs"
            class="size-7 shrink-0"
            type="button"
            :disabled="!canManage || interactionLocked"
            :aria-label="translate('新增供应商')"
            :title="canManage ? translate('新增服务商') : translate('需要管理权限')"
            @click="openProviderDrawer(null, 'config', $event)"
          >
            <Plus class="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div class="max-h-[calc(100dvh-230px)] min-h-[220px] overflow-y-auto p-1.5 space-y-0.5">
        <p
          v-if="busy && !providers.length"
          class="px-2.5 py-6 text-center text-[12px] text-muted-foreground"
          role="status"
        >
          {{ translate('正在读取服务商…') }}
        </p>
        <p
          v-else-if="!filteredProviders.length"
          class="px-2.5 py-6 text-center text-[12px] text-muted-foreground"
          role="status"
        >
          {{
            providers.length ? translate('无匹配服务商') : translate('暂无服务商，点击右上 + 添加')
          }}
        </p>
        <button
          v-for="item in filteredProviders"
          :key="item.id"
          type="button"
          :aria-current="selectedId === item.id ? 'page' : undefined"
          :disabled="interactionLocked"
          :class="[
            'group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
            selectedId === item.id
              ? 'bg-secondary text-foreground'
              : 'text-foreground/85 hover:bg-secondary/60',
          ]"
          @click="selectProvider(item.id)"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <span
              :class="[
                'flex size-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold tracking-tight',
                selectedId === item.id
                  ? 'border-border-strong bg-card text-foreground'
                  : 'border-border bg-secondary/70 text-muted-foreground',
              ]"
              aria-hidden="true"
            >
              {{ protocolMonogram(item.protocol) }}
            </span>
            <span class="min-w-0">
              <span class="block truncate text-[13px] font-medium leading-tight">
                {{ item.name }}
              </span>
              <span class="block truncate text-[11px] text-muted-foreground leading-tight mt-0.5">
                {{ protocols[item.protocol] }}
              </span>
            </span>
          </span>
          <span
            v-if="item.enabled"
            class="shrink-0 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-success-fg)]"
          >
            ON
          </span>
          <span
            v-else
            class="size-2 shrink-0 rounded-full bg-border-strong"
            :title="translate('已停用')"
          />
        </button>
      </div>
    </aside>

    <!-- Right Detail Studio -->
    <div class="min-w-0 space-y-4">
      <Alert v-if="error || inlineError" tone="error" class="my-0">
        {{ inlineError || error }}
      </Alert>
      <Alert v-if="inlineNotice" tone="info" live-role="status" class="my-0">
        {{ inlineNotice }}
      </Alert>

      <!-- All Models Aggregate View -->
      <template v-if="selectedId === 'all'">
        <AiModels
          :workspace-id="workspaceId"
          :actions="actions"
          @editing="onChildEditing"
          @loading="onChildLoading"
        />
      </template>

      <!-- Selected Provider Detail View -->
      <template v-else-if="activeProvider">
        <Card class="p-4 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2.5 min-w-0">
              <h2 class="text-[15px] font-semibold tracking-tight text-foreground truncate">
                {{ activeProvider.name }}
              </h2>
              <Badge tone="neutral">{{ protocolLabel(activeProvider.protocol) }}</Badge>
              <Badge tone="neutral">
                {{
                  activeProvider.scope === 'personal' ? translate('个人') : translate('团队共享')
                }}
              </Badge>
              <Badge
                :tone="
                  activeProvider.credentialState === 'configured' ||
                  activeProvider.credentialState === 'not_required'
                    ? 'success'
                    : activeProvider.credentialState === 'unreadable'
                      ? 'danger'
                      : 'warning'
                "
              >
                {{ credentialLabels[activeProvider.credentialState] }}
                <template v-if="activeProvider.apiKeyHint">
                  · {{ activeProvider.apiKeyHint }}
                </template>
              </Badge>
              <span class="text-[12px] text-muted-foreground">
                {{ lastTestText(activeProvider.lastTest, translate('不支持连接测试')) }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <label
                class="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-muted-foreground"
              >
                <span>{{
                  activeProvider.enabled ? translate('已启用') : translate('已停用')
                }}</span>
                <Switch
                  :model-value="activeProvider.enabled"
                  :disabled="!manages(activeProvider) || inlineSaving || interactionLocked"
                  :aria-label="translate('启用供应商')"
                  @update:model-value="toggleProviderEnabled"
                />
              </label>
              <Button
                variant="outline"
                size="sm"
                type="button"
                :disabled="!canTest || interactionLocked"
                :title="canTest ? translate('测试服务商连接') : translate('需要测试权限')"
                @click="openProviderDrawer(activeProvider.id, 'test', $event)"
              >
                {{ translate('测试连接') }}
              </Button>
              <RowActionMenu
                :label="translate('{value1} 更多操作', { value1: activeProvider.name })"
                :items="providerMenuItems(activeProvider)"
                @select="(key, ev) => onProviderMenuSelect(activeProvider!, key, ev)"
              />
            </div>
          </div>

          <!-- Compact Inline Credentials & Endpoint Strip -->
          <div
            class="grid gap-3 rounded-lg border border-border bg-secondary/35 p-3.5 lg:grid-cols-2"
          >
            <div v-if="activeProvider.authMode === 'api_key'" class="space-y-1.5 min-w-0">
              <div class="flex items-center justify-between gap-2">
                <label :for="inlineKeyId" class="text-[12px] font-medium text-foreground">
                  {{ translate('API 密钥') }}
                </label>
                <span class="font-mono text-[11px] text-muted-foreground">
                  {{
                    activeProvider.apiKeyHint
                      ? `${translate('当前')} ${activeProvider.apiKeyHint}`
                      : credentialLabels[activeProvider.credentialState]
                  }}
                </span>
              </div>
              <form class="flex items-center gap-2" @submit.prevent="saveInlineApiKey">
                <Input
                  :id="inlineKeyId"
                  v-model="inlineApiKey"
                  size="sm"
                  type="password"
                  show-password
                  maxlength="8192"
                  autocomplete="new-password"
                  :spellcheck="false"
                  :disabled="!manages(activeProvider) || inlineSaving || interactionLocked"
                  :placeholder="translate('输入新密钥覆盖保存…')"
                />
                <Button
                  variant="outline"
                  size="sm"
                  type="submit"
                  class="shrink-0"
                  :disabled="
                    !manages(activeProvider) ||
                    !inlineApiKey.trim() ||
                    inlineSaving ||
                    interactionLocked
                  "
                >
                  {{ translate('保存') }}
                </Button>
              </form>
            </div>
            <div v-else class="space-y-1 min-w-0">
              <span class="text-[12px] font-medium text-foreground">{{
                translate('认证方式')
              }}</span>
              <p class="text-[12px] text-muted-foreground">
                {{ translate('已配置为匿名内网服务连接，无需 API 密钥。') }}
              </p>
            </div>

            <div class="space-y-1.5 min-w-0">
              <div class="flex items-center justify-between gap-2 min-w-0">
                <label :for="inlineUrlId" class="text-[12px] font-medium text-foreground shrink-0">
                  {{ translate('API 地址') }}
                </label>
                <span
                  class="truncate font-mono text-[11px] text-muted-foreground"
                  :title="endpointPreview"
                >
                  {{ endpointPreview }}
                </span>
              </div>
              <form class="flex items-center gap-2" @submit.prevent="saveInlineBaseUrl">
                <Input
                  :id="inlineUrlId"
                  v-model="inlineBaseUrl"
                  size="sm"
                  type="url"
                  required
                  maxlength="2048"
                  :disabled="!manages(activeProvider!) || inlineSaving || interactionLocked"
                  placeholder="https://api.example.com/v1"
                />
                <Button
                  variant="outline"
                  size="sm"
                  type="submit"
                  class="shrink-0"
                  :disabled="
                    !manages(activeProvider!) ||
                    !inlineBaseUrl.trim() ||
                    inlineBaseUrl.trim() === activeProvider!.baseUrl ||
                    inlineSaving ||
                    interactionLocked
                  "
                >
                  {{ translate('更新') }}
                </Button>
              </form>
            </div>
          </div>
        </Card>

        <AiModels
          ref="providerModelsRef"
          :provider="activeProvider"
          :workspace-id="workspaceId"
          :actions="actions"
          @open-catalog="openCatalogDialog"
          @editing="onChildEditing"
          @loading="onChildLoading"
          @changed="loadProviders"
        />
      </template>

      <!-- Empty State When No Provider Exists Yet -->
      <EmptyState
        v-else
        :title="
          !canRead
            ? translate('当前范围没有读取服务商的权限。')
            : busy
              ? translate('正在加载服务商配置…')
              : translate('尚未添加模型服务商')
        "
        :description="
          canManage
            ? translate(
                '添加 OpenAI、Anthropic、Gemini 或任意 OpenAI 兼容接口后，即可一键拉取并启用模型。'
              )
            : undefined
        "
      >
        <template v-if="canManage && !busy" #actions>
          <Button size="sm" type="button" @click="openProviderDrawer(null, 'config', $event)">
            <Plus class="size-3.5" aria-hidden="true" />
            {{ translate('新增服务商') }}
          </Button>
        </template>
      </EmptyState>
    </div>

    <!-- Provider Config / Test / Delete Drawer -->
    <AiProviderEditor
      v-if="drawerOpen"
      :key="drawerProviderId ?? 'new'"
      :provider-id="drawerProviderId"
      :mode="drawerMode"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="closeProviderDrawer"
      @changed="onProviderDrawerChanged"
    />

    <!-- Full-Width Remote Model Catalog Pull Modal -->
    <Dialog
      v-if="catalogDialogOpen && activeProvider"
      :open="catalogDialogOpen"
      :trigger="catalogTrigger"
      :labelledby="catalogDialogTitleId"
      :close-disabled="catalogPending"
      close-on-outside
      class="max-w-[780px]"
      @dismiss="closeCatalogDialog"
    >
      <div class="space-y-4">
        <div class="flex items-center justify-between gap-3 border-b border-border pb-3">
          <div class="flex items-center gap-2 min-w-0">
            <DialogTitle
              :id="catalogDialogTitleId"
              class="text-[15px] font-semibold tracking-tight text-foreground truncate"
            >
              {{ activeProvider.name }} · {{ translate('拉取模型') }}
            </DialogTitle>
            <Badge tone="neutral">{{ protocolLabel(activeProvider.protocol) }}</Badge>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            :disabled="catalogPending"
            :aria-label="translate('关闭拉取模型窗口')"
            @click="closeCatalogDialog"
          >
            <X class="size-4" aria-hidden="true" />
          </Button>
        </div>

        <AiCatalogImport
          :provider="activeProvider"
          :etag="catalogProviderEtag"
          :workspace-id="workspaceId"
          :can-manage="manages(activeProvider)"
          :blocked="inlineSaving"
          :existing-keys="existingModelKeys"
          @pending="catalogPending = $event"
          @imported="onCatalogImported"
          @refreshed="onCatalogProviderRefreshed"
        />
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, ref, useId, watch } from 'vue'
import { DialogTitle } from 'reka-ui'
import { Layers, Plus, Search, X } from '@lucide/vue'
import type {
  AiModelList,
  AiProvider,
  AiProviderList,
  AiProviderPatch,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Switch from '@/components/ui/Switch.vue'
import { api } from '../shared/api'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import { useAiAccess } from './ai-access'
import { credentialLabels, lastTestText, protocols } from './ai-labels'
import { buildEndpointPreview } from './ai-model-kinds'
import AiCatalogImport from './AiCatalogImport.vue'
import AiModels from './AiModels.vue'
import AiProviderEditor from './AiProviderEditor.vue'
import { translate } from './messages'

type DrawerMode = 'config' | 'test' | 'catalog' | 'delete'

const props = withDefaults(
  defineProps<{
    workspaceId: string | null
    actions: string[]
    initialSelection?: 'provider' | 'all'
  }>(),
  {
    initialSelection: 'provider',
  }
)

const emit = defineEmits<{
  editing: [boolean]
  loading: [boolean]
  selectMode: ['providers' | 'models']
}>()

const { canRead, canManage, canTest, manages } = useAiAccess(() => props.actions)

const providers = ref<AiProvider[]>([])
const busy = ref(false)
const error = ref('')
const providerSearch = ref('')
const selectedId = ref<string>(props.initialSelection === 'all' ? 'all' : '')

const inlineApiKey = ref('')
const inlineBaseUrl = ref('')
const inlineSaving = ref(false)
const inlineError = ref('')
const inlineNotice = ref('')
const inlineKeyId = useId()
const inlineUrlId = useId()

const drawerOpen = ref(false)
const drawerProviderId = ref<string | null>(null)
const drawerMode = ref<DrawerMode>('config')
let drawerTrigger: HTMLElement | null = null

const catalogDialogOpen = ref(false)
const catalogPending = ref(false)
const catalogProviderEtag = ref<string | null>(null)
const catalogTrigger = ref<HTMLElement | null>(null)
const catalogDialogTitleId = useId()
const providerExistingKeys = ref<string[]>([])

const childEditing = ref(false)
const childLoading = ref(false)
const providerModelsRef = ref<InstanceType<typeof AiModels> | null>(null)

const interactionLocked = computed(
  () => drawerOpen.value || catalogDialogOpen.value || childEditing.value || inlineSaving.value
)

watch(
  () => drawerOpen.value || catalogDialogOpen.value || childEditing.value,
  (val) => emit('editing', val)
)
watch(
  () => busy.value || childLoading.value,
  (val) => emit('loading', val)
)

const filteredProviders = computed(() => {
  const q = providerSearch.value.trim().toLowerCase()
  if (!q) return providers.value
  return providers.value.filter(
    (item) =>
      item.name.toLowerCase().includes(q) ||
      item.baseUrl.toLowerCase().includes(q) ||
      protocols[item.protocol].toLowerCase().includes(q)
  )
})

const activeProvider = computed(() =>
  selectedId.value && selectedId.value !== 'all'
    ? (providers.value.find((item) => item.id === selectedId.value) ?? null)
    : null
)

const endpointPreview = computed(() =>
  activeProvider.value
    ? buildEndpointPreview(
        activeProvider.value.protocol,
        inlineBaseUrl.value || activeProvider.value.baseUrl
      )
    : ''
)

const existingModelKeys = computed(() => {
  const keys = new Set(providerExistingKeys.value)
  for (const m of providerModelsRef.value?.items ?? []) keys.add(m.modelKey)
  return [...keys]
})

watch(
  () => props.initialSelection,
  (mode) => {
    if (interactionLocked.value) return
    if (mode === 'all') {
      selectedId.value = 'all'
    } else if (selectedId.value === 'all') {
      selectedId.value = providers.value[0]?.id ?? ''
    }
  }
)

watch(
  activeProvider,
  (provider) => {
    inlineApiKey.value = ''
    inlineBaseUrl.value = provider?.baseUrl ?? ''
    inlineError.value = ''
    inlineNotice.value = ''
  },
  { immediate: true }
)

function protocolLabel(protocol: AiProvider['protocol']): string {
  return protocols[protocol]
}

function protocolMonogram(protocol: AiProvider['protocol']): string {
  if (protocol === 'openai') return 'OA'
  if (protocol === 'anthropic') return 'AN'
  if (protocol === 'gemini') return 'GM'
  if (protocol === 'rerank_http') return 'RK'
  return 'API'
}

function selectAllModels() {
  if (interactionLocked.value) return
  selectedId.value = 'all'
  emit('selectMode', 'models')
}

function selectProvider(id: string) {
  if (interactionLocked.value) return
  selectedId.value = id
  emit('selectMode', 'providers')
}

function onChildEditing(val: boolean) {
  childEditing.value = val
}

function onChildLoading(val: boolean) {
  childLoading.value = val
}

async function loadProviders() {
  if (!canRead.value) {
    providers.value = []
    return
  }
  busy.value = true
  error.value = ''
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const all: AiProvider[] = []
    let cursor: string | null = null
    do {
      const params = new URLSearchParams({ limit: '100' })
      if (cursor) params.set('cursor', cursor)
      const page = (
        await api.request<AiProviderList>(`/ai/providers?${params}`, {
          schema: 'AiProviderList',
          ...scope,
        })
      ).data
      all.push(...page.items)
      cursor = page.nextCursor
    } while (cursor && all.length < 500)
    providers.value = all

    if (props.initialSelection === 'all' && selectedId.value === 'all') {
      return
    }
    if (
      !selectedId.value ||
      (selectedId.value !== 'all' && !all.some((p) => p.id === selectedId.value))
    ) {
      selectedId.value = props.initialSelection === 'all' ? 'all' : (all[0]?.id ?? '')
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : translate('供应商读取失败')
  } finally {
    busy.value = false
  }
}

watch([() => props.workspaceId, canRead], ([ws], [prevWs]) => {
  if (ws !== prevWs) {
    providerSearch.value = ''
    providers.value = []
    if (selectedId.value !== 'all') selectedId.value = ''
  }
  void loadProviders()
})

async function patchActiveProvider(patch: AiProviderPatch, successMsg: string) {
  const target = activeProvider.value
  if (!target || !manages(target) || inlineSaving.value) return
  inlineSaving.value = true
  inlineError.value = ''
  inlineNotice.value = ''
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const fresh = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      schema: 'AiProvider',
      ...scope,
    })
    if (!fresh.etag) throw new Error(translate('未能获取服务商版本号'))
    const saved = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      method: 'PATCH',
      body: patch,
      etag: fresh.etag,
      schema: 'AiProvider',
      ...scope,
    })
    providers.value = providers.value.map((p) => (p.id === saved.data.id ? saved.data : p))
    inlineApiKey.value = ''
    inlineBaseUrl.value = saved.data.baseUrl
    inlineNotice.value = successMsg
    await providerModelsRef.value?.reload()
  } catch (failure) {
    inlineError.value = failure instanceof Error ? failure.message : translate('保存服务商配置失败')
  } finally {
    inlineSaving.value = false
  }
}

function toggleProviderEnabled(nextEnabled: boolean) {
  void patchActiveProvider(
    { enabled: nextEnabled },
    nextEnabled ? translate('服务商已启用。') : translate('服务商已停用。')
  )
}

function saveInlineApiKey() {
  const key = inlineApiKey.value.trim()
  if (!key) return
  void patchActiveProvider({ apiKey: key }, translate('API 密钥已加密保存。'))
}

function saveInlineBaseUrl() {
  const url = inlineBaseUrl.value.trim()
  if (!url || url === activeProvider.value?.baseUrl) return
  void patchActiveProvider({ baseUrl: url }, translate('API 地址已更新。'))
}

function providerMenuItems(provider: AiProvider): RowActionItem[] {
  const own = manages(provider)
  return [
    {
      key: 'config',
      label: own ? translate('编辑连接与共享') : translate('查看连接配置'),
      disabled: interactionLocked.value,
    },
    {
      key: 'catalog',
      label: translate('拉取远程模型'),
      disabled: interactionLocked.value || !provider.enabled,
    },
    {
      key: 'delete',
      label: translate('删除服务商'),
      danger: true,
      separatorBefore: true,
      disabled: interactionLocked.value || !own,
    },
  ]
}

function onProviderMenuSelect(
  provider: AiProvider,
  key: string,
  origin: Event | HTMLElement | null
) {
  if (key === 'catalog') {
    void openCatalogDialog(origin)
    return
  }
  openProviderDrawer(provider.id, key as DrawerMode, origin)
}

function openProviderDrawer(
  id: string | null,
  mode: DrawerMode,
  origin: Event | HTMLElement | null
) {
  if (drawerOpen.value) return
  drawerTrigger = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
  drawerProviderId.value = id
  drawerMode.value = mode
  drawerOpen.value = true
}

async function closeProviderDrawer() {
  drawerOpen.value = false
  drawerProviderId.value = null
  await nextTick()
  if (drawerTrigger?.isConnected && !(drawerTrigger as HTMLButtonElement).disabled) {
    drawerTrigger.focus()
  } else {
    document.getElementById('providers-create')?.focus()
  }
}

async function onProviderDrawerChanged() {
  const prevCount = providers.value.length
  await loadProviders()
  if (providers.value.length > prevCount && providers.value[0]) {
    selectedId.value = providers.value[0].id
    emit('selectMode', 'providers')
  }
  await providerModelsRef.value?.reload()
}

async function loadExistingKeysForProvider(providerId: string) {
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const keys: string[] = []
    let cursor: string | null = null
    do {
      const params = new URLSearchParams({ providerId, limit: '100' })
      if (cursor) params.set('cursor', cursor)
      const page = (
        await api.request<AiModelList>(`/ai/models?${params}`, {
          schema: 'AiModelList',
          ...scope,
        })
      ).data
      for (const m of page.items) keys.push(m.modelKey)
      cursor = page.nextCursor
    } while (cursor && keys.length < 1000)
    providerExistingKeys.value = keys
  } catch {
    providerExistingKeys.value = []
  }
}

async function openCatalogDialog(origin: Event | HTMLElement | null) {
  const target = activeProvider.value
  if (!target || catalogDialogOpen.value) return
  catalogTrigger.value =
    origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
  catalogProviderEtag.value = null
  catalogDialogOpen.value = true
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  void loadExistingKeysForProvider(target.id)
  try {
    const fresh = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      schema: 'AiProvider',
      ...scope,
    })
    catalogProviderEtag.value = fresh.etag
    providers.value = providers.value.map((p) => (p.id === fresh.data.id ? fresh.data : p))
  } catch {
    // 交由弹窗内部刷新逻辑提示
  }
}

function closeCatalogDialog() {
  if (catalogPending.value) return
  catalogDialogOpen.value = false
}

function onCatalogProviderRefreshed(provider: AiProvider, etag: string | null) {
  catalogProviderEtag.value = etag
  providers.value = providers.value.map((p) => (p.id === provider.id ? provider : p))
}

async function onCatalogImported() {
  if (activeProvider.value) void loadExistingKeysForProvider(activeProvider.value.id)
  await providerModelsRef.value?.reload()
}

let shownBefore = false
onMounted(() => void loadProviders())
onActivated(() => {
  if (shownBefore) void loadProviders()
  shownBefore = true
})
</script>
