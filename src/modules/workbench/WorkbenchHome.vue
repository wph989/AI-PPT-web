<template>
  <section class="workbench-home" aria-labelledby="workbench-title">
    <header class="workbench-heading">
      <div>
        <p class="eyebrow">每个好想法，都值得被看见</p>
        <h1 id="workbench-title">今天，想讲一个什么故事？</h1>
      </div>
      <span class="heading-note">创作，从这里开始 ✧</span>
    </header>

    <section class="creation-hero" aria-labelledby="creation-title">
      <div class="creation-form">
        <p id="creation-title" class="hero-kicker">✦ 和 AI 一起，把想法变成演示</p>
        <label class="sr-only" for="creation-topic">演示主题</label>
        <textarea
          id="creation-topic"
          v-model="topic"
          :disabled="busy || !!pending || invalidRecovery"
          maxlength="20000"
          rows="4"
          placeholder="例如：为团队制作一份 2026 品牌增长策略，重点分析市场机会与行动计划……"
        />
        <div class="creation-actions">
          <button
            class="text-action"
            type="button"
            disabled
            title="首页资料选择尚未接通，请进入文稿会话配置资料范围"
          >
            ＋ 添加资料或知识库
          </button>
          <button
            class="primary-action"
            type="button"
            :disabled="busy || !canCreate || invalidRecovery || (!pending && !topic.trim())"
            @click="start"
            aria-describedby="creation-availability"
          >
            {{ busy ? '正在受理…' : pending ? '核对原创作请求' : '开始创作' }}
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <p id="creation-availability" class="availability">
          {{
            canCreate
              ? '先进入会话确认资料、生成方式与范围，再将主题发送给创作助手。'
              : '开始创作需要个人文稿创建、会话读写、模型使用和任务读取权限。'
          }}
        </p>
        <p v-if="pending" role="status">原请求尚未确认，核对将复用原文稿身份。</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="suggestions" aria-label="创作示例">
          <span>试试这些</span>
          <button
            v-for="suggestion in suggestions"
            :key="suggestion"
            type="button"
            :disabled="busy || !!pending || invalidRecovery"
            @click="topic = suggestion"
          >
            {{ suggestion }}
          </button>
        </div>
      </div>
      <div class="hero-preview" aria-label="演示文稿设计示意，并非用户文稿" role="img">
        <span class="preview-label">从一个想法，到一整套表达</span>
        <div class="back-slide">
          <small>PAGECRAFT / 策略与表达</small><strong>看见值得投入的机会</strong>
          <div class="preview-cards"><i>看见变化</i><i>找到机会</i><i>采取行动</i></div>
        </div>
        <div class="front-slide">
          <small>PAGECRAFT / 策略与表达</small>
          <div class="cover-panel"></div>
          <div class="cover-orb"></div>
          <div class="cover-stripe"></div>
          <strong>好想法，<br />值得好好表达</strong>
          <p>从信息到洞察，让每一页都有观点。<br />品牌研究 · 团队共创 / 2026</p>
        </div>
        <span class="preview-tag">设计示意</span>
      </div>
    </section>

    <nav class="quick-actions" aria-label="创作快捷入口">
      <button @click="$emit('navigate', 'templates')">
        <span aria-hidden="true">▧</span
        ><span><strong>从模板开始</strong><small>让每一页保持品牌一致</small></span
        ><span aria-hidden="true">→</span>
      </button>
      <button @click="$emit('navigate', 'knowledge')">
        <span aria-hidden="true">▤</span
        ><span><strong>用我的知识创作</strong><small>让内容有依据、有积累</small></span
        ><span aria-hidden="true">→</span>
      </button>
      <button
        :disabled="!canImportTemplate"
        :title="
          canImportTemplate ? '前往模板库上传本地PPTX模板' : '需要个人模板读取、创建及资产上传权限'
        "
        @click="$emit('navigate', 'templates')"
      >
        <span aria-hidden="true">↥</span
        ><span
          ><strong>导入品牌模板</strong
          ><small>{{
            canImportTemplate ? '前往模板库上传本地PPTX模板' : '需要模板与资产上传权限'
          }}</small></span
        >
      </button>
    </nav>

    <section class="recent-section" aria-labelledby="recent-title">
      <div class="section-heading">
        <h2 id="recent-title">最近的演示文稿</h2>
        <button class="text-action" type="button" @click="$emit('navigate', 'library')">
          查看全部 →
        </button>
      </div>
      <DeckOverview recent @open="emit('open', $event)" />
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DeckCreated } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import {
  clearTopicCreation,
  readTopicCreation,
  saveTopicCreation,
  type TopicCreation,
} from './topic-creation-recovery'
import DeckOverview from './DeckOverview.vue'
const emit = defineEmits<{
  navigate: [view: 'library' | 'templates' | 'knowledge']
  open: [deckId: string]
}>()
const topic = ref('')
const suggestions = ['品牌策略', '产品发布', '工作汇报']
const session = useSession(),
  ownerId = session.me!.user.id
const canCreate = computed(
  () =>
    session.me?.user.id === ownerId &&
    ['deck.create', 'deck.read', 'authoring.read', 'authoring.write', 'ai.use', 'task.read'].every(
      (action) => session.me!.personalActions.includes(action)
    )
)
// 快捷入口沿模板页的真实业务权限判断，不把管理员身份当作业务授权旁路。
const canImportTemplate = computed(() =>
  ['template.read', 'template.create', 'asset.create', 'asset.owner'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const pending = ref<TopicCreation | null>(null),
  busy = ref(false),
  invalidRecovery = ref(false),
  error = ref('')
let active = true
const eligible = () => active && canCreate.value
onMounted(() => {
  try {
    pending.value = readTopicCreation(ownerId)
    if (pending.value) topic.value = pending.value.topic
  } catch (failure) {
    invalidRecovery.value = true
    error.value = failure instanceof Error ? failure.message : '无法读取原主题创作请求。'
  }
})
async function start() {
  if (busy.value || !eligible() || invalidRecovery.value) return
  if (!pending.value) {
    const text = topic.value.trim()
    if (!text) return
    pending.value = {
      ownerId,
      topic: text,
      create: {
        key: crypto.randomUUID(),
        body: { title: Array.from(text).slice(0, 160).join(''), origin: 'blank' },
      },
    }
  }
  busy.value = true
  error.value = ''
  try {
    const request = pending.value
    // 创建身份先落盘；交接会话前中断仍按原键核对，不再新建一份文稿。
    saveTopicCreation(request)
    if (!request.deckId) {
      const { data } = await api.request<DeckCreated>('/decks', {
        method: 'POST',
        body: request.create.body,
        idempotencyKey: request.create.key,
        schema: 'DeckCreated',
      })
      if (!eligible()) return
      if (
        data.deck.ownerId !== ownerId ||
        data.deck.workspaceId !== null ||
        data.initializationTaskId !== null
      )
        throw new Error('创建回执与个人空白文稿不一致。')
      request.deckId = data.deck.id
      saveTopicCreation(request)
    }
    const conversationKey = `aippt:conversation:${ownerId}:${request.deckId}`
    // P01先交接草稿到会话；用户确认来源与整稿范围后才允许发起付费生成。
    if (!sessionStorage.getItem(conversationKey))
      sessionStorage.setItem(
        conversationKey,
        JSON.stringify({
          pending: null,
          taskId: null,
          draft: request.topic,
          targetPage: '',
          intent: 'generate',
        })
      )
    clearTopicCreation(ownerId)
    pending.value = null
    topic.value = ''
    emit('open', request.deckId)
  } catch (failure) {
    // 明确拒绝也保留已创建文稿的身份；不得为同一主题悄悄再建一份空稿。
    if (eligible())
      error.value = failure instanceof Error ? failure.message : '创作结果尚未确认，请核对原请求。'
  } finally {
    if (active) busy.value = false
  }
}
onBeforeUnmount(() => {
  active = false
})
</script>

<style scoped>
.workbench-home {
  width: 100%;
  margin: 0;
  padding: 33px var(--workspace-gutter) 32px;
}
.workbench-heading,
.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}
.workbench-heading h1 {
  margin: 8px 0 10px;
  font-size: 32px;
  letter-spacing: -0.03em;
}
.subcopy {
  margin: 0;
  color: #52647d;
}
.eyebrow {
  margin: 0;
  color: #3157d5;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 1.4px;
}
.quiet-button,
.text-action {
  border: 0;
  background: transparent;
  color: #3157d5;
  cursor: pointer;
  padding: 9px 4px;
}
.creation-hero {
  display: grid;
  grid-template-columns: 1.12fr 1fr;
  gap: 0;
  margin-top: 28px;
  min-height: 300px;
  overflow: hidden;
  border: 1px solid #dce4f2;
  border-radius: 12px;
  background: #fff;
}
.creation-form {
  padding: 26px 29px;
  min-width: 0;
}
.hero-kicker {
  margin: 0 0 16px;
  color: #3157d5;
  font-weight: 700;
}
.creation-form textarea {
  font: inherit;
  display: block;
  width: 100%;
  resize: none;
  height: 123px;
  padding: 17px 0 10px;
  border: 0;
  border-radius: 0;
  color: #172949;
  line-height: 1.7;
}
textarea:focus-visible,
button:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.creation-actions,
.suggestions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
}
.creation-actions {
  justify-content: space-between;
}
.primary-action {
  border: 0;
  border-radius: 6px;
  background: #3157d5;
  color: white;
  padding: 11px 18px;
  cursor: pointer;
}
.primary-action:disabled {
  opacity: 0.5;
  cursor: default;
}
.suggestions {
  color: #7a879d;
  font-size: 15px;
}
.suggestions button {
  padding: 6px 10px;
  border: 1px solid #dce4f2;
  border-radius: 999px;
  background: #f7f9fd;
  color: #3157d5;
  cursor: pointer;
}

/* P01使用原型的白底叠页与品牌圆环，不用另造的深色卡片替代主视觉。 */
.hero-preview {
  position: relative;
  min-height: 300px;
  overflow: hidden;
  background: #f0f4fc;
}
.preview-label {
  position: absolute;
  top: 25px;
  left: 30px;
  color: #52647d;
  font-size: 15px;
}
.front-slide,
.back-slide {
  position: absolute;
  aspect-ratio: 16 / 9;
  background: white;
  border: 1px solid #dfe6f2;
  box-shadow: 0 13px 35px #27365924;
  container-type: inline-size;
}
.front-slide {
  left: 50%;
  top: 50%;
  width: min(76%, 480px);
  transform: translate(-50%, -35%) rotate(-5deg);
}
.back-slide {
  right: 6%;
  top: 45%;
  width: min(70%, 440px);
  transform: translateY(-45%) rotate(7deg);
  padding: 5%;
}
.front-slide small,
.back-slide small {
  color: #3157d5;
  font-size: 1.5cqw;
  letter-spacing: 0.1em;
}
.front-slide small {
  position: absolute;
  top: 10%;
  left: 6%;
}
.front-slide strong {
  position: absolute;
  top: 35%;
  left: 6%;
  font-size: 5cqw;
  line-height: 1.4;
}
.front-slide p {
  position: absolute;
  bottom: 12%;
  left: 6%;
  font-size: 1.6cqw;
  line-height: 1.8;
  color: #52647d;
}
.back-slide strong {
  display: block;
  font-size: 4cqw;
  margin-top: 12%;
}
.cover-panel {
  position: absolute;
  inset: 0 0 0 auto;
  width: 37%;
  background: #e9eefb;
}
.cover-orb {
  position: absolute;
  width: 30%;
  aspect-ratio: 1;
  right: 3.5%;
  top: 20%;
  border: 7cqw solid #3157d5;
  border-radius: 50%;
}
.cover-stripe {
  position: absolute;
  right: 0;
  top: 74%;
  height: 2%;
  width: 37%;
  background: #3157d5;
}
.preview-cards {
  display: flex;
  gap: 8px;
  margin-top: 12%;
}
.preview-cards i {
  flex: 1;
  background: #eaf0ff;
  padding: 10px;
  font-size: 2cqw;
}
.preview-tag {
  position: absolute;
  right: 24px;
  bottom: 18px;
  padding: 6px 10px;
  color: #3157d5;
  background: white;
  font-size: 15px;
  border-radius: 4px;
}
.heading-note {
  color: #52647d;
  font-size: 15px;
  margin-top: 30px;
}
.quick-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-top: 22px;
}
.quick-actions button {
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px solid #dfe6f2;
  border-radius: 9px;
  background: white;
  color: #172949;
  padding: 18px;
  text-align: left;
  justify-content: flex-start;
  cursor: pointer;
}
.quick-actions button > span:first-child {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  background: #eaf0ff;
  color: #3157d5;
  border-radius: 8px;
  flex-shrink: 0;
}
.quick-actions strong {
  font-size: 15px;
}
.quick-actions small {
  display: block;
  font-size: 15px;
  color: #52647d;
  margin-top: 6px;
}
.quick-actions button:disabled {
  cursor: default;
  opacity: 0.55;
}
.recent-section {
  position: relative;
  margin-top: 32px;
}
.section-heading h2 {
  margin: 0;
  font-size: 19px;
}
.availability {
  font-size: 15px;
  color: #52647d;
  line-height: 1.8;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
