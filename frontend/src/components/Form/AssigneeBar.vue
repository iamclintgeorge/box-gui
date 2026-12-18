<script setup lang="ts">
// Who the record is assigned to, with adding and removing. An assignment is a To-do for that person.
import { ref } from 'vue'
import { Avatar, Button, dialog, toast } from 'frappe-ui'
import { callFor, callPost, getList } from '@/data/api'

const props = defineProps<{ doctype: string; name: string }>()
const emit = defineEmits<{ changed: [] }>()
const MOST_USERS = 200

interface Person { id: string; label: string; image?: string }
const assigned = ref<string[]>([])
const people = ref(new Map<string, Person>())
const person = (id: string): Person => people.value.get(id) ?? { id, label: id }

async function load() {
  const info = await callFor('docinfo', 'frappe.desk.form.load.get_docinfo', { doctype: props.doctype, name: props.name }).catch(() => null)
  assigned.value = ((info?.assignments ?? []) as { owner: string }[]).map((row) => row.owner)
}
async function loadPeople() {
  const users = await getList('User', { filters: { enabled: '1', user_type: 'System User' }, fields: ['name', 'full_name', 'user_image'], order_by: 'full_name asc', limit: MOST_USERS }).catch(() => [])
  people.value = new Map(users.map((user) => [user.name, { id: user.name, label: user.full_name || user.name, image: user.user_image }]))
}
void load()
void loadPeople()

async function change(task: () => Promise<unknown>) {
  await task()
  await load()
  emit('changed')
}
const remove = (id: string) =>
  change(() => callPost('frappe.desk.form.assign_to.remove', { doctype: props.doctype, name: props.name, assign_to: id })).catch((e) => toast.error(e.message))

function assign() {
  const options = [...people.value.values()].filter((p) => !assigned.value.includes(p.id)).map((p) => ({ label: p.label, value: p.id }))
  dialog.prompt({
    title: 'Assign',
    confirmLabel: 'Assign',
    fields: [
      { name: 'user', label: 'To', type: 'combobox', options, required: true },
      { name: 'note', label: 'Note', type: 'textarea' },
    ],
    onConfirm: ({ values }: { values: { user: string; note: string } }) =>
      change(() => callPost('frappe.desk.form.assign_to.add', { args: { doctype: props.doctype, name: props.name, assign_to: [values.user], description: values.note } })),
  })
}
</script>

<template>
  <div class="flex min-h-11 flex-shrink-0 flex-wrap items-center gap-2 border-b border-outline-gray-1 px-5 py-2">
    <span class="text-sm text-ink-gray-5">{{ assigned.length ? 'Assigned to' : 'Not assigned' }}</span>
    <span v-for="id in assigned" :key="id" class="flex items-center gap-1.5 rounded-full bg-surface-gray-2 py-1 pl-1 pr-1.5 text-sm text-ink-gray-8">
      <Avatar :label="person(id).label" :image="person(id).image" size="sm" />{{ person(id).label }}
      <button type="button" class="grid size-4 cursor-pointer place-items-center rounded-full hover:bg-surface-gray-4" :aria-label="`Remove ${person(id).label}`" @click="remove(id)">
        <span class="lucide-x size-3" aria-hidden="true"></span>
      </button>
    </span>
    <Button variant="ghost" icon-left="lucide-user-plus" label="Assign" @click="assign" />
  </div>
</template>
