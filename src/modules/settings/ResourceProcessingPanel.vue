<template>
  <SettingPanel
    :setting="setting"
    heading-id="resource-processing-heading"
    :title="translate('资源与检索策略')"
    :legend="translate('资源与检索策略配置')"
    :save-label="translate('保存资源与检索策略')"
  >
    <template #revision="{ data }">
      {{ translate('配置 v') }}{{ data.revision }} {{ translate('· 生效 v')
      }}{{ data.effectiveVersion }}
    </template>
    <template #default="{ draft, current, disabled }">
      <div class="space-y-5 divide-y divide-border/80">
        <section v-for="group in groups" :key="group.title" class="space-y-3 pt-4 first:pt-0">
          <div>
            <h3 class="text-sm font-semibold text-foreground">{{ group.title }}</h3>
            <p class="text-xs text-muted-foreground">{{ group.description }}</p>
          </div>
          <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <FormField
              v-for="field in group.fields"
              :id="`rp-${field.key}`"
              :key="field.key"
              :label="
                field.unit
                  ? translate('field.withUnit', { label: field.label, unit: field.unit })
                  : field.label
              "
              required
              :description="
                current[field.key] !== draft[field.key]
                  ? `${translate('当前值：')}${current[field.key]}${field.unit ? ` ${field.unit}` : ''}`
                  : undefined
              "
              class="max-w-64"
            >
              <template #default="{ describedBy }">
                <Input
                  :id="`rp-${field.key}`"
                  required
                  :aria-describedby="describedBy"
                  :model-value="String(draft[field.key] ?? '')"
                  type="number"
                  :min="field.min"
                  :max="field.max"
                  :step="field.integer ? '1' : '0.01'"
                  :disabled="disabled"
                  @update:model-value="draft[field.key] = toNumber($event)"
                />
              </template>
            </FormField>
          </div>
        </section>
      </div>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts">
import { translate } from './messages'

import type {
  ResourceProcessingPolicy,
  ResourceProcessingPolicyValues,
} from '@aippt/protocol/types'
import Input from '@/components/ui/Input.vue'
import FormField from '@/components/ui/FormField.vue'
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
    get title() {
      return translate('解析限制与安全边界')
    },
    get description() {
      return translate('约束文件上传大小、解压膨胀比例、XML 嵌套深度与隔离子进程超时/内存。')
    },
    fields: [
      {
        key: 'uploadMaxBytes',
        get label() {
          return translate('单文件上传上限')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'uncompressedMaxBytes',
        get label() {
          return translate('解压后最大字节数')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'archiveMaxParts',
        get label() {
          return translate('压缩包最大部件数')
        },
        get unit() {
          return translate('个')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'archiveMaxRatio',
        get label() {
          return translate('压缩包最大膨胀倍率')
        },
        get unit() {
          return translate('倍')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'xmlMaxPartBytes',
        get label() {
          return translate('单 XML 部件字节上限')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'xmlMaxDepth',
        get label() {
          return translate('XML 最大嵌套深度')
        },
        get unit() {
          return translate('层')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'xmlMaxNodes',
        get label() {
          return translate('XML 最大节点数')
        },
        get unit() {
          return translate('个')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'parseTimeoutSeconds',
        get label() {
          return translate('文档解析超时')
        },
        get unit() {
          return translate('秒')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'convertTimeoutSeconds',
        get label() {
          return translate('格式转换超时')
        },
        get unit() {
          return translate('秒')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'workerMemoryBytes',
        get label() {
          return translate('解析 Worker 内存上限')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
    ],
  },
  {
    get title() {
      return translate('OCR 与切片分块参数')
    },
    get description() {
      return translate('控制图像文字识别分辨率、置信度门槛与语义分块长度及重叠量。')
    },
    fields: [
      {
        key: 'ocrDpi',
        get label() {
          return translate('OCR 渲染分辨率')
        },
        unit: 'DPI',
        min: 1,
        integer: true,
      },
      {
        key: 'ocrMinWordConfidence',
        get label() {
          return translate('OCR 最低词置信度')
        },
        min: 0,
        max: 1,
        integer: false,
      },
      {
        key: 'ocrReviewFraction',
        get label() {
          return translate('OCR 复核触发阈值')
        },
        min: 0,
        max: 1,
        integer: false,
      },
      {
        key: 'chunkTargetCodePoints',
        get label() {
          return translate('切片目标字符数')
        },
        get unit() {
          return translate('字')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'chunkMaxCodePoints',
        get label() {
          return translate('切片最大字符数')
        },
        get unit() {
          return translate('字')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'chunkMinCodePoints',
        get label() {
          return translate('切片最小字符数')
        },
        get unit() {
          return translate('字')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'chunkOverlapCodePoints',
        get label() {
          return translate('相邻切片重叠字符')
        },
        get unit() {
          return translate('字')
        },
        min: 0,
        integer: true,
      },
      {
        key: 'embeddingBatchSize',
        get label() {
          return translate('向量批量编码条数')
        },
        get unit() {
          return translate('条')
        },
        min: 1,
        integer: true,
      },
    ],
  },
  {
    get title() {
      return translate('检索召回与抓取配额')
    },
    get description() {
      return translate('调整词法/向量路数、RRF/BM25 融合系数及联网正文与图片抓取限制。')
    },
    fields: [
      {
        key: 'lexicalTopK',
        get label() {
          return translate('词法检索 TopK')
        },
        get unit() {
          return translate('条')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'vectorTopK',
        get label() {
          return translate('向量检索 TopK')
        },
        get unit() {
          return translate('条')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'fusionTopK',
        get label() {
          return translate('融合候选 TopK')
        },
        get unit() {
          return translate('条')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'rrfConstant',
        get label() {
          return translate('RRF 融合常数')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'bm25K1',
        get label() {
          return translate('BM25 k1 参数')
        },
        min: 0,
        integer: false,
        exclusiveMin: true,
      },
      {
        key: 'bm25B',
        get label() {
          return translate('BM25 b 参数')
        },
        min: 0,
        max: 1,
        integer: false,
      },
      {
        key: 'rerankTopK',
        get label() {
          return translate('重排保留 TopK')
        },
        get unit() {
          return translate('条')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'rerankTimeoutSeconds',
        get label() {
          return translate('重排阶段超时')
        },
        get unit() {
          return translate('秒')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'searchTimeoutSeconds',
        get label() {
          return translate('检索查询超时')
        },
        get unit() {
          return translate('秒')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'fetchTimeoutSeconds',
        get label() {
          return translate('网页抓取超时')
        },
        get unit() {
          return translate('秒')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'fetchMaxRedirects',
        get label() {
          return translate('抓取最大重定向次数')
        },
        get unit() {
          return translate('次')
        },
        min: 0,
        integer: true,
      },
      {
        key: 'fetchMaxTextBytes',
        get label() {
          return translate('抓取网页正文上限')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'fetchMaxImageBytes',
        get label() {
          return translate('抓取图片文件上限')
        },
        get unit() {
          return translate('字节')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'fetchMaxImagePixels',
        get label() {
          return translate('抓取图片像素上限')
        },
        get unit() {
          return translate('像素')
        },
        min: 1,
        integer: true,
      },
      {
        key: 'searchCacheTtlSeconds',
        get label() {
          return translate('检索结果缓存时长')
        },
        get unit() {
          return translate('秒')
        },
        min: 0,
        integer: true,
      },
      {
        key: 'imageSelectionTtlSeconds',
        get label() {
          return translate('选图候选有效期')
        },
        get unit() {
          return translate('秒')
        },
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
  get noun() {
    return translate('资源与检索策略')
  },
  canRead: () => access.platformManage.value,
  canManage: () => access.platformManage.value,
  values(data) {
    const entries = allFields.map((field) => [field.key, data.values[field.key]])
    return Object.fromEntries(entries) as PolicyDraft
  },
  check(draft) {
    for (const field of allFields) {
      const value = draft[field.key]
      if (!Number.isFinite(value))
        return translate('请填写有效的“{value1}”。', { value1: field.label })
      if (field.integer && !Number.isInteger(value))
        return translate('“{value1}”必须为整数。', { value1: field.label })
      if (field.exclusiveMin ? value <= field.min : value < field.min)
        return `“${field.label}”${field.exclusiveMin ? translate('必须大于') : translate('不能小于')} ${field.min}。`
      if (field.max !== undefined && value > field.max)
        return translate('“{value1}”不能超过 {value2}。', {
          value1: field.label,
          value2: field.max,
        })
    }
    if (draft.chunkMaxCodePoints < draft.chunkTargetCodePoints)
      return translate('切片最大字符数不能小于目标字符数。')
    if (draft.chunkMinCodePoints > draft.chunkTargetCodePoints)
      return translate('切片最小字符数不能大于目标字符数。')
    return ''
  },
  get savedText() {
    return translate('资源与检索策略已保存，新上传与检索任务将采用最新策略。')
  },
})
</script>
