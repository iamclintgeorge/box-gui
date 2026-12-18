<script setup lang="ts">
// The app switcher, as on macOS: hold Alt and tap ` (or Tab) to step through the open windows, most
// recently used first; Shift steps back; letting go of Alt opens the chosen one. A browser on another
// computer keeps Alt+Tab for itself, so there only ` works; on the box's own screen both do.
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useOS } from "@/desktop";
import { isFinderWindow, systemWindowTitle, windowRole } from "@/surface";
import AppIconTile from "@/components/AppIconTile.vue";
import type { OsWindow } from "@/surface/types";

const os = useOS();
const order = ref<OsWindow[]>([]); // frozen while the switcher is open
const index = ref(0);
const open = computed(() => order.value.length > 0);

const tiles = computed(() =>
	order.value.map((win) => {
		const surface = win.surface as { appId?: string; view?: string };
		const app = os.DATA.APP[surface.appId ?? ""];
		const system = windowRole(win.id) === "system";
		const name = app?.name ?? "";
		return {
			id: win.id,
			title: (system && systemWindowTitle("system", surface.view, name)) || name,
			logo: system ? undefined : app?.logo,
			icon: system ? (isFinderWindow(win) ? "lucide-layout-grid" : "lucide-settings") : undefined,
		};
	}),
);

function step(back: boolean) {
	if (!open.value) {
		const z = (win: OsWindow) => os.geoMap.value[win.id]?.z ?? 0;
		order.value = [...os.state.windows].sort((a, b) => z(b) - z(a));
		// The first tap goes to the window before this one, or to the front one from a bare desktop.
		index.value = order.value[0]?.id === os.state.activeId ? 0 : -1;
	}
	const count = order.value.length;
	if (count) index.value = (index.value + (back ? -1 : 1) + count) % count;
}

function choose(id?: string) {
	order.value = [];
	if (id) os.activateWin(id);
}

function onKeyDown(event: KeyboardEvent) {
	if (event.altKey && (event.code === "Backquote" || event.key === "Tab")) {
		event.preventDefault();
		step(event.shiftKey);
	} else if (open.value && event.key === "Escape") choose();
}
function onKeyUp(event: KeyboardEvent) {
	if (event.key === "Alt" && open.value) choose(tiles.value[index.value]?.id);
}
const cancel = () => choose();

onMounted(() => {
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("blur", cancel);
});
onBeforeUnmount(() => {
	window.removeEventListener("keydown", onKeyDown);
	window.removeEventListener("keyup", onKeyUp);
	window.removeEventListener("blur", cancel);
});
</script>

<template>
	<div v-if="open" class="pointer-events-none absolute inset-0 z-[93000] grid place-items-center">
		<div
			class="pointer-events-auto flex max-w-[90vw] flex-wrap justify-center gap-2 rounded-8 border border-white/20 bg-black/40 p-4 text-white backdrop-blur-xl"
		>
			<button
				v-for="(tile, i) in tiles"
				:key="tile.id"
				class="flex w-[104px] cursor-pointer flex-col items-center gap-2 rounded-7 border-none p-2.5"
				:class="i === index ? 'bg-white/25' : 'bg-transparent'"
				@click="choose(tile.id)"
			>
				<AppIconTile :size="64" radius="rounded-[14px]" glyph="size-[30px]" :logo="tile.logo" :icon="tile.icon" :label="tile.title" />
				<span class="max-w-full truncate text-[12px] font-medium">{{ tile.title }}</span>
			</button>
		</div>
	</div>
</template>
