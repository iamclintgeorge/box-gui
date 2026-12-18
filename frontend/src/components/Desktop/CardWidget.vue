<script setup lang="ts">
// A Desk Number Card, with the value Desk gives it.
import { computed, onBeforeUnmount } from 'vue'
import { useOS } from '@/desktop'
import type { Widget } from '@/desktop/types'

const REFRESH_MS = 60_000
const props = defineProps<{ widget: Widget }>()
const os = useOS()
const card = computed(() => props.widget.card!)
const load = () => { if (!document.hidden) void os.loadNumberCard(card.value) }
load()
const timer = setInterval(load, REFRESH_MS)
onBeforeUnmount(() => clearInterval(timer))
const value = computed(() => {
  const data = os.numberCardFor(card.value.name).data
  return data == null ? '—' : Number(data).toLocaleString()
})
</script>

<template>
  <button type="button" class="flex h-full w-full cursor-pointer flex-col text-left" @click="os.openListGlobal(card.doctype)">
    <span class="text-sm-medium text-ink-gray-6">{{ card.label }}</span>
    <span class="mt-3 text-3xl font-semibold tabular-nums text-ink-gray-9">{{ value }}</span>
    <span class="mt-auto text-xs text-ink-gray-5">{{ card.doctype }}</span>
  </button>
</template>
