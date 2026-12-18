<script setup lang="ts">
// The desktop itself, under every window: the wallpaper with its menu and marquee, the widgets, and the
// icons with their drag, rename and keyboard control.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import type { ComponentPublicInstance } from "vue";
import { useOS } from "@/desktop";
import { desktopContextItems } from "@/actions";
import { eventBinding, isTextEntry } from "@/actions/shortcuts";
import { notify } from "@/data/notify";
import { cellToPixel, layoutDesktop, resolveGroupDrop, CELL_W, DESKTOP_ICON, type Cell, type Pixel } from "@/desktop/grid";
import { arrowDirection, nextInDirection } from "@/desktop/arrow-keys";
import { Marquee } from "@/desktop/marquee";
import { usePlacements, placementView, defaultLabel, removeResolvedPlacement, writePlacementOverride } from "@/placements";
import { redoPlacement, undoPlacement } from "@/placements/undo";
import { groupMenuOptions, tileMenuOptions } from "@/placements/tile-menu";
import { dropOnDock } from "@/placements/dock-drop";
import { quickLook, recordOf } from "@/desktop/quick-look";
import type { SurfaceRef, ResolvedPlacement } from "@/types";
import MarqueeBox from "@/components/MarqueeBox.vue";
import AppIconTile from "@/components/AppIconTile.vue";
import OSContextMenu, { type ContextMenuOption } from "@/components/OSContextMenu.vue";
import DesktopWidgets from "./DesktopWidgets.vue";
import { widgetMenu } from "./widget-menu";

const os = useOS();

const wp = computed(() => os.currentWp.value);
// The wallpaper fill: an image wallpaper is drawn cover/center; a gradient is its raw CSS background
// (ADR-0036). One style object so the desktop layer branches on image presence, not two elements.
const wpStyle = computed(() =>
	wp.value.image
		? { backgroundImage: `url("${wp.value.image}")`, backgroundSize: "cover", backgroundPosition: "center" }
		: { background: wp.value.bg },
);

// One reactive size for the cell→pixel projection, the live drag and the drop, so they can't drift
// apart after a resize.
const desktop = os.desktopRef;

// The desktop icons are no longer hardcoded — they are the server-resolved `desktop` Placements
// (ADR-0023). Each pin gets a concrete grid cell (stored override, or auto-placed into the next
// free cell), the cell is projected to pixels, and a pin mid-drag follows the cursor by its offset.
interface DesktopIcon {
	key: string;
	ref: SurfaceRef;
	label: string;
	logo?: string;
	icon?: string;
	cell: { column: number; row: number };
	x: number;
	y: number;
	pin: ResolvedPlacement; // the resolved placement this tile renders — the target of its Remove menu
}
const pins = computed<ResolvedPlacement[]>(() => usePlacements().desktop());
const desktopIcons = computed<DesktopIcon[]>(() => {
	const list = pins.value;
	const cells = layoutDesktop(list, desktop.h);
	const drag = os.iconDragState;
	return list.map((p, i) => {
		const view = placementView(p);
		const cell = cells[i];
		const px = cellToPixel(cell, desktop.w);
		const dragging = isDragged(view.key);
		return {
			...view,
			cell,
			x: px.x + (dragging ? drag.dx : 0),
			y: px.y + (dragging ? drag.dy : 0),
			pin: p,
		};
	});
});

// The icons moving with the pressed one. Pressing a selected icon drags the whole selection, as in
// the Finder; the pressed icon is first, because the others keep their place relative to it.
const dragGroup = ref<string[]>([]);
const isDragged = (key: string) => os.iconDragState.key !== null && dragGroup.value.includes(key);
function iconGroup(di: DesktopIcon): DesktopIcon[] {
	const others = desktopIcons.value.filter((o) => o.key !== di.key && os.isIconSelected(o.key));
	return os.isIconSelected(di.key) ? [di, ...others] : [di];
}

const marquee = new Marquee({
	area: () => os.desktopRef.el,
	itemAttribute: "data-desktop-icon",
	selected: os.selectedIcons,
	select: os.setIconSelection,
});
const marqueeBox = marquee.box;

// A right-click on an icon outside the selection selects it first, so the menu is always about what
// is highlighted.
function onIconContextMenu(di: DesktopIcon): void {
	if (!os.isIconSelected(di.key)) os.selectIcon(di.key);
}
function iconMenu(di: DesktopIcon): ContextMenuOption[] {
	const group = iconGroup(di);
	if (group.length > 1) return groupMenuOptions(group.map((o) => o.pin));
	const record = recordOf(di.ref);
	const look = record ? [{ label: "Quick Look", icon: "lucide-eye", onClick: () => quickLook(record) }] : [];
	return [...look, ...tileMenuOptions(di.pin, { onRename: () => startRename(di) })];
}

// Press-and-drag a desktop icon: hand the icon's current top-left and every OTHER pin's cell to the
// pointer loop, which on release snaps to a grid cell and calls back here to persist the move as a
// User-layer override (the frontend's only write path — never the baseline/Site rows). A press that
// doesn't move SELECTS the icon (Finder-style; opening is the @dblclick below), not opens it. A plain
// click replaces the selection with this icon; Cmd/Ctrl or Shift makes it an additive multi-select.
function onIconPointerDown(di: DesktopIcon, e: PointerEvent): void {
	// Only a primary-button press starts a drag; a right-click is a context menu (reka opens it),
	// never a move — and never the press that would otherwise select.
	if (e.button !== 0) return;
	clearRenameTimer(); // a new press voids any rename armed by the previous click
	const additive = e.metaKey || e.ctrlKey || e.shiftKey;
	// Clicking the LABEL of an already-focused icon arms a rename (Finder-style). Captured BEFORE we
	// (re)select: only when this icon was already the sole selection and the press hit its name.
	const armRename = !additive && os.soleSelectedIcon() === di.key && isLabelTarget(e.target);
	// Select on PRESS (Finder-style), not on release — the highlight must appear the instant you
	// click, and stay lit while you drag. A plain press replaces; Cmd/Ctrl or Shift toggles. A plain
	// press on one of several selected icons may start a group drag, so it replaces only on release.
	const keepsGroup = !additive && os.isIconSelected(di.key);
	if (!keepsGroup) os.selectIcon(di.key, { additive });
	const group = iconGroup(di);
	dragGroup.value = group.map((o) => o.key);
	const px = cellToPixel(di.cell, desktop.w);
	const occupied = desktopIcons.value.filter((o) => !dragGroup.value.includes(o.key)).map((o) => o.cell);
	os.startIconDrag(di.key, px.x, px.y, occupied, (_cell, moved, drop) => {
		// A real move persists a User-layer position override (the frontend's only write path). Dragged
		// onto the DOCK, it adds a dock pin (the desktop icon stays put); otherwise it snaps to a desktop
		// cell. A press that didn't move on an already-focused label arms rename — after a beat, so a
		// double-click (which opens) can cancel it first; the delay disambiguates single- from double-click.
		const { dx, dy } = os.iconDragState;
		dragGroup.value = [];
		if (moved && os.droppedOnDock(drop)) return dropOnDock(group.map((o) => o.ref));
		if (moved) return moveIcons(group, { x: px.x + dx, y: px.y + dy }, occupied);
		if (keepsGroup) os.selectIcon(di.key);
		if (armRename) renameTimer = window.setTimeout(() => startRename(di), 250);
	}, e);
}

function moveIcons(group: DesktopIcon[], px: Pixel, occupied: Cell[]): void {
	const cells = resolveGroupDrop(group.map((o) => o.cell), px, occupied, desktop.w, desktop.h);
	group.forEach((o, i) => writePlacementOverride({ region: "desktop", ref: o.ref, position: cells[i] }));
}

// The rename gesture: a click on a focused icon's label (armed above) opens the editor after a short
// delay; a double-click cancels that pending rename and opens the app instead. `data-icon-label` on
// the name span is how the press tells a label-click from an icon-click.
let renameTimer: number | null = null;
function clearRenameTimer(): void {
	if (renameTimer != null) {
		clearTimeout(renameTimer);
		renameTimer = null;
	}
}
function isLabelTarget(target: EventTarget | null): boolean {
	return !!(target as HTMLElement | null)?.closest?.("[data-icon-label]");
}
function onIconDblClick(di: DesktopIcon): void {
	clearRenameTimer();
	os.openRef(di.ref);
}

// Inline rename of a desktop icon (ADR-0023): the "Rename" tile-menu entry swaps this pin's label for
// an input seeded with its current name. Commit (Enter / blur) persists a User-layer label override —
// the same write path as a move — when the name actually changed; an empty name clears the override
// back to the reference-derived label. Escape cancels. Only one icon renames at a time.
const renamingKey = ref<string | null>(null);
const renameDraft = ref("");
const renameInput = ref<HTMLTextAreaElement | null>(null);
// The rename editor lives inside the icon v-for, where a STRING ref collects an array — autofocus
// would miss it, and an unfocused field never fires its Enter/Esc/blur handlers, trapping edit mode.
// A function ref binds the single mounted textarea (only one matches renamingKey) directly.
function setRenameInput(el: Element | ComponentPublicInstance | null): void {
	renameInput.value = el as HTMLTextAreaElement | null;
}
async function startRename(di: DesktopIcon): Promise<void> {
	renamingKey.value = di.key;
	renameDraft.value = di.label;
	await nextTick();
	// Focus on the NEXT FRAME, not just nextTick. When Rename comes from the context menu, reka's
	// focus scope is still tearing down this tick and would trap/revert an immediate focus — leaving
	// the input focused-looking but un-editable until you click it. A frame later the menu is gone.
	requestAnimationFrame(() => {
		renameInput.value?.focus();
		renameInput.value?.select();
	});
}
function commitRename(di: DesktopIcon): void {
	if (renamingKey.value !== di.key) return;
	renamingKey.value = null;
	// Collapse whitespace so " My   App " never persists doubled/edge spaces; an empty result clears
	// the override back to the reference-derived default (the placeholder the user saw while editing).
	const name = renameDraft.value.trim().replace(/\s+/g, " ");
	if (name !== di.label) writePlacementOverride({ region: "desktop", ref: di.ref, label: name });
}
function cancelRename(): void {
	renamingKey.value = null;
}
// Return / F2 renames the one selected desktop icon (Finder-style; double-click still opens).
function startRenameSelected(): boolean {
	const key = os.soleSelectedIcon();
	const di = key ? desktopIcons.value.find((d) => d.key === key) : undefined;
	if (!di) return false;
	startRename(di);
	return true;
}
// Desktop icon labels sit on top of an arbitrary wallpaper. Following macOS Finder: one treatment
// for every wallpaper — slightly heavier white text with a soft two-layer dark halo (a tight ring
// plus a drop shadow), no box. The wide blur is what keeps it legible over busy or light backgrounds.
const desktopLabelStyle =
	"font-size:12px;line-height:1.3;text-align:center;font-weight:500;color:#fff;" +
	"text-shadow:0 0 3px rgba(0,0,0,0.55),0 1px 4px rgba(0,0,0,0.5);";
// A tile label caps at two lines and ellipsizes the overflow (long doctype/record names never push
// the grid around). Applied only to the STATIC label span — the rename input keeps its single-line,
// content-sized shape (it appends its own sizing to desktopLabelStyle below, not this clamp).
const desktopLabelClamp =
	"display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:100%;word-break:break-word;";
// Rename edits in place: the editor keeps the label's exact white-halo typography so the text never
// jumps to a dark-on-white box. A soft dark pill (same visual language as the halo) plus a white
// caret are the only "you're editing" cues — legible over any wallpaper, no harsh mode switch.
// It's a <textarea> so a long name WRAPS like the two-line label instead of scrolling on one line:
// field-sizing:content hugs the text (growing down as it wraps), capped at three rows (max-height ≈
// 3 line-heights) after which it scrolls; min-width keeps an empty field clickable, max-width caps
// the width at the tile so text wraps within it. resize:none hides the drag handle.
const renameInputStyle =
	desktopLabelStyle +
	"field-sizing:content;min-width:2.5ch;max-width:100%;box-sizing:content-box;" +
	"max-height:3.9em;overflow-y:auto;resize:none;white-space:pre-wrap;overflow-wrap:break-word;" +
	"background:rgba(0,0,0,0.5);border-radius:5px;caret-color:#fff;outline:none;padding:0 4px;";
// A selected icon's highlight must clearly OUTRANK the faint hover wash (so selected ≠ hovered) and
// stay legible over ANY wallpaper. Same two-layer trick as the label halo: a translucent white fill
// carries dark wallpapers, and a hairline dark outer ring defines the edge on light ones.
const iconSelectedStyle = {
	background: "rgba(255,255,255,0.20)",
	boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.42), 0 0 0 1px rgba(0,0,0,0.18)",
};

// ---- keyboard: only while the desktop is what the user last pressed or tabbed to ----
let isFront = false;
const onPress = (e: Event) => {
	isFront = !!(e.target as HTMLElement | null)?.closest?.("[data-desktop-icon],[data-wallpaper]");
};
function onIconFocus(di: DesktopIcon): void {
	isFront = true;
	// Tabbing to an icon selects it; a press has already done so, and may have selected several.
	if (!os.isIconSelected(di.key)) os.selectIcon(di.key);
}
const selectedIcons = () => desktopIcons.value.filter((o) => os.isIconSelected(o.key));

function moveSelection(e: KeyboardEvent, extend: boolean): void {
	const from = selectedIcons().at(-1);
	const points = desktopIcons.value.map((o) => ({ key: o.key, x: o.x, y: o.y }));
	const key = from ? nextInDirection(points, from.key, arrowDirection(e.key)!) : firstIcon();
	if (!key) return;
	if (!extend) os.selectIcon(key);
	else if (!os.isIconSelected(key)) os.selectIcon(key, { additive: true });
	(document.querySelector(`[data-desktop-icon="${CSS.escape(key)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
}
const firstIcon = () => [...desktopIcons.value].sort((a, b) => a.cell.column - b.cell.column || a.cell.row - b.cell.row)[0]?.key;

function removeSelected(): void {
	const icons = selectedIcons();
	if (!icons.length) return;
	icons.forEach((o) => void removeResolvedPlacement(o.pin));
	os.clearIconSelection();
	notify(icons.length === 1 ? `Removed ${icons[0].label}` : `Removed ${icons.length} icons`);
}

const KEYS: Record<string, () => unknown> = {
	enter: () => startRenameSelected(),
	f2: () => startRenameSelected(),
	"mod+o": () => selectedIcons().forEach((o) => os.openRef(o.ref)),
	"mod+a": () => os.setIconSelection(desktopIcons.value.map((o) => o.key)),
	"mod+z": () => undoPlacement(),
	"mod+shift+z": () => redoPlacement(),
	delete: removeSelected,
	backspace: removeSelected,
	escape: () => os.clearIconSelection(),
	" ": () => {
		const icons = selectedIcons();
		const record = icons.length === 1 && recordOf(icons[0].ref);
		if (record) quickLook(record);
	},
};
function onKey(e: KeyboardEvent): void {
	if (!isFront || e.defaultPrevented || renamingKey.value || isTextEntry(document.activeElement)) return;
	if (arrowDirection(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) moveSelection(e, e.shiftKey);
	else {
		const act = KEYS[eventBinding(e) ?? ""];
		if (!act) return;
		act();
	}
	e.preventDefault();
}
onMounted(() => {
	window.addEventListener("pointerdown", onPress, { capture: true });
	window.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
	window.removeEventListener("pointerdown", onPress, { capture: true });
	window.removeEventListener("keydown", onKey);
	marquee.stop();
});

// Right-click the wallpaper: the entries render from the resolver (the `desktop:context` Region), so
// any app/site/user can contribute or customize them (ADR-0001), then the widgets that can be added.
const desktopMenuItems = computed<ContextMenuOption[]>(() => [...desktopContextItems(os), { separator: true }, widgetMenu(os)]);
</script>

<template>
	<!-- wallpaper — right-click opens the desktop menu (OSContextMenu, one shell-wide primitive) -->
	<OSContextMenu :options="desktopMenuItems">
		<!-- a left press on empty wallpaper clears the icon selection and starts a marquee; the
		     marquee ignores the right button, so the menu keeps the selection -->
		<div class="absolute inset-0 z-0" :style="wpStyle" data-wallpaper @pointerdown="marquee.begin($event)"></div>
	</OSContextMenu>
	<DesktopWidgets />
	<MarqueeBox :box="marqueeBox" on-wallpaper />

	<!-- desktop icons: edge-anchored grid cells (ADR-0023), each absolutely positioned at its
	     cell's projected pixel; drag snaps to a cell and writes a User-layer override. -->
	<OSContextMenu
		v-for="di in desktopIcons"
		:key="di.key"
		:options="iconMenu(di)"
	>
		<div
			:data-desktop-icon="di.key"
			role="button"
			tabindex="0"
			:aria-label="di.label"
			:aria-pressed="os.isIconSelected(di.key)"
			@focus="onIconFocus(di)"
			class="absolute z-[1] flex flex-col items-center gap-[5px] rounded-6 border-none px-0.5 py-1.5 outline-none"
			:class="[
				isDragged(di.key) ? 'z-[2] cursor-grabbing opacity-90' : '',
				os.isIconSelected(di.key) ? '' : 'hover:bg-[var(--surface-alpha-white-3)]',
			]"
			:style="{
				left: di.x + 'px',
				top: di.y + 'px',
				width: CELL_W - 14 + 'px',
				...(os.isIconSelected(di.key) && !isDragged(di.key) ? iconSelectedStyle : {}),
			}"
			@pointerdown="onIconPointerDown(di, $event)"
			@contextmenu="onIconContextMenu(di)"
			@dblclick="onIconDblClick(di)"
		>
			<AppIconTile :size="DESKTOP_ICON" radius="rounded-[12px]" glyph="size-[24px]" :logo="di.logo" :icon="di.icon" :label="di.label" />
			<textarea
				v-if="renamingKey === di.key"
				:ref="setRenameInput"
				v-model="renameDraft"
				:placeholder="defaultLabel(di.pin)"
				:style="renameInputStyle"
				rows="1"
				@pointerdown.stop
				@mousedown.stop
				@click.stop
				@keydown.enter.prevent="commitRename(di)"
				@keydown.esc.prevent="cancelRename()"
				@blur="commitRename(di)"
			></textarea>
			<span v-else data-icon-label :style="desktopLabelStyle + desktopLabelClamp">{{ di.label }}</span>
		</div>
	</OSContextMenu>
</template>
