<template>
  <div class="space-y-5">
    <!-- 系统账号 -->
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
              class="h-8 w-full rounded-xl border border-border bg-card pl-7.5 pr-2.5 text-[12px] text-foreground outline-none focus:border-blue-600"
              @keydown.enter.prevent="searchUsers()"
              @search="!userQuery && searchUsers()"
              maxlength="200"
            />
          </div>

          <Button size="sm" variant="outline" @click="searchUsers()">{{
            isEn ? 'Search' : '查询'
          }}</Button>
          <Button v-if="canManageUsers" size="sm" class="h-8 text-[12px]" @click="openCreateUser()">
            <Plus class="size-3.5" />
            {{ isEn ? 'New Local Account' : '创建本地账号' }}
          </Button>
        </div>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <p v-if="usersBusy" role="status" class="text-sm text-muted-foreground">
          {{ isEn ? 'Loading accounts…' : '正在读取账号…' }}
        </p>
        <div v-else-if="usersError" class="space-y-2">
          <Alert tone="error">{{ usersError }}</Alert>
          <Button size="sm" variant="outline" @click="loadPlatformUsers()">{{
            isEn ? 'Retry' : '重试'
          }}</Button>
        </div>
        <div
          v-else-if="!platformUsers.length"
          class="flex items-center gap-2 text-sm text-muted-foreground"
        >
          {{
            appliedUserQuery
              ? isEn
                ? 'No matching accounts'
                : '没有匹配的账号'
              : isEn
                ? 'No accounts yet'
                : '暂无账号'
          }}
          <Button v-if="appliedUserQuery" variant="outline" size="sm" @click="searchUsers(true)">{{
            isEn ? 'Clear search' : '清空搜索'
          }}</Button>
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
                    v-if="canManageUsers && u.id !== session.me?.user.id"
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
                    {{
                      u.id === session.me?.user.id
                        ? isEn
                          ? 'Current'
                          : '当前账号'
                        : isEn
                          ? 'Read only'
                          : '只读'
                    }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginationBar
          v-if="!usersError"
          :page="userPage + 1"
          :total="userTotal"
          :page-size="userLimit"
          :has-next="!!userNextCursor"
          :disabled="usersBusy"
          @first="users.first"
          @next="users.next"
          @prev="users.previous"
          @update:page-size="
            (size) => {
              userLimit = size
              users.resetPage()
            }
          "
        />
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
          <Alert v-if="errorMsg" tone="error">{{ errorMsg }}</Alert>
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
            {{ isEn ? 'Role permissions and menus' : '角色权限与菜单' }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Inspect built-in roles or create custom workspace/platform roles with fine-grained permissions.'
                : '选择角色，分别设置可见菜单和允许执行的操作。'
            }}
          </p>
        </div>

        <Button
          size="sm"
          class="h-8 text-[12px]"
          :disabled="saving || rolesLoading || rolesFailed || permissionsDirty || menusDirty"
          :title="
            permissionsDirty || menusDirty
              ? isEn
                ? 'Save changes first'
                : '请先保存当前角色的修改'
              : undefined
          "
          @click="createRoleOpen = true"
        >
          <Plus class="size-3.5" />
          {{ isEn ? 'New Custom Role' : '新建角色' }}
        </Button>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <p v-if="rolesLoading" role="status" class="py-8 text-center text-sm text-muted-foreground">
          {{ isEn ? 'Loading roles…' : '正在读取角色与权限…' }}
        </p>
        <Button
          v-else-if="rolesFailed"
          variant="outline"
          size="sm"
          @click="loadRolesAndPermissions()"
          >{{ isEn ? 'Retry loading roles' : '重新加载角色与权限' }}</Button
        >
        <p v-else-if="!roles.length" class="py-8 text-center text-sm text-muted-foreground">
          {{ isEn ? 'No roles yet.' : '暂无角色，可新建自定义角色。' }}
        </p>
        <div v-else class="grid grid-cols-[238px_minmax(0,1fr)] items-start gap-4">
          <!-- Left Role Selector List -->
          <div class="max-h-[min(520px,64vh)] space-y-1.5 overflow-y-auto">
            <button
              v-for="r in roles"
              :key="r.id"
              type="button"
              :aria-pressed="activeRole?.id === r.id"
              v-spotlight
              :class="[
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition-colors',
                activeRole?.id === r.id
                  ? 'border-blue-600/50 bg-blue-50/50 shadow-2xs dark:bg-blue-950/25'
                  : 'border-border bg-card hover:border-blue-600/30',
              ]"
              :disabled="saving"
              @click="requestRole(r)"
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
                <div class="mt-0.5 truncate text-[11px] text-muted-foreground" :title="r.code">
                  {{
                    r.scope === 'platform'
                      ? isEn
                        ? 'Platform'
                        : '平台'
                      : isEn
                        ? 'Business'
                        : '业务'
                  }}
                  · {{ r.code }}
                </div>
              </div>

              <CapabilityBadge :tone="r.scope === 'platform' ? 'sky' : 'teal'">
                {{
                  isEn
                    ? `${r.permissionIds.length} permissions`
                    : `${r.permissionIds.length} 项权限`
                }}
              </CapabilityBadge>
            </button>
          </div>

          <!-- Right Permission Matrix -->
          <div v-if="activeRole" class="min-w-0 space-y-3 wrap-anywhere">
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
                        : '内置角色的权限和菜单只读'
                      : isEn
                        ? 'Save permissions and menus separately.'
                        : '权限与菜单分别保存'
                  }}
                </div>
              </div>

              <Button
                v-if="!activeRole.system"
                size="sm"
                class="h-7.5 text-[12px]"
                :disabled="saving || !permissionsDirty"
                @click="saveRole('permissions')"
              >
                {{ isEn ? 'Save permissions' : '保存权限' }}
              </Button>
            </div>

            <div class="max-h-[min(356px,43vh)] space-y-2 overflow-y-auto pr-1">
              <fieldset
                v-for="group in permissionGroups"
                :key="group.name"
                class="overflow-hidden rounded-xl border border-border/80"
              >
                <legend class="sr-only">{{ group.label }}</legend>
                <div class="flex items-center justify-between gap-3 bg-secondary/45 px-3 py-1">
                  <div>
                    <div class="text-[12px] font-semibold text-foreground">{{ group.label }}</div>
                    <div class="text-[10.5px] text-muted-foreground">
                      {{ group.selected }} / {{ group.items.length }}
                      {{ isEn ? 'selected' : '已选' }}
                    </div>
                  </div>
                  <label class="flex min-h-11 items-center gap-2 text-[12px] text-muted-foreground">
                    {{ isEn ? 'Select group' : '选择整组' }}
                    <input
                      type="checkbox"
                      :aria-label="isEn ? 'Select group ' + group.label : '选择整组 ' + group.label"
                      :checked="group.selected === group.items.length"
                      :indeterminate.prop="
                        group.selected > 0 && group.selected < group.items.length
                      "
                      :disabled="activeRole.system || saving"
                      class="size-3.5 accent-blue-600"
                      @change="togglePermissionGroup(group.items)"
                    />
                  </label>
                </div>
                <div class="divide-y divide-border/70">
                  <label
                    v-for="perm in group.items"
                    :key="perm.id"
                    :class="[
                      'flex items-start gap-2.5 px-3 py-2 text-[12px] transition-colors',
                      !activeRole.system && 'cursor-pointer hover:bg-secondary/35',
                    ]"
                  >
                    <input
                      type="checkbox"
                      :checked="rolePermDraft.has(perm.id)"
                      :disabled="activeRole.system || saving"
                      class="mt-0.5 size-3.5 accent-blue-600"
                      @change="togglePermId(perm.id)"
                    />
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-medium text-foreground">{{ perm.name }}</span>
                        <span class="font-mono text-[10.5px] text-muted-foreground">{{
                          perm.code
                        }}</span>
                      </div>
                      <div class="text-[11px] text-muted-foreground">{{ perm.description }}</div>
                    </div>
                  </label>
                </div>
              </fieldset>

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

            <section class="rounded-xl border border-border/80">
              <div
                class="flex items-center justify-between border-b border-border bg-secondary/45 px-3 py-2"
              >
                <div>
                  <div class="text-[12px] font-semibold text-foreground">
                    {{ isEn ? 'Navigation menus' : '导航菜单' }}
                  </div>
                  <div class="text-[10.5px] text-muted-foreground">
                    {{
                      isEn
                        ? 'Visibility only. Page data still follows permissions.'
                        : '控制菜单可见性，页面数据仍按权限校验。'
                    }}
                  </div>
                </div>
                <Button
                  v-if="!activeRole.system"
                  size="xs"
                  variant="outline"
                  :disabled="saving || !menusDirty"
                  @click="saveRole('menus')"
                  >{{ isEn ? 'Save menus' : '保存菜单' }}</Button
                >
              </div>
              <fieldset class="grid grid-cols-3 gap-x-3 px-3 py-1">
                <legend class="sr-only">{{ isEn ? 'Menu visibility' : '菜单可见性' }}</legend>
                <label
                  v-for="menu in menuOptions"
                  :key="menu.id"
                  class="flex min-h-11 items-center gap-2 text-[12px] has-enabled:cursor-pointer"
                >
                  <input
                    v-model="roleMenuDraft"
                    type="checkbox"
                    :value="menu.id"
                    :disabled="activeRole.system || saving"
                    class="size-3.5 accent-blue-600"
                  />
                  {{ isEn ? menu.en : menu.zh }}
                </label>
              </fieldset>
            </section>
          </div>
        </div>
      </div>

      <Dialog
        :open="!!pendingRole"
        :title="isEn ? 'Discard unsaved changes?' : '放弃未保存的修改？'"
        @dismiss="pendingRole = null"
      >
        <p class="text-sm">
          {{
            isEn
              ? 'Switching roles will discard pending changes to permissions and menus.'
              : '切换角色将丢弃当前角色尚未保存的权限和菜单修改。'
          }}
        </p>
        <div class="mt-4 flex justify-end gap-2">
          <Button autofocus variant="outline" @click="pendingRole = null">{{
            isEn ? 'Keep editing' : '继续编辑'
          }}</Button>
          <Button variant="destructive" @click="pendingRole && selectRole(pendingRole)">{{
            isEn ? 'Discard and switch' : '放弃并切换'
          }}</Button>
        </div>
      </Dialog>
      <!-- Create Custom Role Modal -->
      <Dialog
        :open="createRoleOpen"
        :title="isEn ? 'Create Custom Role' : '新建自定义角色'"
        show-close
        class="max-w-[440px]"
        @dismiss="createRoleOpen = false"
      >
        <form class="space-y-3.5 pt-1" @submit.prevent="submitCreateRole">
          <Alert v-if="errorMsg" tone="error">{{ errorMsg }}</Alert>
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
                {{ isEn ? 'Workspace / Business' : '个人与团队业务角色' }}
              </option>
              <option value="platform">
                {{ isEn ? 'Platform Global' : '平台管理角色' }}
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
        <Button
          variant="outline"
          size="sm"
          :disabled="runtimeLoading || saving"
          @click="loadRuntimeAll()"
        >
          <RefreshCw class="size-3.5" />
          {{ isEn ? 'Refresh' : '刷新观测' }}
        </Button>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <p v-if="runtimeLoading" role="status" class="text-sm text-muted-foreground">
          {{ isEn ? 'Checking services…' : '正在读取运行状态…' }}
        </p>
        <div v-if="basicStatus" class="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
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
                {{
                  svc.status === 'healthy'
                    ? isEn
                      ? 'Healthy'
                      : '正常'
                    : svc.status === 'degraded'
                      ? isEn
                        ? 'Degraded'
                        : '降级'
                      : isEn
                        ? 'Unavailable'
                        : '不可用'
                }}
              </CapabilityBadge>
            </div>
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
              <label :for="formId + '-trashDays'" class="text-[11px] text-muted-foreground">{{
                isEn ? 'Trash (Days)' : '回收站 (天)'
              }}</label>
              <Input
                :id="formId + '-trashDays'"
                v-model.number="retentionDraft.trashDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label :for="formId + '-temporaryHours'" class="text-[11px] text-muted-foreground">{{
                isEn ? 'Temp (Hours)' : '临时资产 (时)'
              }}</label>
              <Input
                :id="formId + '-temporaryHours'"
                v-model.number="retentionDraft.temporaryHours"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label
                :for="formId + '-failedArtifactDays'"
                class="text-[11px] text-muted-foreground"
                >{{ isEn ? 'Failed (Days)' : '失败产物 (天)' }}</label
              >
              <Input
                :id="formId + '-failedArtifactDays'"
                v-model.number="retentionDraft.failedArtifactDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label :for="formId + '-taskDays'" class="text-[11px] text-muted-foreground">{{
                isEn ? 'Tasks (Days)' : '终结任务 (天)'
              }}</label>
              <Input
                :id="formId + '-taskDays'"
                v-model.number="retentionDraft.taskDays"
                type="number"
                size="sm"
                class="mt-0.5 tabular-nums"
              />
            </div>
            <div>
              <label :for="formId + '-callDays'" class="text-[11px] text-muted-foreground">{{
                isEn ? 'Calls (Days)' : '调用记录 (天)'
              }}</label>
              <Input
                :id="formId + '-callDays'"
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
import { Plus, RefreshCw, Search } from '@lucide/vue'
import type {
  BasicStatus,
  Permission,
  PlatformUserStatus,
  PlatformUserStatusList,
  Queue,
  QueueList,
  RetentionSetting,
  Role,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { useCursorList } from '@/modules/shared/cursor-list'
import PaginationBar from '../components/PaginationBar.vue'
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
const canManageUsers = computed(() =>
  session.me?.platformActions.includes('platform.identity.manage')
)
const appliedUserQuery = ref('')
const users = useCursorList<PlatformUserStatus>({
  canRead: () => !!session.me?.platformActions.includes('platform.identity.read'),
  failureText: '读取账号失败',
  async read(cursor, limit) {
    const params = new URLSearchParams({ limit: String(limit) })
    if (cursor) params.set('cursor', cursor)
    if (appliedUserQuery.value) params.set('query', appliedUserQuery.value)
    return (
      await api.request<PlatformUserStatusList>('/platform/users?' + params, {
        schema: 'PlatformUserStatusList',
      })
    ).data
  },
})
const {
  items: platformUsers,
  busy: usersBusy,
  error: usersError,
  limit: userLimit,
  total: userTotal,
  pageIndex: userPage,
  nextCursor: userNextCursor,
  load: loadPlatformUsers,
} = users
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
const roleMenuDraft = ref<Role['menuIds']>([])
const rolesLoading = ref(false)
const rolesFailed = ref(false)
const pendingRole = ref<Role | null>(null)
const permissionsDirty = computed(
  () =>
    !!activeRole.value &&
    (activeRole.value.permissionIds.length !== rolePermDraft.size ||
      activeRole.value.permissionIds.some((id) => !rolePermDraft.has(id)))
)
const menusDirty = computed(
  () =>
    !!activeRole.value &&
    (activeRole.value.menuIds.length !== roleMenuDraft.value.length ||
      activeRole.value.menuIds.some((id) => !roleMenuDraft.value.includes(id)))
)
const permissionLabels: Record<string, [string, string]> = {
  deck: ['演示文稿', 'Presentations'],
  template: ['模板', 'Templates'],
  knowledge: ['知识库', 'Knowledge bases'],
  workspace: ['团队空间', 'Workspaces'],
  platform: ['平台管理', 'Platform administration'],
  ai: ['模型与调用', 'AI models'],
  task: ['任务', 'Tasks'],
  schedule: ['定时规则', 'Schedules'],
  export: ['导出', 'Exports'],
  asset: ['文件资源', 'Assets'],
  source: ['资料', 'Sources'],
  authoring: ['内容创作', 'Authoring'],
  quality: ['内容检查', 'Quality checks'],
  queue: ['队列', 'Queues'],
  runtime: ['运行配置', 'Runtime settings'],
}
const menuOptions = [
  { id: 'home', zh: '创作主页', en: 'Creation Home' },
  { id: 'templates', zh: '模板画廊', en: 'Templates' },
  { id: 'knowledge', zh: '知识库', en: 'Knowledge Base' },
  { id: 'tasks', zh: '任务与定时', en: 'Tasks & Schedules' },
  { id: 'downloads', zh: '导出中心', en: 'Exports' },
]
const createRoleOpen = ref(false)
const newRoleDraft = reactive<{ name: string; code: string; scope: 'business' | 'platform' }>({
  name: '',
  code: '',
  scope: 'business',
})

// Runtime, Queues & Retention
const basicStatus = ref<BasicStatus | null>(null)
const runtimeLoading = ref(false)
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
const permissionGroups = computed(() => {
  const groups = new Map<string, Permission[]>()
  for (const permission of scopedPermissions.value) {
    const [domain = 'other'] = permission.code.split('.')
    groups.set(domain, [...(groups.get(domain) ?? []), permission])
  }
  return [...groups.entries()].map(([name, items]) => ({
    name,
    label: permissionLabels[name]?.[isEn.value ? 1 : 0] ?? name,
    selected: items.filter((item) => rolePermDraft.has(item.id)).length,
    items,
  }))
})

const runtimeCards = computed(() => {
  const status = basicStatus.value
  if (!status) return []
  const labels: Record<keyof BasicStatus, string> = {
    api: 'NestJS API',
    worker: 'Worker',
    database: 'PostgreSQL',
    queue: 'Redis / BullMQ',
    minio: 'MinIO',
  }
  return (Object.keys(labels) as (keyof BasicStatus)[]).map((key) => ({
    name: labels[key],
    status: status[key],
    ok: status[key] === 'healthy',
  }))
})

function openCreateUser() {
  errorMsg.value = noticeMsg.value = ''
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
    searchUsers(true)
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

function searchUsers(clear = false) {
  if (clear) userQuery.value = ''
  appliedUserQuery.value = userQuery.value.trim()
  users.restart()
}

function requestRole(role: Role) {
  if (saving.value || activeRole.value?.id === role.id) return
  if (permissionsDirty.value || menusDirty.value) pendingRole.value = role
  else selectRole(role)
}

function selectRole(role: Role) {
  pendingRole.value = null
  noticeMsg.value = errorMsg.value = ''
  activeRole.value = role
  rolePermDraft.clear()
  for (const id of role.permissionIds) rolePermDraft.add(id)
  roleMenuDraft.value = [...role.menuIds]
}

function togglePermId(id: string) {
  if (rolePermDraft.has(id)) rolePermDraft.delete(id)
  else rolePermDraft.add(id)
}

function togglePermissionGroup(items: Permission[]) {
  const shouldSelect = items.some((permission) => !rolePermDraft.has(permission.id))
  for (const permission of items) {
    if (shouldSelect) rolePermDraft.add(permission.id)
    else rolePermDraft.delete(permission.id)
  }
}

// 角色和权限必须完整读取，避免只展示或编辑第一页的授权。
async function readDirectory<T>(path: string, schema: string) {
  const items: T[] = []
  let cursor: string | null = null
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('cursor', cursor)
    const { data }: { data: { items: T[]; nextCursor: string | null } } = await api.request(
      path + '?' + query,
      { schema }
    )
    items.push(...data.items)
    cursor = data.nextCursor
  } while (cursor)
  return items
}

async function loadRolesAndPermissions() {
  rolesLoading.value = true
  rolesFailed.value = false
  errorMsg.value = ''
  try {
    const [roleList, permissionList] = await Promise.all([
      readDirectory<Role>('/roles', 'RoleList'),
      readDirectory<Permission>('/permissions', 'PermissionList'),
    ])
    roles.value = roleList
    permissions.value = permissionList
    if (roleList[0]) selectRole(roleList[0])
  } catch (failure) {
    rolesFailed.value = true
    errorMsg.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Unable to load roles and permissions.'
          : '读取角色与权限失败'
  } finally {
    rolesLoading.value = false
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
    roles.value.unshift(created.data)
    selectRole(created.data)
    noticeMsg.value = isEn.value ? 'Custom role created.' : '自定义角色已创建'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '创建角色失败'
  } finally {
    saving.value = false
  }
}

async function saveRole(section: 'menus' | 'permissions') {
  const role = activeRole.value
  if (!role || role.system || saving.value) return
  saving.value = true
  errorMsg.value = noticeMsg.value = ''
  const menus = section === 'menus'
  try {
    // 两个表单共享版本号。只更新已提交的基线，保留另一组未保存的勾选。
    const { data } = await api.request<Role>('/roles/' + role.id + '/' + section, {
      method: 'PUT',
      etag: '"' + role.revision + '"',
      schema: 'Role',
      body: menus ? { menuIds: [...roleMenuDraft.value] } : { permissionIds: [...rolePermDraft] },
    })
    roles.value = roles.value.map((r) => (r.id === role.id ? data : r))
    activeRole.value = data
    noticeMsg.value = menus
      ? isEn.value
        ? 'Role menus saved.'
        : '角色导航菜单已保存'
      : isEn.value
        ? 'Role permissions saved.'
        : '角色权限已保存'
  } catch (failure) {
    errorMsg.value =
      failure instanceof Error ? failure.message : isEn.value ? 'Save failed.' : '保存角色配置失败'
  } finally {
    saving.value = false
  }
}

async function loadRuntimeAll() {
  if (runtimeLoading.value || saving.value) return
  runtimeLoading.value = true
  errorMsg.value = noticeMsg.value = ''
  basicStatus.value = null
  queues.value = []
  retentionLoaded.value = false
  const actions = session.me?.platformActions ?? []
  const failed: string[] = []
  // 独立探测各项。没有返回结果的服务不能显示为健康。
  try {
    await Promise.all([
      actions.includes('platform.status.read') &&
        api
          .request<BasicStatus>('/runtime/status', { schema: 'BasicStatus' })
          .then(({ data }) => {
            basicStatus.value = data
          })
          .catch(() => failed.push(isEn.value ? 'Service status' : '服务状态')),
      actions.includes('queue.read') &&
        api
          .request<QueueList>('/queues?limit=100', { schema: 'QueueList' })
          .then(({ data }) => {
            queues.value = data.items
          })
          .catch(() => failed.push(isEn.value ? 'Queues' : '任务队列')),
      actions.includes('platform.manage') &&
        api
          .request<RetentionSetting>('/retention-setting', { schema: 'RetentionSetting' })
          .then(({ data, etag }) => {
            retentionEtag.value = etag
            Object.assign(retentionDraft, data.values)
            retentionLoaded.value = true
          })
          .catch(() => failed.push(isEn.value ? 'Retention' : '保留期限')),
    ])
    if (failed.length)
      errorMsg.value = isEn.value
        ? 'Could not load ' + failed.join(', ') + '. Refresh to retry.'
        : failed.join('、') + '读取失败，请刷新重试。'
  } finally {
    runtimeLoading.value = false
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
