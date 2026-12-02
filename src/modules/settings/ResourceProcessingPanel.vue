<template>
  <SettingPanel
    :setting="setting"
    heading-id="resource-processing-heading"
    title="资源与检索策略"
    description="统一控制文档解析体积、压缩安全限制、OCR 识别阈值、文本切片与混合检索召回参数。调整仅对新上传、重建索引或新发起检索生效。"
    legend="资源与检索策略配置"
    save-label="保存资源与检索策略"
  >
    <template #revision="{ data }">
      配置 v{{ data.revision }} · 生效 v{{ data.effectiveVersion }}
    </template>
    <template #default="{ draft, current, disabled }">
      <div class="space-y-5 divide-y divide-border/80">
        <section v-for="group in groups" :key="group.title" class="space-y-3 pt-4 first:pt-0">
          <div>
            <h3 class="text-sm font-semibold text-foreground">{{ group.title }}</h3>
            <p class="text-xs text-muted-foreground">{{ group.description }}</p>
          </div>
          <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div
              v-for="field in group.fields"
              :key="field.key"
              class="min-w-0 space-y-1.5 rounded-xl border border-border bg-secondary/50 p-3"
            >
              <label :for="`rp-${field.key}`" class="block text-xs font-medium text-foreground">
                {{ field.label }}{{ field.unit ? `（${field.unit}）` : '' }}
              </label>
              <Input
                :id="`rp-${field.key}`"
                :model-value="String(draft[field.key] ?? '')"
                type="number"
                :min="field.min"
                :max="field.max"
                :step="field.integer ? '1' : '0.01'"
                :disabled="disabled"
                @update:model-value="draft[field.key] = toNumber($event)"
              />
              <p class="text-[11px] text-muted-foreground tabular-nums">
                当前值：{{ current[field.key] }}{{ field.unit ? ` ${field.unit}` : '' }}
              </p>
            </div>
          </div>
        </section>
      </div>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts">
import type {
  ResourceProcessingPolicy,
  ResourceProcessingPolicyValues,
} from '@aippt/protocol/types'
import Input from '@/components/ui/Input.vue'
import { usePlatformAccess } from './access'
import SettingPanel from './SettingPanel.vue'
import { useVersionedSetting } from './versioned-setting'

type PolicyNumericKey = Exclude<keyof ResourceProcessingPolicyValues, 'version' | 'hash'>
type PolicyDraft = Record<PolicyNumericKey, number>

interface FieldDef {
  key: PolicyNumericKey
  label: string
  unit?: string
  min: number
  max?: number
  integer: boolean
  exclusiveMin?: boolean
}

const access = usePlatformAccess()

const groups: Array<{ title: string; description: string; fields: FieldDef[] }> = [
  {
    title: '解析限制与安全边界',
    description: '约束文件上传大小、解压膨胀比例、XML 嵌套深度与隔离子进程超时/内存。',
    fields: [
      { key: 'uploadMaxBytes', label: '单文件上传上限', unit: '字节', min: 1, integer: true },
      {
        key: 'uncompressedMaxBytes',
        label: '解压后最大字节数',
        unit: '字节',
        min: 1,
        integer: true,
      },
      { key: 'archiveMaxParts', label: '压缩包最大部件数', unit: '个', min: 1, integer: true },
      { key: 'archiveMaxRatio', label: '压缩包最大膨胀倍率', unit: '倍', min: 1, integer: true },
      { key: 'xmlMaxPartBytes', label: '单 XML 部件字节上限', unit: '字节', min: 1, integer: true },
      { key: 'xmlMaxDepth', label: 'XML 最大嵌套深度', unit: '层', min: 1, integer: true },
      { key: 'xmlMaxNodes', label: 'XML 最大节点数', unit: '个', min: 1, integer: true },
      { key: 'parseTimeoutSeconds', label: '文档解析超时', unit: '秒', min: 1, integer: true },
      { key: 'convertTimeoutSeconds', label: '格式转换超时', unit: '秒', min: 1, integer: true },
      {
        key: 'workerMemoryBytes',
        label: '解析 Worker 内存上限',
        unit: '字节',
        min: 1,
        integer: true,
      },
    ],
  },
  {
    title: 'OCR 与切片分块参数',
    description: '控制图像文字识别分辨率、置信度门槛与语义分块长度及重叠量。',
    fields: [
      { key: 'ocrDpi', label: 'OCR 渲染分辨率', unit: 'DPI', min: 1, integer: true },
      { key: 'ocrMinWordConfidence', label: 'OCR 最低词置信度', min: 0, max: 1, integer: false },
      { key: 'ocrReviewFraction', label: 'OCR 复核触发阈值', min: 0, max: 1, integer: false },
      { key: 'chunkTargetCodePoints', label: '切片目标字符数', unit: '字', min: 1, integer: true },
      { key: 'chunkMaxCodePoints', label: '切片最大字符数', unit: '字', min: 1, integer: true },
      { key: 'chunkMinCodePoints', label: '切片最小字符数', unit: '字', min: 1, integer: true },
      {
        key: 'chunkOverlapCodePoints',
        label: '相邻切片重叠字符',
        unit: '字',
        min: 0,
        integer: true,
      },
      { key: 'embeddingBatchSize', label: '向量批量编码条数', unit: '条', min: 1, integer: true },
    ],
  },
  {
    title: '检索召回与抓取配额',
    description: '调整词法/向量路数、RRF/BM25 融合系数及联网正文与图片抓取限制。',
    fields: [
      { key: 'lexicalTopK', label: '词法检索 TopK', unit: '条', min: 1, integer: true },
      { key: 'vectorTopK', label: '向量检索 TopK', unit: '条', min: 1, integer: true },
      { key: 'fusionTopK', label: '融合候选 TopK', unit: '条', min: 1, integer: true },
      { key: 'rrfConstant', label: 'RRF 融合常数', min: 1, integer: true },
      { key: 'bm25K1', label: 'BM25 k1 参数', min: 0, integer: false, exclusiveMin: true },
      { key: 'bm25B', label: 'BM25 b 参数', min: 0, max: 1, integer: false },
      { key: 'rerankTopK', label: '重排保留 TopK', unit: '条', min: 1, integer: true },
      { key: 'rerankTimeoutSeconds', label: '重排阶段超时', unit: '秒', min: 1, integer: true },
      { key: 'searchTimeoutSeconds', label: '检索查询超时', unit: '秒', min: 1, integer: true },
      { key: 'fetchTimeoutSeconds', label: '网页抓取超时', unit: '秒', min: 1, integer: true },
      { key: 'fetchMaxRedirects', label: '抓取最大重定向次数', unit: '次', min: 0, integer: true },
      { key: 'fetchMaxTextBytes', label: '抓取网页正文上限', unit: '字节', min: 1, integer: true },
      { key: 'fetchMaxImageBytes', label: '抓取图片文件上限', unit: '字节', min: 1, integer: true },
      {
        key: 'fetchMaxImagePixels',
        label: '抓取图片像素上限',
        unit: '像素',
        min: 1,
        integer: true,
      },
      {
        key: 'searchCacheTtlSeconds',
        label: '检索结果缓存时长',
        unit: '秒',
        min: 0,
        integer: true,
      },
      {
        key: 'imageSelectionTtlSeconds',
        label: '选图候选有效期',
        unit: '秒',
        min: 1,
        integer: true,
      },
    ],
  },
]

const allFields = groups.flatMap((group) => group.fields)

function toNumber(value: unknown) {
  if (value === '' || value === null || value === undefined) return Number.NaN
  return Number(value)
}

const setting = useVersionedSetting<ResourceProcessingPolicy, PolicyDraft>({
  path: '/resource-processing-policy',
  schema: 'ResourceProcessingPolicy',
  noun: '资源与检索策略',
  canRead: () => access.platformManage.value,
  canManage: () => access.platformManage.value,
  values(data) {
    const entries = allFields.map((field) => [field.key, data.values[field.key]])
    return Object.fromEntries(entries) as PolicyDraft
  },
  check(draft) {
    for (const field of allFields) {
      const value = draft[field.key]
      if (!Number.isFinite(value)) return `请填写有效的“${field.label}”。`
      if (field.integer && !Number.isInteger(value)) return `“${field.label}”必须为整数。`
      if (field.exclusiveMin ? value <= field.min : value < field.min)
        return `“${field.label}”${field.exclusiveMin ? '必须大于' : '不能小于'} ${field.min}。`
      if (field.max !== undefined && value > field.max)
        return `“${field.label}”不能超过 ${field.max}。`
    }
    if (draft.chunkMaxCodePoints < draft.chunkTargetCodePoints)
      return '切片最大字符数不能小于目标字符数。'
    if (draft.chunkMinCodePoints > draft.chunkTargetCodePoints)
      return '切片最小字符数不能大于目标字符数。'
    return ''
  },
  savedText: '资源与检索策略已保存，新上传与检索任务将采用最新策略。',
})
</script>
