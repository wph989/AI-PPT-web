<template>
  <div class="flex min-h-full flex-col">
    <!-- Tinted Telemetry Header -->
    <header
      class="studio-subhero-indigo sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-3 backdrop-blur-md"
    >
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-[16.5px] font-semibold tracking-tight text-foreground">
          {{
            mode === 'downloads'
              ? isEn
                ? 'Published PPTX Exports'
                : 'PPTX 导出与下载中心'
              : isEn
                ? 'Tasks & Scheduled Automations'
                : '后台任务队列与定时自动化'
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
              subTab === 'queue'
                ? 'bg-teal-700 text-white shadow-2xs dark:bg-teal-400 dark:text-slate-950'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="subTab = 'queue'"
          >
            {{ isEn ? 'Task Queue' : '任务队列' }}
          </button>
          <button
            type="button"
            :class="[
              'h-7 cursor-pointer rounded-lg px-2.5 text-[12px] font-medium transition-all',
              subTab === 'schedules'
                ? 'bg-teal-700 text-white shadow-2xs dark:bg-teal-400 dark:text-slate-950'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="subTab = 'schedules'"
          >
            {{ isEn ? 'Schedules' : '定时规则' }}
          </button>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <Button
          v-if="mode === 'tasks' && subTab === 'schedules' && session.me"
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
    </header>

    <div class="mx-auto w-full max-w-[1440px] flex-1 px-6 py-6 space-y-5">
      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

      <!-- Telemetry KPI Strip -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div
          v-for="(kpi, idx) in kpiCards"
          :key="kpi.label"
          v-spotlight
          :style="{ '--stagger': idx }"
          class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">{{ kpi.label }}</div>
            <div class="mt-1 font-mono text-[20px] font-semibold tracking-tight text-foreground">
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
          <!-- Native OOXML Verified Export Pipeline Banner -->
          <div
            v-spotlight
            class="grid grid-cols-1 gap-2.5 rounded-2xl border border-sky-600/20 bg-gradient-to-r from-sky-50/65 via-card to-teal-50/55 p-3.5 sm:grid-cols-3 dark:from-sky-950/25 dark:via-card dark:to-teal-950/20"
          >
            <div
              class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
            >
              <span
                class="grid size-7 shrink-0 place-items-center rounded-lg bg-sky-500/12 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300"
              >
                01
              </span>
              <div class="min-w-0">
                <div class="text-[12px] font-semibold text-foreground">
                  {{ isEn ? 'Frozen Snapshot' : '锁定保存快照版本' }}
                </div>
                <div class="truncate text-[11px] text-muted-foreground">
                  {{ isEn ? 'Deterministic slide state' : '基于不可变历史快照生成，杜绝脏读' }}
                </div>
              </div>
            </div>

            <div
              class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
            >
              <span
                class="grid size-7 shrink-0 place-items-center rounded-lg bg-teal-500/12 font-mono text-[11px] font-bold text-teal-700 dark:text-teal-300"
              >
                02
              </span>
              <div class="min-w-0">
                <div class="text-[12px] font-semibold text-foreground">
                  {{ isEn ? 'Editable OOXML' : '原生可编辑矢量对象' }}
                </div>
                <div class="truncate text-[11px] text-muted-foreground">
                  {{
                    isEn ? 'Native shapes, tables & charts' : '保留原生文本框、形状、表格与图表数据'
                  }}
                </div>
              </div>
            </div>

            <div
              class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
            >
              <span
                class="grid size-7 shrink-0 place-items-center rounded-lg bg-emerald-500/14 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
              >
                03
              </span>
              <div class="min-w-0">
                <div class="text-[12px] font-semibold text-foreground">
                  {{ isEn ? 'SHA-256 Verified' : 'SHA-256 完整性校验直链' }}
                </div>
                <div class="truncate text-[11px] text-muted-foreground">
                  {{
                    isEn ? 'Signed ticket byte verification' : '受控票据签名与字节级摘要双重核验'
                  }}
                </div>
              </div>
            </div>
          </div>

          <div v-if="exportsList.length" class="flex items-center justify-between gap-2">
            <div class="relative w-72">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="exportSearch"
                type="search"
                :placeholder="
                  isEn ? 'Filter deck or .pptx filename…' : '筛选文稿标题或 .pptx 文件名…'
                "
                class="h-8.5 w-full rounded-xl border border-border bg-card pl-8.5 pr-3 text-[12.5px] text-foreground outline-none focus:border-teal-600"
              />
            </div>
            <span class="text-[11.5px] text-muted-foreground">
              {{
                isEn
                  ? 'All downloads verified via SHA-256'
                  : '全部已发布文件均通过 SHA-256 哈希核验'
              }}
            </span>
          </div>

          <div
            v-if="!filteredExports.length && !loading"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/30 py-16 text-center"
          >
            <Download class="size-7 text-sky-600 dark:text-sky-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{ isEn ? 'No published PPTX exports yet.' : '暂无匹配的已发布 PPTX 导出记录' }}
            </p>
            <p class="mt-1 text-[12px] text-muted-foreground">
              {{
                isEn
                  ? 'Open any presentation canvas to export native editable .pptx slides.'
                  : '进入任意文稿画布即可一键导出高保真可编辑 .pptx 文件。'
              }}
            </p>
          </div>

          <div v-else-if="filteredExports.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Presentation / File' : '文稿与导出文件名' }}</th>
                  <th class="w-28">{{ isEn ? 'Version' : '快照版本' }}</th>
                  <th class="w-32">{{ isEn ? 'Digest' : '校验指纹' }}</th>
                  <th class="w-24">{{ isEn ? 'Size' : '文件大小' }}</th>
                  <th class="w-40">{{ isEn ? 'Published' : '发布时间' }}</th>
                  <th class="w-44 text-right">{{ isEn ? 'Actions' : '操作' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in filteredExports" :key="item.id">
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
        <div v-else-if="subTab === 'queue'" key="queue" class="space-y-4">
          <!-- State Filter Pills -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="pill in taskStatePills"
              :key="pill.value"
              type="button"
              :class="[
                'inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-[11.5px] font-medium transition-all',
                taskStateFilter === pill.value
                  ? 'border-teal-700 bg-teal-700 text-white shadow-2xs dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              ]"
              @click="
                () => {
                  taskStateFilter = pill.value
                  taskPageIndex = 0
                  taskCursors.splice(0, taskCursors.length, null)
                  reload()
                }
              "
            >
              {{ pill.label }}
            </button>
          </div>

          <div
            v-if="!tasks.length && !loading"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/30 py-16 text-center"
          >
            <Activity class="size-7 text-teal-600 dark:text-teal-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{ isEn ? 'No background tasks recorded yet.' : '当前筛选下暂无后台异步任务记录' }}
            </p>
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
                  </td>
                  <td class="text-[12px] text-muted-foreground">
                    <div>{{ t.progress?.message || t.progress?.phase || '—' }}</div>
                    <div v-if="t.progress?.totalUnits" class="mt-1.5 flex items-center gap-2">
                      <div class="h-1.5 w-36 overflow-hidden rounded-full bg-secondary">
                        <div
                          class="h-full rounded-full bg-gradient-to-r from-teal-500 to-sky-500 transition-all duration-300"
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
                      {{ t.state }}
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

                      <Button variant="ghost" size="xs" @click="openTaskSteps(t)">
                        {{ isEn ? 'Steps' : '步骤' }}
                      </Button>

                      <Button
                        v-if="t.deckId"
                        variant="ghost"
                        size="xs"
                        class="text-teal-700 dark:text-teal-300"
                        @click="store.openCloudDeck(t.deckId!)"
                      >
                        {{ isEn ? 'Deck →' : '文稿 →' }}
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
            v-if="!schedules.length && !loading"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/30 py-16 text-center"
          >
            <Clock class="size-7 text-amber-600 dark:text-amber-400" />
            <p class="mt-2.5 text-[13.5px] font-medium text-foreground">
              {{ isEn ? 'No scheduled automations configured.' : '暂无已配置的定时生成与质检规则' }}
            </p>
            <Button v-if="session.me" size="sm" class="mt-3.5" @click="openCreateSchedule()">
              <Plus class="size-3.5" />
              {{ isEn ? 'Create Schedule' : '新建第一条定时规则' }}
            </Button>
          </div>

          <div v-else-if="schedules.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Schedule Name' : '规则名称' }}</th>
                  <th>{{ isEn ? 'Cron / Timezone' : '触发周期与时区' }}</th>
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
                    {{ s.cron || s.runAt || '—' }} ({{ s.timezone }})
                  </td>
                  <td class="tabular-nums text-[12px] text-muted-foreground">
                    {{ s.nextPlannedAt ? formatDateTime(s.nextPlannedAt) : '—' }}
                  </td>
                  <td class="text-right">
                    <div class="inline-flex justify-end">
                      <Switch
                        :model-value="s.enabled"
                        :disabled="savingSchedule"
                        @update:model-value="toggleScheduleEnabled(s, $event)"
                      />
                    </div>
                  </td>
                  <td class="text-right">
                    <button
                      type="button"
                      :title="isEn ? 'Delete schedule' : '删除规则'"
                      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      @click="deleteSchedule(s)"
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
      :title="isEn ? 'Task Step Execution Timeline' : '后台任务步骤执行明细'"
      show-close
      class="max-w-[540px]"
      @dismiss="inspectedTask = null"
    >
      <div class="space-y-2.5 pt-1">
        <div v-if="loadingSteps" class="py-8 text-center text-[12.5px] text-muted-foreground">
          {{ isEn ? 'Loading steps…' : '正在加载任务步骤…' }}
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
            <div class="font-mono font-semibold text-foreground">{{ st.stepKey }}</div>
            <div class="text-[11px] text-muted-foreground">
              Epoch #{{ st.executionEpoch }}
              <span v-if="st.waitReason"> · {{ st.waitReason }}</span>
            </div>
          </div>
          <CapabilityBadge
            :tone="st.state === 'succeeded' ? 'emerald' : st.state === 'failed' ? 'rose' : 'teal'"
            dot
          >
            {{ st.state }}
          </CapabilityBadge>
        </div>
      </div>
    </Dialog>

    <!-- Create Recurring Schedule Modal -->
    <Dialog
      :open="createSchedOpen"
      :title="isEn ? 'Create Scheduled Automation' : '新建定时自动化规则'"
      show-close
      class="max-w-[480px]"
      @dismiss="createSchedOpen = false"
    >
      <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateSchedule">
        <div class="space-y-1">
          <label class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Schedule Name' : '规则名称' }}
          </label>
          <Input
            v-model="schedDraft.name"
            autofocus
            required
            maxlength="100"
            :placeholder="isEn ? 'e.g. Weekly Monday KPI Deck' : '例如：每周一晨会经营复盘自动更新'"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Target Presentation' : '关联目标文稿' }}
            </label>
            <select
              v-model="schedDraft.deckId"
              required
              class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground outline-none"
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
            <label class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Automation Type' : '执行能力' }}
            </label>
            <select
              v-model="schedDraft.capability"
              class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[12.5px] text-foreground outline-none"
            >
              <option value="ppt.author">
                {{ isEn ? 'AI Slide Refresh' : 'AI 内容更新生成' }}
              </option>
              <option value="quality.check">{{ isEn ? 'Quality Check' : '全稿质量审查' }}</option>
            </select>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Cron Schedule' : '触发周期 (Cron)' }}
            </label>
            <span class="font-mono text-[11px] text-muted-foreground">{{
              schedDraft.timezone
            }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5 pb-1">
            <button
              v-for="preset in cronPresets"
              :key="preset.cron"
              type="button"
              :class="[
                'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                schedDraft.cron === preset.cron
                  ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                  : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
              ]"
              @click="schedDraft.cron = preset.cron"
            >
              {{ preset.label }}
            </button>
          </div>
          <Input v-model="schedDraft.cron" required placeholder="0 9 * * 1" />
        </div>

        <div v-if="schedDraft.capability === 'ppt.author'" class="space-y-1">
          <label class="text-[12px] font-medium text-foreground">
            {{ isEn ? 'Instruction Prompt' : '定时生成指令' }}
          </label>
          <Input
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
import { computed, onMounted, reactive, ref, watch } from 'vue'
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

const props = defineProps<{
  mode: 'tasks' | 'downloads'
}>()

const store = useStudioStore()
const session = useSession()
const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

function scopeParam() {
  return activeScope.value === 'personal' ? {} : { workspaceId: activeScope.value }
}

const subTab = ref<'queue' | 'schedules'>('queue')
const loading = ref(false)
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

// Task steps modal
const inspectedTask = ref<Task | null>(null)
const taskSteps = ref<TaskStep[]>([])
const loadingSteps = ref(false)

// Schedules state
const schedules = ref<Schedule[]>([])
const createSchedOpen = ref(false)
const savingSchedule = ref(false)
const availableDecks = ref<Deck[]>([])
const schedDraft = reactive<{
  name: string
  deckId: string
  capability: 'ppt.author' | 'quality.check'
  cron: string
  timezone: string
  prompt: string
}>({
  name: '',
  deckId: '',
  capability: 'ppt.author',
  cron: '0 9 * * 1',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
  prompt: '基于最新知识库文档同步更新关键经营指标页面',
})

// Exports state
const exportsList = ref<ExportDownloadItem[]>([])
const exportSearch = ref('')
const filteredExports = computed(() => {
  const q = exportSearch.value.trim().toLowerCase()
  if (!q) return exportsList.value
  return exportsList.value.filter(
    (item) => item.deckTitle.toLowerCase().includes(q) || item.filename.toLowerCase().includes(q)
  )
})
const exportPageSize = ref(10)
const exportPageIndex = ref(0)
const exportTotal = ref<number | null>(null)
const exportNextCursor = ref<string | null>(null)
const exportCursors: (string | null)[] = [null]
const downloadingId = ref<string | null>(null)

const taskStatePills = computed(() => [
  { value: '', label: isEn.value ? 'All Tasks' : '全部任务' },
  { value: 'running', label: isEn.value ? 'Running' : '执行中' },
  { value: 'paused', label: isEn.value ? 'Paused' : '已暂停' },
  { value: 'succeeded', label: isEn.value ? 'Succeeded' : '已完成' },
  { value: 'failed', label: isEn.value ? 'Failed' : '失败' },
])

const cronPresets = computed(() => [
  { cron: '0 9 * * 1', label: isEn.value ? 'Every Mon 09:00' : '每周一 09:00' },
  { cron: '30 8 * * 1-5', label: isEn.value ? 'Weekdays 08:30' : '工作日 08:30' },
  { cron: '0 9 1 * *', label: isEn.value ? '1st of Month' : '每月 1 日 09:00' },
])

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
        label: isEn.value ? 'Ready Downloads' : '可立即下载',
        value: exportsList.value.filter((i) => i.downloadEligible).length,
        icon: CheckCircle2,
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300',
      },
      {
        label: isEn.value ? 'Format' : '交付标准',
        value: 'OOXML',
        icon: Activity,
        tone: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/14 dark:text-teal-300',
      },
      {
        label: isEn.value ? 'Aspect Ratio' : '画布规格',
        value: '16:9',
        icon: Clock,
        tone: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/14 dark:text-amber-300',
      },
    ]
  }
  return [
    {
      label: isEn.value ? 'Recorded Tasks' : '队列任务数',
      value: taskTotal.value ?? tasks.value.length,
      icon: Activity,
      tone: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/14 dark:text-teal-300',
    },
    {
      label: isEn.value ? 'Succeeded' : '成功完成',
      value: tasks.value.filter((t) => t.state === 'succeeded').length,
      icon: CheckCircle2,
      tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300',
    },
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
  const map: Record<string, string> = isEn.value
    ? {
        'ppt.author': 'AI Slide Authoring',
        'quality.check': 'Quality Inspection',
        'deck.export': 'PPTX Export',
        'source.parse': 'Document Parsing',
      }
    : {
        'ppt.author': 'AI 幻灯片创作',
        'quality.check': '全稿质量审查',
        'deck.export': 'PPTX 版本导出',
        'source.parse': '知识原件解析',
      }
  return map[cap] ?? cap
}

function actionLabel(act: TaskAction): string {
  const map: Record<TaskAction, string> = isEn.value
    ? { pause: 'Pause', resume: 'Resume', cancel: 'Cancel', retry: 'Retry' }
    : { pause: '暂停', resume: '继续', cancel: '取消', retry: '重试' }
  return map[act] ?? act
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

async function openTaskSteps(task: Task) {
  inspectedTask.value = task
  loadingSteps.value = true
  taskSteps.value = []
  try {
    const res = await api.request<TaskStepList>(`/tasks/${task.id}/steps?limit=30`, {
      schema: 'TaskStepList',
      ...scopeParam(),
    })
    taskSteps.value = res.data.items
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '读取任务步骤失败'
  } finally {
    loadingSteps.value = false
  }
}

async function openCreateSchedule() {
  schedDraft.name = ''
  createSchedOpen.value = true
  try {
    const res = await api.request<DeckList>('/decks?limit=30', {
      schema: 'DeckList',
      ...scopeParam(),
    })
    availableDecks.value = res.data.items
    if (!schedDraft.deckId && res.data.items[0]) {
      schedDraft.deckId = res.data.items[0].id
    }
  } catch {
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
        cron: schedDraft.cron.trim(),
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
    errorMsg.value = failure instanceof Error ? failure.message : '创建定时规则失败'
  } finally {
    savingSchedule.value = false
  }
}

async function toggleScheduleEnabled(sched: Schedule, enabled: boolean) {
  savingSchedule.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Schedule>(`/schedules/${sched.id}`, {
      schema: 'Schedule',
      ...scopeParam(),
    })
    await api.request<Schedule>(`/schedules/${sched.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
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

async function deleteSchedule(sched: Schedule) {
  savingSchedule.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Schedule>(`/schedules/${sched.id}`, {
      schema: 'Schedule',
      ...scopeParam(),
    })
    await api.request(`/schedules/${sched.id}`, {
      method: 'DELETE',
      etag: fresh.etag ?? undefined,
      ...scopeParam(),
    })
    await reload()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '删除定时规则失败'
  } finally {
    savingSchedule.value = false
  }
}

async function reload() {
  if (!session.me) return
  loading.value = true
  errorMsg.value = ''
  try {
    if (props.mode === 'downloads') {
      const params = new URLSearchParams({ limit: String(exportPageSize.value) })
      const cur = exportCursors[exportPageIndex.value]
      if (cur) params.set('cursor', cur)
      const res = await api.request<ExportDownloadList>(`/exports?${params}`, {
        schema: 'ExportDownloadList',
      })
      exportsList.value = res.data.items
      exportNextCursor.value = res.data.nextCursor
      exportTotal.value = res.data.totalCount ?? null
    } else {
      const taskParams = new URLSearchParams({ limit: String(taskPageSize.value) })
      if (taskStateFilter.value) taskParams.set('state', taskStateFilter.value)
      const tCur = taskCursors[taskPageIndex.value]
      if (tCur) taskParams.set('cursor', tCur)

      const [taskRes, schedRes] = await Promise.all([
        api.request<TaskList>(`/tasks?${taskParams}`, { schema: 'TaskList', ...scopeParam() }),
        api.request<ScheduleList>('/schedules?limit=30', {
          schema: 'ScheduleList',
          ...scopeParam(),
        }),
      ])
      tasks.value = taskRes.data.items
      taskNextCursor.value = taskRes.data.nextCursor
      taskTotal.value = taskRes.data.totalCount ?? null
      schedules.value = schedRes.data.items
    }
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '读取记录失败'
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.mode, subTab.value, session.me?.user.id],
  () => void reload()
)

onMounted(() => void reload())
</script>
