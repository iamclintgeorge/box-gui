<script setup lang="ts">
import { EmailComposerHost } from '@framework/ui'
import { useOS } from '@/desktop'
import { emailSent } from './email-writer'

const os = useOS()
const openRecord = (doctype: string, name: string) => void os.openRecordGlobal(doctype, name)
</script>

<template>
  <EmailComposerHost :on-sent="emailSent" :open-record="openRecord" />
</template>
