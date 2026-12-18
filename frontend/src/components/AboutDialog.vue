<script setup lang="ts">
// The About-this-workspace dialog (ADR-0039 rule 1 — About is a real dialog, not a noop), driven by
// `state.aboutOpen`. To the person at the screen the whole box is one product, Frappe Box OS; the
// parts it is made of are listed with their versions.
import FrappeMark from "@/box/FrappeMark.vue";
import { getVersions } from "@/box/session";
import { computed, ref, watch } from "vue";
import { Dialog } from "frappe-ui";
import AppIconTile from "./AppIconTile.vue";
import { useOS } from "@/desktop";
import { useRegistry } from "@/registry";
import { getBoot } from "@/data/boot";

const os = useOS();

// Open whenever the flag is set; closing the dialog by any means (backdrop/Escape/×) clears it.
const open = computed({
	get: () => os.state.aboutOpen,
	set: (v) => { if (!v) os.closeAbout(); },
});

const apps = computed(() => useRegistry().apps());
const sitename = ref("");
const versions = ref<{ name: string; version: string | null }[]>([]);

// Read on each opening: Pilot and Harbor can be updated while the desktop stays open for weeks.
watch(open, async (isOpen) => {
	if (!isOpen) return;
	const [boot, parts] = await Promise.all([getBoot().catch(() => null), getVersions().catch(() => [])]);
	sitename.value = boot?.sitename ?? "";
	versions.value = boot?.version ? [...parts, { name: "Frappe Framework", version: boot.version }] : parts;
});

// Pilot writes its version as "v1.0.0", the others without the "v".
const versionText = (version: string | null) => version?.replace(/^v(?=\d)/, "") ?? "Not available";
</script>

<template>
	<Dialog v-model:open="open" title="About this workspace" size="sm">
		<div class="flex flex-col items-center gap-1.5 text-center">
			<FrappeMark class="mb-1 h-12 w-12 text-ink-gray-9" />
			<div class="text-lg font-semibold text-ink-gray-9">Frappe Box OS</div>
			<div v-if="sitename" class="text-sm text-ink-gray-5">{{ sitename }}</div>
		</div>
		<dl v-if="versions.length" class="mt-5 flex flex-col gap-2 border-t border-outline-gray-2 pt-4 text-sm">
			<div v-for="part in versions" :key="part.name" class="flex justify-between gap-4">
				<dt class="text-ink-gray-6">{{ part.name }}</dt>
				<dd class="text-ink-gray-8">{{ versionText(part.version) }}</dd>
			</div>
		</dl>
		<div class="mt-4 border-t border-outline-gray-2 pt-4">
			<div class="mb-2.5 text-sm font-medium text-ink-gray-7">Installed apps</div>
			<ul class="flex max-h-[200px] flex-col gap-2 overflow-y-auto">
				<li v-for="app in apps" :key="app.id" class="flex items-center gap-2 text-sm text-ink-gray-7">
					<AppIconTile :size="20" radius="rounded-[5px]" glyph="size-[11px]" shadow="none" :logo="app.logo" :label="app.name" />
					<span class="truncate">{{ app.name }}</span>
				</li>
			</ul>
		</div>
	</Dialog>
</template>
