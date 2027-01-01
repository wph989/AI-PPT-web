<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground opacity-0 hover:bg-card hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
      :aria-label="
        (isEn ? 'More actions for ' : '更多操作 ') +
        ('title' in record ? record.title : record.name)
      "
    >
      <Ellipsis class="size-4" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="studio-popover z-[60] min-w-36 rounded-xl border border-border bg-popover p-1.5 text-[13px] text-popover-foreground shadow-md outline-none"
        side="bottom"
        align="start"
        :side-offset="6"
        :collision-padding="10"
      >
        <DropdownMenuItem v-if="'pinned' in record" :class="item" @select="emit('pin')"
          ><PinOff v-if="record.pinned" class="size-4" /><Pin v-else class="size-4" />
          {{
            record.pinned ? (isEn ? 'Unpin' : '取消置顶') : isEn ? 'Pin' : '置顶'
          }}</DropdownMenuItem
        >
        <DropdownMenuItem :class="item" @select="emit('rename')"
          ><Pencil class="size-4" />{{ isEn ? 'Rename' : '重命名' }}</DropdownMenuItem
        >
        <DropdownMenuItem
          v-if="'deckId' in record && !record.deckId"
          :class="item"
          @select="emit('move')"
        >
          <FolderInput class="size-4" />{{ isEn ? 'Move to project' : '移动到项目' }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-if="'activeTaskIds' in record"
          :class="item"
          :disabled="!archived && !!record.activeTaskIds.length"
          @select="emit('archive')"
        >
          <ArchiveRestore v-if="archived" class="size-4" /><Archive v-else class="size-4" />
          {{
            archived
              ? isEn
                ? 'Unarchive'
                : '取消归档'
              : record.activeTaskIds.length
                ? isEn
                  ? 'Archive after reply'
                  : '回复结束后可归档'
                : isEn
                  ? 'Archive'
                  : '归档'
          }}
        </DropdownMenuItem>
        <DropdownMenuItem :class="item" class="text-destructive" @select="emit('remove')"
          ><Trash2 class="size-4" />{{ isEn ? 'Delete' : '删除' }}</DropdownMenuItem
        >
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<script setup lang="ts">
import {
  DropdownMenuRoot,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
} from 'reka-ui'
import {
  Archive,
  ArchiveRestore,
  Ellipsis,
  FolderInput,
  Pin,
  PinOff,
  Pencil,
  Trash2,
} from '@lucide/vue'
import type { LibraryRecord } from '@/modules/conversations/use-chat-library'
defineProps<{ isEn: boolean; record: LibraryRecord; archived?: boolean }>()
const emit = defineEmits<{ pin: []; move: []; archive: []; rename: []; remove: [] }>()
const item =
  'flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-3 outline-none data-[highlighted]:bg-secondary data-[disabled]:cursor-not-allowed data-[disabled]:text-muted-foreground'
</script>
