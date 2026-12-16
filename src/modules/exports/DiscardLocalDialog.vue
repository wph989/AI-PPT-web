<template>
  <Dialog
    role="alertdialog"
    :title="translate('exports.discardTitle')"
    :description="translate('exports.discardLocal')"
    :trigger="trigger"
    @dismiss="emit('cancel')"
  >
    <div class="flex justify-end gap-2">
      <Button variant="ghost" @click="emit('cancel')">{{
        translate('exports.keepEditing')
      }}</Button>
      <Button variant="outline" @click="emit('export')">{{
        translate('exports.exportPptx')
      }}</Button>
      <Button variant="destructive" @click="emit('discard')">{{
        translate('exports.discardAction')
      }}</Button>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { translate } from './messages'

const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
const emit = defineEmits<{ cancel: []; export: []; discard: [] }>()
</script>
