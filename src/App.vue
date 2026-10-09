<template>
  <div class="product-app">
    <header class="app-bar">
      <a href="/" class="brand" aria-label="AI PPT 首页"><span class="brand-mark">P</span>AI PPT</a
      ><span class="app-caption">智能演示文稿工作台</span>
      <div v-if="session.me" class="account">
        <span>{{ session.me.user.displayName }}</span
        ><button @click="session.logout" :disabled="session.busy">退出登录</button>
      </div>
    </header>
    <main v-if="!session.ready" class="login-layout"><p role="status">正在读取安全会话…</p></main>
    <main v-else-if="!session.me" class="login-layout">
      <section class="login-card" aria-labelledby="login-heading">
        <p class="eyebrow">AI PPT · 创作空间</p>
        <h1 id="login-heading">从想法，到清晰表达。</h1>
        <p class="intro">在同一个工作台完成资料整理、内容创作与演示文稿编辑。</p>
        <button class="login-button" @click="session.login" :disabled="session.busy">
          {{ session.busy ? '正在连接身份服务…' : '使用组织账号登录' }}
        </button>
        <p class="login-hint">账号由管理员开通。登录后按当前授权访问个人和团队资源。</p>
        <p v-if="session.error" role="alert" class="error">{{ session.error }}</p>
      </section>
      <aside class="login-visual" aria-hidden="true">
        <div class="slide-preview">
          <span class="slide-label">把信息，组织成观点</span>
          <h2>让每一页<br />都有清晰的重点。</h2>
          <div class="graphic"><span></span><span></span><span></span><span></span></div>
          <div class="slide-footer">AI PPT / WORKSPACE</div>
        </div>
      </aside>
    </main>
    <main v-else class="workspace">
      <nav class="workspace-nav" aria-label="工作台导航">
        <button @click="view = 'settings'" :aria-current="view === 'settings' ? 'page' : undefined">
          管理设置
        </button>
        <button
          v-if="session.me.personalActions.includes('task.read')"
          @click="view = 'tasks'"
          :aria-current="view === 'tasks' ? 'page' : undefined"
        >
          我的任务
        </button>
        <button
          v-if="session.me.personalActions.includes('schedule.read')"
          @click="view = 'schedules'"
          :aria-current="view === 'schedules' ? 'page' : undefined"
        >
          定时任务
        </button>
        <button
          v-if="session.me.platformActions.includes('runtime.read')"
          @click="view = 'runtime'"
          :aria-current="view === 'runtime' ? 'page' : undefined"
        >
          运行设置
        </button>
        <button
          v-if="
            session.me.personalActions.includes('ai.read') ||
            session.me.platformActions.includes('platform.ai.read')
          "
          @click="view = 'ai-policies'"
          :aria-current="view === 'ai-policies' ? 'page' : undefined"
        >
          模型运行策略
        </button>
      </nav>
      <IdentitySettings v-if="view === 'settings'" />
      <TaskCenter v-else-if="view === 'tasks'" />
      <AiPolicySettings v-else-if="view === 'ai-policies'" />
      <RuntimeSettings v-else-if="view === 'runtime'" />
      <!-- 导航切换保留定时页的在途命令和未知回执；退出会话仍销毁缓存，避免跨账号复用。 -->
      <KeepAlive>
        <ScheduleCenter v-if="view === 'schedules'" />
      </KeepAlive>
    </main>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSession } from './modules/identity/session'
import IdentitySettings from './modules/identity/IdentitySettings.vue'
import TaskCenter from './modules/tasks/TaskCenter.vue'
import RuntimeSettings from './modules/settings/RuntimeSettings.vue'
import ScheduleCenter from './modules/tasks/ScheduleCenter.vue'
import AiPolicySettings from './modules/settings/AiPolicySettings.vue'
const session = useSession()
const view = ref<'settings' | 'tasks' | 'runtime' | 'schedules' | 'ai-policies'>('settings')
onMounted(session.restore)
</script>
<style>
/* 上游画布固定全屏；业务页必须恢复文档滚动，才能在手机上访问下方管理表单。 */
html:has(.product-app),
body:has(.product-app) {
  height: auto;
  overflow: auto;
}
.product-app {
  min-height: 100vh;
  background: #f4f6fa;
}
.workspace-nav {
  max-width: 1320px;
  margin: auto;
  padding: 16px 32px 0;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 24px;
}
.workspace-nav button {
  border: 1px solid #d5deed;
  border-radius: 5px;
  background: white;
  padding: 10px 18px;
  cursor: pointer;
  color: #172949;
}
.workspace-nav button[aria-current='page'] {
  background: #3157d5;
  color: white;
  border-color: #3157d5;
}
.workspace-nav button:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
html,
body,
#app {
  min-height: 100%;
  margin: 0;
}
* {
  box-sizing: border-box;
}
body {
  font-family: 'Microsoft YaHei', 'PingFang SC', sans-serif;
  background: #f4f6fa;
  color: #172949;
}
button,
input,
select {
  font: inherit;
}
.app-bar {
  height: 64px;
  padding: 0 32px;
  display: flex;
  align-items: center;
  background: white;
  border-bottom: 1px solid #e2e7f0;
  gap: 24px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #172949;
  text-decoration: none;
  font-size: 20px;
  font-weight: 700;
}
.brand-mark {
  background: #3157d5;
  color: white;
  border-radius: 7px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  font-size: 21px;
}
.app-caption {
  color: #6b7890;
  font-size: 13px;
}
.account {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 18px;
  font-size: 13px;
}
.account button {
  background: transparent;
  border: 0;
  color: #3157d5;
  cursor: pointer;
}
.login-layout {
  min-height: calc(100vh - 64px);
  max-width: 1240px;
  margin: auto;
  padding: 72px 48px;
  display: grid;
  grid-template-columns: 1fr 1.05fr;
  gap: 72px;
  align-items: center;
}
.login-card h1 {
  font-size: 38px;
  letter-spacing: -1px;
  line-height: 1.45;
  margin: 22px 0;
  font-weight: 700;
}
.eyebrow {
  color: #3157d5;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 2px;
}
.intro {
  line-height: 1.9;
  color: #6b7890;
  max-width: 370px;
  font-size: 15px;
}
.login-button {
  margin: 32px 0 18px;
  padding: 14px 24px;
  width: 100%;
  max-width: 370px;
  border: 0;
  border-radius: 7px;
  background: #3157d5;
  color: white;
  cursor: pointer;
}
.login-button:disabled {
  opacity: 0.6;
}
.login-button:focus-visible,
.account button:focus-visible,
.brand:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 4px;
}
.login-hint {
  font-size: 12px;
  color: #6b7890;
  line-height: 1.8;
  max-width: 370px;
}
.error {
  color: #9b2c26;
  background: #fff1ef;
  border-radius: 6px;
  padding: 12px;
  font-size: 13px;
}
.login-visual {
  background: #e9eefb;
  border-radius: 20px;
  padding: 42px 28px;
}
.slide-preview {
  aspect-ratio: 1.55;
  padding: 30px;
  color: white;
  border-radius: 10px;
  background: #172949;
  position: relative;
  box-shadow: 0 18px 36px #17294922;
  overflow: hidden;
}
.slide-label {
  color: #b2c3f7;
  font-size: 11px;
}
.slide-preview h2 {
  font-size: 28px;
  line-height: 1.6;
  margin: 18px 0;
  position: relative;
  z-index: 1;
}
.graphic {
  position: absolute;
  right: 22px;
  bottom: 40px;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  height: 100px;
  opacity: 0.75;
}
.graphic span {
  width: 26px;
  background: #647fdd;
  border-radius: 4px 4px 0 0;
}
.graphic span:nth-child(1) {
  height: 35%;
}
.graphic span:nth-child(2) {
  height: 60%;
}
.graphic span:nth-child(3) {
  height: 80%;
}
.graphic span:nth-child(4) {
  height: 100%;
  background: #99d7cb;
}
.slide-footer {
  position: absolute;
  left: 30px;
  bottom: 22px;
  font-size: 8px;
  letter-spacing: 2px;
  color: #b2c3f7;
}
@media (max-width: 700px) {
  .app-bar {
    padding: 0 18px;
    height: 58px;
  }
  .app-caption {
    display: none;
  }
  .login-layout {
    padding: 42px 24px;
    grid-template-columns: 1fr;
    gap: 32px;
    min-height: calc(100vh - 58px);
  }
  .login-card h1 {
    font-size: 30px;
  }
  .login-visual {
    padding: 22px;
  }
  .slide-preview h2 {
    font-size: 24px;
  }
}
</style>
