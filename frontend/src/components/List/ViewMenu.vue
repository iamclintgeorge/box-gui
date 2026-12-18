<script setup lang="ts">
// The list's saved views: named filters, sort and columns, kept on the box. The button names the view the
// list shows now, which is the one whose layout matches, so changing a filter leaves the view by itself.
import { computed, ref } from 'vue'
import { Button, dialog, toast } from 'frappe-ui'
import OSDropdown from '@/components/OSDropdown.vue'
import { call, callPost } from '@/data/api'
import { matchingView, type ListLayout, type SavedView } from './saved-views'

const props = defineProps<{ doctype: string; layout: ListLayout; isDefault: boolean }>()
const emit = defineEmits<{ open: [ListLayout]; reset: [] }>()

const views = ref<SavedView[]>([])
void call('box_gui.get_views', { doctype: props.doctype }).then((saved) => { views.value = saved ?? [] }, () => {})
const current = computed(() => matchingView(views.value, props.layout))
const label = computed(() => current.value?.name ?? (props.isDefault ? 'All' : 'Custom'))

async function save(name: string) {
  views.value = await callPost('box_gui.save_view', { doctype: props.doctype, name, layout: props.layout })
}
function askName() {
  dialog.prompt({
    title: 'Save view', message: 'Keeps the filters, sort and columns as they are now.', confirmLabel: 'Save',
    fields: [{ name: 'name', label: 'Name', required: true }],
    onConfirm: ({ values }: { values: { name: string } }) => save(values.name.trim()),
  })
}
async function remove(name: string) {
  try {
    views.value = await callPost('box_gui.delete_view', { doctype: props.doctype, name })
  } catch (e) {
    toast.error((e as Error).message)
  }
}

const options = computed(() => [
  {
    group: 'views', hideLabel: true,
    items: [
      { label: 'All', icon: 'lucide-list', selected: props.isDefault, onClick: () => emit('reset') },
      ...views.value.map((view) => ({ label: view.name, icon: 'lucide-bookmark', selected: view === current.value, onClick: () => emit('open', view.layout) })),
    ],
  },
  {
    group: 'change', hideLabel: true,
    items: [
      { label: 'Save as new view…', icon: 'lucide-plus', onClick: askName },
      ...(current.value ? [{ label: `Delete “${current.value.name}”`, icon: 'lucide-trash-2', theme: 'red', onClick: () => remove(current.value!.name) }] : []),
    ],
  },
])
</script>

<template>
  <OSDropdown :options="options" placement="bottom-start">
    <Button icon-left="lucide-bookmark" icon-right="lucide-chevron-down" :label="label" />
  </OSDropdown>
</template>
