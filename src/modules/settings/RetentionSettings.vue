<template>
  <SurfaceCard
    as="article"
    class="retention-settings design-card"
    aria-labelledby="retention-heading"
  >
    <header>
      <div>
        <h2 id="retention-heading" tabindex="-1">数据保留期限</h2>
        <p>修改仅影响新记录，已有文稿的预计清理时间和历史记录到期时间不变。</p>
      </div>
      <span v-if="current" class="revision">版本 {{ current.revision }}</span>
    </header>
    <p>文稿未彻底删除前，历史版本和正式导出长期保留；有效资源引用优先保护。</p>
    <p class="availability" role="note">到期后仍检查有效引用和在途任务，满足清理条件才会删除。</p>
    <p v-if="error" role="alert" class="failure">{{ error }}</p>
    <p v-if="notice" role="status" class="notice">{{ notice }}</p>
    <p v-if="busy && !current" role="status">正在读取保留期限…</p>
    <form v-if="current && draft" @submit.prevent="save">
      <fieldset :disabled="busy || !canManage || !etag || unknown || stale">
        <legend class="sr-only">保留期限数值</legend>
        <div class="policy-fields">
          <label v-for="field in fields" :key="field.key">
            <span
              >{{ field.label }} <small>{{ field.unit }}</small></span
            >
            <input
              v-model.number="draft[field.key]"
              type="number"
              required
              min="1"
              :max="field.max"
              step="1"
            />
            <small v-if="current.values[field.key] !== draft[field.key]">
              当前保存值：{{ current.values[field.key] }} {{ field.unit }}
            </small>
          </label>
        </div>
      </fieldset>
      <div class="row-actions">
        <ElButton
          class="primary"
          :disabled="busy || !canManage || !etag || unknown || stale"
          native-type="submit"
          type="primary"
        >
          保存保留期限
        </ElButton>
        <ElButton native-type="button" :disabled="busy || !canManage" @click="load">
          {{ unknown ? '核对保留期限' : '读取当前保留期限' }}
        </ElButton>
      </div>
    </form>
    <ElButton v-else-if="!busy && canManage" @click="load" native-type="button"
      >重试读取保留期限</ElButton
    >
  </SurfaceCard>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { RetentionSetting, RetentionSettingInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'

const session = useSession()
const canManage = computed(() => !!session.me?.platformActions.includes('platform.manage'))
const fields: { key: keyof RetentionSettingInput; label: string; unit: string; max: number }[] = [
  { key: 'trashDays', label: '回收站保留', unit: '天', max: 3650 },
  { key: 'temporaryHours', label: '临时资产保留', unit: '小时', max: 87600 },
  { key: 'failedArtifactDays', label: '失败中间产物保留', unit: '天', max: 3650 },
  { key: 'taskDays', label: '终结任务保留', unit: '天', max: 3650 },
  { key: 'callDays', label: '终结模型调用保留', unit: '天', max: 3650 },
]
const current = shallowRef<RetentionSetting | null>(null)
const draft = ref<RetentionSettingInput | null>(null)
const etag = ref<string | null>(null)
const busy = ref(false),
  unknown = ref(false),
  stale = ref(false)
const error = ref(''),
  notice = ref('')
let epoch = 0
let sent: RetentionSettingInput | null = null
const path = '/retention-setting'
function reset() {
  epoch++
  current.value = null
  draft.value = null
  etag.value = null
  busy.value = false
  unknown.value = false
  stale.value = false
  error.value = ''
  notice.value = ''
  sent = null
}
async function load() {
  if (!canManage.value || busy.value) return
  const requestEpoch = epoch
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<RetentionSetting>(path, { schema: 'RetentionSetting' })
    if (requestEpoch !== epoch || !canManage.value) return
    const confirmed =
      unknown.value && sent && fields.every(({ key }) => sent![key] === result.data.values[key])
    const preserved = draft.value !== null
    current.value = result.data
    etag.value = result.etag
    if (!draft.value || confirmed) draft.value = { ...result.data.values }
    notice.value = confirmed
      ? '已核对：当前保留期限与发送内容一致。'
      : preserved
        ? '已读取当前保留期限，草稿已保留。请比较当前保存值后再保存。'
        : ''
    unknown.value = false
    stale.value = false
    sent = null
    if (!result.etag) error.value = '保留期限缺少保存版本，请重新读取后再修改。'
  } catch (value) {
    if (requestEpoch !== epoch) return
    if (value instanceof ApiError && [401, 403].includes(value.status)) reset()
    else etag.value = null
    error.value = value instanceof Error ? value.message : '保留期限读取失败，请重试。'
  } finally {
    if (requestEpoch === epoch) busy.value = false
  }
}
async function save() {
  if (!canManage.value || busy.value || !etag.value || unknown.value || stale.value || !draft.value)
    return
  if (publicValidator.check('RetentionSettingInput', draft.value).length) {
    error.value = '请输入范围内的整数保留期限。'
    return
  }
  const body = { ...draft.value }
  const requestEpoch = epoch
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = body
  try {
    const result = await api.request<RetentionSetting>(path, {
      method: 'PATCH',
      body,
      etag: etag.value,
      schema: 'RetentionSetting',
    })
    if (requestEpoch !== epoch || !canManage.value) return
    current.value = result.data
    draft.value = { ...result.data.values }
    etag.value = result.etag
    sent = null
    notice.value = '保留期限已保存，仅影响新记录。'
  } catch (value) {
    if (requestEpoch !== epoch) return
    if (value instanceof ApiError && [401, 403].includes(value.status)) {
      reset()
      error.value = value.message
    } else if (
      value instanceof ApiError &&
      value.status < 500 &&
      ![408, 429].includes(value.status)
    ) {
      stale.value = value.status === 412
      error.value = stale.value
        ? '保留期限已被更新，草稿已保留。请读取当前值后比较。'
        : value.message
    } else {
      // PATCH可能已经提交；核对只读当前值，不自动重发或覆盖其他管理员的新配置。
      unknown.value = true
      error.value = '保留期限保存结果尚未确认，请先核对，草稿已保留。'
    }
  } finally {
    if (requestEpoch === epoch) busy.value = false
  }
}
watch(
  () => [session.me?.user.id, canManage.value],
  () => {
    reset()
    if (canManage.value) void load()
  },
  { flush: 'sync' }
)
onMounted(load)
onBeforeUnmount(reset)
</script>
<style scoped>
.retention-settings {
  margin-bottom: 16px;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 20px;
}
p,
small {
  color: #52647d;
  font-size: 15px;
  line-height: 1.7;
}
.revision {
  background: #eef3ff;
  color: #3157d5;
  padding: 3px 8px;
  border-radius: 5px;
  white-space: nowrap;
}
fieldset {
  border: 0;
  padding: 0;
  margin: 16px 0;
}
.policy-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
label {
  display: grid;
  gap: 7px;
}
.row-actions {
  flex-wrap: wrap;
}
.availability,
.notice,
.failure {
  padding: 12px 16px;
  border-radius: 8px;
  background: #eef4ff;
}
.failure {
  color: #9b2c26;
  background: #fff1ef;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
