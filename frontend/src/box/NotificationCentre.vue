<script setup lang="ts">
// Under the clock: today's month, and the notifications.
import { computed, onMounted } from 'vue'
import { Button } from 'frappe-ui'
import { agoText, loadNotifications, markAllRead, notifications, openNotification, unreadCount } from './notifications'
import type { BoxNotification } from './notifications'
import { closePanel } from './menu-panels'
import MenuPanel from './MenuPanel.vue'
import MonthCalendar from './MonthCalendar.vue'
import { useOS } from '@/desktop'

const os = useOS()
onMounted(loadNotifications)
const quiet = computed(() => os.state.preferences.doNotDisturb)

function open(item: BoxNotification) {
  closePanel()
  openNotification(item)
}
</script>

<template>
  <MenuPanel label="Calendar and notifications">
    <MonthCalendar />
    <div class="mt-3 flex h-8 items-center border-t border-outline-gray-1 pt-3">
      <h2 class="flex-1 px-1 text-sm-medium text-ink-gray-8">Notifications</h2>
      <Button v-if="unreadCount" variant="ghost" label="Mark all as read" @click="markAllRead" />
    </div>
    <p v-if="quiet" class="px-1 pt-1 text-p-xs text-ink-gray-5">Do not disturb is on. New ones are kept here.</p>
    <ul v-if="notifications.length" class="mt-2 space-y-0.5">
      <li v-for="item in notifications" :key="item.id">
        <button type="button" class="flex w-full cursor-pointer gap-2.5 rounded-5 px-2 py-2 text-left hover:bg-surface-gray-2" @click="open(item)">
          <span class="mt-1.5 size-1.5 flex-shrink-0 rounded-full" :class="item.unread ? (item.isProblem ? 'bg-surface-red-7' : 'bg-surface-blue-7') : 'bg-transparent'"></span>
          <span class="min-w-0 flex-1">
            <span class="line-clamp-2 text-p-sm text-ink-gray-8" :class="{ 'font-medium': item.unread }">{{ item.title }}</span>
            <span v-if="item.message" class="line-clamp-2 text-p-xs text-ink-gray-5">{{ item.message }}</span>
          </span>
          <span class="flex-shrink-0 pt-1 text-xs text-ink-gray-5">{{ agoText(item.at) }}</span>
        </button>
      </li>
    </ul>
    <div v-else class="flex flex-col items-center gap-2 py-8 text-center">
      <span class="lucide-bell size-5 text-ink-gray-4" aria-hidden="true"></span>
      <p class="text-sm text-ink-gray-5">You're all caught up</p>
    </div>
  </MenuPanel>
</template>
