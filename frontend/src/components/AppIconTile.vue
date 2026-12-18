<script setup lang="ts">
// The app icon tile shared by the desktop, the dock and drag ghosts: a rounded tile showing either an app
// logo or a fallback glyph, lifted by a soft drop shadow. The shadow is a `filter` (not box-shadow)
// so it hugs the icon's real squircle silhouette instead of a CSS rounded-rect.
import { computed, ref, watch } from "vue";

const props = withDefaults(
	defineProps<{
		logo?: string;
		icon?: string;
		label: string;
		size?: number; // px; DOCK_ICON / DESKTOP_ICON (desktop/grid.ts)
		radius?: string; // Tailwind rounding class; about 22% of the size, macOS's icon shape.
		glyph?: string; // fallback glyph size class
		shadow?: string; // drop-shadow filter for the tile's depth (dock passes a larger one when floating)
	}>(),
	{ size: 46, radius: "rounded-[11px]", glyph: "size-[22px]", shadow: "drop-shadow(0 1px 2px rgba(0,0,0,0.3))" },
);

// A logo that doesn't load (its app is stopped, or has none) gives way to the glyph.
const failed = ref(false);
watch(() => props.logo, () => (failed.value = false));

const edgeStyle = computed(() => `width:${props.size}px;height:${props.size}px;filter:${props.shadow};`);
</script>

<template>
	<span class="relative inline-flex shrink-0" :class="radius" :style="edgeStyle">
		<img v-if="logo && !failed" :src="logo" :alt="label" class="h-full w-full object-contain" :class="radius" @error="failed = true" />
		<span
			v-else
			class="inline-flex h-full w-full items-center justify-center border border-outline-gray-2 bg-surface-base text-ink-gray-6"
			:class="radius"
		>
			<span :class="[icon || 'lucide-app-window', glyph]"></span>
		</span>
	</span>
</template>
