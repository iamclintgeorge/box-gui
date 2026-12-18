<script setup lang="ts">
// "Set App Icon": a picture from the box or a USB drive, or a glyph on a colour for someone without
// a picture at hand.
import { computed, ref, shallowRef, watch } from "vue";
import { Button, Dialog } from "frappe-ui";
import AppIconTile from "@/components/AppIconTile.vue";
import { useRegistry } from "@/registry";
import { iconDialogApp, resetAppIcon, setAppIcon } from "./app-icon";
import { COLOURS, GLYPHS, fileIcon, glyphIcon, toPng } from "./app-icon-image";

const app = computed(() => (iconDialogApp.value ? useRegistry().app(iconDialogApp.value) : undefined));
const open = computed({
	get: () => !!app.value,
	set: (value) => {
		if (!value) iconDialogApp.value = null;
	},
});

const picture = ref(""); // the chosen file, when that is the choice
const glyph = ref("");
const colour = shallowRef(COLOURS[0]); // shallow, so it compares equal to its swatch
const busy = ref(false);
const message = ref("");
const fileInput = ref<HTMLInputElement | null>(null);

const chosen = computed(() => {
	const svg = GLYPHS.find((item) => item.name === glyph.value)?.svg;
	return svg ? glyphIcon(svg, colour.value) : picture.value;
});

watch(iconDialogApp, () => {
	picture.value = glyph.value = message.value = "";
	colour.value = COLOURS[0];
});

async function attempt(work: () => Promise<void>) {
	busy.value = true;
	message.value = "";
	try {
		await work();
	} catch (error) {
		message.value = (error as Error).message;
	} finally {
		busy.value = false;
	}
}

function choosePicture(event: Event) {
	const input = event.target as HTMLInputElement;
	const file = input.files?.[0];
	input.value = ""; // so the same file can be chosen again
	if (!file) return;
	void attempt(async () => {
		picture.value = await fileIcon(file);
		glyph.value = "";
	});
}

const save = () =>
	attempt(async () => {
		const png = await toPng(chosen.value);
		await setAppIcon(app.value!.id, png.split(",")[1]);
		open.value = false;
	});

const reset = () =>
	attempt(async () => {
		await resetAppIcon(app.value!.id);
		open.value = false;
	});
</script>

<template>
	<Dialog v-model:open="open" title="Set App Icon" size="sm">
		<div v-if="app" class="flex flex-col gap-5">
			<div class="flex items-center gap-4">
				<AppIconTile :size="64" radius="rounded-[14px]" glyph="size-[30px]" :logo="chosen || app.logo" :label="app.name" />
				<div class="flex min-w-0 flex-col items-start gap-2">
					<span class="max-w-full truncate text-base font-medium text-ink-gray-9">{{ app.name }}</span>
					<Button label="Choose a picture…" icon-left="lucide-upload" :disabled="busy" @click="fileInput?.click()" />
					<input ref="fileInput" type="file" accept="image/*" class="hidden" @change="choosePicture" />
				</div>
			</div>

			<div class="flex flex-col gap-3">
				<span class="text-sm text-ink-gray-6">Or make one</span>
				<div class="grid grid-cols-8 gap-1.5">
					<button
						v-for="item in GLYPHS"
						:key="item.name"
						type="button"
						:aria-label="item.name.replaceAll('-', ' ')"
						:aria-pressed="glyph === item.name"
						class="rounded-[10px] border-none bg-transparent p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
						:class="glyph === item.name ? 'ring-2 ring-outline-gray-4' : ''"
						@click="glyph = item.name"
					>
						<img :src="glyphIcon(item.svg, colour)" alt="" class="w-full" />
					</button>
				</div>
				<div class="flex gap-2">
					<button
						v-for="item in COLOURS"
						:key="item.name"
						type="button"
						:aria-label="item.name"
						:aria-pressed="colour === item"
						class="size-6 rounded-full border-none outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
						:class="colour === item ? 'ring-2 ring-outline-gray-4 ring-offset-2 ring-offset-surface-elevation-1' : ''"
						:style="{ background: `linear-gradient(${item.from}, ${item.to})` }"
						@click="colour = item"
					></button>
				</div>
			</div>
			<p v-if="message" class="text-sm text-ink-red-6">{{ message }}</p>
		</div>
		<template #actions>
			<div class="flex items-center gap-2">
				<Button v-if="app?.customLogo" label="Use original" variant="ghost" :disabled="busy" @click="reset" />
				<span class="flex-1"></span>
				<Button label="Cancel" @click="open = false" />
				<Button label="Set Icon" variant="solid" :loading="busy" :disabled="!chosen" @click="save" />
			</div>
		</template>
	</Dialog>
</template>
