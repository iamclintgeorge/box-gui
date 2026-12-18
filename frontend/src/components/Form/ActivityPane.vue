<script setup lang="ts">
// A record's history and discussion: who it is assigned to, its timeline, and a box to comment in.
import { ref } from 'vue'
import { toast } from 'frappe-ui'
import { ActivityTimeline, RecordCommentItem, TimelineContainer, useActivityTimeline } from '@framework/ui/ActivityTimeline'
import { CommentComposer, compactToolbar } from '@framework/ui'
import { callPost } from '@/data/api'
import { getBoot } from '@/data/boot'
import AssigneeBar from './AssigneeBar.vue'

const props = defineProps<{ doctype: string; name: string }>()
const { activities, loading, reload, paginate } = useActivityTimeline(props.doctype, props.name)

const user = ref<string | null>(null)
void getBoot().then((boot) => { user.value = boot.user })

const composer = ref<{ reset(): void } | null>(null)
const sending = ref(false)
async function comment({ body }: { body: string }) {
  if (sending.value || !body.replace(/<[^>]*>/g, '').trim()) return
  sending.value = true
  try {
    await callPost('frappe.desk.form.utils.add_comment', {
      reference_doctype: props.doctype, reference_name: props.name, content: body,
      // Required by the method, which then uses the session's own user.
      comment_email: user.value, comment_by: user.value,
    })
    composer.value?.reset()
    await reload()
  } catch (e) {
    toast.error((e as Error).message)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <AssigneeBar :doctype="doctype" :name="name" @changed="reload" />
    <TimelineContainer>
      <ActivityTimeline :activities="activities" :loading="loading" :paginate="paginate" class="px-5">
        <template #item-comment="{ activity }">
          <RecordCommentItem :comment="activity" :user="user" @changed="reload" />
        </template>
      </ActivityTimeline>
    </TimelineContainer>
    <div class="flex-shrink-0 border-t border-outline-gray-1 px-4 py-3">
      <CommentComposer ref="composer" placeholder="Write a comment" :submitting="sending" :toolbar="compactToolbar" :max-attachments="0" @submit="comment" />
    </div>
  </div>
</template>
