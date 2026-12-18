<script setup lang="ts">
// How many unread notifications an app has, on the corner of its dock icon.
defineProps<{ count: number }>()
</script>

<template>
  <span
    v-if="count"
    class="pointer-events-none absolute -right-1 -top-1 grid h-4 min-w-4 place-content-center rounded-full bg-surface-red-7 px-1 text-2xs font-medium text-white"
    :aria-label="`${count} unread`"
  >{{ count > 99 ? '99+' : count }}</span>
</template>
