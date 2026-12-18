<script setup lang="ts">
// The user's open to-dos, the ones due first at the top.
import { onBeforeUnmount, ref } from 'vue'
import { useOS } from '@/desktop'
import { getBoot } from '@/data/boot'
import { getList } from '@/data/api'
import { asText, toDateKey } from '@/applets/MyTodos/todo-groups'
import type { FrappeDoc } from '@/types'

defineOptions({ inheritAttrs: false })
const REFRESH_MS = 60_000
const os = useOS()
const rows = ref<FrappeDoc[] | null>(null)
const failed = ref(false)

async function load() {
  if (document.hidden) return
  try {
    const { user } = await getBoot()
    rows.value = await getList('ToDo', { filters: { allocated_to: user ?? '', status: 'Open' }, fields: ['name', 'description', 'date'], order_by: 'date asc', limit: 5 })
    failed.value = false
  } catch {
    failed.value = true
  }
}
void load()
const timer = setInterval(load, REFRESH_MS)
onBeforeUnmount(() => clearInterval(timer))

const isLate = (row: FrappeDoc) => !!row.date && row.date.slice(0, 10) < toDateKey(new Date())
const dueText = (row: FrappeDoc) => (row.date ? new Date(row.date.slice(0, 10) + 'T00:00').toLocaleDateString([], { day: 'numeric', month: 'short' }) : '')
</script>

<template>
  <button type="button" class="mb-1.5 cursor-pointer text-sm-medium text-ink-gray-6" @click="os.openListGlobal('ToDo')">My to-dos</button>
  <ul v-if="rows?.length" class="-mx-1.5">
    <li v-for="row in rows" :key="row.name">
      <button type="button" class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-4 px-1.5 text-left text-sm hover:bg-surface-gray-2" @click="os.openRecordGlobal('ToDo', row.name)">
        <span class="min-w-0 flex-1 truncate">{{ asText(row.description) || row.name }}</span>
        <span class="flex-shrink-0 text-xs" :class="isLate(row) ? 'text-ink-red-5' : 'text-ink-gray-5'">{{ dueText(row) }}</span>
      </button>
    </li>
  </ul>
  <p v-else-if="failed" class="text-p-sm text-ink-gray-5">The site's to-dos can't be read.</p>
  <p v-else-if="rows" class="text-p-sm text-ink-gray-5">Nothing open. Well done.</p>
</template>
