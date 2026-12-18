<script setup lang="ts">
// The popover of an app with several windows: choose the one to bring forward.
defineProps<{ name: string; windows: { id: string; title?: string; sub: string; min: boolean; active: boolean }[] }>()
defineEmits<{ pick: [string] }>()
</script>

<template>
  <div class="absolute flex min-w-[210px] max-w-[280px] flex-col rounded-6 border border-outline-gray-2 bg-surface-base p-[5px] shadow-[var(--shadow-2xl)]" @pointerdown.stop>
    <div class="px-[9px] pb-[6px] pt-[5px] text-xs-medium text-ink-gray-5">{{ name }} — {{ windows.length }} windows</div>
    <button
      v-for="w in windows"
      :key="w.id"
      class="flex w-full cursor-pointer items-center gap-2.5 rounded-4 px-[9px] py-[7px] text-left hover:bg-surface-gray-2"
      :class="{ 'bg-surface-gray-3': w.active }"
      @click="$emit('pick', w.id)"
    >
      <span class="size-[7px] flex-shrink-0 rounded-full" :class="w.min ? 'bg-surface-gray-5' : 'bg-surface-green-7'"></span>
      <span class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="truncate text-sm text-ink-gray-8">{{ w.title }}</span>
        <span class="text-xs text-ink-gray-5">{{ w.sub }}{{ w.min ? ', minimized' : '' }}</span>
      </span>
    </button>
  </div>
</template>
