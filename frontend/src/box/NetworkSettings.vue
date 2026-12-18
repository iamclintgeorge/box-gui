<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button, ErrorMessage, LoadingText, Password } from 'frappe-ui'
import SettingsRow from '@/components/Settings/SettingsRow.vue'
import { joinWifi, system, wifiNetworks } from './system'
import type { WifiNetwork } from './system'

const network = computed(() => system.host.network)
const networks = ref<WifiNetwork[] | null>(null)
const asking = ref('') // the network whose password is being typed
const password = ref('')
const joining = ref('')
const error = ref('')

async function refresh(rescan = false) {
  if (!network.value?.has_wifi) return
  networks.value = null
  networks.value = await wifiNetworks(rescan).catch((e) => { error.value = e.message; return [] })
}
onMounted(refresh)

function choose(item: WifiNetwork) {
  error.value = password.value = ''
  if (item.connected) return
  if (item.secure) asking.value = item.name
  else void join(item.name)
}
async function join(name: string) {
  joining.value = name
  error.value = ''
  try {
    await joinWifi(name, password.value)
    asking.value = password.value = ''
    await refresh()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    joining.value = ''
  }
}
const signalIcon = (signal: number) => (signal > 66 ? 'lucide-wifi' : signal > 33 ? 'lucide-wifi-high' : 'lucide-wifi-low')
</script>

<template>
  <div v-if="network" class="px-[22px] py-3">
    <SettingsRow :label="network.name ?? 'Not connected'" :description="network.kind === 'ethernet' ? 'Connected by cable' : network.kind === 'wifi' ? 'Connected by Wi-Fi' : 'This box is offline'">
      <Button v-if="network.has_wifi" label="Scan again" :loading="!networks" @click="refresh(true)" />
    </SettingsRow>
    <template v-if="network.has_wifi">
      <h3 class="mt-4 border-b border-outline-gray-1 pb-2 text-sm-medium text-ink-gray-6">Wi-Fi networks</h3>
      <LoadingText v-if="!networks" class="mt-3" :lines="3" />
      <ul v-else class="divide-y divide-outline-gray-1">
        <li v-for="item in networks" :key="item.name">
          <button type="button" class="flex h-10 w-full cursor-pointer items-center gap-2.5 text-left text-sm text-ink-gray-8" @click="choose(item)">
            <span :class="signalIcon(item.signal)" class="size-4 text-ink-gray-6" aria-hidden="true"></span>
            <span class="min-w-0 flex-1 truncate">{{ item.name }}</span>
            <span v-if="item.connected" class="text-ink-gray-5">Connected</span>
            <span v-else-if="item.secure" class="lucide-lock size-3.5 text-ink-gray-4" aria-label="Needs a password"></span>
          </button>
          <form v-if="asking === item.name" class="flex items-end gap-2 pb-3" @submit.prevent="join(item.name)">
            <Password v-model="password" class="flex-1" label="Password" autofocus />
            <Button label="Cancel" @click="asking = ''" />
            <Button type="submit" variant="solid" label="Join" :loading="joining === item.name" :disabled="!password" />
          </form>
        </li>
        <li v-if="!networks.length" class="py-6 text-center text-sm text-ink-gray-5">No networks in range</li>
      </ul>
    </template>
    <ErrorMessage v-if="error" class="mt-3" :message="error" />
  </div>
</template>
