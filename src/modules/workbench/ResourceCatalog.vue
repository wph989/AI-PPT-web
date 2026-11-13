<template>
  <section class="design-page" aria-labelledby="catalog-title">
    <header class="design-heading">
      <div>
        <h1 id="catalog-title">{{ templates ? '模板与布局' : '我的知识库' }}</h1>
        <p class="muted">
          {{
            templates
              ? '选择适合表达的主题与布局，让每一页保持品牌一致。'
              : '把资料变成创作依据，管理个人与团队知识。'
          }}
        </p>
      </div>
      <ElButton class="primary" disabled native-type="button" type="primary">{{
        templates ? '＋ 导入模板' : '＋ 新建知识库'
      }}</ElButton>
    </header>
    <nav class="line-tabs" :aria-label="templates ? '模板范围' : '知识库范围'">
      <ElButton aria-current="page" native-type="button">{{
        templates ? '全部模板' : '我的知识库'
      }}</ElButton
      ><ElButton disabled native-type="button">{{ templates ? '内置模板' : '团队知识库' }}</ElButton
      ><ElButton v-if="templates" disabled native-type="button">我的模板</ElButton>
    </nav>
    <div class="resource-toolbar">
      <label class="search-field"
        >{{ templates ? '搜索模板' : '搜索知识库'
        }}<input disabled :placeholder="templates ? '按名称搜索模板' : '按名称或简介搜索'"
      /></label>
      <div class="view-toggle">
        <ElButton disabled native-type="button">卡片</ElButton
        ><ElButton disabled native-type="button">列表</ElButton>
      </div>
    </div>
    <section class="design-card design-empty" role="status">
      <h2>{{ templates ? '模板管理尚未开放' : '知识库尚未开放' }}</h2>
      <p>资源服务正在实现，当前无法读取、创建或管理资源。</p>
    </section>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed } from 'vue'
const props = defineProps<{ kind: 'templates' | 'knowledge' }>()
const templates = computed(() => props.kind === 'templates')
</script>
