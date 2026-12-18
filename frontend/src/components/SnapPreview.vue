<script setup lang="ts">
// The frosted outline shown while a dragged window would snap: to the left half, the right half, or
// (from the top edge) the whole screen. Click-through; the drag itself is geometry.ts's.
import { useOS } from "@/desktop";

const os = useOS();
</script>

<template>
	<Transition name="os-snap">
		<div
			v-if="os.gesture.snap"
			class="pointer-events-none absolute z-[80000] rounded-6 border border-white/45 bg-white/15 backdrop-blur-sm"
			:style="{
				left: os.gesture.snap.x + 6 + 'px',
				top: os.gesture.snap.y + 4 + 'px',
				width: os.gesture.snap.w - 12 + 'px',
				height: os.gesture.snap.h - 10 + 'px',
			}"
		></div>
	</Transition>
</template>

<style>
.os-snap-enter-active,
.os-snap-leave-active {
	transition: opacity 0.15s ease;
}
.os-snap-enter-from,
.os-snap-leave-to {
	opacity: 0;
}
</style>
