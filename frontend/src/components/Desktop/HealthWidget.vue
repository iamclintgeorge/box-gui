<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { Progress } from 'frappe-ui'
import { percent, sizeText, system, watchSystem } from '@/box/system'

defineOptions({ inheritAttrs: false })
onBeforeUnmount(watchSystem(15_000))
const rows = computed(() => {
  const m = system.metrics
  if (!m) return []
  return [
    { label: 'Processor', value: Math.round(m.cpu_percent ?? 0), detail: `${Math.round(m.cpu_percent ?? 0)}%` },
    { label: 'Memory', value: percent(m.memory), detail: `${percent(m.memory)}%` },
    { label: 'Storage', value: percent(m.disk), detail: `${sizeText((m.disk.total ?? 0) - (m.disk.used ?? 0))} free` },
  ]
})
</script>

<template>
  <h2 class="mb-3 text-sm-medium text-ink-gray-6">Box health</h2>
  <div v-if="rows.length" class="space-y-3.5">
    <div v-for="row in rows" :key="row.label">
      <div class="mb-1.5 flex justify-between text-sm"><span>{{ row.label }}</span><span class="tabular-nums text-ink-gray-5">{{ row.detail }}</span></div>
      <Progress :value="row.value" size="sm" />
    </div>
  </div>
  <p v-else class="text-p-sm text-ink-gray-5">Pilot isn't answering.</p>
</template>
