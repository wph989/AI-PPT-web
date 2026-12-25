<template>
  <div class="space-y-5">
    <!-- 1. 偏好与个人安全（双主题微缩预览卡 + 会话管理 + 本地密码） -->
    <template v-if="mode === 'profile'">
      <div class="studio-subhero-teal border-b border-border px-6 py-4 pr-12">
        <h2 class="workspace-section-title">
          {{ isEn ? 'Preferences & Personal Security' : '界面偏好与个人账号安全' }}
        </h2>
        <p class="mt-0.5 text-[12px] text-muted-foreground">
          {{
            isEn
              ? 'Manage studio theme, display language, profile name, session security, and local password.'
              : '定制流光工作室外观主题、中英双语界面、个人署名、活跃会话与本地独立密码。'
          }}
        </p>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <!-- Interactive Miniature Theme Preview Cards -->
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            v-spotlight
            :class="[
              'group cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
              !isDark
                ? 'border-teal-600/60 bg-card shadow-[var(--shadow-raised)] ring-2 ring-teal-500/20'
                : 'border-border bg-card/80 hover:border-teal-600/30',
            ]"
            @click="setTheme('light', $event)"
          >
            <div
              class="mb-3 flex h-20 overflow-hidden rounded-xl border border-slate-200 bg-[#ecf1f8] p-2"
            >
              <div class="w-10 rounded-lg bg-white/90 p-1.5 space-y-1 shadow-2xs">
                <div class="h-1.5 w-5 rounded-full bg-teal-600" />
                <div class="h-1 w-6 rounded-full bg-slate-300" />
                <div class="h-1 w-4 rounded-full bg-slate-200" />
              </div>
              <div
                class="ml-2 flex-1 rounded-lg bg-gradient-to-br from-teal-50 via-white to-sky-50 p-2 shadow-2xs"
              >
                <div class="h-2 w-16 rounded-full bg-slate-800" />
                <div class="mt-2 grid grid-cols-2 gap-1.5">
                  <div class="h-6 rounded bg-teal-500/15 border border-teal-500/25" />
                  <div class="h-6 rounded bg-sky-500/15 border border-sky-500/25" />
                </div>
              </div>
            </div>
            <div class="flex items-center justify-between">
              <div>
                <div class="text-[13px] font-semibold text-foreground">
                  {{ isEn ? 'Porcelain Aurora Light' : '浅瓷极光（浅色模式）' }}
                </div>
                <div class="text-[11.5px] text-muted-foreground">
                  {{ isEn ? 'Crisp daylight studio surface' : '温润瓷白底色配青蓝环境微光' }}
                </div>
              </div>
              <CapabilityBadge v-if="!isDark" tone="teal" dot>
                {{ isEn ? 'Active' : '当前使用' }}
              </CapabilityBadge>
            </div>
          </button>

          <button
            type="button"
            v-spotlight
            :class="[
              'group cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
              isDark
                ? 'border-teal-400/60 bg-card shadow-[var(--shadow-raised)] ring-2 ring-teal-400/20'
                : 'border-border bg-card/80 hover:border-teal-600/30',
            ]"
            @click="setTheme('dark', $event)"
          >
            <div
              class="mb-3 flex h-20 overflow-hidden rounded-xl border border-slate-800 bg-[#060912] p-2"
            >
              <div class="w-10 rounded-lg bg-slate-900 p-1.5 space-y-1">
                <div class="h-1.5 w-5 rounded-full bg-teal-400" />
                <div class="h-1 w-6 rounded-full bg-slate-700" />
                <div class="h-1 w-4 rounded-full bg-slate-800" />
              </div>
              <div
                class="ml-2 flex-1 rounded-lg bg-gradient-to-br from-teal-950/70 via-slate-900 to-sky-950/60 p-2"
              >
                <div class="h-2 w-16 rounded-full bg-slate-100" />
                <div class="mt-2 grid grid-cols-2 gap-1.5">
                  <div class="h-6 rounded bg-teal-400/15 border border-teal-400/25" />
                  <div class="h-6 rounded bg-sky-400/15 border border-sky-400/25" />
                </div>
              </div>
            </div>
            <div class="flex items-center justify-between">
              <div>
                <div class="text-[13px] font-semibold text-foreground">
                  {{ isEn ? 'Cosmos Obsidian Dark' : '暗夜星云（深色模式）' }}
                </div>
                <div class="text-[11.5px] text-muted-foreground">
                  {{
                    isEn ? 'Deep cinema presentation contrast' : '深海曜石底色凸显 16:9 画面张力'
                  }}
                </div>
              </div>
              <CapabilityBadge v-if="isDark" tone="teal" dot>
                {{ isEn ? 'Active' : '当前使用' }}
              </CapabilityBadge>
            </div>
          </button>
        </div>

        <div class="divide-y divide-border/70 rounded-2xl border border-border bg-card px-4">
          <div class="setting-row">
            <div>
              <div class="text-[13.5px] font-medium text-foreground">
                {{ isEn ? 'Interface Language' : '界面显示语言' }}
              </div>
              <div class="text-[12px] text-muted-foreground">
                {{
                  isEn
                    ? 'Bilingual UI copy across all studio panels.'
                    : '实时切换全站中英文界面文案'
                }}
              </div>
            </div>
            <select
              :value="locale"
              :aria-label="isEn ? 'Interface Language' : '界面显示语言'"
              class="h-8 rounded-xl border border-border bg-card px-2.5 text-[12.5px] text-foreground outline-none"
              @change="setLocale(($event.target as HTMLSelectElement).value as 'zh-CN' | 'en-US')"
            >
              <option value="zh-CN">简体中文</option>
              <option value="en-US">English</option>
            </select>
          </div>

          <div v-if="session.me" class="setting-row">
            <div>
              <div class="text-[13.5px] font-medium text-foreground">
                {{ isEn ? 'Display Name' : '个人显示名称' }}
              </div>
              <div class="text-[12px] text-muted-foreground">
                {{
                  isEn
                    ? 'Shown on shared presentations and team logs.'
                    : '用于团队共享文稿与协作记录署名'
                }}
              </div>
            </div>
            <form class="flex items-center gap-2" @submit.prevent="saveDisplayName">
              <Input
                v-model="displayNameDraft"
                :aria-label="isEn ? 'Display Name' : '个人显示名称'"
                size="sm"
                class="w-48"
                required
                maxlength="80"
              />
              <Button
                size="sm"
                variant="outline"
                type="submit"
                :disabled="saving || displayNameDraft.trim() === session.me.user.displayName"
              >
                {{ isEn ? 'Save' : '保存' }}
              </Button>
            </form>
          </div>

          <div v-if="session.me" class="setting-row">
            <div>
              <div class="text-[13.5px] font-medium text-foreground">
                {{ isEn ? 'Local Login Password' : '修改本地登录密码' }}
              </div>
              <div class="text-[12px] text-muted-foreground">
                {{
                  isEn
                    ? 'Update standalone local credentials without affecting SSO.'
                    : '更新本地账号独立密码（提交后自动清除输入缓存）'
                }}
              </div>
            </div>
            <form class="flex flex-wrap items-center gap-1.5" @submit.prevent="saveLocalPassword">
              <Input
                v-model="pwdDraft.currentPassword"
                :aria-label="isEn ? 'Current password' : '当前密码'"
                type="password"
                size="sm"
                class="w-32"
                required
                autocomplete="current-password"
                :placeholder="isEn ? 'Current…' : '当前密码'"
              />
              <Input
                v-model="pwdDraft.newPassword"
                :aria-label="isEn ? 'New password' : '新密码'"
                type="password"
                size="sm"
                class="w-32"
                required
                minlength="8"
                autocomplete="new-password"
                :placeholder="isEn ? 'New (8+ chars)…' : '新密码(≥8位)'"
              />
              <Button
                size="sm"
                variant="outline"
                type="submit"
                :disabled="saving || !pwdDraft.currentPassword || pwdDraft.newPassword.length < 8"
              >
                {{ isEn ? 'Update' : '更新密码' }}
              </Button>
            </form>
          </div>

          <div v-if="session.me" class="setting-row">
            <div>
              <div class="text-[13.5px] font-medium text-foreground">
                {{ isEn ? 'Active Device Sessions' : '活跃登录会话安全' }}
              </div>
              <div class="text-[12px] text-muted-foreground">
                {{
                  isEn
                    ? `Session expires at ${formatDateTime(session.me.session.absoluteExpiresAt)}`
                    : `当前会话有效期至 ${formatDateTime(session.me.session.absoluteExpiresAt)}`
                }}
              </div>
            </div>
            <Button size="sm" variant="outline" :disabled="saving" @click="revokeOtherSessions()">
              <ShieldAlert class="size-3.5 text-amber-600 dark:text-amber-400" />
              {{ isEn ? 'Sign Out Other Sessions' : '注销其他设备会话' }}
            </Button>
          </div>
        </div>
      </div>
    </template>

    <!-- 2. 团队与成员协作 -->
    <template v-else-if="mode === 'team'">
      <div
        class="studio-subhero-sky flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12"
      >
        <div>
          <h2 class="workspace-section-title">
            {{ isEn ? 'Teams & Workspace Members' : '团队空间与成员权限' }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Create collaborative workspaces to share templates, knowledge bases, and AI models.'
                : '创建团队协作空间，共享模板资产、私有知识库与 AI 模型服务商。'
            }}
          </p>
        </div>

        <form class="flex items-center gap-1.5" @submit.prevent="createTeam">
          <Input
            v-model="newTeamName"
            :aria-label="isEn ? 'New team name' : '新团队名称'"
            size="sm"
            class="w-44"
            :placeholder="isEn ? 'New team name…' : '输入新团队名称…'"
          />
          <Button size="sm" type="submit" :disabled="saving || !newTeamName.trim()">
            <Plus class="size-3.5" />
            {{ isEn ? 'Create Team' : '新建团队' }}
          </Button>
        </form>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <div
          v-if="!session.workspaces.length"
          class="rounded-2xl border border-dashed border-border bg-secondary/25 py-12 text-center text-[13px] text-muted-foreground"
        >
          {{
            isEn
              ? 'No team workspaces yet. Create one above.'
              : '暂未加入任何团队空间，可在右上角直接创建。'
          }}
        </div>

        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="ws in session.workspaces"
                :key="ws.id"
                type="button"
                :aria-pressed="selectedTeamId === ws.id"
                :class="[
                  'h-7.5 cursor-pointer rounded-full border px-3 text-[12px] font-medium transition-all',
                  selectedTeamId === ws.id
                    ? 'border-teal-700 bg-teal-700 text-white shadow-2xs dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                    : 'border-border bg-card text-foreground hover:bg-secondary',
                ]"
                @click="selectedTeamId = ws.id"
              >
                {{ ws.name }}
              </button>
            </div>

            <form class="flex flex-wrap items-center gap-1.5" @submit.prevent="addTeamMember">
              <Input
                v-model="candidateSearch"
                :aria-label="isEn ? 'Find an account' : '搜索成员账号'"
                size="sm"
                class="w-40"
                :placeholder="isEn ? 'Search user (2+ chars)…' : '搜索账号（至少2字）…'"
                @input="searchMemberCandidates()"
              />
              <select
                v-if="candidates.length"
                v-model="newMemberUserId"
                :aria-label="isEn ? 'Candidate account' : '候选成员'"
                class="h-8 rounded-xl border border-border bg-card px-2.5 text-[12px] text-foreground outline-none"
              >
                <option value="">{{ isEn ? 'Select candidate…' : '选择候选成员…' }}</option>
                <option v-for="c in candidates" :key="c.userId" :value="c.userId">
                  {{ c.displayName }}
                </option>
              </select>
              <Input
                v-else
                v-model="newMemberUserId"
                :aria-label="isEn ? 'Member UUID' : '成员 UUID'"
                size="sm"
                class="w-40"
                :placeholder="isEn ? 'Or user UUID…' : '或输入成员 UUID…'"
              />
              <select
                v-if="assignableRoles.length"
                v-model="selectedMemberRoleId"
                :aria-label="isEn ? 'Team role' : '团队角色'"
                class="h-8 rounded-xl border border-border bg-card px-2.5 text-[12px] text-foreground outline-none"
              >
                <option v-for="r in assignableRoles" :key="r.id" :value="r.id">
                  {{ r.name }}
                </option>
              </select>
              <Button
                size="sm"
                variant="outline"
                type="submit"
                :disabled="saving || !newMemberUserId.trim()"
              >
                <Plus class="size-3.5" />
                {{ isEn ? 'Add Member' : '添加成员' }}
              </Button>
            </form>
          </div>

          <div v-if="members.length" class="data-table-frame">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ isEn ? 'Member' : '成员名称' }}</th>
                  <th>{{ isEn ? 'Roles' : '空间角色' }}</th>
                  <th>{{ isEn ? 'Status' : '状态' }}</th>
                  <th class="w-24 text-right">{{ isEn ? 'Action' : '操作' }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in members" :key="m.userId">
                  <td>
                    <div class="font-medium text-foreground">
                      {{ m.displayName || m.userId.slice(0, 8) }}
                    </div>
                  </td>
                  <td>
                    <CapabilityBadge tone="sky">
                      {{ m.roleIds.length }} {{ isEn ? 'roles' : '个角色' }}
                    </CapabilityBadge>
                  </td>
                  <td>
                    <CapabilityBadge :tone="m.status === 'active' ? 'emerald' : 'zinc'" dot>
                      {{
                        m.status === 'active'
                          ? isEn
                            ? 'Active'
                            : '正常'
                          : isEn
                            ? 'Disabled'
                            : '停用'
                      }}
                    </CapabilityBadge>
                  </td>
                  <td class="text-right">
                    <button
                      v-if="m.userId !== session.me?.user.id"
                      type="button"
                      :aria-label="
                        (isEn ? 'Remove member ' : '移除成员 ') + (m.displayName || m.userId)
                      "
                      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      @click="removeTeamMember(m)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </template>

    <!-- 3. AI 策略、Token 预算可视化比例尺与联网搜索凭证 -->
    <template v-else>
      <div
        class="studio-subhero-teal flex items-center justify-between border-b border-border px-6 py-4 pr-12"
      >
        <div>
          <h2 class="workspace-section-title">
            {{ isEn ? 'AI Quotas & Web Search Policy' : 'Agent 上下文配额与联网检索凭证' }}
          </h2>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Control request token ceilings, repair rounds, and Brave web search credentials.'
                : '统一管控单轮上下文预算、版面自动修复上限及外部网页检索凭证。'
            }}
          </p>
        </div>
        <Button size="sm" :disabled="saving || !agentPolicy" @click="saveAgentPolicy()">
          {{ saving ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save Quotas' : '保存配额' }}
        </Button>
      </div>

      <div class="px-6 pb-6 space-y-4">
        <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
        <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

        <!-- Visual Context Window Allocation Bar -->
        <div
          v-if="agentPolicy"
          v-spotlight
          class="rounded-2xl border border-teal-600/20 bg-gradient-to-r from-teal-50/60 via-card to-sky-50/50 p-4 space-y-2.5 dark:from-teal-950/25 dark:via-card dark:to-sky-950/20"
        >
          <div class="flex items-center justify-between text-[12px]">
            <span class="font-semibold text-foreground">
              {{ isEn ? 'Context Window Allocation' : '单轮上下文容量分配预览' }}
            </span>
            <span class="font-mono text-muted-foreground">
              {{
                (
                  agentDraft.contextMaxInputTokens - agentDraft.reservedOutputTokens
                ).toLocaleString()
              }}
              in + {{ agentDraft.reservedOutputTokens.toLocaleString() }} out =
              <strong class="text-foreground">{{
                agentDraft.contextMaxInputTokens.toLocaleString()
              }}</strong>
              tokens
            </span>
          </div>
          <div class="flex h-2.5 overflow-hidden rounded-full bg-secondary">
            <div
              class="bg-gradient-to-r from-teal-600 to-cyan-500 transition-all duration-300"
              :style="{ width: `${100 - reservedPercent}%` }"
            />
            <div
              class="bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-300"
              :style="{ width: `${reservedPercent}%` }"
            />
          </div>
        </div>

        <div
          v-if="agentPolicy"
          class="divide-y divide-border/70 rounded-2xl border border-border bg-card px-4"
        >
          <div class="setting-row">
            <div>
              <div class="text-[13px] font-medium text-foreground">
                {{ isEn ? 'Max Input Context Tokens' : '单轮最大输入上下文 (Tokens)' }}
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{
                  isEn ? 'Upper token ceiling per model turn.' : '每次向大模型提交的最大上下文预算'
                }}
              </div>
            </div>
            <Input
              v-model.number="agentDraft.contextMaxInputTokens"
              :aria-label="isEn ? 'Max Input Context Tokens' : '单轮最大输入上下文'"
              type="number"
              size="sm"
              class="w-32 text-right tabular-nums"
            />
          </div>

          <div class="setting-row">
            <div>
              <div class="text-[13px] font-medium text-foreground">
                {{ isEn ? 'Reserved Output Tokens' : '预留输出生成空间 (Tokens)' }}
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{
                  isEn
                    ? 'Guaranteed token headroom for structured slide output.'
                    : '为结构化幻灯片输出预留的最小生成容量'
                }}
              </div>
            </div>
            <Input
              v-model.number="agentDraft.reservedOutputTokens"
              :aria-label="isEn ? 'Reserved Output Tokens' : '预留输出生成空间'"
              type="number"
              size="sm"
              class="w-32 text-right tabular-nums"
            />
          </div>

          <div class="setting-row">
            <div>
              <div class="text-[13px] font-medium text-foreground">
                {{ isEn ? 'Max Model Requests per Task' : '单次创作任务模型调用上限' }}
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{ isEn ? 'Prevents runaway multi-step loops.' : '防止复杂多页任务无限循环调用' }}
              </div>
            </div>
            <Input
              v-model.number="agentDraft.taskMaxModelRequests"
              :aria-label="isEn ? 'Max Model Requests per Task' : '单次创作任务模型调用上限'"
              type="number"
              size="sm"
              class="w-32 text-right tabular-nums"
            />
          </div>

          <div class="setting-row">
            <div>
              <div class="text-[13px] font-medium text-foreground">
                {{ isEn ? 'Quality Auto-Repair Rounds' : '版式质量自动修复上限' }}
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{
                  isEn
                    ? 'Automatic layout & overflow self-corrections per slide.'
                    : '检测到排版溢出时的自动修正轮次'
                }}
              </div>
            </div>
            <Input
              v-model.number="agentDraft.qualityRepairLimit"
              :aria-label="isEn ? 'Quality Auto-Repair Rounds' : '版式质量自动修复上限'"
              type="number"
              size="sm"
              class="w-32 text-right tabular-nums"
            />
          </div>
        </div>

        <!-- Brave Web Search Credential Card -->
        <div
          v-spotlight
          class="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-[var(--shadow-xs)]"
        >
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="flex items-center gap-2">
                <span class="text-[13.5px] font-semibold text-foreground"> Brave Search API </span>
                <CapabilityBadge :tone="braveCred?.configured ? 'emerald' : 'zinc'" dot>
                  {{
                    braveCred?.configured
                      ? braveCred.hint || (isEn ? 'Configured' : '已配置')
                      : isEn
                        ? 'Not configured'
                        : '未配置'
                  }}
                </CapabilityBadge>
              </div>
              <div class="text-[11.5px] text-muted-foreground">
                {{
                  isEn
                    ? 'Used for optional live web fact & image retrieval.'
                    : '用于知识库检索测试与创作来源策略中的网页事实查询'
                }}
              </div>
            </div>

            <Switch
              :model-value="braveEnabled"
              :aria-label="isEn ? 'Enable Brave Search' : '启用 Brave Search'"
              :disabled="saving"
              @update:model-value="braveEnabled = $event"
            />
          </div>

          <form class="flex items-center gap-2" @submit.prevent="saveBraveCredential">
            <Input
              v-model="braveKeyDraft"
              :aria-label="isEn ? 'Brave Search API key' : 'Brave Search API 密钥'"
              type="password"
              size="sm"
              show-password
              autocomplete="new-password"
              :placeholder="isEn ? 'Paste Brave Search API key…' : '粘贴 Brave Search API 密钥…'"
            />
            <Button size="sm" variant="outline" type="submit" :disabled="saving">
              {{ isEn ? 'Save' : '保存凭证' }}
            </Button>
          </form>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Plus, ShieldAlert, Trash2 } from '@lucide/vue'
import type {
  AgentPolicy,
  AgentPolicyPatch,
  MemberCandidate,
  MemberCandidateList,
  Membership,
  MembershipList,
  Role,
  RoleList,
  SearchCredential,
  SessionRevocationResult,
  Workspace,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Switch from '@/components/ui/Switch.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { formatDateTime } from '@/modules/shared/format'
import { useTheme } from '@/modules/shell/use-theme'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { vSpotlight } from '../directives/v-spotlight'
import type { SettingsTab } from '../state/studio-store'

const props = defineProps<{
  mode: SettingsTab
}>()

const session = useSession()
const { isDark, setTheme } = useTheme()
const { locale, setLocale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const saving = ref(false)
const errorMsg = ref('')
const noticeMsg = ref('')

// Profile
const displayNameDraft = ref(session.me?.user.displayName ?? '')
const pwdDraft = reactive({ currentPassword: '', newPassword: '' })

// Team
const newTeamName = ref('')
const candidateSearch = ref('')
const newMemberUserId = ref('')
const selectedMemberRoleId = ref('')
const selectedTeamId = ref(session.workspaces[0]?.id ?? '')
const members = ref<Membership[]>([])
const candidates = ref<MemberCandidate[]>([])
const assignableRoles = ref<Role[]>([])

// Agent Policy & Brave Search
const agentPolicy = ref<AgentPolicy | null>(null)
const agentEtag = ref<string | null>(null)
const agentDraft = reactive({
  contextMaxInputTokens: 64000,
  reservedOutputTokens: 4000,
  taskMaxModelRequests: 24,
  qualityRepairLimit: 2,
})
const braveCred = ref<SearchCredential | null>(null)
const braveEtag = ref<string | null>(null)
const braveEnabled = ref(false)
const braveKeyDraft = ref('')

const reservedPercent = computed(() => {
  const total = Math.max(1000, agentDraft.contextMaxInputTokens)
  return Math.min(50, Math.max(5, Math.round((agentDraft.reservedOutputTokens / total) * 100)))
})

async function saveDisplayName() {
  if (!session.me || !displayNameDraft.value.trim()) return
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    await api.request('/me', {
      method: 'PATCH',
      body: { displayName: displayNameDraft.value.trim() },
    })
    await session.restore()
    noticeMsg.value = isEn.value ? 'Display name updated.' : '显示名称已更新'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '更新显示名称失败'
  } finally {
    saving.value = false
  }
}

async function saveLocalPassword() {
  if (!pwdDraft.currentPassword || pwdDraft.newPassword.length < 8 || saving.value) return
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    await api.request('/me/local-login', {
      method: 'PUT',
      body: {
        currentPassword: pwdDraft.currentPassword,
        newPassword: pwdDraft.newPassword,
      },
    })
    pwdDraft.currentPassword = ''
    pwdDraft.newPassword = ''
    noticeMsg.value = isEn.value ? 'Password updated.' : '本地登录密码已更新'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '修改密码失败'
  } finally {
    saving.value = false
  }
}

async function revokeOtherSessions() {
  if (saving.value) return
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const res = await api.request<SessionRevocationResult>('/auth/session-revocations', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'SessionRevocationResult',
      body: {
        includeCurrent: false,
        reason: 'User triggered device session cleanup',
      },
    })
    noticeMsg.value = isEn.value
      ? `Revoked ${res.data.revokedCount} other sessions.`
      : `已注销其他设备上的 ${res.data.revokedCount} 个会话`
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '注销其他会话失败'
  } finally {
    saving.value = false
  }
}

async function createTeam() {
  if (!newTeamName.value.trim()) return
  saving.value = true
  errorMsg.value = ''
  try {
    const created = await api.request<Workspace>('/workspaces', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Workspace',
      body: { name: newTeamName.value.trim() },
    })
    newTeamName.value = ''
    await session.restore()
    selectedTeamId.value = created.data.id
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '创建团队失败'
  } finally {
    saving.value = false
  }
}

async function loadTeamMembers() {
  if (!selectedTeamId.value) return
  try {
    const [mRes, rRes] = await Promise.all([
      api.request<MembershipList>(`/workspaces/${selectedTeamId.value}/members?limit=50`, {
        schema: 'MembershipList',
        workspaceId: selectedTeamId.value,
      }),
      api
        .request<RoleList>(`/workspaces/${selectedTeamId.value}/assignable-roles`, {
          schema: 'RoleList',
          workspaceId: selectedTeamId.value,
        })
        .catch(() => ({ data: { items: [] as Role[] } })),
    ])
    members.value = mRes.data.items
    assignableRoles.value = rRes.data.items
    if (!selectedMemberRoleId.value && rRes.data.items[0]) {
      selectedMemberRoleId.value = rRes.data.items[0].id
    }
  } catch {
    members.value = []
  }
}

async function searchMemberCandidates() {
  const term = candidateSearch.value.trim()
  if (!selectedTeamId.value || term.length < 2) {
    candidates.value = []
    return
  }
  try {
    const params = new URLSearchParams({ q: term, limit: '20' })
    const res = await api.request<MemberCandidateList>(
      `/workspaces/${selectedTeamId.value}/member-candidates?${params}`,
      { schema: 'MemberCandidateList', workspaceId: selectedTeamId.value }
    )
    candidates.value = res.data.items
    if (res.data.items[0] && !newMemberUserId.value) {
      newMemberUserId.value = res.data.items[0].userId
    }
  } catch {
    candidates.value = []
  }
}

async function addTeamMember() {
  if (!selectedTeamId.value || !newMemberUserId.value.trim() || saving.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    await api.request(`/workspaces/${selectedTeamId.value}/members`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      workspaceId: selectedTeamId.value,
      body: {
        userId: newMemberUserId.value.trim(),
        roleIds: selectedMemberRoleId.value ? [selectedMemberRoleId.value] : [],
      },
    })
    newMemberUserId.value = ''
    candidateSearch.value = ''
    candidates.value = []
    await loadTeamMembers()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '添加团队成员失败'
  } finally {
    saving.value = false
  }
}

async function removeTeamMember(member: Membership) {
  if (!selectedTeamId.value || saving.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    const fresh = await api.request<Membership>(
      `/workspaces/${selectedTeamId.value}/members/${member.userId}`,
      { schema: 'Membership', workspaceId: selectedTeamId.value }
    )
    await api.request(`/workspaces/${selectedTeamId.value}/members/${member.userId}`, {
      method: 'DELETE',
      etag: fresh.etag ?? undefined,
      workspaceId: selectedTeamId.value,
    })
    await loadTeamMembers()
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '移除团队成员失败'
  } finally {
    saving.value = false
  }
}

async function loadAgentPolicy() {
  try {
    const [res, braveRes] = await Promise.all([
      api.request<AgentPolicy>('/agent/policy', { schema: 'AgentPolicy' }).catch(() => null),
      api
        .request<SearchCredential>('/search/providers/brave', { schema: 'SearchCredential' })
        .catch(() => null),
    ])
    if (res) {
      agentPolicy.value = res.data
      agentEtag.value = res.etag
      agentDraft.contextMaxInputTokens = res.data.values.contextMaxInputTokens
      agentDraft.reservedOutputTokens = res.data.values.reservedOutputTokens
      agentDraft.taskMaxModelRequests = res.data.values.taskMaxModelRequests
      agentDraft.qualityRepairLimit = res.data.values.qualityRepairLimit
    }
    if (braveRes) {
      braveCred.value = braveRes.data
      braveEtag.value = braveRes.etag
      braveEnabled.value = braveRes.data.enabled
    }
  } catch {
    // 非平台管理员可能无读取权限
  }
}

async function saveAgentPolicy() {
  if (!agentPolicy.value) return
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const body: AgentPolicyPatch = { ...agentDraft }
    const res = await api.request<AgentPolicy>('/agent/policy', {
      method: 'PATCH',
      etag: agentEtag.value ?? undefined,
      schema: 'AgentPolicy',
      body,
    })
    agentPolicy.value = res.data
    agentEtag.value = res.etag
    noticeMsg.value = isEn.value ? 'Agent policy saved.' : 'Agent 配额已保存'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存配额失败'
  } finally {
    saving.value = false
  }
}

async function saveBraveCredential() {
  saving.value = true
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const fresh = await api.request<SearchCredential>('/search/providers/brave', {
      schema: 'SearchCredential',
    })
    const res = await api.request<SearchCredential>('/search/providers/brave', {
      method: 'PATCH',
      etag: fresh.etag ?? braveEtag.value ?? undefined,
      schema: 'SearchCredential',
      body: {
        enabled: braveEnabled.value,
        ...(braveKeyDraft.value.trim() ? { apiKey: braveKeyDraft.value.trim() } : {}),
      },
    })
    braveCred.value = res.data
    braveEtag.value = res.etag
    braveKeyDraft.value = ''
    noticeMsg.value = isEn.value ? 'Search credential saved.' : '网页检索凭证已更新'
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存网页检索凭证失败'
  } finally {
    saving.value = false
  }
}

function hydrateActivePane() {
  errorMsg.value = ''
  noticeMsg.value = ''
  if (props.mode === 'team') {
    if (!selectedTeamId.value && session.workspaces[0]) {
      selectedTeamId.value = session.workspaces[0].id
    }
    void loadTeamMembers()
  } else if (props.mode === 'policies') {
    void loadAgentPolicy()
  }
}

watch(() => props.mode, hydrateActivePane)
watch(selectedTeamId, () => void loadTeamMembers())
onMounted(hydrateActivePane)
</script>
