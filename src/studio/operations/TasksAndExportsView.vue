<template>
  <div class="flex min-h-full flex-col">
    <!-- Tinted Telemetry Header -->
    <header
      class="studio-subhero-indigo workspace-sticky-header sticky top-0 z-20 border-b border-border"
    >
      <div class="workspace-frame flex min-h-16 flex-wrap items-center justify-between gap-3 py-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="workspace-title">
            {{
              mode === 'downloads'
                ? isEn
                  ? 'PPTX Exports'
                  : 'PPTX 导出中心'
                : isEn
                  ? 'Tasks & Schedules'
                  : '任务与定时'
            }}
          </h1>

          <div
            v-if="mode === 'tasks'"
            class="inline-flex items-center rounded-xl border border-border bg-white/80 p-0.5 shadow-2xs dark:bg-white/[0.06]"
          >
            <button
              type="button"
              :class="[
                'h-7 cursor-pointer rounded-lg px-2.5 text-[12px] font-medium transition-all',
                store.state.taskSubTab === 'queue'
                  ? 'bg-blue-700 text-white shadow-2xs dark:bg-blue-400 dark:text-slate-950'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              :aria-pressed="store.state.taskSubTab === 'queue'"
              @click="store.setTaskSubTab('queue')"
            >
              {{ isEn ? 'Task Queue' : '任务队列' }}
            </button>
            <button
              type="button"
              :class="[
                'h-7 cursor-pointer rounded-lg px-2.5 text-[12px] font-medium transition-all',
                store.state.taskSubTab === 'schedules'
                  ? 'bg-blue-700 text-white shadow-2xs dark:bg-blue-400 dark:text-slate-950'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              :aria-pressed="store.state.taskSubTab === 'schedules'"
              @click="store.setTaskSubTab('schedules')"
            >
              {{ isEn ? 'Schedules' : '定时规则' }}
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <Button
            v-if="mode === 'tasks' && store.state.taskSubTab === 'schedules' && canManageSchedules"
            size="sm"
            class="h-8 text-[12px]"
            @click="openCreateSchedule()"
          >
            <Plus class="size-3.5" />
            {{ isEn ? 'New Schedule' : '新建定时规则' }}
          </Button>

          <Button variant="outline" size="sm" class="h-8" :disabled="loading" @click="reload()">
            <RefreshCw :class="['size-3.5', loading && 'animate-spin']" />
            {{ isEn ? 'Refresh' : '刷新状态' }}
          </Button>
        </div>
      </div>
    </header>

    <div class="workspace-frame flex-1 space-y-5 py-[var(--workspace-top)]">
      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

      <!-- 关键摘要共用一行，给任务列表和下载记录留出首屏空间。 -->
      <div
        class="grid grid-cols-2 divide-x divide-border rounded-xl border border-border bg-card"
        v-if="!loadFailed"
      >
        <div
          v-for="kpi in kpiCards"
          :key="kpi.label"
          class="flex min-w-0 items-center justify-between gap-2 px-4 py-3"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">{{ kpi.label }}</div>
            <div
              class="mt-1 text-lg leading-tight font-semibold tracking-tight text-foreground tabular-nums"
            >
              {{ kpi.value }}
            </div>
          </div>
          <span :class="['grid size-9 place-items-center rounded-xl border', kpi.tone]">
            <component :is="kpi.icon" class="size-4" />
          </span>
        </div>
      </div>

      <Transition name="studio-pane" mode="out-in">
        <!-- 1. Published Exports View -->
        <div v-if="mode === 'downloads'" key="downloads" class="space-y-4">
          <div class="workspace-toolbar justify-between">
            <div class="relative w-72">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="exportSearch"
                maxlength="200"
                :aria-label="isEn ? 'Filter exports' : '筛选导出记录'"
                type="search"
                :placeholder="
                  isEn ? 'Filter deck or .pptx filename…' : '筛选文稿标题或 .pptx 文件名…'
                "
                class="h-8.5 w-full rounded-xl border border-border bg-card pl-8.5 pr-3 text-[12.5px] text-foreground outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div
            v-if="!exportsList.length && !loading && !loadFailed"
            class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
          >
            <Download class="size-7 text-sky-600 dark:text-sky-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{
                exportSearch.trim()
                  ? isEn
                    ? 'No matching exports'
                    : '没有匹配的导出记录'
                  : isEn
                    ? 'No published PPTX exports yet'
                    : '暂无已发布的 PPTX 导出记录'
              }}
            </p>
            <Button
              v-if="exportSearch.trim()"
              size="sm"
              variant="outline"
              class="mt-3"
              @click="exportSearch = ''"
            >
              {{ isEn ? 'Clear search' : '清除搜索' }}
            </Button>
            <p v-else class="mt-1 text-[12px] text-muted-foreground">
              {{
                isEn
                  ? 'Open any presentation canvas to export native editable .pptx slides.'
                  : '进入任意文稿画布即可一键导出高保真可编辑 .pptx 文件。'
              }}
            </p>
          </div>

          <div v-else-if="exportsList.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Presentation / File' : '文稿与导出文件名' }}</th>
                  <th class="w-28">{{ isEn ? 'Version' : '快照版本' }}</th>
                  <th class="w-32">{{ isEn ? 'SHA-256' : 'SHA-256 校验值' }}</th>
                  <th class="w-24">{{ isEn ? 'Size' : '文件大小' }}</th>
                  <th class="w-40">{{ isEn ? 'Published' : '发布时间' }}</th>
                  <th class="w-44 text-right">{{ isEn ? 'Actions' : '操作' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in exportsList" :key="item.id">
                  <td>
                    <div class="font-medium text-foreground">{{ item.deckTitle }}</div>
                    <div class="font-mono text-[11.5px] text-muted-foreground">
                      {{ item.filename }}
                    </div>
                  </td>
                  <td>
                    <CapabilityBadge tone="teal">
                      v{{ item.contentRevision }} · {{ item.pageCount }}P
                    </CapabilityBadge>
                  </td>
                  <td>
                    <span
                      class="inline-flex items-center rounded-md border border-border bg-secondary/50 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                      :title="`SHA-256: ${item.finalSha256}`"
                    >
                      {{ item.finalSha256.slice(0, 10) }}…
                    </span>
                  </td>
                  <td class="tabular-nums text-[12px] text-muted-foreground">
                    {{ formatBytes(item.sizeBytes) }}
                  </td>
                  <td class="tabular-nums text-[12px] text-muted-foreground">
                    {{ formatDateTime(item.publishedAt) }}
                  </td>
                  <td class="text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        class="h-7 px-2 text-[12px]"
                        @click="store.openCloudDeck(item.deckId)"
                      >
                        {{ isEn ? 'Deck' : '打开文稿' }}
                      </Button>
                      <Button
                        size="sm"
                        class="h-7 px-2.5 text-[12px]"
                        :disabled="!item.downloadEligible || downloadingId === item.id"
                        @click="handleDownloadExport(item)"
                      >
                        <Download class="size-3" />
                        {{
                          downloadingId === item.id
                            ? isEn
                              ? 'Preparing…'
                              : '获取中…'
                            : isEn
                              ? 'Download'
                              : '下载 PPTX'
                        }}
                      </Button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <PaginationBar
            :page="exportPageIndex + 1"
            :page-size="exportPageSize"
            :total="exportTotal"
            :has-next="!!exportNextCursor"
            :disabled="loading"
            @update:pageSize="
              (s) => {
                exportPageSize = s
                exportPageIndex = 0
                exportCursors.splice(0, exportCursors.length, null)
                reload()
              }
            "
            @first="
              () => {
                exportPageIndex = 0
                reload()
              }
            "
            @prev="
              () => {
                if (exportPageIndex > 0) {
                  exportPageIndex -= 1
                  reload()
                }
              }
            "
            @next="
              () => {
                if (exportNextCursor) {
                  exportCursors[exportPageIndex + 1] = exportNextCursor
                  exportPageIndex += 1
                  reload()
                }
              }
            "
          />
        </div>

        <!-- 2. Tasks Queue View -->
        <div v-else-if="store.state.taskSubTab === 'queue'" key="queue" class="space-y-4">
          <!-- State Filter Pills -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="pill in taskStatePills"
              :key="pill.value"
              type="button"
              :aria-pressed="taskStateFilter === pill.value"
              :class="[
                'inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-[11.5px] font-medium transition-all',
                taskStateFilter === pill.value
                  ? 'border-blue-700 bg-blue-700 text-white shadow-2xs dark:border-blue-400 dark:bg-blue-400 dark:text-slate-950'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              ]"
              @click="filterTasks(pill.value)"
            >
              {{ pill.label }}
            </button>
          </div>

          <div
            v-if="!tasks.length && !loading && !loadFailed"
            class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
          >
            <Activity class="size-7 text-blue-600 dark:text-blue-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{
                taskStateFilter
                  ? isEn
                    ? 'No tasks match this status'
                    : '没有匹配该状态的任务'
                  : isEn
                    ? 'No background tasks yet'
                    : '暂无后台任务'
              }}
            </p>
            <Button
              v-if="taskStateFilter"
              size="sm"
              variant="outline"
              class="mt-3"
              @click="filterTasks('')"
            >
              {{ isEn ? 'Clear filter' : '清除筛选' }}
            </Button>
          </div>

          <div v-else-if="tasks.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Capability' : '任务类型' }}</th>
                  <th>{{ isEn ? 'Progress / Phase' : '当前阶段' }}</th>
                  <th class="w-32">{{ isEn ? 'State' : '执行状态' }}</th>
                  <th class="w-64 text-right">
                    {{ isEn ? 'Controls & Deck' : '任务控制与关联文稿' }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in tasks" :key="t.id">
                  <td>
                    <div class="font-medium text-foreground">
                      {{ capabilityLabel(t.capability) }}
                    </div>
                    <div v-if="t.deckId" class="mt-0.5 text-[11px] text-muted-foreground">
                      {{ deckTitle(t.deckId) || (isEn ? 'Linked presentation' : '关联文稿') }}
                    </div>
                  </td>
                  <td class="text-[12px] text-muted-foreground">
                    <div>{{ t.progress?.message || t.progress?.phase || '—' }}</div>
                    <div v-if="t.progress?.totalUnits" class="mt-1.5 flex items-center gap-2">
                      <div class="h-1.5 w-36 overflow-hidden rounded-full bg-secondary">
                        <div
                          class="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-500 transition-all duration-300"
                          :style="{
                            width: `${Math.min(100, Math.round((t.progress.completedUnits / t.progress.totalUnits) * 100))}%`,
                          }"
                        />
                      </div>
                      <span class="font-mono text-[10.5px] tabular-nums">
                        {{ t.progress.completedUnits }}/{{ t.progress.totalUnits }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <CapabilityBadge
                      :tone="
                        t.state === 'succeeded'
                          ? 'emerald'
                          : t.state === 'failed' || t.state === 'cancelled'
                            ? 'rose'
                            : t.state === 'paused'
                              ? 'amber'
                              : 'teal'
                      "
                      dot
                    >
                      {{ taskStateLabels[t.state] }}
                    </CapabilityBadge>
                  </td>
                  <td class="text-right">
                    <div class="inline-flex flex-wrap items-center justify-end gap-1">
                      <Button
                        v-for="act in t.allowedActions"
                        :key="act"
                        variant="outline"
                        size="xs"
                        :disabled="controllingTaskId === t.id"
                        @click="sendTaskControl(t, act)"
                      >
                        {{ actionLabel(act) }}
                      </Button>

                      <Button variant="ghost" size="xs" @click="openTaskSteps(t, $event)">
                        {{ isEn ? 'Steps' : '步骤' }}
                      </Button>

                      <Button
                        v-if="t.deckId"
                        variant="ghost"
                        size="xs"
                        class="text-blue-700 dark:text-blue-300"
                        @click="store.openCloudDeck(t.deckId!)"
                      >
                        {{ isEn ? 'Deck →' : '文稿 →' }}
                      </Button>
                      <Button
                        v-if="
                          canControlTask(t) &&
                          !(t.capability === 'deck.export' && t.state === 'succeeded') &&
                          ['cancelled', 'succeeded', 'failed', 'skipped'].includes(t.state)
                        "
                        variant="ghost"
                        size="xs"
                        class="text-destructive hover:bg-destructive/10"
                        @click="confirmTaskDeletion(t)"
                      >
                        {{ isEn ? 'Delete' : '删除' }}
                      </Button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <PaginationBar
            :page="taskPageIndex + 1"
            :page-size="taskPageSize"
            :total="taskTotal"
            :has-next="!!taskNextCursor"
            :disabled="loading"
            @update:pageSize="
              (s) => {
                taskPageSize = s
                taskPageIndex = 0
                taskCursors.splice(0, taskCursors.length, null)
                reload()
              }
            "
            @first="
              () => {
                taskPageIndex = 0
                reload()
              }
            "
            @prev="
              () => {
                if (taskPageIndex > 0) {
                  taskPageIndex -= 1
                  reload()
                }
              }
            "
            @next="
              () => {
                if (taskNextCursor) {
                  taskCursors[taskPageIndex + 1] = taskNextCursor
                  taskPageIndex += 1
                  reload()
                }
              }
            "
          />
        </div>

        <!-- 3. Schedules View -->
        <div v-else key="schedules" class="space-y-4">
          <div
            v-if="!schedules.length && !loading && !loadFailed"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/30 py-16 text-center"
          >
            <Clock class="size-7 text-amber-600 dark:text-amber-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{ isEn ? 'No scheduled automations configured.' : '暂无已配置的定时生成与质检规则' }}
            </p>
            <Button
              v-if="canManageSchedules"
              size="sm"
              class="mt-3.5"
              @click="openCreateSchedule()"
            >
              <Plus class="size-3.5" />
              {{ isEn ? 'Create Schedule' : '新建第一条定时规则' }}
            </Button>
          </div>

          <div v-else-if="schedules.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Schedule Name' : '规则名称' }}</th>
                  <th>{{ isEn ? 'Frequency and time zone' : '触发周期与时区' }}</th>
                  <th>{{ isEn ? 'Next Run' : '下次计划运行' }}</th>
                  <th class="w-24 text-right">{{ isEn ? 'Enabled' : '启用开关' }}</th>
                  <th class="w-20 text-right">{{ isEn ? 'Delete' : '移除' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in schedules" :key="s.id">
                  <td>
                    <div class="font-medium text-foreground">{{ s.name }}</div>
                    <div class="text-[11.5px] text-muted-foreground">
                      {{ capabilityLabel(s.payload.capability) }}
                    </div>
                  </td>
                  <td class="font-mono text-[12px] text-muted-foreground">
                    {{ scheduleLabel(s) }} · {{ s.timezone }}
                  </td>
                  <td class="tabular-nums text-[12px] text-muted-foreground">
                    {{ s.nextPlannedAt ? formatDateTime(s.nextPlannedAt) : '—' }}
                  </td>
                  <td class="text-right">
                    <div class="inline-flex justify-end">
                      <Switch
                        :aria-label="(isEn ? 'Enable schedule ' : '启用定时规则 ') + s.name"
                        :model-value="s.enabled"
                        :disabled="savingSchedule || !canManageSchedules"
                        @update:model-value="toggleScheduleEnabled(s, $event)"
                      />
                    </div>
                  </td>
                  <td class="text-right">
                    <button
                      type="button"
                      v-if="canManageSchedules"
                      :title="isEn ? 'Delete schedule' : '删除规则'"
                      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      :aria-label="(isEn ? 'Delete schedule ' : '删除规则 ') + s.name"
                      :disabled="savingSchedule"
                      @click="confirmScheduleRemoval(s)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </Transition>
    </div>

    <!-- Task Execution Steps Inspector Modal -->
    <Dialog
      :open="!!inspectedTask"
      :title="isEn ? 'Task execution steps' : '任务执行步骤'"
      :trigger="stepsTrigger"
      show-close
      class="max-w-[540px]"
      @dismiss="closeTaskSteps"
    >
      <div class="space-y-2.5 pt-1">
        <div
          v-if="loadingSteps"
          role="status"
          class="py-8 text-center text-[12.5px] text-muted-foreground"
        >
          {{ isEn ? 'Loading steps…' : '正在加载任务步骤…' }}
        </div>
        <div v-else-if="stepsError && inspectedTask" class="space-y-2.5">
          <Alert tone="error">{{ stepsError }}</Alert>
          <Button variant="outline" size="sm" @click="loadTaskSteps(inspectedTask)">
            {{ isEn ? 'Retry' : '重试' }}
          </Button>
        </div>
        <div
          v-else-if="!taskSteps.length"
          class="rounded-xl border border-dashed border-border py-8 text-center text-[12.5px] text-muted-foreground"
        >
          {{ isEn ? 'No execution steps recorded yet.' : '该任务暂未产生步骤记录' }}
        </div>
        <div
          v-for="st in taskSteps"
          :key="st.id"
          v-spotlight
          class="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-[12.5px]"
        >
          <div class="min-w-0">
            <div class="text-sm font-semibold wrap-anywhere text-foreground">
              {{
                st.stepKey === 'execute' && inspectedTask
                  ? capabilityLabel(inspectedTask.capability)
                  : st.stepKey
              }}
            </div>
            <div class="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {{ isEn ? 'Execution round' : '执行轮次' }} {{ st.executionEpoch }} ·
              {{ formatDateTime(st.updatedAt) }}
            </div>
            <p v-if="st.waitReason" class="mt-1 text-xs text-muted-foreground">
              {{ taskStepWaitLabel(st.waitReason) }}
            </p>
          </div>
          <CapabilityBadge
            :tone="
              st.state === 'succeeded'
                ? 'emerald'
                : st.state === 'failed'
                  ? 'rose'
                  : st.state === 'waiting'
                    ? 'amber'
                    : st.state === 'running'
                      ? 'teal'
                      : 'zinc'
            "
            dot
          >
            {{
              st.state === 'invalidated'
                ? isEn
                  ? 'Invalidated'
                  : '已失效'
                : taskStateLabels[st.state]
            }}
          </CapabilityBadge>
        </div>
      </div>
    </Dialog>

    <Dialog
      :open="!!taskToDelete"
      :title="isEn ? 'Permanently delete task?' : '永久删除任务？'"
      show-close
      class="max-w-[440px]"
      :close-disabled="deletingTask"
      @dismiss="taskToDelete = null"
    >
      <div v-if="taskToDelete" class="space-y-4 pt-1">
        <Alert v-if="taskDeleteError" tone="error">{{ taskDeleteError }}</Alert>
        <p class="wrap-anywhere text-sm font-semibold">
          {{ capabilityLabel(taskToDelete.capability) }}
          <span v-if="taskToDelete.deckId && deckTitle(taskToDelete.deckId)">
            · {{ deckTitle(taskToDelete.deckId) }}</span
          >
        </p>
        <p class="text-[13px] leading-6 text-muted-foreground">
          {{
            isEn
              ? 'This task and its execution records will be deleted permanently.'
              : '此任务及其执行步骤记录将被永久删除。'
          }}
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            autofocus
            :disabled="deletingTask"
            @click="taskToDelete = null"
            >{{ isEn ? 'Keep task' : '保留任务' }}</Button
          >
          <Button variant="destructive" :disabled="deletingTask" @click="deleteTask(taskToDelete)">
            {{
              deletingTask
                ? isEn
                  ? 'Deleting…'
                  : '删除中…'
                : isEn
                  ? 'Delete permanently'
                  : '永久删除'
            }}
          </Button>
        </div>
      </div>
    </Dialog>

    <Dialog
      :open="!!scheduleToDelete"
      :title="isEn ? 'Delete schedule?' : '删除定时规则？'"
      :close-disabled="savingSchedule"
      class="max-w-[440px]"
      @dismiss="scheduleToDelete = null"
    >
      <div v-if="scheduleToDelete" class="space-y-4 pt-1">
        <Alert v-if="dialogError" tone="error">{{ dialogError }}</Alert>
        <p class="wrap-anywhere text-sm">
          {{
            isEn
              ? 'Deleting “' + scheduleToDelete.name + '” stops future runs.'
              : '删除后，“' + scheduleToDelete.name + '”将不再自动执行。'
          }}
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            autofocus
            :disabled="savingSchedule"
            @click="scheduleToDelete = null"
            >{{ isEn ? 'Cancel' : '取消' }}</Button
          >
          <Button
            variant="destructive"
            :loading="savingSchedule"
            @click="deleteSchedule(scheduleToDelete)"
            >{{ isEn ? 'Delete' : '确认删除' }}</Button
          >
        </div>
      </div>
    </Dialog>
    <!-- Create Recurring Schedule Modal -->
    <Dialog
      :open="createSchedOpen"
      :title="isEn ? 'Create Scheduled Automation' : '新建定时自动化规则'"
      show-close
      class="max-w-[560px]"
      :close-disabled="savingSchedule"
      @dismiss="createSchedOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateSchedule">
        <Alert v-if="dialogError" tone="error">{{ dialogError }}</Alert>
        <div class="space-y-1">
          <label :for="`${scheduleId}-name`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Schedule Name' : '规则名称' }}
          </label>
          <Input
            :id="`${scheduleId}-name`"
            v-model="schedDraft.name"
            autofocus
            required
            maxlength="100"
            :placeholder="isEn ? 'e.g. Weekly Monday KPI Deck' : '例如：每周一晨会经营复盘自动更新'"
          />
        </div>

        <div class="space-y-1">
          <label :for="`${scheduleId}-deck`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Target Presentation' : '关联目标文稿' }}
          </label>
          <select
            :id="`${scheduleId}-deck`"
            v-model="schedDraft.deckId"
            :title="scheduleDeckTitle"
            required
            class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground"
          >
            <option value="" disabled>
              {{ isEn ? 'Select deck…' : '选择关联文稿…' }}
            </option>
            <option v-for="d in availableDecks" :key="d.id" :value="d.id">
              {{ d.title }}
            </option>
          </select>
        </div>

        <div class="space-y-1">
          <label :for="`${scheduleId}-capability`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Automation Type' : '执行能力' }}
          </label>
          <select
            :id="`${scheduleId}-capability`"
            v-model="schedDraft.capability"
            class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground"
          >
            <option value="ppt.author">
              {{ isEn ? 'AI Slide Refresh' : 'AI 更新文稿' }}
            </option>
            <option value="quality.check">{{ isEn ? 'Quality Check' : '全稿质量审查' }}</option>
          </select>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label :for="`${scheduleId}-frequency`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Repeat' : '重复频率' }}
            </label>
            <span class="text-[11px] text-muted-foreground">{{ schedDraft.timezone }}</span>
          </div>
          <div class="grid grid-cols-[1fr_140px] gap-2">
            <select
              :id="`${scheduleId}-frequency`"
              v-model="schedDraft.frequency"
              class="h-9 rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground"
            >
              <option value="daily">{{ isEn ? 'Every day' : '每天' }}</option>
              <option value="weekdays">{{ isEn ? 'Weekdays' : '每个工作日' }}</option>
              <option value="weekly">{{ isEn ? 'Weekly' : '每周' }}</option>
              <option value="monthly">{{ isEn ? 'Monthly' : '每月' }}</option>
            </select>
            <Input :id="`${scheduleId}-time`" v-model="schedDraft.time" type="time" required />
          </div>
          <select
            v-if="schedDraft.frequency === 'weekly'"
            v-model.number="schedDraft.weekday"
            class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground"
          >
            <option v-for="(day, index) in weekdayOptions" :key="index" :value="index">
              {{ day }}
            </option>
          </select>
          <select
            v-if="schedDraft.frequency === 'monthly'"
            v-model.number="schedDraft.monthday"
            class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground"
          >
            <option v-for="day in 28" :key="day" :value="day">
              {{ isEn ? `Day ${day} of each month` : `每月 ${day} 日` }}
            </option>
          </select>
          <p class="text-[11px] text-muted-foreground">
            {{ scheduleSummary }} · {{ schedDraft.timezone }}
          </p>
        </div>

        <div v-if="schedDraft.capability === 'ppt.author'" class="space-y-1">
          <label :for="`${scheduleId}-prompt`" class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Instruction Prompt' : '定时生成指令' }}
          </label>
          <Input
            :id="`${scheduleId}-prompt`"
            v-model="schedDraft.prompt"
            :placeholder="
              isEn ? 'Refresh metrics from latest sources…' : '基于最新启用的知识库资料更新数据页…'
            "
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" @click="createSchedOpen = false">
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button
            type="submit"
            :disabled="savingSchedule || !schedDraft.name.trim() || !schedDraft.deckId"
          >
            {{ savingSchedule ? (isEn ? 'Saving…' : '创建中…') : isEn ? 'Create' : '保存并启用' }}
          </Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from '@lucide/vue'
import type {
  Deck,
  DeckList,
  ExportDownloadItem,
  ExportDownloadList,
  Schedule,
  ScheduleList,
  Task,
  TaskAction,
  TaskCommand,
  TaskList,
  TaskStep,
  TaskStepList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Switch from '@/components/ui/Switch.vue'
import { downloadExport } from '@/modules/exports/export-download'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { formatDateTime } from '@/modules/shared/format'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'
import { useStudioStore } from '../state/studio-store'
import {
  taskCapabilityLabel,
  taskStateLabels,
  taskStepWaitLabel,
} from '@/modules/tasks/task-labels'
import { translate as translateTask } from '@/modules/tasks/messages'

const props = defineProps<{
  mode: 'tasks' | 'downloads'
}>()

const store = useStudioStore()
const session = useSession()
const { activeScope, currentWorkspace } = useWorkspaceScope()
// 团队素材可以供个人文稿使用，定时规则和文稿任务仍按个人权限管理。
const canManageSchedules = computed(() => session.me?.personalActions.includes('schedule.manage'))
function canControlTask(task: Task) {
  const actions = task.workspaceId ? currentWorkspace.value?.actions : session.me?.personalActions
  return actions?.includes('task.control')
}
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

function scopeParam() {
  return activeScope.value === 'personal' ? {} : { workspaceId: activeScope.value }
}

const loading = ref(false)
const loadFailed = ref(false)
const scheduleToDelete = ref<Schedule | null>(null)
const dialogError = ref('')
let listRequest = 0
let deckRequest = 0
const errorMsg = ref('')
const noticeMsg = ref('')

// Tasks state
const tasks = ref<Task[]>([])
const taskStateFilter = ref('')
const taskPageSize = ref(10)
const taskPageIndex = ref(0)
const taskTotal = ref<number | null>(null)
const taskNextCursor = ref<string | null>(null)
const taskCursors: (string | null)[] = [null]
const controllingTaskId = ref<string | null>(null)
const taskToDelete = ref<Task | null>(null)
const deletingTask = ref(false)
const taskDeleteError = ref('')
function confirmTaskDeletion(task: Task) {
  taskDeleteError.value = ''
  taskToDelete.value = task
}

// Task steps modal
const inspectedTask = ref<Task | null>(null)
const stepsTrigger = ref<HTMLElement | null>(null)
const taskSteps = ref<TaskStep[]>([])
const loadingSteps = ref(false)
const stepsError = ref('')
let stepsRequest = 0

// Schedules state
const schedules = ref<Schedule[]>([])
const createSchedOpen = ref(false)
const savingSchedule = ref(false)
const availableDecks = ref<Deck[]>([])
const scheduleId = useId()
const schedDraft = reactive<{
  name: string
  deckId: string
  capability: 'ppt.author' | 'quality.check'
  frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly'
  time: string
  weekday: number
  monthday: number
  timezone: string
  prompt: string
}>({
  name: '',
  deckId: '',
  capability: 'ppt.author',
  frequency: 'weekly',
  time: '09:00',
  weekday: 1,
  monthday: 1,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
  prompt: '基于最新知识库文档同步更新关键经营指标页面',
})
const scheduleDeckTitle = computed(
  () => availableDecks.value.find((deck) => deck.id === schedDraft.deckId)?.title
)

// Exports state
const exportsList = ref<ExportDownloadItem[]>([])
const exportSearch = ref('')
// 服务端游标绑定查询词，换词后从第一页开始。
watch(exportSearch, (query, _, onCleanup) => {
  if (props.mode !== 'downloads') return
  listRequest++
  exportPageIndex.value = 0
  exportNextCursor.value = null
  exportCursors.splice(0, exportCursors.length, null)
  loading.value = true
  const timer = setTimeout(() => void reload(), query.trim() ? 250 : 0)
  onCleanup(() => clearTimeout(timer))
})
const exportPageSize = ref(10)
const exportPageIndex = ref(0)
const exportTotal = ref<number | null>(null)
const exportNextCursor = ref<string | null>(null)
const exportCursors: (string | null)[] = [null]
const downloadingId = ref<string | null>(null)

const taskStatePills = computed(() => [
  { value: '', label: isEn.value ? 'All Tasks' : '全部任务' },
  { value: 'queued', label: isEn.value ? 'Queued' : '排队中' },
  { value: 'running', label: isEn.value ? 'Running' : '执行中' },
  { value: 'waiting', label: isEn.value ? 'Waiting' : '等待处理' },
  { value: 'paused', label: isEn.value ? 'Paused' : '已暂停' },
  { value: 'cancelled', label: isEn.value ? 'Cancelled' : '已取消' },
  { value: 'succeeded', label: isEn.value ? 'Succeeded' : '已完成' },
  { value: 'failed', label: isEn.value ? 'Failed' : '失败' },
])

const weekdayOptions = computed(() =>
  isEn.value
    ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    : ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
)
const scheduleSummary = computed(() => {
  const day = weekdayOptions.value[schedDraft.weekday]
  if (schedDraft.frequency === 'weekly')
    return isEn.value ? `Every ${day} at ${schedDraft.time}` : `每${day} ${schedDraft.time}`
  if (schedDraft.frequency === 'monthly')
    return isEn.value
      ? `Day ${schedDraft.monthday} each month at ${schedDraft.time}`
      : `每月${schedDraft.monthday}日 ${schedDraft.time}`
  if (schedDraft.frequency === 'weekdays')
    return isEn.value ? `Weekdays at ${schedDraft.time}` : `工作日 ${schedDraft.time}`
  return isEn.value ? `Every day at ${schedDraft.time}` : `每天 ${schedDraft.time}`
})

const kpiCards = computed(() => {
  if (props.mode === 'downloads') {
    return [
      {
        label: isEn.value ? 'Published Exports' : '已导出 PPTX',
        value: exportTotal.value ?? exportsList.value.length,
        icon: Download,
        tone: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/14 dark:text-sky-300',
      },
      {
        label: isEn.value ? 'Downloadable on this page' : '本页可下载',
        value: exportsList.value.filter((i) => i.downloadEligible).length,
        icon: CheckCircle2,
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300',
      },
    ]
  }
  if (store.state.taskSubTab === 'queue')
    return [
      {
        label: isEn.value ? 'Recorded Tasks' : '队列任务数',
        value: taskTotal.value ?? tasks.value.length,
        icon: Activity,
        tone: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/14 dark:text-blue-300',
      },
      {
        label: isEn.value ? 'Succeeded on this page' : '本页已完成',
        value: tasks.value.filter((t) => t.state === 'succeeded').length,
        icon: CheckCircle2,
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300',
      },
    ]
  return [
    {
      label: isEn.value ? 'Active Schedules' : '启用中定时规则',
      value: schedules.value.filter((s) => s.enabled).length,
      icon: Clock,
      tone: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/14 dark:text-amber-300',
    },
    {
      label: isEn.value ? 'Total Schedules' : '全部定时规则',
      value: schedules.value.length,
      icon: RefreshCw,
      tone: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/14 dark:text-sky-300',
    },
  ]
})

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function capabilityLabel(cap: string): string {
  return taskCapabilityLabel(cap)
}

function deckTitle(deckId: string): string | undefined {
  return availableDecks.value.find((deck) => deck.id === deckId)?.title
}

function scheduleCron(): string {
  const [hour, minute] = schedDraft.time.split(':').map(Number)
  if (schedDraft.frequency === 'weekly') return `${minute} ${hour} * * ${schedDraft.weekday}`
  if (schedDraft.frequency === 'monthly') return `${minute} ${hour} ${schedDraft.monthday} * *`
  if (schedDraft.frequency === 'weekdays') return `${minute} ${hour} * * 1-5`
  return `${minute} ${hour} * * *`
}

function scheduleLabel(schedule: Schedule): string {
  if (schedule.runAt)
    return new Date(schedule.runAt).toLocaleString(isEn.value ? 'en-US' : 'zh-CN', {
      timeZone: schedule.timezone,
    })
  const match = schedule.cron?.match(/^(\d{1,2})\s+(\d{1,2})\s+(\*|\d{1,2})\s+\*\s+(\*|[\d,-]+)$/)
  if (!match) return schedule.cron || '—'
  const [, minuteText, hourText, monthDay, weekDay] = match
  const time = `${hourText!.padStart(2, '0')}:${minuteText!.padStart(2, '0')}`
  if (weekDay === '1-5' && monthDay === '*')
    return isEn.value ? `Weekdays at ${time}` : `工作日 ${time}`
  if (weekDay !== '*') {
    if (!/^[0-6](,[0-6])*$/.test(weekDay!) || monthDay !== '*') return schedule.cron || '—'
    const days = weekDay!
      .split(',')
      .map((n) => weekdayOptions.value[Number(n)])
      .join(isEn.value ? ', ' : '、')
    return isEn.value ? `Every ${days} at ${time}` : `每${days} ${time}`
  }
  if (monthDay !== '*')
    return isEn.value ? `Day ${monthDay} each month at ${time}` : `每月${monthDay}日 ${time}`
  return isEn.value ? `Every day at ${time}` : `每天 ${time}`
}

function actionLabel(act: TaskAction): string {
  const map: Record<TaskAction, string> = isEn.value
    ? { pause: 'Pause', resume: 'Resume', cancel: 'Cancel', retry: 'Retry' }
    : { pause: '暂停', resume: '继续', cancel: '取消', retry: '重试' }
  return map[act] ?? act
}

function filterTasks(state: string) {
  taskStateFilter.value = state
  taskPageIndex.value = 0
  taskCursors.splice(0, taskCursors.length, null)
  void reload()
}

async function handleDownloadExport(item: ExportDownloadItem) {
  if (downloadingId.value) return
  downloadingId.value = item.id
  errorMsg.value = ''
  try {
    await downloadExport(
      {
        exportId: item.id,
        assetId: item.finalAssetId,
        sha256: item.finalSha256,
        deckVersionId: item.deckVersionId,
        workspaceId: item.resourceWorkspaceId,
      },
      () => true
    )
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '获取导出文件下载票据失败'
  } finally {
    downloadingId.value = null
  }
}

async function sendTaskControl(task: Task, action: TaskAction) {
  controllingTaskId.value = task.id
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const fresh = await api.request<Task>(`/tasks/${task.id}`, {
      schema: 'Task',
      ...scopeParam(),
    })
    await api.request<TaskCommand>(`/tasks/${task.id}/controls`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      etag: fresh.etag ?? undefined,
      schema: 'TaskCommand',
      ...scopeParam(),
      body: {
        commandId: crypto.randomUUID(),
        action,
      },
    })
    noticeMsg.value = isEn.value
      ? `Task ${action} command accepted.`
      : `已提交「${actionLabel(action)}」控制指令`
    await reload()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '发送任务控制指令失败'
  } finally {
    controllingTaskId.value = null
  }
}

async function deleteTask(task: Task) {
  if (deletingTask.value) return
  deletingTask.value = true
  taskDeleteError.value = ''
  try {
    // 只删除弹窗确认的那次执行，重试后产生的新修订必须再次确认。
    await api.request(`/tasks/${task.id}`, {
      method: 'DELETE',
      etag: `"${task.revision}"`,
      ...scopeParam(),
    })
    if (taskToDelete.value !== task) return
    taskToDelete.value = null
    noticeMsg.value = isEn.value
      ? 'Task and execution records permanently deleted.'
      : '任务及执行记录已永久删除'
    await reload()
  } catch (failure) {
    if (taskToDelete.value === task)
      taskDeleteError.value = failure instanceof Error ? failure.message : '删除任务失败'
  } finally {
    deletingTask.value = false
  }
}

function openTaskSteps(task: Task, event: MouseEvent) {
  stepsTrigger.value = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  inspectedTask.value = task
  void loadTaskSteps(task)
}

function closeTaskSteps() {
  inspectedTask.value = null
  stepsRequest += 1
}

async function loadTaskSteps(task: Task) {
  // 只采纳当前弹窗的请求，关闭后返回的步骤不能覆盖下一项任务。
  const request = ++stepsRequest
  loadingSteps.value = true
  taskSteps.value = []
  stepsError.value = ''
  try {
    const res = await api.request<TaskStepList>(`/tasks/${task.id}/steps?limit=30`, {
      schema: 'TaskStepList',
      ...scopeParam(),
    })
    if (request === stepsRequest) taskSteps.value = res.data.items
  } catch (failure) {
    if (request === stepsRequest) {
      stepsError.value =
        failure instanceof Error ? failure.message : translateTask('task.message.stepsReadFailed')
    }
  } finally {
    if (request === stepsRequest) loadingSteps.value = false
  }
}

async function openCreateSchedule() {
  schedDraft.name = ''
  schedDraft.deckId = ''
  const request = ++deckRequest
  dialogError.value = ''
  createSchedOpen.value = true
  try {
    const res = await api.request<DeckList>('/decks?limit=100', {
      schema: 'DeckList',
      ...scopeParam(),
    })
    if (request !== deckRequest) return
    availableDecks.value = res.data.items
    if (!availableDecks.value.length)
      dialogError.value = isEn.value
        ? 'Create a presentation first.'
        : '当前空间暂无可选文稿，请先创建文稿。'
    if (!schedDraft.deckId && res.data.items[0]) {
      schedDraft.deckId = res.data.items[0].id
    }
  } catch (failure) {
    if (request !== deckRequest) return
    dialogError.value = failure instanceof Error ? failure.message : '读取文稿失败'
    availableDecks.value = []
  }
}

async function submitCreateSchedule() {
  if (!schedDraft.name.trim() || !schedDraft.deckId || savingSchedule.value) return
  savingSchedule.value = true
  errorMsg.value = ''
  try {
    await api.request<Schedule>('/schedules', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Schedule',
      ...scopeParam(),
      body: {
        name: schedDraft.name.trim(),
        kind: 'cron',
        cron: scheduleCron(),
        timezone: schedDraft.timezone,
        enabled: true,
        overlapPolicy: 'skip',
        misfirePolicy: 'skip',
        dstPolicy: 'once_skip_missing',
        payload: {
          capability: schedDraft.capability,
          deckId: schedDraft.deckId,
          target: { scope: 'deck' },
          sourcePolicyMode: 'current_at_trigger',
          ...(schedDraft.capability === 'ppt.author'
            ? { prompt: schedDraft.prompt.trim() || '基于最新已选知识库资料更新文稿核心页面' }
            : {}),
        },
      },
    })
    createSchedOpen.value = false
    await reload()
  } catch (failure) {
    dialogError.value = failure instanceof Error ? failure.message : '创建定时规则失败'
  } finally {
    savingSchedule.value = false
  }
}

async function toggleScheduleEnabled(sched: Schedule, enabled: boolean) {
  savingSchedule.value = true
  errorMsg.value = ''
  try {
    await api.request<Schedule>(`/schedules/${sched.id}`, {
      method: 'PATCH',
      etag: `"${sched.revision}"`,
      schema: 'Schedule',
      ...scopeParam(),
      body: { enabled },
    })
    await reload()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '更新定时规则状态失败'
  } finally {
    savingSchedule.value = false
  }
}

function confirmScheduleRemoval(sched: Schedule) {
  dialogError.value = ''
  scheduleToDelete.value = sched
}
async function deleteSchedule(sched: Schedule) {
  if (savingSchedule.value) return
  savingSchedule.value = true
  errorMsg.value = ''
  try {
    await api.request(`/schedules/${sched.id}`, {
      method: 'DELETE',
      etag: `"${sched.revision}"`,
      ...scopeParam(),
    })
    scheduleToDelete.value = null
    await reload()
  } catch (failure) {
    dialogError.value = failure instanceof Error ? failure.message : '删除定时规则失败'
  } finally {
    savingSchedule.value = false
  }
}

async function reload() {
  const request = ++listRequest
  if (!session.me) {
    loading.value = false
    return
  }
  loading.value = true
  loadFailed.value = false
  errorMsg.value = ''
  const scope = scopeParam()
  try {
    if (props.mode === 'downloads') {
      const params = new URLSearchParams({ limit: String(exportPageSize.value) })
      const cursor = exportCursors[exportPageIndex.value]
      if (cursor) params.set('cursor', cursor)
      if (exportSearch.value.trim()) params.set('q', exportSearch.value.trim())
      const { data } = await api.request<ExportDownloadList>('/exports?' + params, {
        schema: 'ExportDownloadList',
      })
      if (request !== listRequest) return
      exportsList.value = data.items
      exportNextCursor.value = data.nextCursor
      exportTotal.value = data.totalCount ?? null
    } else if (store.state.taskSubTab === 'schedules') {
      // 定时规则有独立的读取权限，不能让它阻塞普通任务列表。
      const items: Schedule[] = []
      let cursor: string | null = null
      do {
        const params = new URLSearchParams({ limit: '100' })
        if (cursor) params.set('cursor', cursor)
        const { data }: { data: ScheduleList } = await api.request('/schedules?' + params, {
          schema: 'ScheduleList',
          ...scope,
        })
        if (request !== listRequest) return
        items.push(...data.items)
        cursor = data.nextCursor
      } while (cursor)
      schedules.value = items
    } else {
      const params = new URLSearchParams({ limit: String(taskPageSize.value) })
      if (taskStateFilter.value) params.set('state', taskStateFilter.value)
      const cursor = taskCursors[taskPageIndex.value]
      if (cursor) params.set('cursor', cursor)
      const { data } = await api.request<TaskList>('/tasks?' + params, {
        schema: 'TaskList',
        ...scope,
      })
      if (request !== listRequest) return
      if (!data.items.length && taskPageIndex.value > 0) {
        filterTasks(taskStateFilter.value)
        return
      }
      tasks.value = data.items
      taskNextCursor.value = data.nextCursor
      taskTotal.value = data.totalCount ?? null
      if (!availableDecks.value.length && data.items.some((item) => item.deckId)) {
        const decks = ++deckRequest
        void api
          .request<DeckList>('/decks?limit=100', { schema: 'DeckList', ...scope })
          .then(({ data }) => {
            if (decks === deckRequest) availableDecks.value = data.items
          })
          .catch(() => {
            /* 文稿名不可读时保留任务操作 */
          })
      }
    }
  } catch (failure) {
    if (request !== listRequest) return
    loadFailed.value = true
    if (props.mode === 'downloads') exportsList.value = []
    else if (store.state.taskSubTab === 'schedules') schedules.value = []
    else tasks.value = []
    errorMsg.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Unable to load records.'
          : '读取记录失败'
  } finally {
    if (request === listRequest) loading.value = false
  }
}

// 用户和工作空间变化时，旧游标、文稿选项及操作弹窗都不再适用。
watch([activeScope, () => session.me?.user.id], () => {
  listRequest++
  deckRequest++
  closeTaskSteps()
  taskToDelete.value = scheduleToDelete.value = null
  createSchedOpen.value = false
  schedDraft.deckId = ''
  tasks.value = []
  schedules.value = []
  availableDecks.value = []
  exportsList.value = []
  taskPageIndex.value = exportPageIndex.value = 0
  taskNextCursor.value = exportNextCursor.value = null
  taskTotal.value = exportTotal.value = null
  taskCursors.splice(0, taskCursors.length, null)
  exportCursors.splice(0, exportCursors.length, null)
  taskStateFilter.value = exportSearch.value = noticeMsg.value = errorMsg.value = ''
})
watch(
  [() => props.mode, () => store.state.taskSubTab, () => session.me?.user.id, activeScope],
  () => void reload(),
  { immediate: true }
)
</script>
