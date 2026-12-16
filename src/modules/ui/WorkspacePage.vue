<template>
  <section class="workspace-frame workspace-page" :class="{ 'with-navigation': $slots.navigation }">
    <div
      v-show="!detail"
      class="workspace-heading"
      :data-scene="scene"
      :class="{ 'compact-scene': compact }"
    >
      <PageHeader :id="titleId" :title="title" :description="description">
        <template v-if="scene" #artwork>
          <div class="page-scene">
            <img :src="artwork[scene]" alt="" draggable="false" />
          </div>
        </template>
        <template v-if="$slots.actions" #actions><slot name="actions" /></template>
      </PageHeader>
      <slot name="stage" />
    </div>
    <aside v-if="$slots.navigation" class="workspace-navigation">
      <slot name="navigation" />
    </aside>
    <div class="workspace-main min-w-0"><slot /></div>
  </section>
</template>
<script setup lang="ts">
import creation from '@/assets/studio/paper-flight.svg'
import controls from '@/assets/studio/controls.svg'
import downloads from '@/assets/studio/downloads.svg'
import knowledge from '@/assets/studio/knowledge.svg'
import organizer from '@/assets/studio/organizer.svg'
import team from '@/assets/studio/team.svg'
import templates from '@/assets/studio/templates.svg'
import PageHeader from './PageHeader.vue'

const artwork = { creation, templates, knowledge, team, organizer, controls, downloads }

defineProps<{
  titleId: string
  title: string
  description?: string
  scene?: keyof typeof artwork
  compact?: boolean
  detail?: boolean
}>()
</script>
<style scoped>
.workspace-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--workspace-gap) var(--workspace-column-gap);
  padding-block: var(--workspace-top) var(--workspace-bottom);
}
.with-navigation {
  grid-template-columns: var(--workspace-sidebar) minmax(0, 1fr);
}
.workspace-navigation {
  position: sticky;
  inset-block-start: calc(var(--app-topbar-height) + var(--workspace-top));
  padding: 8px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-2xl);
  box-shadow: var(--shadow-card);
}
.workspace-heading {
  grid-column: 1 / -1;
  min-inline-size: 0;
}
[data-scene] {
  --scene-height: var(--workspace-scene);
  position: relative;
  isolation: isolate;
  padding-inline: var(--workspace-inset);
  border-radius: var(--radius-2xl);
  background-color: var(--paper-base);
  box-shadow: inset 0 0 0 1px var(--paper-outline);
}
.compact-scene {
  --scene-height: var(--workspace-scene-compact);
  background-color: var(--secondary);
}
[data-scene='templates'],
[data-scene='downloads'] {
  background-color: var(--paper-sand);
}
[data-scene='knowledge'],
[data-scene='team'] {
  background-color: var(--paper-mint);
}
/* 点阵只印在插画附近，标题和操作区保留干净的纸面。 */
[data-scene]::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: radial-gradient(var(--paper-dot) 0.85px, transparent 1px) 0 0 / 14px 14px;
  mask-image: linear-gradient(105deg, transparent 35%, black 78%, transparent 98%);
}
[data-scene='creation']::before {
  mask-image: linear-gradient(105deg, transparent 15%, black 48%, transparent 82%);
}
.page-scene {
  flex: 1;
  min-inline-size: 0;
  block-size: var(--scene-height);
  margin-inline-end: clamp(16px, 4vw, 72px);
  pointer-events: none;
  user-select: none;
}
.page-scene img {
  inline-size: 100%;
  block-size: 100%;
  object-fit: contain;
  object-position: right center;
}
[data-scene='creation']:not(.compact-scene) {
  padding-block: var(--workspace-top) var(--workspace-gap);
}
[data-scene='creation']:not(.compact-scene) .page-scene {
  position: absolute;
  z-index: -1;
  inset-block-start: 0;
  inset-inline-end: 31%;
  inline-size: min(42%, 665px);
  block-size: auto;
  aspect-ratio: 800 / 120;
  margin: 0;
}
</style>
