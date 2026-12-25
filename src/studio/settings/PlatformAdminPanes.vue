<template>
  <div class="space-y-5">
    <!-- 1. 系统账号管理（KPI 卡片 + 创建本地账号 + 状态启停原因核验） -->
    <template v-if="mode === 'users'">
      <div
        class="studio-subhero-indigo flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12"
      >
        <div>
          <h2 class="workspace-section-title">
            {{ isEn ? 'Platform Accounts & Local Credentials' : '系统账号与本地认证管理' }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Provision standalone local accounts, inspect role bindings, and audit account status.'
                : '创建独立本地登录账号、核查绑定角色数并带审计原因启停账号状态。'
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative w-48">
            <Search
              class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              v-model="userQuery"
              :aria-label="isEn ? 'Search users' : '搜索系统账号'"
              type="search"
              :placeholder="isEn ? 'Search users…' : '搜索账号显示名…'"
              class="h-8 w-full rounded-xl border border-border bg-card pl-7.5 pr-2.5 text-[12px] text-foreground outline-none focus:border-teal-600"
              @keydown.enter="loadPlatformUsers()"
            />
          </div>

          <Button size="sm" class="h-8 text-[12px]" @click="openCreateUser()">
            <Plus class="size-3.5" />
            {{ isEn ? 'New Local Account' : '创建本地账号' }}
          </Button>
        </div>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <div class="grid grid-cols-3 gap-3">
          <div
            v-spotlight
            class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
            style="--stagger: 0"
          >
            <div>
              <div class="text-[11.5px] text-muted-foreground">
                {{ isEn ? 'Total Accounts' : '平台总账号' }}
              </div>
              <div class="mt-1 font-mono text-[20px] font-semibold text-foreground">
                {{ platformUsers.length }}
              </div>
            </div>
            <span
              class="grid size-8.5 place-items-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/14 dark:text-sky-300"
            >
              <UserCog class="size-4" />
            </span>
          </div>

          <div
            v-spotlight
            class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
            style="--stagger: 1"
          >
            <div>
              <div class="text-[11.5px] text-muted-foreground">
                {{ isEn ? 'Active Accounts' : '正常启用' }}
              </div>
              <div
                class="mt-1 font-mono text-[20px] font-semibold text-emerald-600 dark:text-emerald-400"
              >
                {{ platformUsers.filter((u) => u.status === 'active').length }}
              </div>
            </div>
            <span
              class="grid size-8.5 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300"
            >
              <ShieldCheck class="size-4" />
            </span>
          </div>

          <div
            v-spotlight
            class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
            style="--stagger: 2"
          >
            <div>
              <div class="text-[11.5px] text-muted-foreground">
                {{ isEn ? 'Platform Admins' : '具备平台管理权' }}
              </div>
              <div class="mt-1 font-mono text-[20px] font-semibold text-foreground">
                {{ platformUsers.filter((u) => u.platformActions.length > 0).length }}
              </div>
            </div>
            <span
              class="grid size-8.5 place-items-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/14 dark:text-teal-300"
            >
              <KeyRound class="size-4" />
            </span>
          </div>
        </div>

        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <div v-if="platformUsers.length" class="data-table-frame">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ isEn ? 'Display Name' : '显示名称' }}</th>
                <th>{{ isEn ? 'Status' : '账号状态' }}</th>
                <th>{{ isEn ? 'Admin Actions' : '平台权限' }}</th>
                <th class="text-right">{{ isEn ? 'Roles' : '角色数' }}</th>
                <th class="w-28 text-right">{{ isEn ? 'Action' : '操作' }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in platformUsers" :key="u.id">
                <td class="font-medium text-foreground">{{ u.displayName }}</td>
                <td>
                  <CapabilityBadge :tone="u.status === 'active' ? 'emerald' : 'rose'" dot>
                    {{
                      u.status === 'active'
                        ? isEn
                          ? 'Active'
                          : '启用'
                        : isEn
                          ? 'Disabled'
                          : '已停用'
                    }}
                  </CapabilityBadge>
                </td>
                <td>
                  <CapabilityBadge v-if="u.platformActions.length" tone="teal">
                    {{ u.platformActions.length }} {{ isEn ? 'actions' : '项平台权限' }}
                  </CapabilityBadge>
                  <span v-else class="text-[12px] text-muted-foreground">
                    {{ isEn ? 'Standard User' : '普通成员' }}
                  </span>
                </td>
                <td class="text-right font-mono tabular-nums">{{ u.roleIds.length }}</td>
                <td class="text-right">
                  <Button
                    v-if="u.id !== session.me?.user.id"
                    variant="outline"
                    size="xs"
                    @click="openToggleUser(u, $event)"
                  >
                    {{
                      u.status === 'active'
                        ? isEn
                          ? 'Disable'
                          : '停用'
                        : isEn
                          ? 'Enable'
                          : '恢复启用'
                    }}
                  </Button>
                  <span v-else class="text-[11.5px] text-muted-foreground">
                    {{ isEn ? 'Current' : '当前账号' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create Local Account Modal -->
      <Dialog
        :open="createUserOpen"
        :title="isEn ? 'Create Local Account' : '创建本地登录账号'"
        show-close
        class="max-w-[440px]"
        @dismiss="createUserOpen = false"
      >
        <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateUser">
          <div class="space-y-1">
            <label :for="`${formId}-username`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Login Username' : '登录账号名' }}
            </label>
            <Input
              :id="`${formId}-username`"
              v-model="newUserDraft.loginName"
              autofocus
              required
              maxlength="64"
              :placeholder="isEn ? 'e.g. designer_lin' : '例如：designer_lin'"
            />
          </div>
          <div class="space-y-1">
            <label :for="`${formId}-user-display`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Display Name' : '显示名称' }}
            </label>
            <Input
              :id="`${formId}-user-display`"
              v-model="newUserDraft.displayName"
              required
              maxlength="80"
              :placeholder="isEn ? 'e.g. Zhiwei Lin' : '例如：林知微'"
            />
          </div>
          <div class="space-y-1">
            <label :for="`${formId}-user-password`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Initial Password (8+ chars)' : '初始登录密码（至少 8 位）' }}
            </label>
            <Input
              :id="`${formId}-user-password`"
              v-model="newUserDraft.password"
              type="password"
              show-password
              required
              minlength="8"
              autocomplete="new-password"
            />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" @click="createUserOpen = false">
              {{ isEn ? 'Cancel' : '取消' }}
            </Button>
            <Button
              type="submit"
              :disabled="
                saving ||
                !newUserDraft.loginName.trim() ||
                !newUserDraft.displayName.trim() ||
                newUserDraft.password.length < 8
              "
            >
              {{ saving ? (isEn ? 'Creating…' : '创建中…') : isEn ? 'Create' : '确认创建' }}
            </Button>
          </div>
        </form>
      </Dialog>

      <!-- Toggle Account Status Reason Modal -->
      <Dialog
        :open="!!togglingUser"
        :title="isEn ? 'Change Account Status' : '变更账号启停状态'"
        :trigger="statusTrigger"
        :close-disabled="saving"
        show-close
        class="max-w-[420px]"
        @dismiss="togglingUser = null"
      >
        <form v-if="togglingUser" class="space-y-3.5 pt-1" @submit.prevent="submitToggleUser">
          <div
            class="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2"
          >
            <span class="min-w-0 wrap-anywhere text-sm font-medium">{{
              togglingUser.displayName
            }}</span>
            <CapabilityBadge :tone="togglingUser.status === 'active' ? 'rose' : 'emerald'">
              {{ statusAction }}
            </CapabilityBadge>
          </div>
          <Alert v-if="statusError" tone="error" class="my-0">{{ statusError }}</Alert>
          <div class="space-y-1">
            <label :for="`${formId}-status-reason`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Reason for change' : '变更原因' }}
            </label>
            <Input
              :id="`${formId}-status-reason`"
              v-model="statusReason"
              autofocus
              required
              :placeholder="isEn ? 'e.g. Team transfer' : '例如：岗位调动'"
            />
          </div>
          <div class="flex justify-end gap-2 pt-1">
            <Button variant="outline" type="button" :disabled="saving" @click="togglingUser = null">
              {{ isEn ? 'Cancel' : '取消' }}
            </Button>
            <Button
              type="submit"
              :variant="togglingUser.status === 'active' ? 'destructive' : 'default'"
              :disabled="saving || !statusReason.trim()"
            >
              {{ saving ? (isEn ? 'Saving…' : '保存中…') : statusAction }}
            </Button>
          </div>
        </form>
      </Dialog>
    </template>

    <!-- 2. 角色与交互式 RBAC 权限矩阵 -->
    <template v-else-if="mode === 'roles'">
      <div
        class="studio-subhero-indigo flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12"
      >
        <div>
          <h2 class="workspace-section-title">
            {{ isEn ? 'Roles & Interactive RBAC Matrix' : '角色与细粒度 RBAC 权限矩阵' }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Inspect built-in roles or create custom workspace/platform roles with fine-grained permissions.'
                : '点选左侧角色检视或勾选右侧动作权限，支持自定义创建空间级与平台级角色。'
            }}
          </p>
        </div>

        <Button size="sm" class="h-8 text-[12px]" @click="createRoleOpen = true">
          <Plus class="size-3.5" />
          {{ isEn ? 'New Custom Role' : '新建角色' }}
        </Button>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
          <!-- Left Role Selector List -->
          <div class="space-y-1.5 md:col-span-5">
            <button
              v-for="r in roles"
              :key="r.id"
              type="button"
              :aria-pressed="activeRole?.id === r.id"
              v-spotlight
              :class="[
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-all',
                activeRole?.id === r.id
                  ? 'border-teal-600/50 bg-teal-50/50 shadow-2xs dark:bg-teal-950/25'
                  : 'border-border bg-card hover:border-teal-600/30',
              ]"
              @click="selectRole(r)"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-[13px] font-semibold text-foreground">
                    {{ r.name }}
                  </span>
                  <CapabilityBadge v-if="r.system" tone="zinc">
                    {{ isEn ? 'Built-in' : '内置' }}
                  </CapabilityBadge>
                </div>
                <div class="mt-0.5 font-mono text-[11px] text-muted-foreground">{{ r.code }}</div>
              </div>

              <CapabilityBadge :tone="r.scope === 'platform' ? 'sky' : 'teal'">
                {{ r.permissionIds.length }}P
              </CapabilityBadge>
            </button>
          </div>

          <!-- Right Permission Matrix -->
          <div
            v-if="activeRole"
            class="rounded-2xl border border-border bg-card p-4 space-y-3.5 shadow-[var(--shadow-xs)] md:col-span-7"
          >
            <div class="flex items-center justify-between gap-2 border-b border-border pb-2.5">
              <div>
                <div class="text-[13.5px] font-semibold text-foreground">
                  {{ activeRole.name }}
                </div>
                <div class="text-[11.5px] text-muted-foreground">
                  {{
                    activeRole.system
                      ? isEn
                        ? 'System built-in role (read-only permissions)'
                        : '系统内置基准角色（权限集合只读保护）'
                      : isEn
                        ? 'Custom role — toggle permissions below and save'
                        : '自定义角色 — 勾选下方细粒度权限动作后保存'
                  }}
                </div>
              </div>

              <Button
                v-if="!activeRole.system"
                size="sm"
                class="h-7.5 text-[12px]"
                :disabled="saving"
                @click="saveRolePermissions()"
              >
                {{ isEn ? 'Save Matrix' : '保存权限' }}
              </Button>
            </div>

            <div class="max-h-[360px] space-y-2 overflow-y-auto pr-1">
              <label
                v-for="perm in scopedPermissions"
                :key="perm.id"
                :class="[
                  'flex items-start gap-2.5 rounded-xl border border-border/70 bg-secondary/25 px-3 py-2 text-[12px] transition-colors',
                  !activeRole.system && 'cursor-pointer hover:bg-secondary/50',
                ]"
              >
                <input
                  type="checkbox"
                  :checked="rolePermDraft.has(perm.id)"
                  :disabled="activeRole.system"
                  class="mt-0.5 size-3.5 accent-teal-600"
                  @change="togglePermId(perm.id)"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-medium text-foreground">{{ perm.name }}</span>
                    <span class="font-mono text-[10.5px] text-muted-foreground">
                      {{ perm.code }}
                    </span>
                  </div>
                  <div class="text-[11px] text-muted-foreground">{{ perm.description }}</div>
                </div>
              </label>

              <div
                v-if="!scopedPermissions.length"
                class="py-8 text-center text-[12px] text-muted-foreground"
              >
                {{
                  isEn
                    ? `${activeRole.permissionIds.length} permissions bound to this role.`
                    : `当前角色共包含 ${activeRole.permissionIds.length} 项授权动作`
                }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Create Custom Role Modal -->
      <Dialog
        :open="createRoleOpen"
        :title="isEn ? 'Create Custom Role' : '新建自定义角色'"
        show-close
        class="max-w-[440px]"
        @dismiss="createRoleOpen = false"
      >
        <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateRole">
          <div class="space-y-1">
            <label :for="`${formId}-role-name`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Role Name' : '角色名称' }}
            </label>
            <Input
              :id="`${formId}-role-name`"
              v-model="newRoleDraft.name"
              autofocus
              required
              :placeholder="isEn ? 'e.g. Brand Reviewer' : '例如：品牌模板审校员'"
            />
          </div>
          <div class="space-y-1">
            <label :for="`${formId}-role-code`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Role Code' : '唯一编码' }}
            </label>
            <Input
              :id="`${formId}-role-code`"
              v-model="newRoleDraft.code"
              required
              placeholder="brand.reviewer"
              class="font-mono"
            />
          </div>
          <div class="space-y-1">
            <label :for="`${formId}-role-scope`" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Scope' : '作用域' }}
            </label>
            <select
              :id="`${formId}-role-scope`"
              v-model="newRoleDraft.scope"
              class="h-9 w-full rounded-xl border border-border bg-card px-2.5 text-[12.5px] text-foreground outline-none"
            >
              <option value="business">
                {{ isEn ? 'Workspace / Business' : '团队空间业务级 (business)' }}
              </option>
              <option value="platform">
                {{ isEn ? 'Platform Global' : '平台全局级 (platform)' }}
              </option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" @click="createRoleOpen = false">
              {{ isEn ? 'Cancel' : '取消' }}
            </Button>
            <Button
              type="submit"
              :disabled="saving || !newRoleDraft.name.trim() || !newRoleDraft.code.trim()"
            >
              {{ isEn ? 'Create Role' : '创建角色' }}
            </Button>
          </div>
        </form>
      </Dialog>
    </template>

    <!-- 3. 核心基础设施、BullMQ 消息队列与数据保留期限 -->
    <template v-else>
      <div
        class="studio-subhero-teal flex items-center justify-between border-b border-border px-6 py-4 pr-12"
      >
        <div>
          <h2 class="workspace-section-title">
            {{
              isEn ? 'Infrastructure, Queues & Data Retention' : '基础设施健康、队列并发与保留期限'
            }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Live probes for PostgreSQL/Redis/MinIO/Worker, BullMQ queue depth, and lifecycle retention.'
                : '实时探测核心存储与 Worker 状态、检视队列积压深度并管理数据清理保留周期。'
            }}
          </p>
        </div>
        <Button variant="outline" size="sm" @click="loadRuntimeAll()">
          <RefreshCw class="size-3.5" />
          {{ isEn ? 'Refresh' : '刷新观测' }}
        </Button>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <!-- 5 Live Service Cards -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div
            v-for="(svc, idx) in runtimeCards"
            :key="svc.name"
            v-spotlight
            :style="{ '--stagger': idx }"
            class="stagger-in rounded-2xl border border-border bg-card p-3.5 space-y-1.5 shadow-[var(--shadow-xs)]"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="text-[11.5px] font-medium text-muted-foreground">{{ svc.name }}</span>
              <CapabilityBadge :tone="svc.ok ? 'emerald' : 'amber'" dot>
                {{ svc.status }}
              </CapabilityBadge>
            </div>
            <div class="text-[12.5px] font-semibold text-foreground">{{ svc.detail }}</div>
          </div>
        </div>

        <!-- BullMQ Queues Table -->
        <div v-if="queues.length" class="space-y-2">
          <div class="text-[13px] font-semibold text-foreground">
            {{ isEn ? 'Task Queues Telemetry' : '异步队列负载观测' }}
          </div>
          <div class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Queue' : '队列标识' }}</th>
                  <th>{{ isEn ? 'State' : '状态' }}</th>
                  <th class="text-right">{{ isEn ? 'Running' : '执行中任务' }}</th>
                  <th class="text-right">{{ isEn ? 'Waiting' : '排队等待' }}</th>
                  <th class="text-right">{{ isEn ? 'Oldest Wait' : '最长等待' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="q in queues" :key="q.id">
                  <td class="font-mono text-[12px] font-medium">{{ q.id }}</td>
                  <td>
                    <CapabilityBadge :tone="q.state === 'running' ? 'emerald' : 'amber'" dot>
                      {{ q.state }}
                    </CapabilityBadge>
                  </td>
                  <td class="text-right font-mono tabular-nums">{{ q.runningTasks }}</td>
                  <td class="text-right font-mono tabular-nums">{{ q.waitingJobs }}</td>
                  <td class="text-right font-mono tabular-nums text-muted-foreground">
                    {{ q.oldestWaitingSeconds }}s
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Retention Setting Card -->
        <div
          v-if="retentionLoaded"
          v-spotlight
          class="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-[var(--shadow-xs)]"
        >
          <div class="flex items-center justify-between">
            <div>
              <div class="text-[13.5px] font-semibold text-foreground">
                {{ isEn ? 'Lifecycle Retention Policy' : '回收站与运行日志保留期限' }}
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{
                  isEn
                    ? 'Applies to newly trashed decks, temporary uploads, and terminal task/call records.'
                    : '控制新移入回收站文稿、临时上传分片及终结任务/调用日志的保留周期'
                }}
              </div>
            </div>
            <Button size="sm" variant="outline" :disabled="saving" @click="saveRetention()">
              {{ isEn ? 'Save Retention' : '保存期限' }}
            </Button>
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-5 text-[12px]">
            <div>
              <label class="text-[11px] text-muted-foreground">{{
                isEn ? 'Trash (Days)' : '回收站 (天)'
              }}</label>
              <Input
                v-model.number="retentionDraft.trashDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label class="text-[11px] text-muted-foreground">{{
                isEn ? 'Temp (Hours)' : '临时资产 (时)'
              }}</label>
              <Input
                v-model.number="retentionDraft.temporaryHours"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label class="text-[11px] text-muted-foreground">{{
                isEn ? 'Failed (Days)' : '失败产物 (天)'
              }}</label>
              <Input
                v-model.number="retentionDraft.failedArtifactDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label class="text-[11px] text-muted-foreground">{{
                isEn ? 'Tasks (Days)' : '终结任务 (天)'
              }}</label>
              <Input
                v-model.number="retentionDraft.taskDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label class="text-[11px] text-muted-foreground">{{
                isEn ? 'Calls (Days)' : '调用记录 (天)'
              }}</label>
              <Input
                v-model.number="retentionDraft.callDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { KeyRound, Plus, RefreshCw, Search, ShieldCheck, UserCog } from '@lucide/vue'
import type {
  BasicStatus,
  Permission,
  PermissionList,
  PlatformUserStatus,
  PlatformUserStatusList,
  Queue,
  QueueList,
  RetentionSetting,
  Role,
  RoleList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { vSpotlight } from '../directives/v-spotlight'
import type { SettingsTab } from '../state/studio-store'

const props = defineProps<{
  mode: Extract<SettingsTab, 'users' | 'roles' | 'runtime'>
}>()

const session = useSession()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const formId = useId()

const saving = ref(false)
const errorMsg = ref('')
const noticeMsg = ref('')

// Users
const userQuery = ref('')
const platformUsers = ref<PlatformUserStatus[]>([])
const createUserOpen = ref(false)
const newUserDraft = reactive({ loginName: '', displayName: '', password: '' })
const togglingUser = ref<PlatformUserStatus | null>(null)
const statusTrigger = ref<HTMLElement | null>(null)
const statusReason = ref('')
const statusError = ref('')
const statusAction = computed(() => {
  if (togglingUser.value?.status === 'active') return isEn.value ? 'Disable account' : '停用账号'
  return isEn.value ? 'Enable account' : '恢复启用账号'
})

// Roles & Permissions
const roles = ref<Role[]>([])
const permissions = ref<Permission[]>([])
const activeRole = ref<Role | null>(null)
const rolePermDraft = reactive(new Set<string>())
const createRoleOpen = ref(false)
const newRoleDraft = reactive<{ name: string; code: string; scope: 'business' | 'platform' }>({
  name: '',
  code: '',
  scope: 'business',
})

// Runtime, Queues & Retention
const basicStatus = ref<BasicStatus>({
  api: 'healthy',
  worker: 'healthy',
  database: 'healthy',
  queue: 'healthy',
  minio: 'healthy',
})
const queues = ref<Queue[]>([])
const retentionLoaded = ref(false)
const retentionEtag = ref<string | null>(null)
const retentionDraft = reactive({
  trashDays: 30,
  temporaryHours: 24,
  failedArtifactDays: 7,
  taskDays: 30,
  callDays: 30,
})

const scopedPermissions = computed(() =>
  activeRole.value ? permissions.value.filter((p) => p.scope === activeRole.value?.scope) : []
)

const runtimeCards = computed(() => [
  {
    name: 'NestJS API',
    status: basicStatus.value.api,
    detail: isEn.value ? 'Gateway Ready' : 'HTTP 网关在线',
    ok: basicStatus.value.api === 'healthy',
  },
  {
    name: 'Worker Pool',
    status: basicStatus.value.worker,
    detail: isEn.value ? 'Async Executor' : '异步执行器在线',
    ok: basicStatus.value.worker === 'healthy',
  },
  {
    name: 'PostgreSQL',
    status: basicStatus.value.database,
    detail: isEn.value ? 'Primary Store' : '主数据库就绪',
    ok: basicStatus.value.database === 'healthy',
  },
  {
    name: 'Redis / BullMQ',
    status: basicStatus.value.queue,
    detail: isEn.value ? 'Broker Ready' : '消息队列就绪',
    ok: basicStatus.value.queue === 'healthy',
  },
  {
    name: 'MinIO Object',
    status: basicStatus.value.minio,
    detail: isEn.value ? 'Asset Bucket' : '对象存储就绪',
    ok: basicStatus.value.minio === 'healthy',
  },
])

function openCreateUser() {
  newUserDraft.loginName = ''
  newUserDraft.displayName = ''
  newUserDraft.password = ''
  createUserOpen.value = true
}

async function submitCreateUser() {
  if (saving.value) return
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    await api.request('/platform/users', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      body: {
        loginName: newUserDraft.loginName.trim(),
        displayName: newUserDraft.displayName.trim(),
        password: newUserDraft.password,
      },
    })
    newUserDraft.password = ''
    createUserOpen.value = false
    noticeMsg.value = isEn.value ? 'Local account created.' : '本地账号已创建'
    await loadPlatformUsers()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '创建本地账号失败'
  } finally {
    saving.value = false
  }
}

function openToggleUser(user: PlatformUserStatus, event: MouseEvent) {
  statusTrigger.value = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  togglingUser.value = user
  statusReason.value = ''
  statusError.value = ''
}

async function submitToggleUser() {
  const target = togglingUser.value
  if (!target || !statusReason.value.trim() || saving.value) return
  saving.value = true
  errorMsg.value = ''
  statusError.value = ''
  try {
    const fresh = await api.request<PlatformUserStatus>(`/platform/users/${target.id}`, {
      schema: 'PlatformUserStatus',
    })
    await api.request<PlatformUserStatus>(`/platform/users/${target.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'PlatformUserStatus',
      body: {
        status: target.status === 'active' ? 'disabled' : 'active',
        reason: statusReason.value.trim(),
      },
    })
    togglingUser.value = null
    noticeMsg.value = isEn.value ? 'Account status updated.' : '账号状态已更新'
    await loadPlatformUsers()
  } catch (failure) {
    statusError.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Could not update the account status.'
          : '更新账号状态失败'
  } finally {
    saving.value = false
  }
}

async function loadPlatformUsers() {
  try {
    const params = new URLSearchParams({ limit: '50' })
    if (userQuery.value.trim()) params.set('query', userQuery.value.trim())
    const res = await api.request<PlatformUserStatusList>(`/platform/users?${params}`, {
      schema: 'PlatformUserStatusList',
    })
    platformUsers.value = res.data.items
  } catch {
    platformUsers.value = []
  }
}

function selectRole(role: Role) {
  activeRole.value = role
  rolePermDraft.clear()
  for (const id of role.permissionIds) rolePermDraft.add(id)
}

function togglePermId(id: string) {
  if (rolePermDraft.has(id)) rolePermDraft.delete(id)
  else rolePermDraft.add(id)
}

async function loadRolesAndPermissions() {
  try {
    const [rRes, pRes] = await Promise.all([
      api.request<RoleList>('/roles?limit=50', { schema: 'RoleList' }),
      api
        .request<PermissionList>('/permissions?limit=100', { schema: 'PermissionList' })
        .catch(() => ({ data: { items: [] as Permission[] } })),
    ])
    roles.value = rRes.data.items
    permissions.value = pRes.data.items
    if (rRes.data.items[0] && !activeRole.value) {
      selectRole(rRes.data.items[0])
    }
  } catch {
    roles.value = []
  }
}

async function submitCreateRole() {
  if (saving.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    const created = await api.request<Role>('/roles', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Role',
      body: {
        name: newRoleDraft.name.trim(),
        code: newRoleDraft.code.trim(),
        scope: newRoleDraft.scope,
        permissionIds: [],
      },
    })
    createRoleOpen.value = false
    newRoleDraft.name = ''
    newRoleDraft.code = ''
    await loadRolesAndPermissions()
    selectRole(created.data)
    noticeMsg.value = isEn.value ? 'Custom role created.' : '自定义角色已创建'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '创建角色失败'
  } finally {
    saving.value = false
  }
}

async function saveRolePermissions() {
  if (!activeRole.value || activeRole.value.system || saving.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Role>(`/roles/${activeRole.value.id}`, { schema: 'Role' })
    const saved = await api.request<Role>(`/roles/${activeRole.value.id}/permissions`, {
      method: 'PUT',
      etag: fresh.etag ?? undefined,
      schema: 'Role',
      body: { permissionIds: [...rolePermDraft] },
    })
    roles.value = roles.value.map((r) => (r.id === saved.data.id ? saved.data : r))
    selectRole(saved.data)
    noticeMsg.value = isEn.value ? 'Role permissions saved.' : '角色权限矩阵已保存'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存角色权限失败'
  } finally {
    saving.value = false
  }
}

async function loadRuntimeAll() {
  try {
    const [stRes, qRes, retRes] = await Promise.all([
      api.request<BasicStatus>('/runtime/status', { schema: 'BasicStatus' }).catch(() => null),
      api.request<QueueList>('/queues?limit=20', { schema: 'QueueList' }).catch(() => null),
      api
        .request<RetentionSetting>('/retention-setting', { schema: 'RetentionSetting' })
        .catch(() => null),
    ])
    if (stRes) basicStatus.value = stRes.data
    if (qRes) queues.value = qRes.data.items
    if (retRes) {
      retentionLoaded.value = true
      retentionEtag.value = retRes.etag
      Object.assign(retentionDraft, retRes.data.values)
    }
  } catch {
    // 忽略只读权限外请求
  }
}

async function saveRetention() {
  if (saving.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.request<RetentionSetting>('/retention-setting', {
      method: 'PATCH',
      etag: retentionEtag.value ?? undefined,
      schema: 'RetentionSetting',
      body: { ...retentionDraft },
    })
    retentionEtag.value = res.etag
    Object.assign(retentionDraft, res.data.values)
    noticeMsg.value = isEn.value ? 'Retention policy saved.' : '数据保留期限已保存'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存保留期限失败'
  } finally {
    saving.value = false
  }
}

function hydrate() {
  errorMsg.value = ''
  noticeMsg.value = ''
  if (props.mode === 'users') void loadPlatformUsers()
  else if (props.mode === 'roles') void loadRolesAndPermissions()
  else void loadRuntimeAll()
}

watch(() => props.mode, hydrate)
onMounted(hydrate)
</script>
