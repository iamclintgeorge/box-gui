<script setup lang="ts">
// The list view: a self-fetching collection screen, wired to the live records store. Owns
// the list chrome (toolbar with count/presence/New, saved-view chips, footer) and composes
// the table over OSListView. Display config (label/icon/columns/saved views) comes from the
// curated `meta` prop; the rows, count and create-permission are live. Symmetric with
// Form/OSForm — both are full view components DoctypeView resolves and renders.
import { computed, inject, nextTick, ref, shallowRef, watch, watchEffect } from "vue";
import { Button, dialog, toast } from "frappe-ui";
import { ListFooter } from "frappe-ui/experimental";
import { useListView } from "@framework/ui/ListView";
import { Filter } from "@framework/ui/Filter";
import { SortBy } from "@framework/ui/SortBy";
import { QuickFilter } from "@framework/ui/QuickFilter";
import { ColumnSettings } from "@framework/ui/ColumnSettings";
import OSListView from "./OSListView.vue";
import ViewMenu from "./ViewMenu.vue";
import BulkEditDialog from "./BulkEditDialog.vue";
import type { ListLayout } from "./saved-views";
import { listFetchFields, indicatorColumn } from "./list-columns";
import { useOS } from "@/desktop";
import { useWorkingState } from "@/desktop/use-working-state";
import { TOOLBAR_SLOT, WINDOW_FOCUSED } from "@/components/window-chrome";
import { toolbarItems } from "@/actions/toolbar";
import { LIST_SELECTION } from "@/actions/regions";
import { ROWS } from "@/actions/kinds";
// defineProps type from the concrete module (barrel's `export *` breaks the SFC macro
// resolver — see DoctypeView.vue).
import type { ViewProps } from "@/config/types";

const props = withDefaults(defineProps<ViewProps>(), {
	presence: () => [],
});

const os = useOS();
const doctype = computed(() => props.doctype);

// The "New" button needs create permission, which rides on the live field schema.
const fieldMeta = computed(() => os.fieldMetaFor(doctype.value));
watch(
	doctype,
	(dt) => {
		if (dt) os.loadFieldMeta(dt);
	},
	{ immediate: true },
);
const canCreate = computed(() => !!fieldMeta.value.data?.can_create);
// The live Record-indicator spec + title field (ADR-0028) that theme the list's status cell
// and mark the primary column — from the same field-meta fetch `can_create` rides.
const indicatorSpec = computed(() => fieldMeta.value.data?.indicator ?? null);
const titleField = computed(() => fieldMeta.value.data?.title_field ?? "name");

// The Record indicator is a SYNTHETIC column (ADR-0033): a host-declared column `useListView` folds
// into the column state (after the title, subsuming the raw status field), so it toggles, resizes,
// and persists like any column. Derived live from the spec, so it appears the moment the field-meta
// fetch resolves — `useColumns` takes this reactively.
const syntheticColumns = computed(() => {
	const indicator = indicatorColumn(indicatorSpec.value);
	return indicator ? [indicator] : [];
});

// The shared list-view state (filter / sort / columns / quick-filter), bound to the controls
// (ADR-0025). `useListView` takes doctype BY VALUE, so this component is remounted on doctype change
// via `:key` in DoctypeView — no reset watcher. The synthetic indicator column rides the column
// state now (no render-only projection); the host keeps fetching (`view.columns.wire`).
const view = useListView(props.doctype, { synthetic: syntheticColumns });

// Working state (ADR-0029): the list View Snapshot (ADR-0007's filters/sort/columns/quick-filter)
// is DURABLE working state, held in the OS store so it survives in-window navigation and window
// unmount — and, via slice 05, a reload. Seed the controls from any held snapshot BEFORE wiring
// the write-back, so the restore isn't echoed straight back as a change. `pageLength` is
// deliberately NOT part of the snapshot — see below.
const listWorkingState = useWorkingState({ persist: "durable" });
view.restore(listWorkingState.value ?? {});
watch(view.snapshot, (snap) => {
	listWorkingState.value = snap;
});

// Fetch projections drive the OS-store reads (ADR-0025): the controls own filter/sort
// state, the host owns fetching. Empty filters normalize to `undefined` so the unfiltered
// read shares the nav-rail's count cache key; no sort falls back to the prior default order.
const wireFilters = computed(() => {
	const wire = view.filters.wire.value;
	return wire && wire.length ? wire : undefined;
});
const orderBy = computed(() => view.sort.orderBy.value || "modified desc");

// Scroll + paging position (ADR-0029): an EPHEMERAL facet beside the durable snapshot, so opening a
// record and coming back reopens the list at the same scroll and same number of rows (survives
// unmount, not reload — paging/scroll are host concerns the ADR classes ephemeral, deliberately out
// of the library-owned ListViewSnapshot). One entry: `{ scrollTop, count }`.
type ListPosition = { scrollTop: number; count: number };
const position = useWorkingState<ListPosition>({ persist: "ephemeral", facet: "position" });

// `pageLength` is the footer's page-size increment (resets on remount). `visibleCount` is the row
// window actually shown: seeded from a held position, grown by Load More, reset to one page on a
// filter/sort/page-size change. It IS the paging state — the fetch always requests this many rows
// (the store replaces without blanking, so growing it preserves scroll), so no append bookkeeping.
const pageLength = ref(20);
const visibleCount = ref(position.value?.count ?? pageLength.value);
const scrollTop = ref(position.value?.scrollTop ?? 0);

// The lean fetch (ADR-0028, #04b): name + the visible wire columns + the fields the indicator
// resolver reads, derived from the spec the client already holds — no `['*']`, no dark tiers.
// Toggling a column on re-fetches (its field is now needed); `modified` rides in as a column.
const fetchFields = computed(() => listFetchFields(view.columns.wire.value, indicatorSpec.value));

// The fetch shape (fields/filters/order_by) that keys this window's rows in the store — passed
// to BOTH the read (listFor) and the write (loadList) so they hit the SAME entry, and no
// context-free reader (dashboard recents, post-save refresh) of the same doctype can clobber it.
const listShape = computed(() => ({
	fields: fetchFields.value,
	filters: wireFilters.value,
	order_by: orderBy.value,
}));

// Live rows + filter-aware count (keyed by the SAME wire filters it is loaded with, so the
// footer's "X of Y" reflects the active filters rather than the unfiltered total).
const listState = computed(() => os.listFor(doctype.value, listShape.value));
const records = computed(() => listState.value.data || []);
const countState = computed(() => os.countFor(doctype.value, wireFilters.value));
const total = computed(() =>
	countState.value.data == null ? records.value.length : countState.value.data,
);
// More rows exist than are loaded → the footer offers Load More (ADR-0025 paging).
const hasMore = computed(() => records.value.length < total.value);

// Refetch whenever the doctype, filters, sort, fields, or the visible-row window change; the wire
// projections are the tracked deps. Fetching the whole window (not appending) keeps one seam and
// lets Load More reuse it — the store swaps rows in place, so growing the window doesn't blank the
// list or lose scroll.
watchEffect(() => {
	const dt = doctype.value;
	if (!dt) return;
	os.loadList(dt, { ...listShape.value, limit: visibleCount.value });
	os.loadCount(dt, wireFilters.value);
});
// Load More grows the window by one page; the watchEffect above refetches the larger window.
function loadMore() {
	visibleCount.value += pageLength.value;
}

// The child list view, reached imperatively only to restore the row scroller's scrollTop.
const listViewRef = ref<InstanceType<typeof OSListView> | null>(null);

// A filter / sort / page-size change starts a fresh page 1 at the top. Non-immediate so the
// mount-time restore (filters from the durable snapshot, window from the held position) is not
// reset — this watcher only reacts to changes the user makes after the list is up.
watch([wireFilters, orderBy, pageLength], () => {
	visibleCount.value = pageLength.value;
	scrollTop.value = 0;
	nextTick(() => listViewRef.value?.restoreScroll(0));
});

// Persist the position (ephemeral) so it survives unmount. Non-immediate + change-only, so a
// merely-viewed list (no scroll, no Load More) mints no entry.
watch([scrollTop, visibleCount], () => {
	position.value = { scrollTop: scrollTop.value, count: visibleCount.value };
});

// The row scroller reports its scrollTop through OSListView; debounce so we commit once the user
// stops scrolling rather than on every frame (which would write the reactive slab per pixel).
let scrollTimer: ReturnType<typeof setTimeout> | undefined;
function onListScroll(top: number) {
	clearTimeout(scrollTimer);
	scrollTimer = setTimeout(() => { scrollTop.value = top; }, 120);
}

// Restore the held scroll once — after the first load settles, so the restored window has rendered
// enough height to scroll to. Later loads (Load More, refilter) keep the browser's own scroll.
let scrollRestored = false;
watch(
	() => listState.value.loading,
	(loading) => {
		if (loading || scrollRestored) return;
		scrollRestored = true;
		if (scrollTop.value > 0) nextTick(() => listViewRef.value?.restoreScroll(scrollTop.value));
	},
);

// A column-header drag emits `{ key, width }`; write it back into the shared column state
// so ColumnSettings and the table stay in sync (ADR-0006 / ADR-0025, two-way resize). The
// synthetic indicator column is a first-class column now (ADR-0033), so its width persists
// through the same path — no special-casing.
function onColumnWidthUpdated(e: { key: string; width: string }) {
	view.columns.setWidth(e.key, e.width);
}

function onColumnWidthReset(e: { key: string }) {
	view.columns.resetWidth(e.key);
}

// The window chrome's action zone: "New" teleports up next to the breadcrumb, so the list's
// title/count/presence no longer need a toolbar bar of their own (count rides the breadcrumb,
// presence rides the chrome). Filter/Sort drop down into the saved-view row below.
const toolbarSlot = inject(TOOLBAR_SLOT, shallowRef<HTMLElement | null>(null));

// "New" is solid while its window is focused, subtle when the window sits in the background
// (WINDOW_FOCUSED, provided by OSWindow). Unprovided (chromeless mount) → defaults to solid.
const windowFocused = inject(WINDOW_FOCUSED, null);
const newButtonVariant = computed(() => ((windowFocused?.value ?? true) ? "solid" : "subtle"));

// The selection/bulk bar's verbs (ADR-0032). OSListView reports its selection through
// `update:selections`; feed it into the OS store keyed by the active window — the same key
// `selectedRecords()`/`contextForOS` read — so the selection Context marker lights up and the
// bar renders. The list is the first focus-tier publisher, with kind `ROWS` (ADR-0038); an empty
// Set clears the entry (see setSelection).
function onSelectionUpdate(selections: Set<unknown>) {
	const winId = os.state.activeId;
	if (winId) os.setSelection(winId, ROWS, [...selections] as string[]);
}

// The bulk verbs projected for the selection/bulk bar. It reads `fieldMeta.data` so the effect
// re-runs when the doctype's scoped Actions fold into the registry (a NON-reactive write inside
// loadFieldMeta, right after the reactive `data` write) — depending only on `os` would race the
// async meta load and render empty. It also re-runs on selection change via `selectedRecords()`
// inside contextForOS (the Region gate returns [] until a selection exists).
const selectionActions = computed(() => {
	const meta = fieldMeta.value.data; // also a dependency: re-project once scoped Actions are folded in
	return [
		...toolbarItems(LIST_SELECTION, os),
		...(meta?.can_write ? [{ label: "Edit", onClick: () => { editing.value = [...os.selectedRecords()]; } }] : []),
		...(meta?.can_delete ? [{ label: "Delete", onClick: () => askToDelete([...os.selectedRecords()]) }] : []),
	];
});
// The selected names are taken at the click: the bar clears the selection right after it.
const editing = ref<string[]>([]);
function askToDelete(names: string[]) {
	if (!names.length) return;
	dialog.confirm({
		title: `Delete ${names.length} ${names.length === 1 ? "record" : "records"}?`,
		message: "This can't be undone.",
		theme: "red",
		confirmLabel: "Delete",
		onConfirm: async () => {
			try {
				(await os.deleteDocs(doctype.value, names)).forEach((name) => os.forgetRecord(doctype.value, name));
			} catch (e) {
				toast.error((e as Error).message);
			}
		},
	});
}

// ---- saved views ----
const isDefaultView = computed(
	() => !view.filters.conditions.value.length && !view.sort.by.value.length && !view.columns.isCustomized.value,
);
function openView(layout: ListLayout) {
	resetView();
	view.restore(JSON.parse(JSON.stringify(layout)));
}
function resetView() {
	view.restore({ filters: [], sort: [] });
	view.columns.reset();
}
</script>

<template>
	<div class="flex h-full flex-col">
		<!-- "New" rides the window chrome's action zone (next to the breadcrumb); inline fallback
         only for a chromeless window. -->
		<Teleport :to="toolbarSlot" :disabled="!toolbarSlot">
			<Button
				v-if="canCreate"
				icon-left="lucide-plus"
				:variant="newButtonVariant"
				size="sm"
				label="New"
				@click="onNew?.(doctype)"
			/>
		</Teleport>
		<!-- List-view controls toolbar (ADR-0025), all bound to one `useListView`. The bookmark
         menu on the left holds the saved views (ViewMenu). -->
		<div class="flex flex-shrink-0 items-start gap-1.5 px-[14px] py-[7px]">
			<ViewMenu :doctype="doctype" :layout="view.snapshot.value" :is-default="isDefaultView" @open="openView" @reset="resetView" />
			<!-- QuickFilter strip — a projection over the SAME filter list the advanced
           Filter edits (shared array), so the two stay in sync. Its Customize toggle picks
           which fields are surfaced (defaults to the doctype's in_standard_filter fields). -->
			<QuickFilter
				v-model:filters="view.filters.conditions.value"
				v-model:fields="view.quickFilter.fields.value"
				v-model:customizing="view.quickFilter.customizing.value"
				:doctype="doctype"
				class="min-w-0 flex-1"
			/>
			<!-- The advanced controls hide while choosing which quick filters to surface. -->
			<template v-if="!view.quickFilter.customizing.value">
				<Filter v-model="view.filters.conditions.value" :doctype="doctype" />
				<SortBy v-model="view.sort.by.value" :doctype="doctype" />
				<ColumnSettings
					v-model="view.columns.shown.value"
					:doctype="doctype"
					:synthetic="view.columns.synthetic.value"
					:can-reset="view.columns.isCustomized.value"
					@reset="view.columns.reset()"
				/>
			</template>
		</div>
		<!-- table -->
		<OSListView
			ref="listViewRef"
			:doctype="doctype"
			:columns="view.columns.wire.value"
			:rows="records"
			:meta="meta"
			:spec="indicatorSpec"
			:title-field="titleField"
			:loading="listState.loading"
			:error="listState.error"
			:on-open="onOpen"
			:on-open-inline="onOpenInline"
			:on-open-new-window="onOpenNewWindow"
			:selection-actions="selectionActions"
			@update:selections="onSelectionUpdate"
			@column-width-updated="onColumnWidthUpdated"
			@column-width-reset="onColumnWidthReset"
			@scroll="onListScroll"
		/>
		<BulkEditDialog v-if="editing.length" :doctype="doctype" :names="editing" @close="editing = []" />
		<!-- footer: frappe-ui's presentation-only ListFooter, backed by OS-store paging.
         v-model is the page length (a change refetches page 1). We own the right side via
         the slot: ListFooter's built-in load-more is gated by an internal computed that does
         not re-evaluate against our reactive count in this composition, so we render the
         "Load More + X of Y" from OSList's own state, which IS reactive (the left page-length
         tabs still come from ListFooter). -->
		<ListFooter
			v-model="pageLength"
			class="flex-shrink-0 border-t border-outline-gray-1 px-[14px] py-[7px]"
		>
			<template #right>
				<div class="flex items-center">
					<Button v-if="hasMore" label="Load More" @click="loadMore" />
					<div v-if="hasMore" class="mx-3 h-[80%] border-l" />
					<div class="flex items-center gap-1 text-base text-ink-gray-5">
						<div>{{ records.length }}</div>
						<div>of</div>
						<div>{{ total }}</div>
					</div>
				</div>
			</template>
		</ListFooter>
	</div>
</template>
