<script setup lang="ts">
import type { Widget } from '@/desktop/types'
const props = defineProps<{ widget: Widget }>()
const save = (e: Event) => { Object.assign(props.widget, { text: (e.target as HTMLTextAreaElement).value }) }
</script>

<template>
  <h2 class="mb-2 text-sm-medium text-ink-gray-6">Note</h2>
  <textarea
    :value="widget.text"
    placeholder="Write something to remember"
    aria-label="Note"
    class="h-[118px] w-full resize-none border-none bg-transparent p-0 text-p-sm text-ink-gray-8 outline-none placeholder:text-ink-gray-4 focus:ring-0"
    @input="save"
  ></textarea>
</template>
