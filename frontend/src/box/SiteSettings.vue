<script setup lang="ts">
// Settings ▸ Site: which of this box's sites the desktop shows. Its apps appear directly in the dock
// and on the desktop; the site itself is never an icon. Changing it reloads the desktop.
import { computed, onMounted, ref } from "vue";
import { Select } from "frappe-ui";
import { getSettings, setDefaultSite } from "./session";
import type { BoxSettings } from "./session";

const settings = ref<BoxSettings | null>(null);
const message = ref("");
const options = computed(() => (settings.value?.sites ?? []).map((site) => ({ label: site.name, value: site.name })));
const needsFrappeOS = computed(() => {
	const site = settings.value?.sites.find((s) => s.name === settings.value?.default_site);
	return !!site && !site.has_frappe_os;
});

onMounted(async () => {
	try {
		settings.value = await getSettings();
	} catch (error) {
		message.value = (error as Error).message;
	}
});

async function choose(site: string) {
	if (site === settings.value?.default_site) return;
	message.value = "";
	try {
		await setDefaultSite(site);
		window.location.assign("/os/");
	} catch (error) {
		message.value = (error as Error).message;
	}
}
</script>

<template>
	<div class="px-[22px] py-5">
		<div class="flex items-center gap-3 py-[11px]">
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="text-[13px] text-ink-gray-8">Default site</span>
				<span class="text-[11.5px] text-ink-gray-5">Its apps appear in the dock and on the desktop</span>
			</div>
			<Select
				v-if="settings"
				class="flex-shrink-0"
				placeholder="Choose a site"
				:options="options"
				:modelValue="settings.default_site"
				@update:modelValue="choose"
			/>
		</div>
		<p v-if="needsFrappeOS" class="text-[11.5px] text-ink-gray-5">
			Frappe OS isn't installed on this site, so its apps open as web pages instead of native windows.
		</p>
		<p v-if="message" class="text-[11.5px] text-ink-red-6">{{ message }}</p>
	</div>
</template>
