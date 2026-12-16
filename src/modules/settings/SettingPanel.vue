<template>
  <Card as="article" class="space-y-4 p-6" :aria-labelledby="headingId">
    <PanelHeading :id="headingId" :title="title" :description="description">
      <Badge v-if="setting.data" tone="neutral">
        <slot name="revision" :data="setting.data"
          >{{ translate('版本') }} {{ setting.data.revision }}</slot
        >
      </Badge>
    </PanelHeading>
    <p v-if="!setting.readable" class="text-control text-muted-foreground" role="status">
      {{ translate('当前账号没有读取') }}{{ setting.noun }}{{ translate('的权限。') }}
    </p>
    <template v-else>
      <slot name="intro" :data="setting.data" />
      <Alert v-if="setting.error" tone="error">{{ setting.error }}</Alert>
      <Alert v-if="setting.notice" tone="info" role="status">{{ setting.notice }}</Alert>
      <p
        v-if="setting.busy && !setting.data"
        class="text-control text-muted-foreground"
        role="status"
      >
        {{ translate('正在读取') }}{{ setting.noun }}…
      </p>
      <!-- 读到当前值之前不摆出一张空表单。 -->
      <form
        v-if="setting.data && setting.draft"
        class="flex min-h-0 flex-col gap-4"
        @submit.prevent="setting.save()"
      >
        <fieldset
          :disabled="!setting.editable"
          class="min-w-0 max-h-[max(200px,calc(100dvh-560px))] overflow-y-auto overscroll-contain space-y-4 pr-3 pb-2"
        >
          <legend class="sr-only">{{ legend }}</legend>
          <slot
            :draft="setting.draft"
            :current="setting.current ?? setting.draft"
            :comparing="setting.comparing"
            :data="setting.data"
            :disabled="!setting.editable"
          />
        </fieldset>
        <div
          class="-mx-6 -mb-6 flex flex-wrap items-center gap-2.5 rounded-b-2xl border-t border-border bg-card px-6 py-3"
        >
          <Button
            v-if="setting.manageable"
            type="submit"
            size="sm"
            :disabled="!setting.editable"
            :title="blocked"
          >
            {{
              setting.saving
                ? translate('正在保存…')
                : (saveLabel ?? translate('保存{value1}', { value1: setting.noun }))
            }}
          </Button>
          <Button variant="outline" size="sm" :disabled="setting.busy" @click="setting.reload()">
            {{
              setting.unknown
                ? translate('核对保存结果')
                : translate('读取当前{value1}', { value1: setting.noun })
            }}
          </Button>
          <span v-if="!setting.manageable" class="text-supporting text-muted-foreground">
            {{ translate('当前账号可以查看，修改需要管理权限。') }}
          </span>
          <span
            v-else-if="setting.dirty"
            class="text-supporting text-[var(--status-warning-fg)]"
            role="status"
          >
            {{ translate('有未保存的修改') }}
          </span>
        </div>
      </form>
      <Button v-else-if="!setting.busy" variant="outline" size="sm" @click="setting.reload()">
        {{ translate('重试读取') }}{{ setting.noun }}
      </Button>
    </template>
  </Card>
</template>
<script
  setup
  lang="ts"
  generic="Data extends { revision: number }, Draft extends Record<string, unknown>"
>
import { translate } from './messages'
import { computed } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import PanelHeading from './PanelHeading.vue'
import type { VersionedSetting } from './versioned-setting'

/**
 * 带版本设置的共用外壳：标题与版本、读取中 / 无权限 / 失败 / 提示各自的呈现、表单与操作行。
 * 字段由默认插槽提供；状态全部来自 useVersionedSetting 返回的对象。
 */
const props = defineProps<{
  setting: VersionedSetting<Data, Draft>
  headingId: string
  title: string
  description?: string
  /** 字段组的无障碍名称。 */
  legend: string
  /** 保存按钮的文字，默认“保存”加设置的称呼。 */
  saveLabel?: string
}>()
defineSlots<{
  default(props: {
    draft: Draft
    current: Draft
    comparing: boolean
    data: Data
    disabled: boolean
  }): unknown
  /** 标题和表单之间的说明；data 在读到之前为 null。 */
  intro?(props: { data: Data | null }): unknown
  revision?(props: { data: Data }): unknown
}>()
// 保存按钮置灰时说明是哪一种情况：等核对、等重新读取，还是只是请求在途。
const blocked = computed(() =>
  props.setting.unknown
    ? translate('上次保存的结果还没有核对，请先点“核对保存结果”')
    : !props.setting.etag
      ? translate('保存版本已失效，请先读取当前{value1}', { value1: props.setting.noun })
      : undefined
)
</script>
