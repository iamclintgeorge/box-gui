<script setup lang="ts">
// The app window's dashboard body: a greeting, a 4-up stat-card grid, a live "Recent
// activity" feed, a Create action list, and the team panel. The cards are Desk's Number Cards
// for the window's workspace (ADR-0043), valued by Desk; the values load when the dashboard
// renders / the app changes. Styled on frappe-ui tokens; Button/Avatar come from frappe-ui.
//
// The team panel lists the live site users (same source as App Settings ▸ Members);
// the greeting is driven by the live boot user.
import { computed, watch } from "vue";
import { Button, Avatar } from "frappe-ui";
import { useOS } from "@/desktop";
import { greeting as greetingFor } from "@/config/apps";
import StatusPill from "@/components/StatusPill.vue";
import { indicatorFor } from "@/indicators/indicator";
// OsWindow feeds defineProps, so import it from the concrete module, not the @/types barrel
// (its `export *` breaks @vue/compiler-sfc's macro resolver — see summary.md gotcha).
import type { OsWindow, BuiltinSurface } from "@/surface/types";
import { windowWorkspace } from "@/surface";

const props = defineProps<{ win: OsWindow }>();
const os = useOS();
const ICON = os.DATA.ICON;
const s = computed(() => props.win.surface as BuiltinSurface);
const app = computed(() => os.DATA.APP[s.value.appId!]);

const greeting = computed(() => greetingFor(os.state.userName));
const dateLine = computed(
	() => os.clockText.value.replace(/\s\d.*$/, "") + " · " + app.value.name,
);
// Dashboard cards: the window's workspace's Desk Number Cards, valued by Desk's get_result.
// Recents: the app's recentDoctype, newest first, off the live list cache. Both load when the
// dashboard renders / the app changes.
function formatValue(value: unknown) {
	const n = Number(value);
	return isFinite(n) ? n.toLocaleString() : String(value);
}
const cards = computed(() => os.workspaceCards(s.value.appId!, windowWorkspace(props.win.id)));
const stats = computed(() =>
	cards.value.map((card) => {
		const value = os.numberCardFor(card.name).data;
		const m = os.getMeta(card.doctype);
		return {
			label: card.label,
			sub: card.doctype,
			doctype: card.doctype,
			icon: m?.icon || ICON.table,
			value: value == null ? "—" : formatValue(value),
		};
	}),
);
// Recents: the icon stays curated (identity), but the title field and the status pill come
// LIVE from the field-meta fetch (ADR-0028) — title_field and the Record-indicator spec.
const recents = computed(() => {
	const rd = app.value.recentDoctype,
		rm = os.getMeta(rd);
	if (!rm) return [];
	const live = os.fieldMetaFor(rd).data;
	const titleField = live?.title_field || "name";
	return (os.listFor(rd).data || []).slice(0, 6).map((r) => ({
		title: r[titleField] || r.name,
		sub: rd + " · " + r.name,
		icon: rm.icon,
		indicator: indicatorFor(r, live?.indicator),
		when: (r.modified || "").slice(0, 10),
		name: r.name,
		rd,
	}));
});
const actions = computed(() =>
	os.defaultWorkspaceDoctypes(app.value.id).slice(0, 4).map((dt) => ({ label: "New " + dt, dt })),
);
// Live site users, excluding the framework's built-in accounts. No presence dot yet —
// presenceFor() is still a stub (see deferred-hardcoded inventory), so we show none
// rather than fake one.
const TEAM_CAP = 5;
const team = computed(() =>
	(os.listFor("User").data || [])
		.filter((u) => u.enabled !== 0 && u.name !== "Administrator" && u.name !== "Guest")
		.slice(0, TEAM_CAP)
		.map((u) => ({
			name: u.full_name || u.name,
			role: u.role_profile || "Member",
			image: u.user_image,
		})),
);
watch(
	cards,
	() => {
		cards.value.forEach((card) => os.loadNumberCard(card));
		if (app.value.recentDoctype) {
			os.loadList(app.value.recentDoctype);
			os.loadFieldMeta(app.value.recentDoctype);
		}
		os.loadList("User");
	},
	{ immediate: true },
);
</script>

<template>
	<div class="flex-1 overflow-auto px-[30px] pb-[34px] pt-[26px]">
		<div class="mb-[3px] text-[12px] text-ink-gray-5">{{ dateLine }}</div>
		<div class="mb-[22px] text-[23px] font-semibold tracking-[-0.01em] text-ink-gray-9">
			{{ greeting }}
		</div>
		<div v-if="stats.length" class="mb-6 grid grid-cols-4 gap-[14px]">
			<div
				v-for="(st, i) in stats"
				:key="i"
				class="flex cursor-pointer flex-col gap-[9px] rounded-[11px] border border-outline-gray-2 bg-surface-base px-4 py-[15px] shadow-[var(--shadow-sm)]"
				@click="os.openList(win.id, st.doctype)"
			>
				<div class="flex items-center justify-between">
					<span class="text-[12px] text-ink-gray-6">{{ st.label }}</span>
					<span :class="st.icon" class="size-[15px] text-ink-gray-4"></span>
				</div>
				<div
					class="text-[27px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink-gray-9"
				>
					{{ st.value }}
				</div>
				<div class="text-[11.5px] text-ink-gray-5">{{ st.sub }}</div>
			</div>
		</div>
		<div class="grid gap-[18px] [grid-template-columns:1.6fr_1fr]">
			<div class="overflow-hidden rounded-[11px] border border-outline-gray-2 bg-surface-base">
				<div
					class="flex items-center justify-between border-b border-outline-gray-1 px-4 py-[13px]"
				>
					<span class="text-[13px] font-semibold text-ink-gray-8">Recent activity</span>
					<span class="inline-flex items-center gap-1.5 text-[11px] text-ink-green-7"
						><span class="h-1.5 w-1.5 rounded-full bg-surface-green-5"></span>Live</span
					>
				</div>
				<div
					v-for="(r, i) in recents"
					:key="i"
					class="flex cursor-pointer items-center gap-2.5 border-b border-outline-gray-1 px-4 py-2.5"
					@click="os.openRecordInline(win.id, r.rd, r.name)"
				>
					<span
						class="inline-flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-6 bg-surface-gray-2 text-ink-gray-6"
						><span :class="r.icon" class="size-[15px]"></span
					></span>
					<div class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span
							class="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium text-ink-gray-8"
							>{{ r.title }}</span
						>
						<span
							class="overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] text-ink-gray-5"
							>{{ r.sub }}</span
						>
					</div>
					<StatusPill v-if="r.indicator" :value="r.indicator.label" :theme="r.indicator.color" />
					<span class="w-14 flex-shrink-0 text-right text-[11px] text-ink-gray-4">{{
						r.when
					}}</span>
				</div>
			</div>
			<div class="flex flex-col gap-4">
				<div
					class="rounded-[11px] border border-outline-gray-2 bg-surface-base px-4 py-[14px]"
				>
					<div class="mb-[11px] text-[13px] font-semibold text-ink-gray-8">Create</div>
					<div class="flex flex-col gap-2">
						<Button
							v-for="(ac, i) in actions"
							:key="i"
							variant="subtle"
							size="md"
							class="!justify-start"
							:label="ac.label"
							@click="os.openList(win.id, ac.dt)"
						>
							<template #prefix
								><span class="lucide-plus size-[14px]"></span
							></template>
						</Button>
					</div>
				</div>
				<div
					class="flex-1 rounded-[11px] border border-outline-gray-2 bg-surface-base px-4 py-[14px]"
				>
					<div class="mb-[11px] text-[13px] font-semibold text-ink-gray-8">Your team</div>
					<div class="flex flex-col gap-3">
						<div
							v-for="(tm, i) in team"
							:key="i"
							class="flex items-center gap-2.5"
						>
							<Avatar :image="tm.image" :label="tm.name" size="sm" />
							<div class="flex min-w-0 flex-col">
								<span
									class="overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] text-ink-gray-8"
									>{{ tm.name }}</span
								><span class="text-[11px] text-ink-gray-4">{{ tm.role }}</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>
