<script setup lang="ts">
// The box drawn while dragging over empty space. On the wallpaper it is white with a thin dark edge,
// like a selected icon, so it shows on any picture; inside a window it uses the theme's grays.
import type { Box } from '@/desktop/marquee'

defineProps<{ box: Box | null; onWallpaper?: boolean }>()
</script>

<template>
  <div
    v-if="box"
    data-marquee
    aria-hidden="true"
    class="pointer-events-none absolute z-[1] rounded-[2px] border"
    :class="onWallpaper
      ? 'border-[rgba(255,255,255,0.55)] bg-[rgba(255,255,255,0.18)] shadow-[0_0_0_1px_rgba(0,0,0,0.14)]'
      : 'border-[var(--outline-alpha-gray-4)] bg-[var(--surface-alpha-gray-3)]'"
    :style="{ left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' }"
  ></div>
</template>
