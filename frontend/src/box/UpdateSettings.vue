<script setup lang="ts">
// What can be updated. Installing is Pilot's job: its window shows the progress and any problem.
import { computed, onMounted, ref } from 'vue'
import { Button, ErrorMessage } from 'frappe-ui'
import { useOS } from '@/desktop'
import SettingsRow from '@/components/Settings/SettingsRow.vue'
import { checkUpdates, getUpdates } from './system'
import type { Updates } from './system'

const os = useOS()
const updates = ref<Updates | null>(null)
const checking = ref(false)
const error = ref('')

async function load(read: () => Promise<Updates>) {
  checking.value = true
  error.value = ''
  try {
    updates.value = await read()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    checking.value = false
  }
}
onMounted(() => load(getUpdates))
const names = computed(() => [...(updates.value?.pilot ? ['Pilot'] : []), ...(updates.value?.apps ?? [])])
</script>

<template>
  <div class="px-[22px] py-3">
    <SettingsRow
      :label="names.length ? `${names.length} ${names.length === 1 ? 'update' : 'updates'} ready` : 'No known updates'"
      :description="names.length ? names.join(', ') : 'Check to ask the update servers now'"
    >
      <Button label="Check now" :loading="checking" @click="load(checkUpdates)" />
      <Button v-if="names.length" variant="solid" label="Open Pilot" @click="os.openApp('box-pilot')" />
    </SettingsRow>
    <ErrorMessage v-if="error" :message="error" />
  </div>
</template>
