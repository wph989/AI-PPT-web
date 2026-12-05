<template>
  <label class="sr-only" :for="id">{{ translate('language.label') }}</label>
  <select
    :id="id"
    class="min-h-[34px] max-w-32 rounded-md border border-border bg-transparent px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :value="locale"
    @change="changeLocale"
  >
    <option value="zh-CN">{{ translate('language.chinese') }}</option>
    <option value="en-US">{{ translate('language.english') }}</option>
  </select>
</template>

<script setup lang="ts">
import { useLocale, type Locale } from '../i18n'

withDefaults(defineProps<{ id?: string }>(), { id: 'application-language' })

const { locale, translate, setLocale } = useLocale()

function changeLocale(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'zh-CN' || value === 'en-US') setLocale(value as Locale)
}
</script>
