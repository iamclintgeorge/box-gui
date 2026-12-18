<script setup lang="ts">
// One setting: its name and what it does on the left, its control on the right.
defineProps<{ label: string; description?: string }>()
</script>

<template>
  <div class="flex items-center gap-3 py-[11px]">
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <span class="text-sm text-ink-gray-8">{{ label }}</span>
      <span v-if="description" class="text-p-xs text-ink-gray-5">{{ description }}</span>
    </div>
    <slot />
  </div>
</template>
