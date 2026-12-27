<template>
  <Dialog
    :open="true"
    :title="editorTitle"
    :close-disabled="savingKb"
    show-close
    class="max-w-[440px]"
    @dismiss="emit('dismiss')"
  >
    <form class="space-y-3.5 pt-1" @submit.prevent="submitEditor">
      <Alert v-if="editorError" tone="error">{{ editorError }}</Alert>
      <div class="space-y-1">
        <label :for="`${datasetFormId}-name`" class="text-[12px] font-medium text-foreground">
          {{
            editingDoc
              ? isEn
                ? 'Document title'
                : '文档标题'
              : isEn
                ? 'Dataset Name'
                : '知识库名称'
          }}
        </label>
        <Input
          :id="`${datasetFormId}-name`"
          v-model="newKb.name"
          autofocus
          required
          :maxlength="editingDoc ? 200 : 120"
          :placeholder="
            editingDoc
              ? ''
              : isEn
                ? 'e.g. 2026 Industry Research Reports'
                : '例如：2026 战略研报与经营资料库'
          "
        />
      </div>
      <div v-if="!editingDoc" class="space-y-1">
        <label
          :for="`${datasetFormId}-description`"
          class="text-[12px] font-medium text-foreground"
        >
          {{
            needsDescription
              ? isEn
                ? 'Description'
                : '用途简介'
              : isEn
                ? 'Description (Optional)'
                : '用途简介（可选）'
          }}
        </label>
        <Textarea
          :id="`${datasetFormId}-description`"
          v-model="newKb.description"
          :rows="3"
          :required="needsDescription"
          maxlength="2000"
          :placeholder="
            isEn
              ? 'What documents belong in this dataset…'
              : '简要描述包含的文档类型与适用汇报场景…'
          "
        />
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <Button variant="outline" type="button" :disabled="savingKb" @click="emit('dismiss')">
          {{ isEn ? 'Cancel' : '取消' }}
        </Button>
        <Button
          type="submit"
          :disabled="
            savingKb || !newKb.name.trim() || (needsDescription && !newKb.description.trim())
          "
        >
          {{ editing ? (isEn ? 'Save' : '保存修改') : isEn ? 'Create' : '立即创建' }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { useLocale } from '@/modules/i18n'
import { api } from '@/modules/shared/api'

const props = defineProps<{
  editing: KnowledgeBase | SourceDocument | null
  workspaceId: string | null
}>()
const emit = defineEmits<{ dismiss: []; saved: [kb: KnowledgeBase]; renamed: [] }>()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const datasetFormId = useId()
const savingKb = ref(false)
// 每次打开都以列表中的版本为准，避免编辑期间覆盖其他人的修改。
const item = props.editing
const newKb = reactive({
  name: item ? ('title' in item ? item.title : item.name) : '',
  description: item && 'description' in item ? (item.description ?? '') : '',
})
const editorError = ref('')
const editingDoc = computed(() => !!item && 'title' in item)
// 更新协议可省略简介，但不接受将已有简介改成空串。
const needsDescription = computed(() => !!item && 'description' in item && !!item.description)
const editorTitle = computed(() =>
  editingDoc.value
    ? isEn.value
      ? 'Rename document'
      : '重命名文档'
    : item
      ? isEn.value
        ? 'Edit knowledge base'
        : '编辑知识库'
      : isEn.value
        ? 'Create Knowledge Dataset'
        : '新建知识库'
)

async function submitEditor() {
  const name = newKb.name.trim()
  const description = newKb.description.trim()
  if (!name || savingKb.value || (needsDescription.value && !description)) return
  const target = item
  const workspaceId = props.workspaceId
  const scope = workspaceId ? { workspaceId } : {}
  savingKb.value = true
  editorError.value = ''
  try {
    if (target && 'title' in target) {
      await api.request<SourceDocument>('/source-documents/' + target.id, {
        method: 'PATCH',
        etag: '"' + target.revision + '"',
        schema: 'SourceDocument',
        body: { title: name },
        ...scope,
      })
      emit('renamed')
      return
    }
    const body = { name, ...(description ? { description } : {}) }
    const result = await api.request<KnowledgeBase>(
      target ? '/knowledge-bases/' + target.id : '/knowledge-bases',
      {
        schema: 'KnowledgeBase',
        ...scope,
        ...(target
          ? { method: 'PATCH', etag: '"' + target.revision + '"', body }
          : {
              method: 'POST',
              idempotencyKey: crypto.randomUUID(),
              body: {
                ...body,
                visibility: workspaceId ? 'workspace' : 'private',
                workspaceId,
              },
            }),
      }
    )
    emit('saved', result.data)
  } catch (failure) {
    editorError.value =
      failure instanceof Error ? failure.message : isEn.value ? 'Could not save.' : '保存失败'
  } finally {
    savingKb.value = false
  }
}
</script>
