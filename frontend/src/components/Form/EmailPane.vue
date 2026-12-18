<script setup lang="ts">
// The emails on a record. Writing one opens Frappe's email window, which EmailWriter.vue hosts.
import { Button } from 'frappe-ui'
import { ActivityTimeline, TimelineContainer, useActivityTimeline } from '@framework/ui/ActivityTimeline'
import { openEmail } from '@framework/ui'
import { emailWriterNeeded, onEmailSent } from './email-writer'
import { onBeforeUnmount } from 'vue'

const props = defineProps<{ doctype: string; name: string }>()
const { activities, loading, reload, paginate } = useActivityTimeline(props.doctype, props.name, ['email'])
onBeforeUnmount(onEmailSent(reload))

function write() {
  emailWriterNeeded.value = true
  openEmail(props.doctype, props.name)
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex h-11 flex-shrink-0 items-center justify-end border-b border-outline-gray-1 px-4">
      <Button icon-left="lucide-mail-plus" label="New email" @click="write" />
    </div>
    <TimelineContainer>
      <ActivityTimeline :activities="activities" :loading="loading" :paginate="paginate" class="px-5">
        <template #empty><p class="py-10 text-center text-sm text-ink-gray-5">No emails on this record yet</p></template>
      </ActivityTimeline>
    </TimelineContainer>
  </div>
</template>
