<script setup lang="ts">
// A preview of the record on Frappe's print page, with Print and Download PDF.
import { computed, ref } from 'vue'
import { Button, Dialog } from 'frappe-ui'
import { pdfUrl, printing, printPageUrl } from './print'

const frame = ref<HTMLIFrameElement | null>(null)
const open = computed({
  get: () => !!printing.value,
  set: (isOpen) => { if (!isOpen) printing.value = null },
})
const print = () => frame.value?.contentWindow?.print()
</script>

<template>
  <Dialog v-model:open="open" :title="`Print ${printing?.name ?? ''}`" size="4xl">
    <iframe
      v-if="printing"
      ref="frame"
      :src="printPageUrl(printing)"
      title="Print preview"
      class="h-[62vh] w-full rounded-5 border border-outline-gray-2 bg-white"
    ></iframe>
    <template #actions>
      <div class="flex justify-end gap-2">
        <Button v-if="printing" label="Download PDF" :link="pdfUrl(printing)" />
        <Button label="Print" variant="solid" icon-left="lucide-printer" @click="print" />
      </div>
    </template>
  </Dialog>
</template>
