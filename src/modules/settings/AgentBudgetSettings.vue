<template>
  <section class="agent-budgets" aria-labelledby="agent-budget-title">
    <header>
      <div>
        <p class="budget-eyebrow">AI 管理 / 平台运行</p>
        <h2 id="agent-budget-title">Agent 预算</h2>
        <p>设置新任务的调用、上下文和执行上限。已有任务继续使用固定预算。</p>
      </div>
      <div class="budget-header-actions">
        <span v-if="revision !== null" class="budget-version-badge"
          >配置 v{{ revision }} · 生效 v{{ effectiveVersion }}</span
        >
        <button :disabled="busy" @click="load">
          {{ unknown ? '核对预算保存结果' : '读取当前预算' }}
        </button>
      </div>
    </header>
    <p v-if="!canManage" role="status">当前账号没有读取或管理 Agent 预算的权限。</p>
    <template v-else>
      <p v-if="notice" role="status" class="design-notice">{{ notice }}</p>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <p v-if="revision !== null" class="budget-effective-note">
        新任务将使用已生效预算；正在执行的任务继续使用创建时的固定版本。
      </p>
      <form @submit.prevent="save">
        <fieldset :disabled="busy || !etag || unknown">
          <legend class="sr-only">Agent 预算设置</legend>
          <article v-for="group in groups" :key="group.title" class="design-card">
            <h3>{{ group.title }}</h3>
            <p class="muted">{{ group.description }}</p>
            <div class="budget-fields">
              <label v-for="field in group.fields" :key="field.key">
                <span>{{ field.label }}（{{ field.unit }}）</span>
                <input
                  v-model.number="draft[field.key]"
                  type="number"
                  required
                  :min="field.min"
                  :max="field.max"
                  :step="field.step ?? 1"
                />
                <small v-if="conflict && current[field.key] !== draft[field.key]"
                  >当前保存值：{{ current[field.key] }}</small
                >
              </label>
            </div>
          </article>
        </fieldset>
        <div class="budget-actions">
          <button class="primary" type="submit" :disabled="busy || !etag || unknown">
            {{ busy ? '正在处理…' : '保存 Agent 预算' }}
          </button>
          <span class="muted">保存配置不会发起模型请求。</span>
        </div>
      </form>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type { AgentPolicy, AgentPolicyValues } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'

type Field = {
  key: keyof AgentPolicyValues
  label: string
  unit: string
  min: number
  max: number
  step?: number
}
const groups: { title: string; description: string; fields: Field[] }[] = [
  {
    title: '上下文与摘要',
    description: '超出输入预算时明确提示调整范围，保留输出空间。',
    fields: [
      {
        key: 'contextMaxInputTokens',
        label: '输入上下文上限',
        unit: 'token',
        min: 1024,
        max: 1048576,
      },
      { key: 'reservedOutputTokens', label: '保留输出预算', unit: 'token', min: 128, max: 131072 },
      { key: 'summaryAfterMessageCount', label: '摘要触发消息数', unit: '条', min: 2, max: 1000 },
      { key: 'summaryMaxTokens', label: '摘要长度上限', unit: 'token', min: 128, max: 32768 },
    ],
  },
  {
    title: '任务调用与时间',
    description: '模型重试、候选切换和未知请求均消耗原调用额度；恢复不增加额度。',
    fields: [
      { key: 'taskMaxModelRequests', label: '任务模型请求上限', unit: '次', min: 1, max: 10000 },
      { key: 'taskMaxToolCalls', label: '任务工具调用上限', unit: '次', min: 1, max: 20000 },
      { key: 'taskMaxSearchItems', label: '任务检索条目上限', unit: '项', min: 1, max: 10000 },
      { key: 'taskDeadlineSeconds', label: '任务执行期限', unit: '秒', min: 60, max: 604800 },
    ],
  },
  {
    title: '质量与创作控制',
    description: '页面、检索、摘要和意图控制参数已保存；相应创作工具接入后由新任务消费。',
    fields: [
      { key: 'qualityRepairLimit', label: '质量修复上限', unit: '次', min: 0, max: 10 },
      { key: 'maxParallelPageSteps', label: '页面生成并行上限', unit: '页', min: 1, max: 32 },
      {
        key: 'minimumIntentConfidence',
        label: '意图置信度阈值',
        unit: '0—1',
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
  },
]
const session = useSession()
const canManage = computed(() => session.me?.platformActions.includes('platform.manage'))
const draft = reactive({} as AgentPolicyValues),
  current = reactive({} as AgentPolicyValues)
const etag = ref<string | null>(null),
  revision = ref<number | null>(null),
  effectiveVersion = ref<number | null>(null)
const busy = ref(false),
  unknown = ref(false),
  conflict = ref(false),
  notice = ref(''),
  error = ref('')
let sent: AgentPolicyValues | null = null
const keys = groups.flatMap((group) => group.fields.map((field) => field.key))
async function load() {
  if (!canManage.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const response = await api.request<AgentPolicy>('/agent/policy', { schema: 'AgentPolicy' })
    const confirmed =
      unknown.value && sent && keys.every((key) => response.data.values[key] === sent![key])
    Object.assign(current, response.data.values)
    etag.value = response.etag
    revision.value = response.data.revision
    effectiveVersion.value = response.data.effectiveVersion
    if ((unknown.value && !confirmed) || conflict.value) {
      conflict.value = true
      notice.value = '已读取当前预算，草稿已保留。请比较后再保存。'
    } else {
      Object.assign(draft, current)
      notice.value = confirmed ? '已核对：当前预算与发送内容一致。' : ''
    }
    unknown.value = false
    sent = null
  } catch (failure) {
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
      etag.value = null
      revision.value = null
      effectiveVersion.value = null
      for (const key of keys) {
        delete (draft as Partial<AgentPolicyValues>)[key]
        delete (current as Partial<AgentPolicyValues>)[key]
      }
    }
    error.value = failure instanceof Error ? failure.message : '预算读取失败'
  } finally {
    busy.value = false
  }
}
async function save() {
  if (!canManage.value || !etag.value || unknown.value || busy.value) return
  error.value = ''
  notice.value = ''
  if (
    draft.reservedOutputTokens >= draft.contextMaxInputTokens ||
    draft.summaryMaxTokens > draft.contextMaxInputTokens - draft.reservedOutputTokens
  ) {
    error.value = '保留输出和摘要须能容纳在输入上下文预算内。'
    return
  }
  busy.value = true
  sent = { ...draft }
  try {
    const response = await api.request<AgentPolicy>('/agent/policy', {
      method: 'PATCH',
      etag: etag.value,
      body: sent,
      schema: 'AgentPolicy',
    })
    Object.assign(current, response.data.values)
    Object.assign(draft, response.data.values)
    etag.value = response.etag
    revision.value = response.data.revision
    effectiveVersion.value = response.data.effectiveVersion
    conflict.value = false
    sent = null
    notice.value = 'Agent 预算已保存，适用于新任务。'
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status >= 500) {
      unknown.value = true
      error.value = '保存结果尚未确认，请先核对预算保存结果。'
    } else {
      if ([401, 403, 412].includes(failure.status)) etag.value = null
      conflict.value = failure.status === 412
      error.value = conflict.value
        ? '预算已被修改，草稿已保留。请读取当前预算后比较。'
        : failure.message
    }
  } finally {
    busy.value = false
  }
}
onMounted(() => void load())
</script>
<style scoped>
.agent-budgets header {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
  margin-bottom: 24px;
}
.budget-eyebrow {
  margin: 0 0 6px;
  color: #6c7d99;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.agent-budgets header h2 {
  margin-top: 0;
}
.budget-header-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}
.budget-version-badge {
  padding: 5px 9px;
  border-radius: 5px;
  background: #eef3ff;
  color: #3157d5;
  font-size: 13px;
  white-space: nowrap;
}
.agent-budgets header p {
  color: #52647d;
  font-size: 15px;
}
.agent-budgets article {
  padding: 24px;
  margin-bottom: 20px;
}
.agent-budgets article h3 {
  margin-top: 0;
  font-size: 21px;
}
.agent-budgets article:nth-of-type(1) {
  border-top: 3px solid #7b8fe8;
}
.agent-budgets article:nth-of-type(2) {
  border-top: 3px solid #5c9fbd;
}
.agent-budgets article:nth-of-type(3) {
  border-top: 3px solid #79a477;
}
.budget-effective-note {
  margin: 0 0 18px;
  padding: 11px 14px;
  border: 1px solid #d4e1f6;
  border-radius: 8px;
  background: #eef4ff;
  color: #52647d;
  font-size: 14px;
}
.budget-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 24px;
}
.budget-fields label {
  display: grid;
  gap: 8px;
  font-size: 15px;
}
.budget-fields small {
  color: #52647d;
  font-size: 15px;
}
.budget-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
