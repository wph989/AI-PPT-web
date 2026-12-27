<template>
  <div class="flex min-h-full flex-col">
    <header class="studio-subhero-sky border-b border-border py-[var(--workspace-top)]">
      <div class="workspace-frame flex flex-wrap items-center justify-between gap-4">
        <div class="stagger-in space-y-1" style="--stagger: 0">
          <div class="flex items-center gap-2.5">
            <h1 class="workspace-title">
              {{
                session.me
                  ? isEn
                    ? 'Manage templates'
                    : '模板管理'
                  : isEn
                    ? 'Template Gallery'
                    : '模板画廊'
              }}
            </h1>
          </div>
          <p class="text-[12.5px] text-muted-foreground">
            {{
              session.me
                ? isEn
                  ? 'Manage templates in this workspace. Published templates can be used in a new draft.'
                  : '管理当前工作空间的模板，已发布的模板可用于 AI 起稿。'
                : isEn
                  ? 'Preview layouts and colors before drafting.'
                  : '预览模板的版式和配色，选用后可带入 AI 起稿。'
            }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <form class="flex items-center gap-2" role="search" @submit.prevent="resetAndLoad">
            <select
              v-model="searchField"
              :aria-label="isEn ? 'Search by' : '查询字段'"
              class="h-8.5 rounded-lg border border-border bg-card px-2 text-sm"
              @change="resetAndLoad"
            >
              <option value="query">{{ isEn ? 'Name' : '名称' }}</option>
              <option value="purpose">{{ isEn ? 'Purpose' : '用途' }}</option>
              <option value="style">{{ isEn ? 'Style' : '风格' }}</option>
            </select>
            <div class="relative w-56">
              <Search
                class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="query"
                :aria-label="isEn ? 'Search templates' : '搜索模板'"
                type="search"
                maxlength="200"
                :placeholder="isEn ? 'Enter a keyword' : '输入关键词'"
                class="h-8.5 w-full rounded-xl border border-border bg-card/95 pl-8 pr-3 text-[12.5px] text-foreground shadow-2xs outline-none transition-all focus:border-sky-600 focus:ring-3 focus:ring-sky-500/12"
                @search="!query && resetAndLoad()"
              />
            </div>

            <Button type="submit" variant="outline" size="sm">{{
              isEn ? 'Search' : '查询'
            }}</Button>
          </form>
          <Button
            v-if="canCreateTemplate"
            size="sm"
            class="h-8.5 text-[12.5px]"
            @click="openImportModal()"
          >
            <Upload class="size-3.5" />
            {{ isEn ? 'Import PPTX Template' : '导入 PPTX 母版' }}
          </Button>
        </div>
      </div>

      <div
        v-if="session.me"
        class="workspace-frame mt-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div class="flex items-center gap-1">
          <Button
            v-for="pill in statusFilters"
            :key="pill.value"
            size="sm"
            :variant="status === pill.value ? 'secondary' : 'ghost'"
            :class="{ 'text-primary bg-primary/10': status === pill.value }"
            :aria-pressed="status === pill.value"
            @click="chooseStatus(pill.value)"
            >{{ pill.label }}</Button
          >
        </div>
        <div
          class="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5"
          role="group"
          :aria-label="isEn ? 'Template display mode' : '模板展示方式'"
        >
          <Button
            size="sm"
            :variant="viewMode === 'table' ? 'secondary' : 'ghost'"
            :aria-pressed="viewMode === 'table'"
            @click="viewMode = 'table'"
          >
            <List class="size-3.5" aria-hidden="true" />{{ isEn ? 'List' : '列表' }}
          </Button>
          <Button
            size="sm"
            :variant="viewMode === 'cards' ? 'secondary' : 'ghost'"
            :aria-pressed="viewMode === 'cards'"
            @click="viewMode = 'cards'"
          >
            <LayoutGrid class="size-3.5" aria-hidden="true" />{{ isEn ? 'Cards' : '卡片' }}
          </Button>
        </div>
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

      <div v-else-if="listFailed" class="flex justify-center py-6">
        <Button variant="outline" @click="loadTemplates()">{{
          isEn ? 'Retry loading templates' : '重新读取模板'
        }}</Button>
      </div>
      <div
        v-else-if="!templates.length"
        class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
      >
        <LayoutTemplate class="size-7 text-sky-600 dark:text-sky-400" />
        <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
          {{
            query.trim() || status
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
            v-if="query || status"
            type="button"
            class="cursor-pointer rounded-lg border border-border bg-card px-3 py-1 text-[12px] font-medium text-foreground hover:bg-secondary"
            @click="clearFilters()"
          >
            {{ isEn ? 'Clear filters' : '清空筛选条件' }}
          </button>
          <Button v-else-if="canCreateTemplate" size="sm" @click="openImportModal()">
            <Plus class="size-3.5" />
            {{ isEn ? 'Upload PPTX' : '导入第一套母版' }}
          </Button>
        </div>
      </div>

      <div
        v-else-if="session.me && viewMode === 'table'"
        class="overflow-hidden rounded-2xl border border-border bg-card"
      >
        <div
          class="overflow-x-auto"
          tabindex="0"
          role="region"
          :aria-label="isEn ? 'Template management' : '模板管理'"
        >
          <table
            class="w-full min-w-[880px] border-collapse text-left text-sm"
            :aria-busy="loading"
          >
            <caption class="sr-only">
              {{
                isEn ? 'Workspace templates' : '工作空间模板列表'
              }}
            </caption>
            <thead class="bg-secondary/45 text-[11px] font-semibold text-muted-foreground">
              <tr>
                <th scope="col" class="w-[136px] px-4 py-3">{{ isEn ? 'Preview' : '预览' }}</th>
                <th scope="col" class="px-3 py-3">{{ isEn ? 'Template' : '模板信息' }}</th>
                <th scope="col" class="w-28 px-3 py-3">{{ isEn ? 'Status' : '状态' }}</th>
                <th scope="col" class="w-px whitespace-nowrap px-3 py-3 text-right">
                  {{ isEn ? 'Actions' : '管理操作' }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border/70">
              <tr v-for="tpl in templates" :key="tpl.id" class="align-middle hover:bg-secondary/20">
                <td class="px-4 py-3">
                  <button
                    type="button"
                    class="block w-26 overflow-hidden rounded-lg border border-border bg-secondary"
                    :aria-label="tpl.name"
                    @click="openInspectModal(tpl)"
                  >
                    <TemplateCover
                      v-if="tpl.publishedVersionId || tpl.revision > 0"
                      :template="tpl"
                      :workspace-id="tpl.workspaceId ?? undefined"
                      :can-read="true"
                    />
                    <div v-else class="aspect-video" />
                  </button>
                </td>
                <th scope="row" class="max-w-0 wrap-anywhere px-3 py-3 font-normal">
                  <div class="font-medium text-foreground">{{ tpl.name }}</div>
                  <div class="mt-1 text-[11.5px] text-muted-foreground">
                    {{ tpl.catalogMetadata?.purpose || (isEn ? 'General' : '通用场景') }}
                    <span aria-hidden="true"> · </span>
                    {{ tpl.catalogMetadata?.style || (isEn ? 'Unspecified style' : '未设置风格') }}
                  </div>
                </th>
                <td class="px-3 py-3">
                  <CapabilityBadge :tone="tpl.status === 'published' ? 'emerald' : 'zinc'" dot>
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
                            : '草稿'
                    }}
                  </CapabilityBadge>
                </td>
                <td class="px-3 py-3">
                  <div class="flex justify-end gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      :aria-label="isEn ? `Preview ${tpl.name}` : `预览模板 ${tpl.name}`"
                      @click="openInspectModal(tpl)"
                    >
                      <Eye class="size-3.5" aria-hidden="true" />
                      {{ isEn ? 'Preview' : '预览' }}
                    </Button>
                    <Button
                      v-if="canManageTemplate(tpl)"
                      variant="outline"
                      size="xs"
                      :aria-label="
                        isEn ? `Edit information for ${tpl.name}` : `编辑模板信息 ${tpl.name}`
                      "
                      @click="openEditTemplate(tpl)"
                    >
                      <Pencil class="size-3.5" aria-hidden="true" />
                      {{ isEn ? 'Edit info' : '编辑信息' }}
                    </Button>
                    <Button
                      v-if="canEditLayout(tpl)"
                      variant="outline"
                      size="xs"
                      :aria-label="
                        isEn ? `Edit layout for ${tpl.name}` : `编辑模板版式 ${tpl.name}`
                      "
                      @click="openInspectModal(tpl, true)"
                    >
                      {{ isEn ? 'Edit layout' : '编辑版式' }}
                    </Button>
                    <Button
                      v-if="canManageTemplate(tpl)"
                      variant="outline"
                      size="xs"
                      :disabled="savingMeta"
                      @click="toggleTemplateActive(tpl)"
                    >
                      {{
                        tpl.status === 'inactive'
                          ? isEn
                            ? 'Enable'
                            : '启用'
                          : isEn
                            ? 'Disable'
                            : '停用'
                      }}
                    </Button>
                    <Button
                      v-if="canManageTemplate(tpl)"
                      variant="ghost"
                      size="xs"
                      class="text-destructive hover:bg-destructive/10"
                      :disabled="savingMeta"
                      :aria-label="isEn ? `Delete ${tpl.name}` : `删除模板 ${tpl.name}`"
                      @click="requestDelete(tpl)"
                    >
                      <Trash2 class="size-3.5" aria-hidden="true" />
                      {{ isEn ? 'Delete' : '删除' }}
                    </Button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div
        v-else
        :aria-busy="loading"
        class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
      >
        <article
          v-for="(tpl, idx) in templates"
          :key="tpl.id"
          v-spotlight
          :style="{ '--stagger': Math.min(idx + 2, 10) }"
          class="stagger-in spring-lift group flex flex-col overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-card shadow-[var(--shadow-card)] hover:border-sky-600/35 hover:shadow-[var(--shadow-bento)] dark:border-white/[0.09]"
        >
          <button
            type="button"
            :aria-label="tpl.name"
            class="relative aspect-video w-full cursor-pointer overflow-hidden border-b border-border bg-secondary text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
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
                class="flex h-full items-center justify-center bg-gradient-to-br from-sky-50 to-blue-50 text-[12.5px] font-medium text-muted-foreground dark:from-slate-900 dark:to-blue-950/40"
              >
                {{ tpl.name }}
              </div>
            </div>
          </button>

          <div class="flex items-start justify-between gap-2 px-3.5 py-3">
            <div class="min-w-0">
              <h2 class="truncate text-sm font-semibold text-foreground" :title="tpl.name">
                {{ tpl.name }}
              </h2>
              <div class="mt-0.5 truncate text-xs text-muted-foreground">
                {{ tpl.catalogMetadata?.purpose || (isEn ? 'General' : '通用场景') }} ·
                {{ tpl.catalogMetadata?.style || (isEn ? 'Unspecified style' : '未设置风格') }}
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
                      : '草稿'
              }}
            </CapabilityBadge>
          </div>
          <div
            class="mt-auto flex flex-wrap items-center justify-end gap-1 border-t border-border/70 p-2"
          >
            <Button variant="outline" size="xs" class="px-1.5" @click="openInspectModal(tpl)">
              <Eye class="size-3.5" aria-hidden="true" />{{ isEn ? 'Preview' : '预览' }}
            </Button>
            <Button
              v-if="session.me && canManageTemplate(tpl)"
              variant="outline"
              size="xs"
              class="px-1.5"
              @click="openEditTemplate(tpl)"
            >
              {{ isEn ? 'Edit info' : '编辑信息' }}
            </Button>
            <Button
              v-if="session.me && canEditLayout(tpl)"
              variant="outline"
              size="xs"
              class="px-1.5"
              @click="openInspectModal(tpl, true)"
            >
              {{ isEn ? 'Edit layout' : '编辑版式' }}
            </Button>
            <Button
              v-if="session.me && canManageTemplate(tpl)"
              variant="outline"
              size="xs"
              class="px-1.5"
              :disabled="savingMeta"
              @click="toggleTemplateActive(tpl)"
            >
              {{
                tpl.status === 'inactive' ? (isEn ? 'Enable' : '启用') : isEn ? 'Disable' : '停用'
              }}
            </Button>
            <Button
              v-if="session.me && canManageTemplate(tpl)"
              variant="ghost"
              size="xs"
              class="px-1.5 text-destructive hover:bg-destructive/10"
              :disabled="savingMeta"
              :aria-label="isEn ? `Delete ${tpl.name}` : `删除模板 ${tpl.name}`"
              @click="requestDelete(tpl)"
            >
              {{ isEn ? 'Delete' : '删除' }}
            </Button>
            <Button
              v-if="!session.me && tpl.publishedVersionId"
              size="sm"
              @click="useInspectedTemplate(tpl)"
            >
              {{ isEn ? 'Use template' : '选用此模板' }}
            </Button>
          </div>
        </article>
      </div>

      <PaginationBar
        v-if="!listFailed"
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
      :close-disabled="importing"
      @dismiss="importOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitImportTemplate">
        <Alert v-if="dialogError" tone="error">{{ dialogError }}</Alert>
        <fieldset class="space-y-3.5" :disabled="importing">
          <div class="space-y-1">
            <label :for="`${formId}-name`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Template Name' : '模板名称' }}
            </label>
            <Input
              :id="`${formId}-name`"
              v-model="importDraft.name"
              autofocus
              required
              maxlength="120"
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
                maxlength="120"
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
                maxlength="120"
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
        </fieldset>
        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" :disabled="importing" @click="importOpen = false">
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

    <Dialog
      :open="discardLayoutOpen"
      :title="isEn ? 'Discard layout changes?' : '放弃版式修改？'"
      show-close
      role="alertdialog"
      class="max-w-[420px]"
      @dismiss="discardLayoutOpen = false"
    >
      <div class="space-y-4 pt-1">
        <p class="text-sm leading-6 text-muted-foreground">
          {{ isEn ? 'Your unsaved layout changes will be lost.' : '尚未保存的版式改动会丢失。' }}
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="outline" autofocus @click="discardLayoutOpen = false">{{
            isEn ? 'Keep editing' : '继续编辑'
          }}</Button>
          <Button variant="destructive" @click="discardChangesAndClose">{{
            isEn ? 'Discard changes' : '放弃修改'
          }}</Button>
        </div>
      </div>
    </Dialog>

    <Dialog
      v-if="inspectedTpl"
      :title="inspectedTpl.name"
      show-close
      size="xl"
      :class="editingLayout ? 'w-[96vw] max-h-[96vh]' : 'max-h-[94vh]'"
      :close-on-outside="!editingLayout"
      :close-disabled="panel?.busy"
      @dismiss="closeInspectModal"
    >
      <template #header-actions>
        <Button
          v-if="
            !editingLayout && inspectedTpl.status === 'published' && inspectedTpl.publishedVersionId
          "
          size="sm"
          @click="useInspectedTemplate(inspectedTpl)"
        >
          <Sparkles class="size-3.5" />{{ isEn ? 'Use Template' : '选用此模板起稿' }}
        </Button>
      </template>
      <div
        class="min-h-0 overflow-hidden rounded-xl border border-border bg-secondary"
        :class="editingLayout ? 'h-[calc(96vh-112px)]' : 'h-[min(74vh,760px)]'"
      >
        <TemplateWorkspacePanel
          ref="panel"
          :template="inspectedTpl"
          :workspace-id="inspectedTpl.workspaceId ?? undefined"
          :can-manage="editingLayout && canEditLayout(inspectedTpl)"
          :actions="scopeActions"
          @saved="handleTemplateVersionSaved"
          @denied="handleAccessDenied"
        />
      </div>
    </Dialog>

    <Dialog
      :open="!!templateToEdit"
      :title="isEn ? 'Edit template information' : '编辑模板信息'"
      show-close
      class="max-w-[480px]"
      :close-disabled="savingMeta"
      @dismiss="templateToEdit = null"
    >
      <form v-if="templateToEdit" class="space-y-3.5 pt-1" @submit.prevent="saveTemplateInfo()">
        <Alert v-if="dialogError" tone="error">{{ dialogError }}</Alert>
        <fieldset class="space-y-3.5" :disabled="savingMeta">
          <div class="space-y-1">
            <label :for="`${formId}-edit-name`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Template name' : '模板名称' }}
            </label>
            <Input
              :id="`${formId}-edit-name`"
              v-model="editDraft.name"
              autofocus
              required
              maxlength="120"
            />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label
                :for="`${formId}-edit-purpose`"
                class="text-[12px] font-medium text-foreground"
              >
                {{ isEn ? 'Purpose' : '适用场景' }}
              </label>
              <Input :id="`${formId}-edit-purpose`" v-model="editDraft.purpose" maxlength="120" />
            </div>
            <div class="space-y-1">
              <label :for="`${formId}-edit-style`" class="text-[12px] font-medium text-foreground">
                {{ isEn ? 'Style' : '视觉风格' }}
              </label>
              <Input :id="`${formId}-edit-style`" v-model="editDraft.style" maxlength="120" />
            </div>
          </div>
        </fieldset>
        <div class="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            type="button"
            :disabled="savingMeta"
            @click="templateToEdit = null"
          >
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button type="submit" :disabled="savingMeta || !editDraft.name.trim()">
            {{ savingMeta ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save' : '保存修改' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <Dialog
      :open="!!templateToDelete"
      :title="isEn ? 'Delete template?' : '删除模板？'"
      show-close
      class="max-w-[420px]"
      :close-disabled="savingMeta"
      @dismiss="templateToDelete = null"
    >
      <div v-if="templateToDelete" class="space-y-4 pt-1">
        <Alert v-if="dialogError" tone="error">{{ dialogError }}</Alert>
        <p class="text-[13px] leading-6 text-muted-foreground">
          {{
            isEn
              ? `“${templateToDelete.name}” will be removed from this workspace.`
              : `模板「${templateToDelete.name}」将从当前工作空间移除。`
          }}
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            autofocus
            :disabled="savingMeta"
            @click="templateToDelete = null"
            >{{ isEn ? 'Keep template' : '保留模板' }}</Button
          >
          <Button
            variant="destructive"
            :disabled="savingMeta"
            @click="deleteTemplate(templateToDelete)"
            >{{
              savingMeta ? (isEn ? 'Deleting…' : '删除中…') : isEn ? 'Confirm deletion' : '确认删除'
            }}</Button
          >
        </div>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import {
  Eye,
  LayoutGrid,
  LayoutTemplate,
  List,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from '@lucide/vue'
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
import { managesResource } from '@/modules/shared/team-admin'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { pollWhile } from '@/modules/shared/wait-until'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import TemplateWorkspacePanel from '@/modules/templates/TemplateWorkspacePanel.vue'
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
const searchField = ref('query')
const status = ref('')
const viewMode = ref<'table' | 'cards'>('table')
const listFailed = ref(false)
// 展示偏好只保存视图名称，浏览器禁止存储时仍允许切换。
const viewPreference = 'pagecraft:template-view'
try {
  if (localStorage.getItem(viewPreference) === 'cards') viewMode.value = 'cards'
} catch {
  /* 沿用默认视图 */
}
watch(viewMode, (mode) => {
  try {
    localStorage.setItem(viewPreference, mode)
  } catch {
    /* 仅在当前页面生效 */
  }
})
const dialogError = ref('')
const panel = ref<InstanceType<typeof TemplateWorkspacePanel>>()
const editingLayout = ref(false)
const discardLayoutOpen = ref(false)
const statusFilters = computed(() => [
  { value: '', label: isEn.value ? 'All statuses' : '全部状态' },
  { value: 'published', label: isEn.value ? 'Published' : '已发布' },
  { value: 'draft', label: isEn.value ? 'Draft' : '草稿' },
  { value: 'inactive', label: isEn.value ? 'Inactive' : '已停用' },
])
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
const templateToDelete = ref<Template | null>(null)
const templateToEdit = ref<Template | null>(null)
const savingMeta = ref(false)
const editDraft = reactive({ name: '', purpose: '', style: '' })
const scopeActions = computed(() => {
  if (!session.me) return []
  return activeScope.value === 'personal'
    ? session.me.personalActions
    : (session.workspaces.find((ws) => ws.id === activeScope.value)?.actions ?? [])
})
const canCreateTemplate = computed(() => scopeActions.value.includes('template.create'))
function canManageTemplate(tpl: Template) {
  return (
    scopeActions.value.includes('template.manage') &&
    managesResource(tpl, scopeActions.value, session.me?.user.id)
  )
}
function canEditLayout(tpl: Template) {
  return (
    canManageTemplate(tpl) &&
    tpl.ownerId === session.me?.user.id &&
    ['asset.read', 'asset.download', 'asset.create', 'asset.owner'].every((action) =>
      scopeActions.value.includes(action)
    )
  )
}

function scopeParam() {
  const wsId = activeScope.value === 'personal' ? undefined : activeScope.value
  return wsId ? { workspaceId: wsId } : {}
}

function clearFilters() {
  query.value = ''
  status.value = ''
  resetAndLoad()
}

function chooseStatus(value: string) {
  status.value = value
  resetAndLoad()
}

function requestDelete(template: Template) {
  dialogError.value = ''
  templateToDelete.value = template
}

function openImportModal() {
  dialogError.value = ''
  dialogError.value = ''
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
  if (!canCreateTemplate.value || !importDraft.file || !importDraft.name.trim() || importing.value)
    return
  importing.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const file = importDraft.file
    const wsId = scopeParam().workspaceId ?? null
    const account = session.me?.user.id
    const check = () => {
      if (
        !canCreateTemplate.value ||
        account !== session.me?.user.id ||
        (scopeParam().workspaceId ?? null) !== wsId
      )
        throw new Error(isEn.value ? 'Workspace changed.' : '当前工作空间已切换，请重新导入。')
    }
    const sha256 = await fileSha256(file)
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
        check,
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
    check()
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
          purpose: importDraft.purpose.trim(),
          style: importDraft.style.trim(),
        },
      },
    })
    check()
    importOpen.value = false
    clearFilters()
    await trackValidation(accepted.data)
  } catch (failure) {
    dialogError.value = failure instanceof Error ? failure.message : '导入 PPTX 母版失败'
  } finally {
    importing.value = false
  }
}

async function trackValidation(receipt: Accepted) {
  const scope = scopeParam()
  const read = async () =>
    (await api.request<Task>(`/tasks/${receipt.taskId}`, { schema: 'Task', ...scope })).data
  const pending = isEn.value
    ? 'Submitted for validation. See Tasks for progress.'
    : '已提交模板解析，可在任务列表查看进度。'
  noticeMsg.value = pending
  const task = await read()
    .then((initial) => pollWhile(initial, read, (t) => !isTaskFinished(t), 12000))
    .catch(() => null)
  if (scope.workspaceId !== scopeParam().workspaceId || noticeMsg.value !== pending) return
  if (task && isTaskFinished(task)) {
    noticeMsg.value =
      task.state === 'succeeded'
        ? isEn.value
          ? 'Template processed.'
          : '模板解析完成。'
        : isEn.value
          ? 'Validation did not complete. Check Tasks.'
          : '模板解析未成功，请在任务列表查看原因。'
    await loadTemplates()
  }
}

function openInspectModal(tpl: Template, edit = false) {
  editingLayout.value = edit
  inspectedTpl.value = tpl
}

function openEditTemplate(tpl: Template) {
  if (!canManageTemplate(tpl)) return
  dialogError.value = ''
  templateToEdit.value = tpl
  editDraft.name = tpl.name
  editDraft.purpose = tpl.catalogMetadata?.purpose ?? ''
  editDraft.style = tpl.catalogMetadata?.style ?? ''
}

// 按用户看到的修订提交，避免用最新 ETag 覆盖其他人刚保存的修改。
const revisionTag = (tpl: Template) => `"${tpl.revision}"`

async function saveTemplateInfo() {
  const target = templateToEdit.value
  const name = editDraft.name.trim()
  if (!target || !canManageTemplate(target) || savingMeta.value || !name) return
  savingMeta.value = true
  dialogError.value = noticeMsg.value = ''
  const purpose = editDraft.purpose.trim()
  const style = editDraft.style.trim()
  const scope = scopeParam()
  let updated = target
  try {
    if (name !== target.name) {
      updated = (
        await api.request<Template>(`/templates/${target.id}`, {
          method: 'PATCH',
          etag: revisionTag(target),
          schema: 'Template',
          body: { name },
          ...scope,
        })
      ).data
    }
    if (
      purpose !== (target.catalogMetadata?.purpose ?? '') ||
      style !== (target.catalogMetadata?.style ?? '')
    ) {
      updated = (
        await api.request<Template>(`/templates/${target.id}/catalog`, {
          method: 'PUT',
          etag: revisionTag(updated),
          schema: 'Template',
          body: { purpose, style },
          ...scope,
        })
      ).data
    }
    templateToEdit.value = null
    noticeMsg.value = isEn.value ? 'Template information saved.' : '模板信息已更新'
    await loadTemplates()
  } catch (failure) {
    // 两次写入各自有修订号。名称已保存时，重试只提交尚未保存的分类。
    const partial = updated !== target
    if (partial) templateToEdit.value = updated
    dialogError.value =
      (partial
        ? isEn.value
          ? 'Name saved. Tags not saved. '
          : '名称已保存，用途和风格未保存。'
        : '') + (failure instanceof Error ? failure.message : '保存模板信息失败')
    await loadTemplates()
  } finally {
    savingMeta.value = false
  }
}

function closeInspectModal() {
  if (panel.value?.busy) return
  if (panel.value?.hasChanges()) {
    discardLayoutOpen.value = true
    return
  }
  inspectedTpl.value = null
}

function discardChangesAndClose() {
  discardLayoutOpen.value = false
  inspectedTpl.value = null
}

function handleAccessDenied() {
  inspectedTpl.value = null
  errorMsg.value = isEn.value
    ? 'Access to this template was denied.'
    : '当前账号无法读取此模板或原件，请检查权限。'
}

function handleTemplateVersionSaved(receipt: Accepted) {
  inspectedTpl.value = null
  resetAndLoad()
  void trackValidation(receipt)
}

function useInspectedTemplate(tpl: Template) {
  if (tpl.status !== 'published' || !tpl.publishedVersionId) return
  inspectedTpl.value = null
  store.composeWithTemplate(tpl.publishedVersionId, tpl.name)
}

async function toggleTemplateActive(tpl: Template) {
  if (!canManageTemplate(tpl) || savingMeta.value) return
  savingMeta.value = true
  errorMsg.value = noticeMsg.value = ''
  const enable = tpl.status === 'inactive'
  try {
    await api.request<Template>(`/templates/${tpl.id}/${enable ? 'activation' : 'deactivation'}`, {
      method: 'POST',
      etag: revisionTag(tpl),
      schema: 'Template',
      ...scopeParam(),
      ...(!enable
        ? {
            idempotencyKey: crypto.randomUUID(),
            body: { reason: isEn.value ? 'Deactivated manually' : '手动停用模板' },
          }
        : {}),
    })
    await loadTemplates()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '切换模板状态失败'
  } finally {
    savingMeta.value = false
  }
}

async function deleteTemplate(tpl: Template) {
  if (!canManageTemplate(tpl) || savingMeta.value) return
  savingMeta.value = true
  dialogError.value = noticeMsg.value = ''
  try {
    await api.request(`/templates/${tpl.id}`, {
      method: 'DELETE',
      etag: revisionTag(tpl),
      ...scopeParam(),
    })
    templateToDelete.value = null
    templates.value = templates.value.filter((item) => item.id !== tpl.id)
    noticeMsg.value = isEn.value ? 'Template deleted.' : '模板已删除'
    await loadTemplates()
  } catch (failure) {
    dialogError.value = failure instanceof Error ? failure.message : '删除模板失败'
    await loadTemplates()
  } finally {
    savingMeta.value = false
  }
}

let requestNumber = 0
async function loadTemplates() {
  const current = ++requestNumber
  loading.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(pageSize.value) })
    if (query.value.trim()) params.set(searchField.value, query.value.trim())
    if (status.value && session.me) params.set('status', status.value)
    const cursor = cursors[pageIndex.value]
    if (cursor) params.set('cursor', cursor)
    const { data } = await api.request<TemplateList>(
      `${session.me ? '' : '/public'}/templates?${params}`,
      {
        schema: 'TemplateList',
        ...(session.me ? scopeParam() : {}),
      }
    )
    // 旧搜索请求不能把新空间或新筛选结果覆盖掉。
    if (current !== requestNumber) return
    if (!data.items.length && pageIndex.value > 0) {
      resetAndLoad()
      return
    }
    listFailed.value = false
    templates.value = data.items
    nextCursor.value = data.nextCursor
    totalCount.value = data.totalCount ?? null
  } catch (failure) {
    if (current !== requestNumber) return
    listFailed.value = true
    templates.value = []
    nextCursor.value = null
    totalCount.value = null
    errorMsg.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Failed to load templates.'
          : '读取模板列表失败'
  } finally {
    if (current === requestNumber) loading.value = false
  }
}

function resetAndLoad() {
  pageIndex.value = 0
  cursors = [null]
  void loadTemplates()
}

watch([() => session.me?.user.id, activeScope], () => {
  templates.value = []
  inspectedTpl.value = templateToDelete.value = templateToEdit.value = null
  importOpen.value = false
  noticeMsg.value = ''
  clearFilters()
})
onMounted(resetAndLoad)
</script>
