<script setup lang="ts">
// Frappe OS desktop root: the desktop (wallpaper, icons, widgets), windows, split-exit pill,
// menu bar, dock, command palette. Owns the global keyboard listener — Command
// shortcuts route through the OS dispatcher (ADR-0037), Esc dismisses — and the
// pointer (drag/resize + dock auto-hide) listeners. Theme is
// owned by the OS's useTheme (it writes <html data-theme>); we just boot it.
import { defineAsyncComponent, onMounted, onBeforeUnmount } from "vue";
import { Dialogs, ToastProvider } from "frappe-ui";
import { useTheme } from "@/appearance/theme";
import { useOS } from "@/desktop";
import { DESKTOP_ICON } from "@/desktop/grid";
import { dispatchShortcut } from "@/actions";
import { dirtyWindows } from "@/desktop/working-state";
import AppIconTile from "./components/AppIconTile.vue";
import AppIconDialog from "./box/AppIconDialog.vue";
import AppSwitcher from "./box/AppSwitcher.vue";
import IdleWarning from "./box/IdleWarning.vue";
import { isReloading } from "./box/reload";
import SnapPreview from "./components/SnapPreview.vue";
import SnapAssist from "./components/SnapAssist.vue";
import Overview from "./components/Overview.vue";
import ShortcutsDialog from "./components/ShortcutsDialog.vue";
import Desktop from "./components/Desktop/Desktop.vue";
import QuickLook from "./components/QuickLook.vue";
import { MenuBar } from "./components/MenuBar";
import { Dock } from "./components/Dock";
import { OSWindow, CloseConfirmDialog } from "./components/Window";
import { CommandPalette } from "./components/CommandPalette";
import { PrintDialog } from "./components/Form";
import { emailWriterNeeded } from "./components/Form/email-writer";
import FullscreenPrompt from "./components/FullscreenPrompt.vue";
import AboutDialog from "./components/AboutDialog.vue";

const os = useOS();
const EmailWriter = defineAsyncComponent(() => import("./components/Form/EmailWriter.vue"));

// Theme is owned by the OS's useTheme (light/dark/system): the first useTheme() call
// restores the saved choice, writes <html data-theme>, and installs the
// prefers-color-scheme listener. Call it at boot so the theme applies on load,
// not only once the Appearance pane mounts. The ThemeSwitcher in Settings drives
// the same singleton.
useTheme();

// The one global keyboard listener. Command shortcuts (⌘K palette, ⌘N new window, …) are dispatched
// through the OS dispatcher (ADR-0037) — the SAME eligibility/invoke path as the menus, no bespoke
// per-key wiring. Escape (modal dismiss) is a gesture, not a Command verb, so it stays here; the
// desktop icons' own keys are in components/Desktop/Desktop.vue.
function onKey(e: KeyboardEvent) {
	if (dispatchShortcut(e, os)) {
		e.preventDefault();
		return;
	}
	if (e.key === "Escape") {
		os.state.paletteOpen = false;
		os.state.menu = null;
	}
}
const move = (e: PointerEvent) => os.onPointerMove(e);
const up = () => os.onPointerUp();
// Reload / tab-close guard (ADR-0029): stay silent unless a window holds an unsaved ephemeral
// draft, then trip the browser's native confirm. Durable state is already on disk, so it's safe.
function onBeforeUnload(e: BeforeUnloadEvent) {
	if (isReloading() || !dirtyWindows().length) return;
	e.preventDefault();
	e.returnValue = "";
}
onMounted(() => {
	os.syncDesktopSize();
	window.addEventListener("keydown", onKey);
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("pointercancel", up);
	window.addEventListener("blur", up);
	window.addEventListener("resize", os.syncDesktopSize);
	window.addEventListener("beforeunload", onBeforeUnload);
});
onBeforeUnmount(() => {
	window.removeEventListener("keydown", onKey);
	window.removeEventListener("pointermove", move);
	window.removeEventListener("pointerup", up);
	window.removeEventListener("pointercancel", up);
	window.removeEventListener("blur", up);
	window.removeEventListener("resize", os.syncDesktopSize);
	window.removeEventListener("beforeunload", onBeforeUnload);
});
</script>

<template>
	<!-- isolation:isolate makes the desktop its own stacking context, so every
       window/chrome z-index stays local. That same sandbox means popovers
       portaled to <body> can't reliably paint above the desktop, so reka-ui
       popovers (frappe-ui Dropdown, …) are portaled into #os-popover-layer
       below, which sits at the top of the desktop's own z-index scale.
       overflow-clip, not hidden: focusing something in a window that hangs off the
       screen would scroll a hidden-overflow desktop out of place. -->
	<div
		:ref="(el) => os.setDesktopEl(el as HTMLElement | null)"
		:data-active-window="os.state.activeId || ''"
		class="relative h-screen w-full overflow-clip bg-surface-gray-3 text-ink-gray-8 [font-family:var(--font-sans)] isolate"
	>
		<Desktop />

		<!-- the overview dims the wallpaper and icons, under the windows -->
		<div v-if="os.state.overview" class="absolute inset-0 z-[1] bg-black/45 backdrop-blur-sm"></div>

		<!-- windows -->
		<OSWindow v-for="w in os.state.windows" :key="w.id" :win="w" />

		<!-- split exit pill -->
		<button
			v-if="os.state.split"
			class="absolute left-1/2 top-[42px] z-[80] inline-flex h-[30px] -translate-x-1/2 cursor-pointer items-center gap-[7px] rounded-full border border-outline-gray-2 bg-surface-base px-[14px] text-[12px] font-medium text-ink-gray-7 shadow-[var(--shadow-lg)]"
			@click="os.exitSplit()"
		>
			<span class="lucide-columns-2 size-[14px]"></span>Exit split view
		</button>

		<SnapPreview />
		<SnapAssist v-if="os.state.snapAssist" />
		<Overview v-if="os.state.overview" />
		<MenuBar />
		<Dock />
		<CommandPalette />
		<AppSwitcher />
		<CloseConfirmDialog />
		<AboutDialog />
		<ShortcutsDialog />
		<AppIconDialog />
		<FullscreenPrompt />
		<PrintDialog />
		<QuickLook />
		<EmailWriter v-if="emailWriterNeeded" />
		<IdleWarning />
		<Dialogs />
		<ToastProvider />
		<div id="os-popover-layer" class="absolute z-[94000]"></div>

		<!-- the floating drag ghost: a tile being dragged OUT (a Finder drag-out, #04) has no
		     on-desktop element to follow the cursor, so we paint one here, centered on the pointer,
		     above everything and click-through. A desktop-icon move sets no ghost and renders none. -->
		<div
			v-if="os.dragGhost.view"
			class="pointer-events-none fixed z-[95000]"
			:style="{
				left: os.dragGhost.x - DESKTOP_ICON / 2 + 'px',
				top: os.dragGhost.y - DESKTOP_ICON / 2 + 'px',
				opacity: 0.9,
				transform: 'scale(1.05)',
			}"
		>
			<AppIconTile :size="DESKTOP_ICON" radius="rounded-[12px]" glyph="size-[24px]" :logo="os.dragGhost.view.logo" :icon="os.dragGhost.view.icon" :label="os.dragGhost.view.label" />
			<span
				v-if="(os.dragGhost.view.count ?? 1) > 1"
				class="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-content-center rounded-full bg-surface-gray-10 px-1 text-xs text-ink-base"
			>{{ os.dragGhost.view.count }}</span>
		</div>
	</div>
</template>
