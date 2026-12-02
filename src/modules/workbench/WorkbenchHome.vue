<template>
  <section
    class="workbench-home mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] pt-12 pb-14 space-y-14"
    aria-labelledby="workbench-title"
  >
    <div class="mx-auto w-full max-w-[820px]">
      <header class="mb-7 text-center space-y-2.5">
        <h1
          id="workbench-title"
          class="text-[30px] sm:text-[34px] font-semibold tracking-[-0.025em] leading-[1.24] text-foreground"
        >
          开始创建新的演示文稿
        </h1>
        <p class="text-[15px] text-muted-foreground">
          输入演讲主题或粘贴已有大纲，一键结合知识库资料生成可编辑幻灯片。
        </p>
      </header>

      <Card
        as="section"
        aria-label="快速发起演示文稿"
        class="creation-composer-card rounded-2xl border-input bg-card shadow-[0_4px_20px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.04)] focus-within:border-primary/70 focus-within:ring-[3px] focus-within:ring-primary/12 transition-[border-color,box-shadow] duration-[160ms] ease-[var(--ease-apple)]"
      >
        <TopicCreationForm
          ref="topicForm"
          @open="emit('open', $event)"
          @browse-templates="emit('navigate', 'templates')"
        >
          <template #extra-actions>
            <Separator orientation="vertical" class="h-4 mx-0.5 hidden sm:block" />
            <Button
              variant="ghost"
              size="sm"
              :disabled="!canCreateDeck"
              :title="canCreateDeck ? '从空白画布新建文稿' : createBlocked"
              @click="emit('createBlank', $event)"
            >
              <AppIcon name="plus" />
              空白文稿
            </Button>
            <Button
              variant="ghost"
              size="sm"
              :disabled="!canCreateDeck"
              :title="canCreateDeck ? '导入本地 .pptx 继续编辑' : createBlocked"
              @click="emit('chooseImport', $event)"
            >
              <AppIcon name="upload" />
              导入 PPTX
            </Button>
          </template>
        </TopicCreationForm>
      </Card>
    </div>

    <section class="library-wall recent-section" aria-labelledby="library-title">
      <DeckOverview
        :key="revision"
        @downloads="emit('navigate', 'downloads')"
        @choose-import="emit('chooseImport', $event)"
        @open="(deckId, saveVersion) => emit('open', deckId, saveVersion)"
      >
        <template #heading>
          <h2
            id="library-title"
            class="text-[21px] font-semibold tracking-[-0.015em] text-foreground"
          >
            最近文稿
          </h2>
        </template>
      </DeckOverview>
    </section>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Separator from '@/components/ui/Separator.vue'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import DeckOverview from './DeckOverview.vue'
import TopicCreationForm from './TopicCreationForm.vue'

defineProps<{ revision?: number }>()

/** Gamma 风格焦点工作台：上方居中叙事起稿区，下方清爽高质感最近文稿网格。 */
const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: 'templates' | 'downloads']
  open: [deckId: string, saveVersion?: boolean]
}>()

const session = useSession()
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))
const createBlocked = '当前账号没有创建文稿的权限，请联系工作区管理员。'

const topicForm = ref<InstanceType<typeof TopicCreationForm>>()
defineExpose({
  /** 焦点快速回到创作输入框，已输入内容保持不变。 */
  async focusAiCreation() {
    await nextTick()
    topicForm.value?.focus()
  },
})
</script>
