<template>
  <div class="flex h-full min-h-0 flex-col lg:flex-row">
    <!-- Left Provider Rail (Cherry Studio / Cursor Style) -->
    <aside
      class="flex w-full shrink-0 flex-col border-b border-border bg-secondary/25 p-3 lg:w-[216px] lg:border-r lg:border-b-0"
    >
      <div class="flex items-center gap-1.5 pb-2.5">
        <div class="relative flex-1">
          <Search
            class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            v-model="providerQuery"
            :aria-label="isEn ? 'Filter providers' : '搜索服务商'"
            type="search"
            :placeholder="isEn ? 'Filter providers…' : '搜索服务商…'"
            class="h-7.5 w-full rounded-lg border border-border bg-card pl-7.5 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground"
          />
        </div>
        <button
          type="button"
          :title="isEn ? 'Add Provider' : '新增服务商'"
          :aria-label="isEn ? 'Add Provider' : '新增服务商'"
          class="btn-aurora inline-flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-lg"
          @click="openCreateProvider()"
        >
          <Plus class="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div class="workspace-scroll-region min-h-0 flex-1 space-y-1 overflow-y-auto p-0.5">
        <div v-if="loadingProviders && !providers.length" class="space-y-1.5 py-2">
          <Skeleton v-for="i in 4" :key="i" class="h-10 w-full rounded-lg" />
        </div>

        <div
          v-else-if="!filteredProviders.length"
          class="py-8 text-center text-[12px] text-muted-foreground"
        >
          {{ isEn ? 'No providers yet' : '暂无服务商，点击右上 + 添加' }}
        </div>

        <button
          v-for="item in filteredProviders"
          :key="item.id"
          type="button"
          :class="[
            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-all',
            selectedProviderId === item.id
              ? 'bg-card text-foreground shadow-2xs ring-1 ring-black/[0.07] dark:ring-white/[0.1]'
              : 'text-foreground/80 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]',
          ]"
          :aria-pressed="selectedProviderId === item.id"
          @click="selectedProviderId = item.id"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <span
              :class="[
                'grid size-7 shrink-0 place-items-center rounded-lg text-[10.5px] font-bold tracking-tight text-white shadow-2xs',
                providerAvatarColor(item.protocol, item.name),
              ]"
            >
              {{ providerMonogram(item.protocol, item.name) }}
            </span>
            <span class="min-w-0">
              <span class="block truncate text-[12.5px] font-semibold leading-tight">
                {{ item.name }}
              </span>
              <span class="mt-0.5 block truncate text-[10.5px] text-muted-foreground leading-tight">
                {{ protocolName(item.protocol) }}
              </span>
            </span>
          </span>

          <span
            v-if="item.enabled"
            class="size-2 shrink-0 rounded-full bg-emerald-500 ring-3 ring-emerald-500/18"
            :title="isEn ? 'Enabled' : '已启用'"
          />
          <span
            v-else
            class="size-2 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-600"
            :title="isEn ? 'Disabled' : '已停用'"
          />
        </button>
      </div>
    </aside>

    <!-- Right Provider Studio -->
    <div class="workspace-scroll-region min-w-0 flex-1 space-y-4 overflow-y-auto p-5">
      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>
      <Alert v-if="activeProvider && !canTestAi" tone="info" class="my-0">
        {{
          isEn
            ? 'Model tests require both AI use and test permissions. Ask a workspace administrator to grant ai.use and ai.test.'
            : '模型测试需要同时具备 AI 使用和测试权限（ai.use、ai.test），请管理员在当前工作区角色权限中开启。'
        }}
      </Alert>
      <Alert v-if="visibleTestFeedback" :tone="visibleTestFeedback.tone" class="my-0">
        <span class="font-medium">{{ visibleTestFeedback.name }}</span>
        <span class="ms-2">{{ visibleTestFeedback.text }}</span>
      </Alert>

      <template v-if="activeProvider">
        <!-- Provider Header Strip -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <span
              :class="[
                'grid size-8 shrink-0 place-items-center rounded-lg text-[11px] font-bold text-white shadow-xs',
                providerAvatarColor(activeProvider.protocol, activeProvider.name),
              ]"
            >
              {{ providerMonogram(activeProvider.protocol, activeProvider.name) }}
            </span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="truncate text-[15px] font-semibold tracking-tight text-foreground">
                  {{ activeProvider.name }}
                </h3>
                <CapabilityBadge tone="zinc">
                  {{ protocolName(activeProvider.protocol) }}
                </CapabilityBadge>
                <CapabilityBadge
                  :tone="
                    activeProvider.credentialState === 'configured' ||
                    activeProvider.credentialState === 'not_required'
                      ? 'emerald'
                      : 'amber'
                  "
                  dot
                >
                  {{ credentialStatusText(activeProvider) }}
                </CapabilityBadge>
              </div>
              <p class="mt-1 text-xs text-muted-foreground">
                {{
                  lastTestText(
                    activeProvider.lastTest,
                    isEn ? 'Catalog test unavailable' : '不支持目录测试'
                  )
                }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              class="h-7.5 text-[12px]"
              :disabled="!canManageActiveProvider"
              @click="openEditProvider()"
            >
              <Pencil class="size-3.5" aria-hidden="true" />
              {{ isEn ? 'Edit' : '编辑配置' }}
            </Button>

            <label
              class="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-muted-foreground"
            >
              <span>{{
                activeProvider.enabled ? (isEn ? 'ON' : '启用') : isEn ? 'OFF' : '停用'
              }}</span>
              <Switch
                :model-value="activeProvider.enabled"
                :disabled="savingProvider || !canManageActiveProvider"
                @update:model-value="patchProvider({ enabled: $event })"
              />
            </label>

            <Button
              variant="outline"
              size="sm"
              class="h-7.5 text-[12px]"
              :disabled="
                !canTestAi || !!currentTest?.pending || activeProvider.protocol === 'rerank_http'
              "
              :title="
                !canTestAi
                  ? isEn
                    ? 'Requires ai.use and ai.test permissions'
                    : '需要 ai.use 和 ai.test 权限'
                  : activeProvider.protocol === 'rerank_http'
                    ? isEn
                      ? 'Connection test is not available for this protocol'
                      : '此协议不支持服务商级连通测试'
                    : undefined
              "
              @click="testConnection()"
            >
              <Zap class="size-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {{
                testingProvider
                  ? isEn
                    ? 'Testing…'
                    : '测试中…'
                  : isEn
                    ? 'Check Connection'
                    : '连通测试'
              }}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              class="h-7.5 px-2 text-[12px] text-destructive hover:bg-destructive/10"
              :aria-label="isEn ? 'Delete provider' : '删除服务商'"
              :title="isEn ? 'Delete provider' : '删除服务商'"
              :disabled="!canManageActiveProvider"
              @click="deleteActiveProvider()"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <!-- Compact 2-Column Connection Config Card with Spotlight & Aurora Tint -->
        <div
          v-spotlight
          class="grid gap-4 rounded-xl border border-border bg-secondary/35 p-4 md:grid-cols-2"
        >
          <div v-if="activeProvider.authMode === 'api_key'" class="space-y-1.5 min-w-0">
            <div class="flex items-center justify-between text-[12px]">
              <span class="font-medium text-foreground">API Key</span>
              <span class="font-mono text-[11px] text-muted-foreground">
                {{
                  activeProvider.apiKeyHint
                    ? `${isEn ? 'Saved:' : '当前'} ${activeProvider.apiKeyHint}`
                    : isEn
                      ? 'Not configured'
                      : '未配置密钥'
                }}
              </span>
            </div>
            <form class="flex items-center gap-1.5" @submit.prevent="saveInlineKey">
              <Input
                v-model="apiKeyDraft"
                :aria-label="isEn ? 'New API key' : '新 API 密钥'"
                size="sm"
                type="password"
                show-password
                autocomplete="new-password"
                :placeholder="isEn ? 'Paste new API key…' : '粘贴新 API 密钥覆盖保存…'"
              />
              <Button
                variant="outline"
                size="sm"
                type="submit"
                class="shrink-0"
                :disabled="savingProvider || !canManageActiveProvider || !apiKeyDraft.trim()"
              >
                {{ isEn ? 'Save' : '保存' }}
              </Button>
            </form>
          </div>
          <div v-else class="flex flex-col justify-center space-y-1">
            <span class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Authentication' : '认证模式' }}
            </span>
            <span class="text-[12px] text-muted-foreground">
              {{ isEn ? 'Internal endpoint (no API key required)' : '免密钥内网推理端点' }}
            </span>
          </div>

          <div class="space-y-1.5 min-w-0">
            <div class="flex items-center justify-between gap-2 text-[12px]">
              <span class="shrink-0 font-medium text-foreground">
                {{ isEn ? 'API Host / URL' : 'API 根地址' }}
              </span>
              <span
                class="truncate font-mono text-[10.5px] text-muted-foreground"
                :title="endpointPreview"
              >
                {{ endpointPreview }}
              </span>
            </div>
            <form class="flex items-center gap-1.5" @submit.prevent="saveInlineUrl">
              <Input
                v-model="baseUrlDraft"
                :aria-label="isEn ? 'API base URL' : 'API 根地址'"
                size="sm"
                type="url"
                required
                placeholder="https://api.openai.com/v1"
              />
              <Button
                variant="outline"
                size="sm"
                type="submit"
                class="shrink-0"
                :disabled="
                  savingProvider ||
                  !canManageActiveProvider ||
                  !baseUrlDraft.trim() ||
                  baseUrlDraft.trim() === activeProvider?.baseUrl
                "
              >
                {{ isEn ? 'Update' : '更新' }}
              </Button>
            </form>
          </div>
        </div>

        <!-- Models Section Header + Search + Actions -->
        <div class="space-y-3 pt-1">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <h4 class="text-[13.5px] font-semibold text-foreground">
                {{ isEn ? 'Registered Models' : '已登记模型' }}
              </h4>
              <div
                class="inline-flex items-center rounded-lg border border-border bg-secondary/55 p-0.5"
              >
                <button
                  v-for="kt in kindTabs"
                  :key="kt.value"
                  :aria-pressed="modelKindFilter === kt.value"
                  type="button"
                  :class="[
                    'h-6 cursor-pointer rounded-md px-2 text-[11.5px] font-medium transition-colors',
                    modelKindFilter === kt.value
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  ]"
                  @click="
                    () => {
                      modelKindFilter = kt.value
                      resetModelPages()
                    }
                  "
                >
                  {{ kt.label }}
                </button>
              </div>
            </div>

            <div class="flex w-full flex-wrap items-center gap-2">
              <div class="relative min-w-36 flex-1">
                <Search
                  class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  v-model="modelSearch"
                  :aria-label="isEn ? 'Filter models' : '筛选模型'"
                  type="search"
                  :placeholder="isEn ? 'Search models…' : '筛选模型…'"
                  class="h-7.5 w-full rounded-lg border border-border bg-card pl-7.5 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground"
                  @keydown.enter="resetModelPages()"
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                class="h-7.5 text-[12px]"
                @click="openManualModelModal()"
              >
                <Plus class="size-3.5" aria-hidden="true" />
                {{ isEn ? 'Add' : '手动添加' }}
              </Button>

              <Button
                size="sm"
                class="h-7.5 text-[12px]"
                :disabled="!activeProvider?.enabled"
                :title="
                  !activeProvider?.enabled
                    ? isEn
                      ? 'Enable provider first'
                      : '请先开启服务商再拉取目录'
                    : undefined
                "
                @click="catalogOpen = true"
              >
                <DownloadCloud class="size-3.5" aria-hidden="true" />
                {{ isEn ? 'Fetch Catalog' : '拉取模型目录' }}
              </Button>
            </div>
          </div>

          <!-- Models Data Table -->
          <div v-if="loadingModels && !models.length" class="space-y-2">
            <Skeleton v-for="i in 4" :key="i" class="h-11 w-full rounded-lg" />
          </div>

          <div
            v-else-if="!models.length"
            class="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/20 py-10 text-center"
          >
            <p class="text-[13px] font-medium text-foreground">
              {{
                modelSearch || modelKindFilter
                  ? isEn
                    ? 'No matching models'
                    : '当前筛选下没有匹配的模型'
                  : isEn
                    ? 'No models registered under this provider yet'
                    : '该服务商暂未添加模型'
              }}
            </p>
            <p class="mt-1 text-[12px] text-muted-foreground">
              {{
                isEn
                  ? 'Click "Fetch Catalog" to browse all remote models with search & pagination.'
                  : '点击右上角「拉取模型目录」一键全量拉取、分页检索并勾选启用。'
              }}
            </p>
          </div>

          <div v-else class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Model' : '模型名称与标识' }}</th>
                  <th class="w-48">{{ isEn ? 'Capabilities' : '类型与能力' }}</th>
                  <th class="w-24 text-right">{{ isEn ? 'Enabled' : '启用' }}</th>
                  <th class="w-24 text-right">{{ isEn ? 'Actions' : '操作' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in models" :key="m.id">
                  <td>
                    <div class="min-w-0">
                      <div class="font-medium text-foreground">{{ m.displayName }}</div>
                      <div class="font-mono text-[11.5px] text-muted-foreground break-all">
                        {{ m.modelKey }}
                      </div>
                      <div
                        class="mt-1 text-[11px]"
                        :class="
                          m.lastTest?.stale ||
                          ['invalidated', 'expired'].includes(m.lastTest?.validity.state ?? '')
                            ? 'text-muted-foreground'
                            : m.lastTest?.status === 'failed'
                              ? 'text-destructive'
                              : m.lastTest?.status === 'succeeded'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-muted-foreground'
                        "
                      >
                        {{ lastTestText(m.lastTest, isEn ? 'Unsupported' : '不支持此项测试') }}
                        <span v-if="m.lastTest?.error"> · {{ m.lastTest.error.message }}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="flex flex-wrap items-center gap-1">
                      <CapabilityBadge
                        :tone="
                          m.kind === 'embedding' ? 'emerald' : m.kind === 'rerank' ? 'rose' : 'zinc'
                        "
                      >
                        {{
                          m.kind === 'embedding'
                            ? isEn
                              ? 'Embed'
                              : '向量'
                            : m.kind === 'rerank'
                              ? isEn
                                ? 'Rerank'
                                : '重排'
                              : isEn
                                ? 'Chat'
                                : '对话'
                        }}
                      </CapabilityBadge>
                      <CapabilityBadge v-if="m.capabilities.includes('image_input')" tone="sky">
                        {{ isEn ? 'Vision' : '视觉' }}
                      </CapabilityBadge>
                      <CapabilityBadge v-if="m.capabilities.includes('tool_calling')" tone="amber">
                        {{ isEn ? 'Tools' : '工具' }}
                      </CapabilityBadge>
                      <CapabilityBadge
                        v-if="m.capabilities.includes('structured_output')"
                        tone="violet"
                      >
                        JSON
                      </CapabilityBadge>
                    </div>
                  </td>
                  <td class="text-right">
                    <div class="inline-flex justify-end">
                      <Switch
                        :aria-label="(isEn ? 'Enable model ' : '启用模型 ') + m.displayName"
                        :model-value="m.enabled"
                        :disabled="togglingModelId === m.id"
                        @update:model-value="toggleModelEnabled(m, $event)"
                      />
                    </div>
                  </td>
                  <td class="text-right">
                    <div class="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        :aria-label="
                          (isEn ? 'Test capabilities for ' : '测试模型能力：') + m.displayName
                        "
                        :disabled="!canTestAi || !!currentTest?.pending"
                        :title="
                          canTestAi
                            ? isEn
                              ? `Test capabilities for ${m.displayName}`
                              : `测试模型能力：${m.displayName}`
                            : isEn
                              ? 'Requires ai.use and ai.test permissions'
                              : '需要 ai.use 和 ai.test 权限'
                        "
                        class="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-md px-2 text-[11.5px] whitespace-nowrap font-medium text-muted-foreground transition-colors hover:bg-blue-500/10 hover:text-blue-700 disabled:opacity-45 dark:hover:text-blue-300"
                        @click="testConnection(m)"
                      >
                        {{
                          testingModelId === m.id
                            ? isEn
                              ? 'Testing…'
                              : '测试中…'
                            : isEn
                              ? 'Test'
                              : '测试'
                        }}
                      </button>
                      <button
                        type="button"
                        :title="isEn ? 'Delete model' : '移除模型'"
                        class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        @click="deleteModel(m)"
                      >
                        <Trash2 class="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <PaginationBar
            :page="modelPageIndex + 1"
            :page-size="modelPageSize"
            :total="modelTotal"
            :has-next="!!modelNextCursor"
            :disabled="loadingModels"
            always-show
            @update:pageSize="
              (s) => {
                modelPageSize = s
                resetModelPages()
              }
            "
            @first="
              () => {
                modelPageIndex = 0
                loadModels()
              }
            "
            @prev="
              () => {
                if (modelPageIndex > 0) {
                  modelPageIndex -= 1
                  loadModels()
                }
              }
            "
            @next="
              () => {
                if (modelNextCursor) {
                  modelCursors[modelPageIndex + 1] = modelNextCursor
                  modelPageIndex += 1
                  loadModels()
                }
              }
            "
          />
        </div>
      </template>

      <!-- Empty State When No Provider Selected -->
      <div
        v-else-if="!loadingProviders"
        class="flex flex-1 flex-col items-center justify-center py-16 text-center"
      >
        <div
          class="grid size-11 place-items-center rounded-xl border border-border bg-secondary/50 text-muted-foreground"
        >
          <Cpu class="size-5" aria-hidden="true" />
        </div>
        <h3 class="mt-3 text-[14px] font-semibold text-foreground">
          {{ isEn ? 'Connect Your First AI Model Provider' : '连接你的第一个 AI 模型服务商' }}
        </h3>
        <p class="mt-1 max-w-sm text-[12.5px] text-muted-foreground">
          {{
            isEn
              ? 'Supports OpenAI, Anthropic, Gemini, DeepSeek, Ollama, vLLM, and any OpenAI-compatible API.'
              : '支持 OpenAI、Anthropic、Gemini、DeepSeek 及任意 OpenAI 兼容聚合接口。'
          }}
        </p>
        <Button size="sm" class="mt-4" @click="openCreateProvider()">
          <Plus class="size-3.5" aria-hidden="true" />
          {{ isEn ? 'Add Provider' : '新增服务商' }}
        </Button>
      </div>
    </div>

    <ProviderEditDialog
      :open="editProviderOpen"
      :provider="activeProvider"
      :saving="savingProvider"
      :is-en="isEn"
      :protocol-name="activeProvider ? protocolName(activeProvider.protocol) : ''"
      @dismiss="editProviderOpen = false"
      @save="submitEditProvider"
    />

    <!-- Create Provider Clean Modal -->
    <Dialog
      v-if="createProviderOpen"
      :open="createProviderOpen"
      :title="isEn ? 'Add AI Provider' : '新增模型服务商'"
      show-close
      class="max-w-[460px]"
      @dismiss="createProviderOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateProvider">
        <div class="space-y-1">
          <label :for="`${formId}-provider-name`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Provider Name' : '服务商名称' }}
          </label>
          <Input
            :id="`${formId}-provider-name`"
            v-model="newProvider.name"
            autofocus
            required
            maxlength="80"
            :placeholder="
              isEn ? 'e.g. OpenAI / SiliconFlow / Mint API' : '例如：OpenAI / 硅基流动 / 薄荷聚合'
            "
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label
              :for="`${formId}-provider-protocol`"
              class="text-[12px] font-medium text-foreground"
            >
              {{ isEn ? 'Protocol' : '接口协议' }}
            </label>
            <select
              :id="`${formId}-provider-protocol`"
              v-model="newProvider.protocol"
              class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-foreground"
              @change="onNewProtocolChange()"
            >
              <option value="openai_compatible">
                {{ isEn ? 'OpenAI Compatible' : 'OpenAI 兼容接口' }}
              </option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Google Gemini</option>
              <option value="rerank_http">Rerank HTTP</option>
            </select>
          </div>

          <div class="space-y-1">
            <label :for="`${formId}-provider-auth`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Auth Mode' : '认证方式' }}
            </label>
            <select
              :id="`${formId}-provider-auth`"
              v-model="newProvider.authMode"
              class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-foreground"
            >
              <option value="api_key">API Key</option>
              <option value="none">{{ isEn ? 'None (Internal)' : '无需密钥（内网）' }}</option>
            </select>
          </div>
        </div>

        <div class="space-y-1">
          <label :for="`${formId}-provider-url`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'API Base URL' : 'API 根地址' }}
          </label>
          <Input
            :id="`${formId}-provider-url`"
            v-model="newProvider.baseUrl"
            type="url"
            required
            placeholder="https://api.openai.com/v1"
          />
        </div>

        <div v-if="newProvider.authMode === 'api_key'" class="space-y-1">
          <label :for="`${formId}-provider-key`" class="text-[12px] font-medium text-foreground"
            >API Key</label
          >
          <Input
            :id="`${formId}-provider-key`"
            v-model="newProvider.apiKey"
            type="password"
            show-password
            autocomplete="new-password"
            placeholder="sk-..."
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" @click="createProviderOpen = false">
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button type="submit" :disabled="savingProvider || !newProvider.name.trim()">
            {{ savingProvider ? (isEn ? 'Saving…' : '创建中…') : isEn ? 'Create' : '创建连接' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <!-- Manual Add Model Modal -->
    <Dialog
      v-if="manualModelOpen && activeProvider"
      :open="manualModelOpen"
      :title="isEn ? 'Add Model Manually' : '手动登记模型'"
      show-close
      class="max-w-[440px]"
      @dismiss="manualModelOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitManualModel">
        <div class="space-y-1">
          <label :for="`${formId}-model-key`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Model ID (modelKey)' : '模型标识 (Model ID)' }}
          </label>
          <Input
            :id="`${formId}-model-key`"
            v-model="manualDraft.modelKey"
            autofocus
            required
            placeholder="gpt-4o / deepseek-chat / bge-m3"
          />
        </div>

        <div class="space-y-1">
          <label :for="`${formId}-model-name`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Display Name' : '显示名称（可选）' }}
          </label>
          <Input
            :id="`${formId}-model-name`"
            v-model="manualDraft.displayName"
            :placeholder="manualDraft.modelKey || 'GPT-4o'"
          />
        </div>

        <div class="space-y-1">
          <label :for="`${formId}-model-kind`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Model Kind' : '模型用途分类' }}
          </label>
          <select
            :id="`${formId}-model-kind`"
            v-model="manualDraft.kind"
            class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-foreground"
          >
            <option value="language">{{ isEn ? 'Chat / Generation' : '对话与生成模型' }}</option>
            <option value="embedding">{{ isEn ? 'Embedding' : '文本向量化模型' }}</option>
            <option value="rerank">{{ isEn ? 'Rerank' : '检索重排模型' }}</option>
          </select>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" @click="manualModelOpen = false">
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button type="submit" :disabled="savingModel || !manualDraft.modelKey.trim()">
            {{ isEn ? 'Add & Enable' : '添加并启用' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <!-- Remote Model Catalog Full-Pagination Modal -->
    <RemoteCatalogModal
      v-if="catalogOpen && activeProvider"
      :open="catalogOpen"
      :provider="activeProvider"
      :workspace-id="workspaceId"
      :existing-model-keys="allProviderModelKeys"
      @close="catalogOpen = false"
      @imported="onCatalogImported"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Cpu, DownloadCloud, Pencil, Plus, Search, Trash2, Zap } from '@lucide/vue'
import type {
  Accepted,
  AiModel,
  AiModelInput,
  AiModelList,
  AiModelPatch,
  AiProvider,
  AiProviderInput,
  AiProviderList,
  AiProviderPatch,
  Task,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { useLocale } from '@/modules/i18n'
import {
  buildEndpointPreview,
  inferCatalogDraft,
  kindDefaults,
  testCapabilityOf,
} from '@/modules/settings/ai-model-kinds'
import { api } from '@/modules/shared/api'
import { useAiAccess } from '@/modules/settings/ai-access'
import { useSession } from '@/modules/identity/session'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import { lastTestText } from '@/modules/settings/ai-labels'
import { aiTestFeedback, aiTestResult } from '@/modules/settings/ai-test-feedback'
import { settledTaskStates } from '@/modules/tasks/task-labels'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'
import ProviderEditDialog from './ProviderEditDialog.vue'
import RemoteCatalogModal from './RemoteCatalogModal.vue'

const { activeScope } = useWorkspaceScope()
const session = useSession()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const formId = useId()
const workspaceId = computed(() => (activeScope.value === 'personal' ? null : activeScope.value))
const scopeActions = computed(() =>
  workspaceId.value
    ? (session.workspaces.find((workspace) => workspace.id === workspaceId.value)?.actions ?? [])
    : (session.me?.personalActions ?? [])
)
const aiAccess = useAiAccess(() => scopeActions.value)

const providers = ref<AiProvider[]>([])
const loadingProviders = ref(false)
const providerQuery = ref('')
const selectedProviderId = ref('')
const savingProvider = ref(false)
let providerRequest = 0
let modelRequest = 0

const apiKeyDraft = ref('')
const baseUrlDraft = ref('')
const errorMsg = ref('')
const noticeMsg = ref('')
const visibleTestFeedback = ref<({ name: string } & ReturnType<typeof aiTestFeedback>) | null>(null)
const currentTest = ref<{
  id: string
  modelId?: string
  modelRevision?: number
  pending: boolean
} | null>(null)
const testingProvider = computed(() => !!currentTest.value?.pending && !currentTest.value.modelId)
const testingModelId = computed(() =>
  currentTest.value?.pending ? currentTest.value.modelId : undefined
)

function clearTest() {
  currentTest.value = null
  visibleTestFeedback.value = null
}

onBeforeUnmount(clearTest)

// Models list state
const models = ref<AiModel[]>([])
const allProviderModelKeys = ref<string[]>([])
const loadingModels = ref(false)
const modelSearch = ref('')
const modelKindFilter = ref('')
const modelPageSize = ref(10)
const modelPageIndex = ref(0)
const modelTotal = ref<number | null>(null)
const modelNextCursor = ref<string | null>(null)
let modelCursors: (string | null)[] = [null]
const togglingModelId = ref<string | null>(null)

// Sub-modals
const createProviderOpen = ref(false)
const editProviderOpen = ref(false)
const manualModelOpen = ref(false)
const savingModel = ref(false)
const catalogOpen = ref(false)

const newProvider = ref({
  name: '',
  protocol: 'openai_compatible' as AiProvider['protocol'],
  authMode: 'api_key' as AiProvider['authMode'],
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
})
const manualDraft = ref({
  modelKey: '',
  displayName: '',
  kind: 'language' as 'language' | 'embedding' | 'rerank',
})

const kindTabs = computed(() => [
  { value: '', label: isEn.value ? 'All' : '全部' },
  { value: 'language', label: isEn.value ? 'Chat' : '对话' },
  { value: 'embedding', label: isEn.value ? 'Embedding' : '向量' },
  { value: 'rerank', label: isEn.value ? 'Rerank' : '重排' },
])

const filteredProviders = computed(() => {
  const q = providerQuery.value.trim().toLowerCase()
  if (!q) return providers.value
  return providers.value.filter(
    (p) => p.name.toLowerCase().includes(q) || p.baseUrl.toLowerCase().includes(q)
  )
})

const activeProvider = computed(
  () => providers.value.find((p) => p.id === selectedProviderId.value) ?? null
)
const canManageActiveProvider = computed(() => {
  const provider = activeProvider.value
  return !!provider && aiAccess.manages(provider)
})
const canTestAi = aiAccess.canTest

const endpointPreview = computed(() =>
  activeProvider.value
    ? buildEndpointPreview(
        activeProvider.value.protocol,
        baseUrlDraft.value || activeProvider.value.baseUrl
      )
    : ''
)

// 测试记录刷新不会改变配置修订。切换工作区、地址或凭证时立即撤掉旧反馈和轮询资格。
watch(
  [
    activeScope,
    selectedProviderId,
    () => activeProvider.value?.revision,
    () => activeProvider.value?.credentialRevision,
  ],
  () => {
    clearTest()
    models.value = []
  },
  { flush: 'sync' }
)

watch(activeProvider, (p, previous) => {
  apiKeyDraft.value = ''
  baseUrlDraft.value = p?.baseUrl ?? ''
  if (p?.id !== previous?.id) {
    errorMsg.value = ''
    noticeMsg.value = ''
  }
  resetModelPages()
  if (p) void loadAllKeysForProvider(p.id)
})

function protocolName(protocol: AiProvider['protocol']): string {
  const names: Record<AiProvider['protocol'], string> = {
    openai: 'OpenAI',
    openai_compatible: isEn.value ? 'OpenAI Compatible' : 'OpenAI 兼容',
    anthropic: 'Anthropic',
    gemini: 'Gemini',
    rerank_http: 'Rerank HTTP',
  }
  return names[protocol]
}

function providerMonogram(protocol: AiProvider['protocol'], name: string): string {
  const trimmed = name.trim()
  if (/deepseek/i.test(trimmed)) return 'DS'
  if (/qwen|通义/i.test(trimmed)) return 'QW'
  if (/silicon|硅基/i.test(trimmed)) return 'SF'
  if (protocol === 'openai') return 'OA'
  if (protocol === 'anthropic') return 'AN'
  if (protocol === 'gemini') return 'GM'
  if (protocol === 'rerank_http') return 'RK'
  return trimmed.slice(0, 2).toUpperCase() || 'AI'
}

function providerAvatarColor(protocol: AiProvider['protocol'], name: string): string {
  if (/deepseek/i.test(name)) return 'bg-blue-600'
  if (protocol === 'openai') return 'bg-emerald-600'
  if (protocol === 'anthropic') return 'bg-orange-600'
  if (protocol === 'gemini') return 'bg-sky-600'
  if (protocol === 'rerank_http') return 'bg-rose-600'
  return 'bg-zinc-800 dark:bg-zinc-700'
}

function credentialStatusText(p: AiProvider): string {
  if (p.credentialState === 'configured') return isEn.value ? 'Key Ready' : '密钥已就绪'
  if (p.credentialState === 'not_required') return isEn.value ? 'No Key Needed' : '免密钥连接'
  if (p.credentialState === 'unreadable') return isEn.value ? 'Key Invalid' : '密钥不可读'
  return isEn.value ? 'Key Missing' : '待填写密钥'
}

function scopeParam() {
  return workspaceId.value ? { workspaceId: workspaceId.value } : {}
}

async function loadProviders() {
  const request = ++providerRequest
  loadingProviders.value = true
  errorMsg.value = ''
  try {
    const res = await api.request<AiProviderList>('/ai/providers?limit=100', {
      schema: 'AiProviderList',
      ...scopeParam(),
    })
    if (request !== providerRequest) return
    providers.value = res.data.items
    if (
      !selectedProviderId.value ||
      !providers.value.some((p) => p.id === selectedProviderId.value)
    ) {
      selectedProviderId.value = providers.value[0]?.id ?? ''
    }
  } catch (failure) {
    if (request !== providerRequest) return
    errorMsg.value = failure instanceof Error ? failure.message : '读取模型服务商失败'
  } finally {
    if (request === providerRequest) loadingProviders.value = false
  }
}

async function loadModels() {
  const request = ++modelRequest
  const provider = activeProvider.value
  if (!provider) {
    models.value = []
    loadingModels.value = false
    return
  }
  loadingModels.value = true
  try {
    const params = new URLSearchParams({
      providerId: provider.id,
      limit: String(modelPageSize.value),
    })
    if (modelSearch.value.trim()) params.set('query', modelSearch.value.trim())
    if (modelKindFilter.value) params.set('kind', modelKindFilter.value)
    const cur = modelCursors[modelPageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<AiModelList>(`/ai/models?${params}`, {
      schema: 'AiModelList',
      ...scopeParam(),
    })
    if (request !== modelRequest || provider !== activeProvider.value) return
    models.value = res.data.items
    const test = currentTest.value
    if (
      test?.modelId &&
      !models.value.some((m) => m.id === test.modelId && m.revision === test.modelRevision)
    )
      clearTest()
    modelNextCursor.value = res.data.nextCursor
    modelTotal.value = res.data.totalCount ?? null
  } catch (failure) {
    if (request !== modelRequest || provider !== activeProvider.value) return
    errorMsg.value = failure instanceof Error ? failure.message : '读取模型列表失败'
  } finally {
    if (request === modelRequest) loadingModels.value = false
  }
}

async function loadAllKeysForProvider(providerId: string) {
  try {
    const keys: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i += 1) {
      const params = new URLSearchParams({ providerId, limit: '100' })
      if (cursor) params.set('cursor', cursor)
      const res = await api.request<AiModelList>(`/ai/models?${params}`, {
        schema: 'AiModelList',
        ...scopeParam(),
      })
      for (const m of res.data.items) keys.push(m.modelKey)
      cursor = res.data.nextCursor
      if (!cursor) break
    }
    allProviderModelKeys.value = keys
  } catch {
    allProviderModelKeys.value = []
  }
}

function resetModelPages() {
  modelPageIndex.value = 0
  modelCursors = [null]
  void loadModels()
}

async function patchProvider(patch: AiProviderPatch, successText?: string): Promise<boolean> {
  const target = activeProvider.value
  if (!target || savingProvider.value || !aiAccess.manages(target)) return false
  savingProvider.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const fresh = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      schema: 'AiProvider',
      ...scopeParam(),
    })
    const saved = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'AiProvider',
      body: patch,
      ...scopeParam(),
    })
    // 保存前发出的列表请求可能晚于 PATCH 返回，不能让旧修订重新占用当前面板。
    if (!providers.value.some((p) => p.id === saved.data.id)) return false
    ++providerRequest
    loadingProviders.value = false
    providers.value = providers.value.map((p) => (p.id === saved.data.id ? saved.data : p))
    if (successText && selectedProviderId.value === saved.data.id) noticeMsg.value = successText
    return true
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存服务商配置失败'
    return false
  } finally {
    savingProvider.value = false
  }
}

function saveInlineKey() {
  if (!apiKeyDraft.value.trim()) return
  const key = apiKeyDraft.value.trim()
  apiKeyDraft.value = ''
  void patchProvider({ apiKey: key }, isEn.value ? 'API key saved.' : 'API 密钥已加密保存')
}

function saveInlineUrl() {
  if (!baseUrlDraft.value.trim()) return
  void patchProvider(
    { baseUrl: baseUrlDraft.value.trim() },
    isEn.value ? 'API Base URL updated.' : 'API 地址已更新'
  )
}

async function testConnection(model?: AiModel) {
  const provider = activeProvider.value
  if (!provider || !aiAccess.canTest.value || (model && model.providerId !== provider.id)) {
    if (provider && !aiAccess.canTest.value)
      errorMsg.value = isEn.value
        ? 'Model testing requires ai.use and ai.test permissions.'
        : '模型测试需要 ai.use 和 ai.test 权限。'
    return
  }
  const id = crypto.randomUUID()
  const name = model?.displayName ?? provider.name
  const path = model ? `/ai/models/${model.id}` : `/ai/providers/${provider.id}`
  const requestScope = scopeParam()
  const revision = model?.revision ?? provider.revision
  const current = () => currentTest.value?.id === id
  currentTest.value = { id, modelId: model?.id, modelRevision: model?.revision, pending: true }
  visibleTestFeedback.value = null
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const fresh = await api.request<AiModel | AiProvider>(path, {
      schema: model ? 'AiModel' : 'AiProvider',
      ...requestScope,
    })
    if (!current()) return
    if (
      fresh.data.revision !== revision ||
      ('credentialRevision' in fresh.data &&
        fresh.data.credentialRevision !== provider.credentialRevision)
    ) {
      await loadProviders()
      if (current()) await loadModels()
      return
    }
    const res = await api.request<Accepted>(`${path}/tests`, {
      method: 'POST',
      idempotencyKey: id,
      etag: fresh.etag ?? undefined,
      schema: 'Accepted',
      ...(model ? { body: { capability: testCapabilityOf(model.kind) } } : {}),
      ...requestScope,
    })
    if (!current()) return
    const taskId = res.data.taskId
    // 测试归个人队列，轮询返回后再核对这次测试是否仍属于当前配置。
    try {
      for (let attempt = 0; current(); attempt += 1) {
        const task = (await api.request<Task>(`/tasks/${taskId}`, { schema: 'Task' })).data
        if (!current()) return
        if (settledTaskStates.includes(task.state) || task.state === 'waiting' || attempt >= 39) {
          const result = aiTestResult(task)
          if (
            result &&
            (result.providerId !== provider.id ||
              result.modelId !== (model?.id ?? null) ||
              result.configRevision !== revision ||
              result.credentialRevision !== provider.credentialRevision)
          ) {
            clearTest()
            await loadProviders()
            return
          }
          visibleTestFeedback.value = { name, ...aiTestFeedback(task, isEn.value) }
          break
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1000))
      }
    } catch {
      if (!current()) return
      visibleTestFeedback.value = {
        name,
        text: isEn.value
          ? 'Test submitted. Open the task list to check its result.'
          : '测试已提交，暂时无法读取结果，可到任务列表查看',
        tone: 'warning',
      }
    }
    if (current()) await (model ? loadModels() : loadProviders())
  } catch (failure) {
    if (current()) errorMsg.value = failure instanceof Error ? failure.message : '测试请求失败'
  } finally {
    if (currentTest.value?.id === id) currentTest.value.pending = false
  }
}

async function deleteActiveProvider() {
  const target = activeProvider.value
  if (!target || !aiAccess.manages(target)) return
  try {
    const fresh = await api.request<AiProvider>(`/ai/providers/${target.id}`, {
      schema: 'AiProvider',
      ...scopeParam(),
    })
    await api.request(`/ai/providers/${target.id}`, {
      method: 'DELETE',
      etag: fresh.etag ?? undefined,
      ...scopeParam(),
    })
    selectedProviderId.value = ''
    await loadProviders()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '删除服务商失败'
  }
}

function openCreateProvider() {
  newProvider.value = {
    name: '',
    protocol: 'openai_compatible',
    authMode: 'api_key',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
  }
  createProviderOpen.value = true
}

function openEditProvider() {
  const provider = activeProvider.value
  if (!provider || !aiAccess.manages(provider)) return
  editProviderOpen.value = true
}

async function submitEditProvider(patch: AiProviderPatch) {
  const provider = activeProvider.value
  if (!provider || !aiAccess.manages(provider) || savingProvider.value) return
  const saved = await patchProvider(
    patch,
    isEn.value ? 'Provider settings updated.' : '服务商配置已更新。'
  )
  if (saved) editProviderOpen.value = false
}

function onNewProtocolChange() {
  if (newProvider.value.protocol === 'anthropic')
    newProvider.value.baseUrl = 'https://api.anthropic.com'
  else if (newProvider.value.protocol === 'gemini')
    newProvider.value.baseUrl = 'https://generativelanguage.googleapis.com'
  else newProvider.value.baseUrl = 'https://api.openai.com/v1'
}

async function submitCreateProvider() {
  const form = newProvider.value
  if (!form.name.trim() || savingProvider.value) return
  savingProvider.value = true
  errorMsg.value = ''
  try {
    const body: AiProviderInput = {
      name: form.name.trim(),
      protocol: form.protocol,
      baseUrl: form.baseUrl.trim(),
      authMode: form.authMode,
      enabled: true,
      ...(form.authMode === 'api_key' && form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
      visibility: workspaceId.value ? 'workspace' : 'private',
      workspaceId: workspaceId.value,
    }
    const created = await api.request<AiProvider>('/ai/providers', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'AiProvider',
      body,
      ...scopeParam(),
    })
    createProviderOpen.value = false
    await loadProviders()
    selectedProviderId.value = created.data.id
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '创建服务商失败'
  } finally {
    savingProvider.value = false
  }
}

function openManualModelModal() {
  manualDraft.value = {
    modelKey: '',
    displayName: '',
    kind: activeProvider.value?.protocol === 'rerank_http' ? 'rerank' : 'language',
  }
  manualModelOpen.value = true
}

async function submitManualModel() {
  const provider = activeProvider.value
  const draft = manualDraft.value
  if (!provider || !draft.modelKey.trim() || savingModel.value) return
  savingModel.value = true
  errorMsg.value = ''
  try {
    const inferred = inferCatalogDraft(
      provider.protocol,
      draft.modelKey.trim(),
      draft.displayName.trim() || draft.modelKey.trim()
    )
    const defaults = kindDefaults(draft.kind)
    const body: AiModelInput = {
      providerId: provider.id,
      modelKey: draft.modelKey.trim(),
      displayName: (draft.displayName.trim() || draft.modelKey.trim()).slice(0, 100),
      kind: draft.kind,
      apiMode: draft.kind === inferred.kind ? inferred.apiMode : defaults.apiMode,
      capabilities: draft.kind === inferred.kind ? inferred.capabilities : defaults.capabilities,
      enabled: true,
    }
    await api.request<AiModel>('/ai/models', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'AiModel',
      body,
      ...scopeParam(),
    })
    manualModelOpen.value = false
    await loadModels()
    await loadAllKeysForProvider(provider.id)
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '添加模型失败'
  } finally {
    savingModel.value = false
  }
}

async function toggleModelEnabled(model: AiModel, enabled: boolean) {
  togglingModelId.value = model.id
  errorMsg.value = ''
  try {
    const fresh = await api.request<AiModel>(`/ai/models/${model.id}`, {
      schema: 'AiModel',
      ...scopeParam(),
    })
    const body: AiModelPatch = { enabled }
    await api.request<AiModel>(`/ai/models/${model.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'AiModel',
      body,
      ...scopeParam(),
    })
    await loadModels()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '切换模型状态失败'
  } finally {
    togglingModelId.value = null
  }
}

async function deleteModel(model: AiModel) {
  errorMsg.value = ''
  try {
    const fresh = await api.request<AiModel>(`/ai/models/${model.id}`, {
      schema: 'AiModel',
      ...scopeParam(),
    })
    await api.request(`/ai/models/${model.id}`, {
      method: 'DELETE',
      etag: fresh.etag ?? undefined,
      ...scopeParam(),
    })
    await loadModels()
    if (activeProvider.value) void loadAllKeysForProvider(activeProvider.value.id)
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '移除模型失败'
  }
}

function onCatalogImported() {
  void loadModels()
  if (activeProvider.value) void loadAllKeysForProvider(activeProvider.value.id)
}

watch(workspaceId, () => {
  selectedProviderId.value = ''
  providers.value = []
  void loadProviders()
})

onMounted(() => void loadProviders())
</script>
