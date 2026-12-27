<template>
  <div class="flex min-h-full flex-col">
    <!-- Sticky Studio Tinted Header -->
    <header
      class="studio-subhero-teal workspace-sticky-header sticky top-0 z-20 border-b border-border"
    >
      <div class="workspace-frame flex min-h-16 flex-wrap items-center justify-between gap-3 py-3">
        <div class="flex min-w-0 flex-1 items-center gap-2.5">
          <template v-if="activeKb">
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              @click="closeDataset()"
            >
              <ArrowLeft class="size-3.5" aria-hidden="true" />
              <span>{{ isEn ? 'Datasets' : '知识库目录' }}</span>
            </button>
            <span class="text-border-strong">/</span>
            <h1 class="workspace-title min-w-0 truncate" :title="activeKb.name">
              {{ activeKb.name }}
            </h1>
            <CapabilityBadge v-if="docTotal !== null && detailTab === 'documents'" tone="teal">
              {{ isEn ? docTotal + ' documents' : docTotal + ' 篇文档' }}
            </CapabilityBadge>
          </template>

          <template v-else>
            <h1 class="workspace-title">
              {{ isEn ? 'Knowledge' : '知识库' }}
            </h1>
            <CapabilityBadge tone="zinc">
              {{
                currentWorkspace ? currentWorkspace.name : isEn ? 'Personal Space' : '个人工作空间'
              }}
            </CapabilityBadge>
          </template>
        </div>

        <!-- Header Right Controls -->
        <div class="flex flex-wrap items-center gap-2">
          <template v-if="activeKb">
            <div
              class="inline-flex items-center rounded-lg border border-border bg-secondary/65 p-0.5"
            >
              <button
                v-for="tab in detailTabs"
                :key="tab.key"
                type="button"
                :class="[
                  'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors',
                  detailTab === tab.key
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                ]"
                :aria-pressed="detailTab === tab.key"
                @click="detailTab = tab.key"
              >
                {{ tab.label }}
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              class="h-8 text-[12px]"
              @click="store.composeWithKnowledge({ id: activeKb.id, name: activeKb.name })"
            >
              <Sparkles class="size-3.5 text-blue-600 dark:text-blue-400" />
              {{ isEn ? 'Create Slides' : '用此库起稿' }}
            </Button>

            <Button
              v-if="canEditDocs"
              :disabled="uploading"
              size="sm"
              class="h-8 text-[12px]"
              @click="uploadInputRef?.click()"
            >
              <Upload class="size-3.5" />
              {{
                uploading ? (isEn ? 'Uploading…' : '上传中…') : isEn ? 'Upload File' : '上传文档'
              }}
            </Button>
            <input
              v-if="canEditDocs"
              ref="uploadInputRef"
              tabindex="-1"
              type="file"
              accept=".pdf,.docx,.pptx,.md,.txt"
              class="sr-only"
              @change="onUploadDocument"
            />
          </template>

          <template v-else-if="session.me">
            <div class="relative w-56">
              <Search
                class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="kbQuery"
                :aria-label="isEn ? 'Search knowledge bases' : '搜索知识库'"
                type="search"
                :placeholder="isEn ? 'Search datasets…' : '搜索知识库名称或简介…'"
                class="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-2.5 text-[12.5px] text-foreground outline-none focus:border-foreground"
                @keydown.enter="resetKbPages()"
              />
            </div>

            <Button v-if="canCreate" size="sm" class="h-8 text-[12.5px]" @click="openEditor()">
              <Plus class="size-3.5" />
              {{ isEn ? 'New Dataset' : '新建知识库' }}
            </Button>
          </template>
        </div>
      </div>
    </header>

    <div class="workspace-frame flex-1 space-y-5 py-[var(--workspace-top)]">
      <Alert v-if="errorMsg" tone="error" class="my-0"
        >{{ errorMsg }}
        <template v-if="retryRead" #actions>
          <Button size="sm" variant="outline" @click="retryRead()">{{
            isEn ? 'Retry' : '重试'
          }}</Button>
        </template>
      </Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

      <!-- Guest State: Architectural RAG Pipeline Preview -->
      <div
        v-if="!session.me"
        class="rounded-2xl border border-border bg-secondary/20 p-8 text-center space-y-5"
      >
        <div
          class="mx-auto grid size-12 place-items-center rounded-2xl bg-blue-500/12 text-blue-700 dark:text-blue-300"
        >
          <BookOpen class="size-6" />
        </div>
        <div class="mx-auto max-w-lg space-y-1.5">
          <h2 class="text-[18px] font-semibold tracking-tight text-foreground">
            {{
              isEn
                ? 'Verifiable Document Grounding & Chunk Studio'
                : '企业级原件解析、分块预览与逐页溯源工作台'
            }}
          </h2>
          <p class="text-[13px] text-muted-foreground">
            {{
              isEn
                ? 'Upload PDF, DOCX, PPTX, and Markdown files for automatic chunking, hybrid vector indexing, and slide-level citations.'
                : '支持 PDF、DOCX、PPTX 与 Markdown 多格式自动分块与向量索引，确保 AI 生成的每一页数据都有据可查。'
            }}
          </p>
        </div>
        <Button @click="store.openLogin()">
          {{ isEn ? 'Sign in to Manage Datasets' : '登录并创建知识库' }}
        </Button>
      </div>

      <!-- 目录保留资料处理流程说明，避免与实际索引进度混淆。 -->
      <template v-else-if="!activeKb">
        <div
          class="grid grid-cols-1 divide-y divide-border rounded-xl border border-border bg-secondary/35 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          <div class="flex min-w-0 items-center gap-3 px-4 py-3">
            <span
              class="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-500/14 font-mono text-[11px] font-bold text-blue-800 dark:text-blue-300"
            >
              01
            </span>
            <div class="min-w-0 flex-1">
              <div class="truncate text-[12.5px] font-semibold text-foreground">
                {{ isEn ? 'Multi-Format Ingestion' : '多格式原件深度解析' }}
              </div>
              <div class="truncate text-[11px] text-muted-foreground">
                PDF · DOCX · PPTX · Markdown
              </div>
            </div>
          </div>

          <div class="flex min-w-0 items-center gap-3 px-4 py-3">
            <span
              class="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-500/14 font-mono text-[11px] font-bold text-sky-800 dark:text-sky-300"
            >
              02
            </span>
            <div class="min-w-0 flex-1">
              <div class="truncate text-[12.5px] font-semibold text-foreground">
                {{ isEn ? 'Semantic Chunking & Hybrid Index' : '语义切片与混合向量索引' }}
              </div>
              <div class="truncate text-[11px] text-muted-foreground">
                {{ isEn ? 'Page & section locators preserved' : '保留页码与章节层级锚点' }}
              </div>
            </div>
          </div>

          <div class="flex min-w-0 items-center gap-3 px-4 py-3">
            <span
              class="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-500/14 font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
            >
              03
            </span>
            <div class="min-w-0 flex-1">
              <div class="truncate text-[12.5px] font-semibold text-foreground">
                {{ isEn ? 'Slide-Level Grounded Citations' : '幻灯片逐页可溯源核验' }}
              </div>
              <div class="truncate text-[11px] text-muted-foreground">
                {{ isEn ? 'Review cited passages slide by slide' : '按幻灯片核对引用片段' }}
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="loadingKbs && !kbs.length"
          class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Skeleton v-for="i in 3" :key="i" class="h-40 w-full rounded-xl" />
        </div>

        <div
          v-else-if="!kbs.length && !retryRead"
          class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
        >
          <div
            class="grid size-11 place-items-center rounded-xl border border-border bg-card text-blue-600 dark:text-blue-400"
          >
            <Database class="size-5" />
          </div>
          <h3 class="mt-3 text-[14.5px] font-semibold text-foreground">
            {{
              kbQuery
                ? isEn
                  ? 'No matching datasets'
                  : '没有匹配的知识库'
                : isEn
                  ? 'No knowledge bases in this workspace'
                  : '当前空间暂无知识库'
            }}
          </h3>
          <p v-if="!kbQuery.trim()" class="mt-1 max-w-sm text-[12.5px] text-muted-foreground">
            {{
              isEn
                ? 'Organize reports, whitepapers, and research docs into reusable RAG datasets.'
                : '将行业研报、技术规范与业务文档归档入库，随时挂载用于 AI 幻灯片创作。'
            }}
          </p>
          <Button
            v-if="kbQuery.trim()"
            size="sm"
            variant="outline"
            class="mt-4"
            @click="clearKbSearch()"
          >
            {{ isEn ? 'Clear search' : '清除搜索' }}
          </Button>
          <Button v-else-if="canCreate" size="sm" class="mt-4" @click="openEditor()">
            <Plus class="size-3.5" />
            {{ isEn ? 'Create Dataset' : '新建知识库' }}
          </Button>
        </div>

        <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="(kb, idx) in kbs"
            :key="kb.id"
            v-spotlight
            :style="{ '--stagger': Math.min(idx + 1, 10) }"
            class="stagger-in spring-lift group flex flex-col justify-between rounded-2xl border border-slate-900/[0.08] bg-card p-4 shadow-[var(--shadow-card)] hover:border-blue-600/35 hover:shadow-[var(--shadow-bento)] dark:border-white/[0.09]"
          >
            <div class="cursor-pointer space-y-3" @click="openDataset(kb)">
              <div class="flex items-start justify-between gap-2">
                <div class="flex min-w-0 items-center gap-2.5">
                  <span
                    :class="[
                      'grid size-9 shrink-0 place-items-center rounded-lg border',
                      kbIconTones[idx % kbIconTones.length],
                    ]"
                  >
                    <BookOpen class="size-4" />
                  </span>
                  <div class="min-w-0">
                    <h3 class="truncate text-[14px] font-semibold text-foreground">
                      {{ kb.name }}
                    </h3>
                    <span class="text-[11px] text-muted-foreground">
                      {{
                        kb.visibility === 'workspace'
                          ? isEn
                            ? 'Team Shared'
                            : '团队共享'
                          : isEn
                            ? 'Personal'
                            : '个人私有'
                      }}
                    </span>
                  </div>
                </div>
              </div>

              <p
                class="line-clamp-2 min-h-[34px] text-[12px] leading-relaxed text-muted-foreground"
              >
                {{
                  kb.description ||
                  (isEn
                    ? 'Structured document collection for grounded slide generation.'
                    : '用于演示文稿事实核验与内容生成的结构化资料集合。')
                }}
              </p>
            </div>

            <!-- Metrics & Quick Actions Footer -->
            <div
              class="mt-4 flex flex-wrap gap-2 items-center justify-between border-t border-border/70 pt-3 text-[12px]"
            >
              <div class="flex items-center gap-3 tabular-nums text-muted-foreground">
                <span>
                  <strong class="font-semibold text-foreground">{{ kb.documentCount }}</strong>
                  {{ isEn ? ' docs' : ' 篇文档' }}
                </span>
                <span>·</span>
                <span>
                  <strong class="font-semibold text-blue-700 dark:text-blue-400">{{
                    kb.enabledDocumentCount ?? kb.documentCount
                  }}</strong>
                  {{ isEn ? ' active' : ' 启用' }}
                </span>
              </div>

              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-blue-700 transition-colors hover:bg-blue-500/10 dark:text-blue-300"
                  @click="store.composeWithKnowledge({ id: kb.id, name: kb.name })"
                >
                  {{ isEn ? 'Use' : '起稿' }}
                </button>
                <button
                  type="button"
                  class="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:bg-secondary"
                  @click="openDataset(kb)"
                >
                  {{ isEn ? 'Manage →' : '管理文档 →' }}
                </button>
                <button
                  type="button"
                  v-if="canManage(kb, 'knowledge.manage')"
                  :aria-label="(isEn ? 'Edit knowledge base ' : '编辑知识库 ') + kb.name"
                  :title="isEn ? 'Edit knowledge base' : '编辑知识库'"
                  class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                  @click="openEditor(kb)"
                >
                  <Pencil class="size-3.5" />
                </button>
                <button
                  v-if="canManage(kb, 'knowledge.manage') && actions.includes('source.manage')"
                  type="button"
                  :title="isEn ? 'Delete dataset' : '删除知识库'"
                  class="inline-flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  :aria-label="(isEn ? 'Delete knowledge base ' : '删除知识库 ') + kb.name"
                  @click="requestRemoval(kb)"
                >
                  <Trash2 class="size-3.5" />
                </button>
              </div>
            </div>
          </article>
        </div>

        <PaginationBar
          :page="kbPageIndex + 1"
          :page-size="kbPageSize"
          :total="kbTotal"
          :has-next="!!kbNextCursor"
          :disabled="loadingKbs"
          @update:pageSize="
            (s) => {
              kbPageSize = s
              resetKbPages()
            }
          "
          @first="
            () => {
              kbPageIndex = 0
              loadKbs()
            }
          "
          @prev="
            () => {
              if (kbPageIndex > 0) {
                kbPageIndex -= 1
                loadKbs()
              }
            }
          "
          @next="
            () => {
              if (kbNextCursor) {
                kbCursors[kbPageIndex + 1] = kbNextCursor
                kbPageIndex += 1
                loadKbs()
              }
            }
          "
        />
      </template>

      <!-- LEVEL 2: RAGFlow / NotebookLM Dataset Workbench -->
      <template v-else>
        <Transition name="studio-pane" mode="out-in">
          <!-- Tab 1: Document Pipeline Table -->
          <div v-if="detailTab === 'documents'" key="documents" class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  v-for="ft in fileTypePills"
                  :key="ft.value"
                  type="button"
                  :aria-pressed="docFileType === ft.value"
                  :class="[
                    'h-7 cursor-pointer rounded-full border px-3 text-[11.5px] font-medium transition-colors',
                    docFileType === ft.value
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  ]"
                  @click="
                    () => {
                      docFileType = ft.value
                      resetDocPages()
                    }
                  "
                >
                  {{ ft.label }}
                </button>
              </div>

              <div class="flex items-center gap-2">
                <div class="relative w-52">
                  <Search
                    class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    v-model="docQuery"
                    :aria-label="isEn ? 'Filter documents' : '搜索文档名称'"
                    type="search"
                    :placeholder="isEn ? 'Filter documents…' : '搜索文档名称…'"
                    class="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-2.5 text-[12px] text-foreground outline-none focus:border-foreground"
                    @keydown.enter="resetDocPages()"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  class="h-8"
                  :aria-label="isEn ? 'Refresh documents' : '刷新文档列表'"
                  @click="loadDocs()"
                >
                  <RefreshCw :class="['size-3.5', loadingDocs && 'animate-spin']" />
                </Button>
              </div>
            </div>

            <div v-if="loadingDocs && !docs.length" class="space-y-2">
              <Skeleton v-for="i in 4" :key="i" class="h-11 w-full rounded-lg" />
            </div>

            <div
              v-else-if="!docs.length && !retryRead"
              class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
            >
              <FileText class="size-7 text-muted-foreground" />
              <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
                {{
                  docQuery.trim() || docFileType
                    ? isEn
                      ? 'No matching documents'
                      : '没有匹配的文档'
                    : isEn
                      ? 'No documents in this dataset yet'
                      : '该知识库暂无源文档'
                }}
              </p>
              <p
                v-if="canEditDocs && !docQuery.trim() && !docFileType"
                class="mt-1 text-[12px] text-muted-foreground"
              >
                {{
                  isEn
                    ? 'Upload PDF, DOCX, PPTX, Markdown, or TXT files to automatically parse & index.'
                    : '支持上传 PDF、Word、PPTX、Markdown 或纯文本，系统将自动完成切片与向量化。'
                }}
              </p>
              <Button
                v-if="docQuery.trim() || docFileType"
                size="sm"
                variant="outline"
                class="mt-4"
                @click="clearDocFilters()"
              >
                {{ isEn ? 'Clear filters' : '清除筛选' }}
              </Button>
              <Button
                v-else-if="canEditDocs"
                :disabled="uploading"
                size="sm"
                class="mt-4"
                @click="uploadInputRef?.click()"
              >
                <Upload class="size-3.5" />
                {{ isEn ? 'Upload First Document' : '上传第一篇文档' }}
              </Button>
            </div>

            <div v-else class="data-table-frame">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>{{ isEn ? 'Document' : '文档标题' }}</th>
                    <th class="w-28">{{ isEn ? 'Format' : '格式' }}</th>
                    <th class="w-32">{{ isEn ? 'Parse Status' : '解析状态' }}</th>
                    <th class="w-24 text-right">{{ isEn ? 'Retrieval' : '检索启用' }}</th>
                    <th class="w-36 text-right">{{ isEn ? 'Actions' : '操作' }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="doc in docs" :key="doc.id">
                    <td>
                      <div class="font-medium text-foreground">{{ doc.title }}</div>
                      <div
                        v-if="doc.assetName && doc.assetName !== doc.title"
                        class="text-[11.5px] text-muted-foreground"
                      >
                        {{ doc.assetName }}
                      </div>
                    </td>
                    <td>
                      <CapabilityBadge :tone="fileTypeTone(doc.fileType)">
                        {{ (doc.fileType ?? 'doc').toUpperCase() }}
                      </CapabilityBadge>
                    </td>
                    <td>
                      <CapabilityBadge :tone="docStatusTone(doc.status)" dot>
                        {{ docStatusLabel(doc.status) }}
                      </CapabilityBadge>
                    </td>
                    <td class="text-right">
                      <div class="inline-flex justify-end">
                        <Switch
                          :aria-label="(isEn ? 'Use for retrieval: ' : '参与检索：') + doc.title"
                          :model-value="doc.enabled !== false"
                          :disabled="
                            !canEditDocs || doc.status === 'deleting' || pendingDocs.has(doc.id)
                          "
                          @update:model-value="toggleDocEnabled(doc, $event)"
                        />
                      </div>
                    </td>
                    <td class="text-right">
                      <div class="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          class="h-7 px-2 text-[12px]"
                          :disabled="!doc.currentVersionId"
                          @click="inspectDocChunks(doc)"
                        >
                          {{ isEn ? 'Chunks' : '查看分块' }}
                        </Button>
                        <button
                          type="button"
                          v-if="canEditDocs"
                          :disabled="doc.status === 'deleting' || pendingDocs.has(doc.id)"
                          :aria-label="(isEn ? 'Rename document ' : '重命名文档 ') + doc.title"
                          :title="isEn ? 'Rename document' : '重命名文档'"
                          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                          @click="openEditor(doc)"
                        >
                          <Pencil class="size-3.5" />
                        </button>
                        <button
                          v-if="canEditDocs"
                          type="button"
                          :title="isEn ? 'Delete document' : '删除文档'"
                          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          :aria-label="(isEn ? 'Delete document ' : '删除文档 ') + doc.title"
                          :disabled="doc.status === 'deleting' || pendingDocs.has(doc.id)"
                          @click="requestRemoval(doc)"
                        >
                          <Trash2 class="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <PaginationBar
              :page="docPageIndex + 1"
              :page-size="docPageSize"
              :total="docTotal"
              :has-next="!!docNextCursor"
              :disabled="loadingDocs"
              @update:pageSize="
                (s) => {
                  docPageSize = s
                  resetDocPages()
                }
              "
              @first="
                () => {
                  docPageIndex = 0
                  loadDocs()
                }
              "
              @prev="
                () => {
                  if (docPageIndex > 0) {
                    docPageIndex -= 1
                    loadDocs()
                  }
                }
              "
              @next="
                () => {
                  if (docNextCursor) {
                    docCursors[docPageIndex + 1] = docNextCursor
                    docPageIndex += 1
                    loadDocs()
                  }
                }
              "
            />
          </div>

          <!-- Tab 2: NotebookLM / RAGFlow Chunk Inspector -->
          <div v-else-if="detailTab === 'chunks'" key="chunks" class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-2">
                <select
                  v-model="selectedChunkDocId"
                  :aria-label="isEn ? 'Choose a parsed document' : '选择已解析文档'"
                  class="h-8 max-w-[24rem] rounded-lg border border-border bg-card px-2.5 text-[12.5px] font-medium text-foreground"
                  @change="resetChunkPages()"
                >
                  <option value="">
                    {{ isEn ? '— Choose a parsed document —' : '— 选择已解析文档预览分块 —' }}
                  </option>
                  <option
                    v-for="d in docs.filter((item) => !!item.currentVersionId)"
                    :key="d.id"
                    :value="d.id"
                  >
                    {{ d.title }}
                  </option>
                </select>

                <div class="relative w-56">
                  <Search
                    class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    v-model="chunkQuery"
                    :aria-label="isEn ? 'Search chunk text' : '搜索分块正文或章节'"
                    type="search"
                    :placeholder="isEn ? 'Search chunk text…' : '搜索分块正文或章节…'"
                    class="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-2.5 text-[12px] text-foreground outline-none focus:border-foreground"
                    @keydown.enter="resetChunkPages()"
                  />
                </div>
              </div>

              <!-- Full Text / Excerpt Switcher -->
              <div
                class="inline-flex items-center rounded-lg border border-border bg-secondary/65 p-0.5"
              >
                <button
                  type="button"
                  :class="[
                    'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors',
                    chunkViewMode === 'full'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground',
                  ]"
                  :aria-pressed="chunkViewMode === 'full'"
                  @click="chunkViewMode = 'full'"
                >
                  {{ isEn ? 'Full Text' : '完整正文' }}
                </button>
                <button
                  type="button"
                  :class="[
                    'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors',
                    chunkViewMode === 'compact'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground',
                  ]"
                  :aria-pressed="chunkViewMode === 'compact'"
                  @click="chunkViewMode = 'compact'"
                >
                  {{ isEn ? 'Compact' : '紧凑摘要' }}
                </button>
              </div>
            </div>

            <div
              v-if="!selectedChunkDocId"
              class="rounded-xl border border-dashed border-border py-14 text-center text-[13px] text-muted-foreground"
            >
              {{
                isEn
                  ? 'Select a parsed document above to inspect its semantic chunks.'
                  : '请在左上方选择一篇已完成解析的文档查看切片详情'
              }}
            </div>

            <div v-else-if="loadingChunks && !chunks.length" class="space-y-2.5">
              <Skeleton v-for="i in 4" :key="i" class="h-24 w-full rounded-xl" />
            </div>

            <div
              v-else-if="!chunks.length && !retryRead"
              class="rounded-xl border border-dashed border-border py-14 text-center text-[13px] text-muted-foreground"
            >
              {{ isEn ? 'No chunks matched.' : '没有找到匹配的分块内容' }}
            </div>

            <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
              <article
                v-for="(chunk, idx) in chunks"
                :key="chunk.id"
                v-spotlight
                :style="{ '--stagger': Math.min(idx, 10) }"
                class="stagger-in rounded-2xl border border-border bg-card p-4 space-y-2.5 shadow-[var(--shadow-xs)] transition-all hover:border-blue-600/35 hover:shadow-[var(--shadow-raised)]"
              >
                <div class="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="rounded bg-blue-500/12 px-1.5 py-0.5 font-mono font-semibold text-blue-800 dark:text-blue-300"
                    >
                      #{{ chunkPageIndex * chunkPageSize + idx + 1 }}
                    </span>
                    <CapabilityBadge v-if="chunk.page !== null" tone="zinc">
                      P{{ chunk.page }}
                    </CapabilityBadge>
                    <span
                      v-if="chunk.section"
                      class="truncate max-w-48 text-muted-foreground"
                      :title="chunk.section"
                    >
                      {{ chunk.section }}
                    </span>
                  </div>

                  <div class="flex items-center gap-1.5">
                    <CapabilityBadge v-if="chunk.needsReview" tone="amber">
                      {{ isEn ? 'Review' : '待复核' }}
                    </CapabilityBadge>
                    <span class="font-mono text-muted-foreground tabular-nums">
                      {{ chunk.text.length }} {{ isEn ? 'chars' : '字' }}
                    </span>
                  </div>
                </div>

                <p
                  :class="[
                    'text-[13px] leading-relaxed text-foreground/90 whitespace-pre-wrap break-words',
                    chunkViewMode === 'compact' && 'line-clamp-3',
                  ]"
                >
                  {{ chunk.text }}
                </p>
              </article>
            </div>

            <PaginationBar
              v-if="selectedChunkDocId"
              :page="chunkPageIndex + 1"
              :page-size="chunkPageSize"
              :total="chunkTotal"
              :has-next="!!chunkNextCursor"
              :disabled="loadingChunks"
              @update:pageSize="
                (s) => {
                  chunkPageSize = s
                  resetChunkPages()
                }
              "
              @first="
                () => {
                  chunkPageIndex = 0
                  loadChunks()
                }
              "
              @prev="
                () => {
                  if (chunkPageIndex > 0) {
                    chunkPageIndex -= 1
                    loadChunks()
                  }
                }
              "
              @next="
                () => {
                  if (chunkNextCursor) {
                    chunkCursors[chunkPageIndex + 1] = chunkNextCursor
                    chunkPageIndex += 1
                    loadChunks()
                  }
                }
              "
            />
          </div>

          <!-- Tab 3: Hybrid Index Status & Retrieval Testbench -->
          <KnowledgeRetrievalTab
            v-else
            key="retrieval"
            :knowledge-base-id="activeKb.id"
            :workspace-id="workspaceId"
            @error="errorMsg = $event"
            @notice="noticeMsg = $event"
          />
        </Transition>
      </template>
    </div>

    <Dialog
      :open="!!removal"
      :title="
        removal && 'title' in removal
          ? isEn
            ? 'Delete document?'
            : '删除文档？'
          : isEn
            ? 'Delete knowledge base?'
            : '删除知识库？'
      "
      :close-disabled="removing"
      class="max-w-[460px]"
      @dismiss="removal = null"
    >
      <div v-if="removal" class="space-y-4 pt-1">
        <Alert v-if="removalError" tone="error">{{ removalError }}</Alert>
        <p class="wrap-anywhere text-sm font-semibold">
          {{ 'title' in removal ? removal.title : removal.name }}
        </p>
        <p class="text-sm leading-6 text-muted-foreground">
          {{
            'title' in removal
              ? isEn
                ? 'This removes the document and its citation excerpts.'
                : '将删除这份文档并清除相关引用摘录。'
              : isEn
                ? 'This removes the knowledge base, its documents and their citation excerpts.'
                : '将删除整个知识库及其中的文档，并清除相关引用摘录。'
          }}
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="outline" autofocus :disabled="removing" @click="removal = null">{{
            isEn ? 'Cancel' : '取消'
          }}</Button>
          <Button variant="destructive" :loading="removing" @click="submitRemoval()">{{
            isEn ? 'Delete' : '确认删除'
          }}</Button>
        </div>
      </div>
    </Dialog>

    <KnowledgeEditDialog
      v-if="editor"
      :editing="editor.item"
      :workspace-id="workspaceId"
      @dismiss="editor = null"
      @saved="onSaved"
      @renamed="onRenamed"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  ArrowLeft,
  BookOpen,
  Database,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from '@lucide/vue'
import type {
  Accepted,
  KnowledgeBase,
  KnowledgeList,
  SourceChunk,
  SourceChunkList,
  SourceDeletionAccepted,
  SourceDocument,
  SourceList,
  Task,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { managesResource } from '@/modules/shared/team-admin'
import { pollWhile } from '@/modules/shared/wait-until'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import CapabilityBadge, { type CapabilityTone } from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'
import { useStudioStore } from '../state/studio-store'
import KnowledgeEditDialog from './KnowledgeEditDialog.vue'
import KnowledgeRetrievalTab from './KnowledgeRetrievalTab.vue'

const store = useStudioStore()
const session = useSession()
const { activeScope, currentWorkspace } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const workspaceId = computed(() => (activeScope.value === 'personal' ? null : activeScope.value))

const actions = computed(
  () =>
    currentWorkspace.value?.actions ??
    (workspaceId.value ? [] : (session.me?.personalActions ?? []))
)
const canCreate = computed(() => actions.value.includes('knowledge.create'))
function canManage(kb: KnowledgeBase, action: 'knowledge.manage' | 'source.manage') {
  return actions.value.includes(action) && managesResource(kb, actions.value, session.me?.user.id)
}
const canEditDocs = computed(() => activeKb.value && canManage(activeKb.value, 'source.manage'))

const uploadInputRef = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const errorMsg = ref('')
const retryRead = ref<(() => Promise<void>) | null>(null)
const noticeMsg = ref('')

// Knowledge Base list state
const kbs = ref<KnowledgeBase[]>([])
const loadingKbs = ref(false)
const kbQuery = ref('')
const kbPageSize = ref(12)
const kbPageIndex = ref(0)
const kbTotal = ref<number | null>(null)
const kbNextCursor = ref<string | null>(null)
let kbCursors: (string | null)[] = [null]

const editor = ref<{ item: KnowledgeBase | SourceDocument | null } | null>(null)

// Active KB detail workbench
const activeKb = ref<KnowledgeBase | null>(null)
const detailTab = ref<'documents' | 'chunks' | 'retrieval'>('documents')

// Documents state
const docs = ref<SourceDocument[]>([])
const loadingDocs = ref(false)
const docQuery = ref('')
const docFileType = ref('')
const docPageSize = ref(10)
const docPageIndex = ref(0)
const docTotal = ref<number | null>(null)
const docNextCursor = ref<string | null>(null)
let docCursors: (string | null)[] = [null]

// Chunks state
const selectedChunkDocId = ref('')
const chunks = ref<SourceChunk[]>([])
const loadingChunks = ref(false)
const chunkQuery = ref('')
const chunkViewMode = ref<'full' | 'compact'>('full')
const chunkPageSize = ref(10)
const chunkPageIndex = ref(0)
const chunkTotal = ref<number | null>(null)
const chunkNextCursor = ref<string | null>(null)
let chunkCursors: (string | null)[] = [null]

const kbIconTones = [
  'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/12 dark:text-blue-300',
  'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/12 dark:text-sky-300',
  'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/12 dark:text-violet-300',
  'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-300',
]

const detailTabs = computed(() => [
  { key: 'documents' as const, label: isEn.value ? 'Documents' : '文档列表' },
  { key: 'chunks' as const, label: isEn.value ? 'Chunk Inspector' : '解析分块预览' },
  { key: 'retrieval' as const, label: isEn.value ? 'Index & Recall' : '索引与检索测试' },
])

const fileTypePills = computed(() => [
  { value: '', label: isEn.value ? 'All Formats' : '全部格式' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'pptx', label: 'PPTX' },
  { value: 'md', label: 'Markdown' },
  { value: 'txt', label: 'TXT' },
])

function scopeParam() {
  return workspaceId.value ? { workspaceId: workspaceId.value } : {}
}

function kbScopeParam() {
  const kbWs = activeKb.value?.workspaceId ?? workspaceId.value
  return kbWs ? { workspaceId: kbWs } : {}
}

const sourceExtensionMimes: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

function resolveSourceMime(file: File): string {
  const ext = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  return sourceExtensionMimes[ext] || file.type || 'application/octet-stream'
}

function fileTypeTone(ft?: SourceDocument['fileType']): CapabilityTone {
  if (ft === 'pdf') return 'rose'
  if (ft === 'docx') return 'sky'
  if (ft === 'pptx') return 'orange'
  if (ft === 'md') return 'violet'
  return 'zinc'
}

function docStatusTone(status: SourceDocument['status']): CapabilityTone {
  if (status === 'available') return 'emerald'
  if (status === 'processing') return 'teal'
  if (status === 'failed') return 'rose'
  return 'zinc'
}

function docStatusLabel(status: SourceDocument['status']): string {
  const labels: Record<SourceDocument['status'], string> = isEn.value
    ? {
        available: 'Ready',
        processing: 'Parsing…',
        failed: 'Failed',
        disabled: 'Disabled',
        deleting: 'Deleting',
      }
    : {
        available: '解析就绪',
        processing: '解析中…',
        failed: '解析失败',
        disabled: '已停用',
        deleting: '清理中',
      }
  return labels[status]
}

let kbRequest = 0
let docRequest = 0
let chunkRequest = 0
async function loadKbs() {
  const request = ++kbRequest
  if (!session.me) return
  retryRead.value = null
  loadingKbs.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(kbPageSize.value) })
    if (kbQuery.value.trim()) params.set('query', kbQuery.value.trim())
    const cur = kbCursors[kbPageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<KnowledgeList>(`/knowledge-bases?${params}`, {
      schema: 'KnowledgeList',
      ...scopeParam(),
    })
    if (request !== kbRequest) return
    if (!res.data.items.length && kbPageIndex.value > 0) {
      resetKbPages()
      return
    }
    kbs.value = res.data.items
    kbNextCursor.value = res.data.nextCursor
    kbTotal.value = res.data.totalCount ?? null

    if (store.state.knowledgeId && !activeKb.value) {
      const found = res.data.items.find((i) => i.id === store.state.knowledgeId)
      // 分享的知识库链接可能指向其他分页，按 ID 读取并沿用当前空间的权限。
      const kb =
        found ??
        (
          await api.request<KnowledgeBase>(
            '/knowledge-bases/' + encodeURIComponent(store.state.knowledgeId),
            { schema: 'KnowledgeBase', ...scopeParam() }
          )
        ).data
      if (request === kbRequest && store.state.knowledgeId === kb.id) openDataset(kb)
    }
  } catch (failure) {
    if (request !== kbRequest) return
    if (store.state.knowledgeId) store.navigate('knowledge', { knowledgeId: null })
    kbs.value = []
    kbTotal.value = kbNextCursor.value = null
    retryRead.value = loadKbs
    errorMsg.value = failure instanceof Error ? failure.message : '读取知识库失败'
  } finally {
    if (request === kbRequest) loadingKbs.value = false
  }
}

function resetKbPages() {
  kbPageIndex.value = 0
  kbCursors = [null]
  void loadKbs()
}

function clearKbSearch() {
  kbQuery.value = ''
  resetKbPages()
}

function openEditor(item: KnowledgeBase | SourceDocument | null = null) {
  noticeMsg.value = ''
  editor.value = { item }
}

function onRenamed() {
  editor.value = null
  void loadDocs()
}

function onSaved(kb: KnowledgeBase) {
  const created = !editor.value?.item
  editor.value = null
  if (created) {
    openDataset(kb)
    return
  }
  const selected = store.state.composerLibraries.find((k) => k.id === kb.id)
  if (selected) selected.name = kb.name
  void loadKbs()
}

const removal = ref<KnowledgeBase | SourceDocument | null>(null)
const removing = ref(false)
const removalError = ref('')
function requestRemoval(item: KnowledgeBase | SourceDocument) {
  removalError.value = ''
  removal.value = item
}
async function submitRemoval() {
  const item = removal.value
  if (!item || removing.value) return
  removing.value = true
  removalError.value = ''
  const document = 'title' in item
  try {
    // 按确认时看到的版本删除，避免别人刚更新的内容也被删除。
    const { data } = await api.request<SourceDeletionAccepted>(
      (document ? '/source-documents/' : '/knowledge-bases/') + item.id,
      {
        method: 'DELETE',
        etag: '"' + item.revision + '"',
        schema: 'SourceDeletionAccepted',
        body: { excerptPolicy: 'remove_excerpts' },
        ...(document ? kbScopeParam() : scopeParam()),
      }
    )
    if (removal.value !== item) return
    removal.value = null
    noticeMsg.value = isEn.value
      ? 'Deletion requested. Affected citations: ' + data.affectedCitationCount
      : '已提交删除请求，涉及 ' + data.affectedCitationCount + ' 条引用。'
    if (document) await loadDocs()
    else {
      store.state.composerLibraries = store.state.composerLibraries.filter((k) => k.id !== item.id)
      await loadKbs()
    }
  } catch (failure) {
    removalError.value =
      failure instanceof Error ? failure.message : isEn.value ? 'Could not delete.' : '删除失败'
  } finally {
    removing.value = false
  }
}

function resetDataset() {
  docRequest++
  chunkRequest++
  loadingDocs.value = loadingChunks.value = false
  docs.value = []
  chunks.value = []
  docNextCursor.value = chunkNextCursor.value = null
  docTotal.value = chunkTotal.value = null
  selectedChunkDocId.value = docQuery.value = docFileType.value = chunkQuery.value = ''
  chunkPageIndex.value = 0
  chunkCursors = [null]
  retryRead.value = null
  noticeMsg.value = errorMsg.value = ''
}

function openDataset(kb: KnowledgeBase) {
  kbRequest++
  loadingKbs.value = false
  resetDataset()
  activeKb.value = kb
  detailTab.value = 'documents'
  store.navigate('knowledge', { knowledgeId: kb.id })
  resetDocPages()
}

function closeDataset() {
  activeKb.value = null
  resetDataset()
  store.navigate('knowledge', { knowledgeId: null })
  void loadKbs()
}

async function loadDocs() {
  const request = ++docRequest
  if (!activeKb.value) return
  retryRead.value = null
  loadingDocs.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(docPageSize.value) })
    if (docQuery.value.trim()) params.set('query', docQuery.value.trim())
    if (docFileType.value) params.set('fileType', docFileType.value)
    const cur = docCursors[docPageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<SourceList>(
      `/knowledge-bases/${activeKb.value.id}/documents?${params}`,
      { schema: 'SourceList', ...kbScopeParam() }
    )
    if (request !== docRequest) return
    if (!res.data.items.length && docPageIndex.value > 0) {
      resetDocPages()
      return
    }
    docs.value = res.data.items
    docNextCursor.value = res.data.nextCursor
    docTotal.value = res.data.totalCount ?? null
    if (!docs.value.some((doc) => doc.id === selectedChunkDocId.value && doc.currentVersionId)) {
      selectedChunkDocId.value = ''
      chunks.value = []
      const readyDoc = res.data.items.find((d) => !!d.currentVersionId)
      if (readyDoc) selectedChunkDocId.value = readyDoc.id
    }
  } catch (failure) {
    if (request !== docRequest) return
    docs.value = []
    docTotal.value = docNextCursor.value = null
    selectedChunkDocId.value = ''
    chunks.value = []
    chunkRequest++
    retryRead.value = loadDocs
    errorMsg.value = failure instanceof Error ? failure.message : '读取源文档列表失败'
  } finally {
    if (request === docRequest) loadingDocs.value = false
  }
}

function resetDocPages() {
  docPageIndex.value = 0
  docCursors = [null]
  void loadDocs()
}

function clearDocFilters() {
  docQuery.value = ''
  docFileType.value = ''
  resetDocPages()
}

async function onUploadDocument(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !activeKb.value || uploading.value) return
  // 文件读取和上传跨越多次等待，不能用后来打开的知识库提交原件。
  const target = activeKb.value
  const scope = kbScopeParam()
  const checkTarget = () => {
    if (activeKb.value !== target)
      throw new Error(isEn.value ? 'Knowledge base changed.' : '知识库已切换。')
  }
  uploading.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const sha256 = await fileSha256(file)
    checkTarget()
    const kbWsId = target.workspaceId ?? null
    const uploadRecord: AssetUpload = {
      input: {
        purpose: 'source',
        filename: file.name,
        mimeType: resolveSourceMime(file),
        sizeBytes: file.size,
        sha256,
        visibility: kbWsId ? 'workspace' : 'private',
        workspaceId: kbWsId,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
    }
    const advance = () =>
      advanceUpload(uploadRecord, file, {
        persist: () => Promise.resolve(),
        check: checkTarget,
        purpose: 'source',
        changedText: '文件内容已变更，请重新选择上传。',
        ...(kbWsId ? { workspaceId: kbWsId } : {}),
      })
    let upload = await advance()
    if (upload.status === 'verifying') {
      upload = await pollWhile(upload, advance, (s) => s.status === 'verifying', 30000)
    }
    if (upload.status !== 'ready' || !upload.assetId) {
      throw new Error(upload.failure?.message ?? '文件上传校验尚未就绪，请稍后刷新查看。')
    }
    checkTarget()
    const accepted = await api.request<Accepted>(`/knowledge-bases/${target.id}/documents`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Accepted',
      body: {
        assetId: upload.assetId,
        title: file.name.replace(/\.[^.]+$/, '') || file.name,
      },
      ...scope,
    })
    checkTarget()
    const readParseTask = async () => {
      checkTarget()
      return (
        await api.request<Task>(`/tasks/${accepted.data.taskId}`, {
          schema: 'Task',
          ...scope,
        })
      ).data
    }
    const task = await readParseTask()
      .then((initial) => pollWhile(initial, readParseTask, (t) => !isTaskFinished(t), 12000))
      .catch(() => undefined)
    checkTarget()
    await loadDocs()
    checkTarget()
    noticeMsg.value = isEn.value
      ? 'Uploaded “' + file.name + '”. Parsing requested.'
      : '已上传「' + file.name + '」并提交解析分块'
    if (task && isTaskFinished(task)) {
      if (task.state === 'succeeded')
        noticeMsg.value = isEn.value
          ? 'Document parsed: ' + file.name
          : '文档解析完成「' + file.name + '」'
      else {
        noticeMsg.value = ''
        errorMsg.value = isEn.value
          ? 'Uploaded, but parsing did not finish. Check Tasks.'
          : '文件已上传，解析未完成，请在任务列表查看原因。'
      }
    }
  } catch (failure) {
    if (activeKb.value === target)
      errorMsg.value = failure instanceof Error ? failure.message : '文档上传失败'
  } finally {
    uploading.value = false
  }
}

const pendingDocs = reactive(new Set<string>())
async function toggleDocEnabled(doc: SourceDocument, enabled: boolean) {
  const target = activeKb.value
  if (!target || pendingDocs.has(doc.id)) return
  pendingDocs.add(doc.id)
  errorMsg.value = ''
  try {
    await api.request<SourceDocument>('/source-documents/' + doc.id, {
      method: 'PATCH',
      etag: '"' + doc.revision + '"',
      schema: 'SourceDocument',
      body: { enabled },
      ...kbScopeParam(),
    })
    if (activeKb.value === target) await loadDocs()
  } catch (failure) {
    if (activeKb.value === target)
      errorMsg.value = failure instanceof Error ? failure.message : '切换检索状态失败'
  } finally {
    pendingDocs.delete(doc.id)
  }
}

function inspectDocChunks(doc: SourceDocument) {
  chunkQuery.value = ''
  selectedChunkDocId.value = doc.id
  detailTab.value = 'chunks'
  chunkPageIndex.value = 0
  chunkCursors = [null]
}

async function loadChunks() {
  const request = ++chunkRequest
  chunks.value = []
  const doc = docs.value.find((d) => d.id === selectedChunkDocId.value)
  if (!doc?.currentVersionId) {
    loadingChunks.value = false
    return
  }
  retryRead.value = null
  loadingChunks.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(chunkPageSize.value) })
    if (chunkQuery.value.trim()) params.set('query', chunkQuery.value.trim())
    const cur = chunkCursors[chunkPageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<SourceChunkList>(
      `/source-documents/${doc.id}/versions/${doc.currentVersionId}/chunks?${params}`,
      { schema: 'SourceChunkList', ...kbScopeParam() }
    )
    if (request !== chunkRequest) return
    chunks.value = res.data.items
    chunkNextCursor.value = res.data.nextCursor
    chunkTotal.value = res.data.totalCount ?? null
  } catch (failure) {
    if (request !== chunkRequest) return
    chunks.value = []
    chunkTotal.value = chunkNextCursor.value = null
    retryRead.value = loadChunks
    errorMsg.value = failure instanceof Error ? failure.message : '读取解析分块失败'
  } finally {
    if (request === chunkRequest) loadingChunks.value = false
  }
}

function resetChunkPages() {
  chunkPageIndex.value = 0
  chunkCursors = [null]
  void loadChunks()
}

watch(detailTab, (tab) => {
  if (tab === 'chunks' && selectedChunkDocId.value) void loadChunks()
})

watch([workspaceId, () => session.me?.user.id], () => {
  resetDataset()
  if (activeKb.value) store.navigate('knowledge', { knowledgeId: null })
  kbQuery.value = ''
  activeKb.value = null
  removal.value = null
  editor.value = null
  kbs.value = []
  kbNextCursor.value = kbTotal.value = null
  resetKbPages()
})

onMounted(() => void loadKbs())
</script>
