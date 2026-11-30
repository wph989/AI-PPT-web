<template>
  <SurfaceCard as="article" class="setting-panel" :aria-labelledby="headingId">
    <PanelHeading :id="headingId" :title="title" :description="description">
      <span v-if="setting.data" class="design-pill">
        <slot name="revision" :data="setting.data">版本 {{ setting.data.revision }}</slot>
      </span>
    </PanelHeading>
    <p v-if="!setting.readable" role="status">当前账号没有读取{{ setting.noun }}的权限。</p>
    <template v-else>
      <slot name="intro" :data="setting.data" />
      <p v-if="setting.error" role="alert" class="error">{{ setting.error }}</p>
      <p v-if="setting.notice" role="status" class="design-notice">{{ setting.notice }}</p>
      <p v-if="setting.busy && !setting.data" role="status">正在读取{{ setting.noun }}…</p>
      <!-- 读到当前值之前不摆出一张空表单。 -->
      <form v-if="setting.data && setting.draft" @submit.prevent="setting.save()">
        <fieldset :disabled="!setting.editable">
          <legend class="sr-only">{{ legend }}</legend>
          <slot
            :draft="setting.draft"
            :current="setting.current ?? setting.draft"
            :comparing="setting.comparing"
            :data="setting.data"
          />
        </fieldset>
        <div class="row-actions">
          <ElButton
            v-if="setting.manageable"
            native-type="submit"
            type="primary"
            :disabled="!setting.editable"
            :title="blocked"
          >
            {{ setting.saving ? '正在保存…' : (saveLabel ?? `保存${setting.noun}`) }}
          </ElButton>
          <ElButton :disabled="setting.busy" @click="setting.reload()">
            {{ setting.unknown ? '核对保存结果' : `读取当前${setting.noun}` }}
          </ElButton>
          <span v-if="!setting.manageable" class="muted">当前账号可以查看，修改需要管理权限。</span>
          <span v-else-if="setting.dirty" class="muted" role="status">有未保存的修改</span>
        </div>
      </form>
      <ElButton v-else-if="!setting.busy" @click="setting.reload()">
        重试读取{{ setting.noun }}
      </ElButton>
    </template>
  </SurfaceCard>
</template>
<script
  setup
  lang="ts"
  generic="Data extends { revision: number }, Draft extends Record<string, unknown>"
>
import { computed } from 'vue'
import { ElButton } from 'element-plus'
import SurfaceCard from '../ui/SurfaceCard.vue'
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
  default(props: { draft: Draft; current: Draft; comparing: boolean; data: Data }): unknown
  /** 标题和表单之间的说明；data 在读到之前为 null。 */
  intro?(props: { data: Data | null }): unknown
  revision?(props: { data: Data }): unknown
}>()
// 保存按钮置灰时说明是哪一种情况：等核对、等重新读取，还是只是请求在途。
const blocked = computed(() =>
  props.setting.unknown
    ? '上次保存的结果还没有核对，请先点“核对保存结果”'
    : !props.setting.etag
      ? `保存版本已失效，请先读取当前${props.setting.noun}`
      : undefined
)
</script>
<style scoped>
fieldset {
  min-width: 0;
  margin: 16px 0 20px;
  padding: 0;
  border: 0;
}
</style>
