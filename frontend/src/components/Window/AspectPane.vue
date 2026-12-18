<script setup lang="ts">
// A form's Activities or Email pane (ADR-0018). Details renders the real OSForm, never this. The panes
// bring Frappe's timeline and rich-text editor, so they load when first opened.
import { computed, defineAsyncComponent, watchEffect } from 'vue'
import { useOS } from '@/desktop'
import type { AspectDef } from '@/surface'

const props = defineProps<{ aspect: AspectDef; doctype: string; name: string }>()
const ActivityPane = defineAsyncComponent(() => import('@/components/Form/ActivityPane.vue'))
const EmailPane = defineAsyncComponent(() => import('@/components/Form/EmailPane.vue'))
// The title bar shows the record's title and status, which the form would have loaded.
const os = useOS()
watchEffect(() => { if (props.name !== 'new' && !os.recordObj(props.doctype, props.name)) void os.loadDoc(props.doctype, props.name) })
const pane = computed(() => (props.aspect.id === 'email' ? EmailPane : ActivityPane))
</script>

<template>
  <div v-if="name === 'new'" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-center">
    <span :class="aspect.icon" class="size-6 text-ink-gray-4" aria-hidden="true"></span>
    <p class="text-sm text-ink-gray-5">Create the record first. Its {{ aspect.label.toLowerCase() }} will show here.</p>
  </div>
  <component :is="pane" v-else :key="`${doctype}/${name}`" :doctype="doctype" :name="name" />
</template>
