<template>
  <section class="design-page ai-management" aria-labelledby="ai-management-title">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / AI 管理</p>
        <h1 id="ai-management-title">让每个功能，用对模型。</h1>
        <p class="muted">连接供应商，安排模型顺序，追踪每次请求。</p>
      </div>
      <label class="scope-field"
        >管理范围<select disabled>
          <option>{{ platform ? '平台配置' : '个人空间' }}</option>
        </select></label
      >
    </header>
    <div class="design-notice access-bar">
      <span
        >{{ platform ? '平台配置' : '个人空间' }} ·
        {{ canManage ? '可管理已开放的运行策略' : '当前为只读权限' }}</span
      ><span>资源仍按当前授权隔离</span>
    </div>
    <nav class="line-tabs" aria-label="AI 管理模块">
      <button
        v-for="item in tabs"
        :key="item.key"
        @click="tab = item.key"
        :aria-current="tab === item.key ? 'page' : undefined"
      >
        {{ item.label }}
      </button>
    </nav>
    <KeepAlive><AiPolicySettings v-if="tab === 'policies'" /></KeepAlive>
    <template v-if="tab !== 'policies'">
      <header class="design-heading">
        <div>
          <h2>{{ active.label }}</h2>
          <p class="muted">{{ active.description }}</p>
        </div>
        <button v-if="active.action" class="primary" disabled>{{ active.action }}</button>
      </header>
      <label class="ai-search"
        >{{ active.search }}<input disabled :placeholder="`${active.label}查询尚未接通`"
      /></label>
      <div class="ai-table-panel">
        <table class="design-table">
          <thead>
            <tr>
              <th v-for="column in active.columns" :key="column">{{ column }}</th>
            </tr>
          </thead>
        </table>
        <div class="design-empty" role="status">
          {{ active.label }}服务尚未接通，当前无法读取或保存配置。
        </div>
      </div>
      <p class="design-notice">
        {{
          tab === 'providers'
            ? '目录可访问不代表模型能力已验证。保存配置、拉取目录和导入模型不会自动发起推理测试。'
            : '这里只显示已授权资源。服务接通后将从当前配置读取，不使用内置供应商或回退模型。'
        }}
      </p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSession } from '../identity/session'
import AiPolicySettings from './AiPolicySettings.vue'
const props = defineProps<{ view: 'providers' | 'policies' }>()
type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies'
const tab = ref<Tab>(props.view)
watch(
  () => props.view,
  (value) => {
    tab.value = value
  }
)
const session = useSession()
const platform = computed(() => session.me?.platformActions.includes('platform.ai.read'))
const canManage = computed(() => session.me?.platformActions.includes('platform.ai.manage'))
const tabs: { key: Tab; label: string }[] = [
  { key: 'providers', label: '供应商' },
  { key: 'models', label: '模型' },
  { key: 'features', label: '功能绑定' },
  { key: 'logs', label: '调用记录' },
  { key: 'policies', label: '模型运行策略' },
]
const sections = {
  providers: {
    label: '供应商',
    description: '密钥只写不回显。目录测试与模型能力测试分别记录。',
    action: '＋ 新增供应商',
    search: '搜索供应商名称或地址',
    columns: ['供应商', '协议 / API 根地址', '凭证状态', '最近目录测试', '操作'],
  },
  models: {
    label: '模型',
    description: '管理已接入模型的能力、测试证明和共享范围。',
    action: '＋ 新增模型',
    search: '搜索模型名称或标识',
    columns: ['模型', '供应商 / 模型标识', '能力', '测试状态', '操作'],
  },
  features: {
    label: '功能绑定',
    description: '按功能设置候选模型与优先顺序，保存完整顺序后生效。',
    action: '',
    search: '搜索功能',
    columns: ['功能', '优先顺序', '可用状态', '操作'],
  },
  logs: {
    label: '调用记录',
    description: '追踪调用链、实际用量与脱敏错误，不显示供应商密钥。',
    action: '',
    search: '搜索调用身份',
    columns: ['调用 / 功能', '模型', '状态', '用量', '时间', '详情'],
  },
}
const active = computed(() => sections[tab.value === 'policies' ? 'providers' : tab.value])
</script>
<style scoped>
.scope-field {
  display: grid;
  gap: 7px;
  width: 220px;
}
.access-bar {
  display: flex;
  justify-content: space-between;
  margin: 20px 0;
  font-size: 15px;
}
.ai-search {
  display: grid;
  gap: 7px;
  width: min(420px, 100%);
  margin-bottom: 16px;
}
.ai-table-panel {
  border: 1px solid #dbe3f1;
  background: white;
  border-radius: 10px;
  overflow: hidden;
}
.ai-search input {
  margin-bottom: 0;
  height: 41px;
}
.ai-table-panel .design-empty {
  padding: 60px 24px;
}
</style>
