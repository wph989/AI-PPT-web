<template>
  <Dialog
    :open="store.state.loginOpen"
    :labelledby="titleId"
    show-close
    class="max-w-[440px] p-0 overflow-hidden"
    @dismiss="store.closeLogin()"
  >
    <div>
      <!-- Aurora Branded Hero Header -->
      <div class="studio-subhero-teal border-b border-border px-6 pt-6 pb-5">
        <div class="flex items-center gap-3">
          <div
            class="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-600 to-sky-600 text-white shadow-[0_10px_24px_-6px_rgba(13,148,136,0.5)]"
          >
            <Sparkles class="size-5" aria-hidden="true" />
          </div>
          <div>
            <h2 :id="titleId" class="text-[16.5px] font-bold tracking-tight text-foreground">
              {{ isEn ? 'Sign in to PageCraft Studio' : '登录页序流光工作室' }}
            </h2>
            <p class="mt-0.5 text-[12px] text-muted-foreground">
              {{
                store.state.loginHint ||
                (isEn
                  ? 'Sync cloud presentations, knowledge bases, and AI model engines.'
                  : '解锁云端文稿同步、团队知识库溯源与多服务商 AI 生成引擎。')
              }}
            </p>
          </div>
        </div>

        <div class="mt-3.5 flex flex-wrap gap-1.5">
          <span
            v-for="tag in featureTags"
            :key="tag"
            class="inline-flex items-center rounded-full border border-teal-600/20 bg-card/80 px-2.5 py-0.5 text-[10.5px] font-medium text-teal-800 dark:text-teal-200"
          >
            {{ tag }}
          </span>
        </div>
      </div>

      <!-- Form Body -->
      <div class="space-y-4 px-6 py-5">
        <Alert v-if="session.error" tone="error" class="my-0">{{ session.error }}</Alert>

        <form class="space-y-3.5" @submit.prevent="submitLocal">
          <div class="space-y-1.5">
            <label :for="userId" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Account / Username' : '账号名称' }}
            </label>
            <Input
              :id="userId"
              v-model="loginName"
              autofocus
              required
              autocomplete="username"
              :placeholder="isEn ? 'Enter username…' : '输入本地账号名称…'"
            />
          </div>

          <div class="space-y-1.5">
            <label :for="passId" class="text-[12px] font-medium text-foreground">
              {{ isEn ? 'Password' : '登录密码' }}
            </label>
            <Input
              :id="passId"
              v-model="password"
              type="password"
              show-password
              required
              autocomplete="current-password"
              :placeholder="isEn ? 'Enter password…' : '输入登录密码…'"
            />
          </div>

          <button
            type="submit"
            :disabled="session.busy || !loginName.trim() || !password"
            class="btn-aurora inline-flex h-9.5 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            {{
              session.busy
                ? isEn
                  ? 'Signing in…'
                  : '正在登录…'
                : isEn
                  ? 'Sign in with Account'
                  : '账号密码登录'
            }}
          </button>
        </form>

        <div class="relative flex items-center py-0.5">
          <div class="grow border-t border-border" />
          <span
            class="mx-3 shrink-0 text-[10.5px] font-medium tracking-wider text-muted-foreground uppercase"
          >
            {{ isEn ? 'OR ENTERPRISE SSO' : '或企业统一身份认证' }}
          </span>
          <div class="grow border-t border-border" />
        </div>

        <Button
          variant="outline"
          type="button"
          class="w-full"
          :disabled="session.busy"
          @click="session.login()"
        >
          <KeyRound class="size-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
          {{ isEn ? 'Continue with Organization SSO' : '使用组织 SSO 单点登录' }}
        </Button>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { KeyRound, Sparkles } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { useStudioStore } from '../state/studio-store'

const store = useStudioStore()
const session = useSession()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const titleId = useId()
const userId = useId()
const passId = useId()
const loginName = ref('')
const password = ref('')

const featureTags = computed(() =>
  isEn.value
    ? ['Cloud Sync', 'Knowledge Grounding', 'Multi-Model Routing']
    : ['云端多版本同步', '私有知识库溯源', '多模型容灾路由']
)

watch(
  () => session.me,
  (me) => {
    if (me && store.state.loginOpen) {
      password.value = ''
      store.closeLogin()
    }
  }
)

async function submitLocal() {
  if (!loginName.value.trim() || !password.value) return
  await session.loginLocal(loginName.value.trim(), password.value)
  password.value = ''
}
</script>
