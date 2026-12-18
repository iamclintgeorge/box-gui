<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from 'frappe-ui'
import { dateText, now } from './clock'
import { monthDays } from './month'

const months = ref(0) // away from this month
const shown = computed(() => new Date(now.value.getFullYear(), now.value.getMonth() + months.value, 1))
const days = computed(() => monthDays(shown.value, now.value))
const weekdays = computed(() => days.value.slice(0, 7).map(({ date }) => date.toLocaleDateString([], { weekday: 'narrow' })))
const title = computed(() => shown.value.toLocaleDateString([], { month: 'long', year: 'numeric' }))
</script>

<template>
  <div>
    <div class="px-1 text-lg-semibold text-ink-gray-9">{{ dateText(now) }}</div>
    <div class="mt-2 flex items-center gap-1">
      <button type="button" class="flex-1 cursor-pointer px-1 text-left text-sm text-ink-gray-6" title="Back to today" @click="months = 0">{{ title }}</button>
      <Button variant="ghost" icon="lucide-chevron-left" aria-label="Previous month" @click="months -= 1" />
      <Button variant="ghost" icon="lucide-chevron-right" aria-label="Next month" @click="months += 1" />
    </div>
    <div class="mt-1 grid grid-cols-7 text-center text-xs tabular-nums">
      <span v-for="(day, i) in weekdays" :key="i" class="py-1.5 text-ink-gray-5">{{ day }}</span>
      <span
        v-for="day in days"
        :key="day.date.getTime()"
        class="mx-auto grid size-7 place-items-center rounded-full"
        :class="day.isToday ? 'bg-surface-gray-10 text-ink-base' : day.inMonth ? 'text-ink-gray-8' : 'text-ink-gray-4'"
        :aria-current="day.isToday ? 'date' : undefined"
      >{{ day.date.getDate() }}</span>
    </div>
  </div>
</template>
