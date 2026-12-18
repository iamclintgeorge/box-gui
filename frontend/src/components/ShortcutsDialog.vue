<script setup lang="ts">
// The keyboard shortcuts, read from the commands themselves, so an app's own appear here too. The few
// that are not commands (they need a key held down, or a pointer) are added by hand.
import { computed, ref } from 'vue'
import { Dialog, TextInput } from 'frappe-ui'
import { shortcutList } from '@/actions'
import { useOS } from '@/desktop'

const os = useOS()
const query = ref('')
const open = computed({
  get: () => os.state.shortcutsOpen,
  set: (isOpen) => { os.state.shortcutsOpen = isOpen; query.value = '' },
})
const groups = computed(() => {
  if (!open.value) return []
  const needle = query.value.trim().toLowerCase()
  return shortcutList(os)
    .map((group) => ({ ...group, items: group.items.filter((item) => `${item.label} ${item.keys}`.toLowerCase().includes(needle)) }))
    .filter((group) => group.items.length)
})
</script>

<template>
  <Dialog v-model:open="open" title="Keyboard shortcuts" size="2xl">
    <TextInput v-model="query" placeholder="Search" aria-label="Search shortcuts" autofocus>
      <template #prefix><span class="lucide-search size-4 text-ink-gray-5" aria-hidden="true"></span></template>
    </TextInput>
    <div class="mt-4 max-h-[56vh] columns-2 gap-8 overflow-y-auto">
      <section v-for="group in groups" :key="group.title" class="mb-5 break-inside-avoid">
        <h3 class="mb-1 text-sm-medium text-ink-gray-5">{{ group.title }}</h3>
        <div v-for="item in group.items" :key="item.label" class="flex items-center justify-between gap-3 py-1.5">
          <span class="text-sm text-ink-gray-8">{{ item.label }}</span>
          <kbd class="whitespace-nowrap rounded-2 border border-outline-gray-2 bg-surface-gray-2 px-1.5 py-1 font-sans text-xs text-ink-gray-6">{{ item.keys }}</kbd>
        </div>
      </section>
    </div>
    <p v-if="!groups.length" class="py-6 text-center text-sm text-ink-gray-5">No matches</p>
  </Dialog>
</template>
