<script setup lang="ts">
// Set one field on every selected record.
import { computed, ref, watch } from 'vue'
import { Button, Dialog, ErrorMessage, FormControl, Select } from 'frappe-ui'
import { useOS } from '@/desktop'
import { editableFields, valueFor } from './bulk-edit'

const props = defineProps<{ doctype: string; names: string[] }>()
const emit = defineEmits<{ close: [] }>()
const os = useOS()

const fields = computed(() => editableFields(os.fieldMetaFor(props.doctype).data?.fields ?? []))
const fieldname = ref('')
const value = ref<string | boolean>('')
const field = computed(() => fields.value.find((f) => f.fieldname === fieldname.value))
watch(fieldname, () => { value.value = field.value?.fieldtype === 'Check' ? false : '' })

const open = computed({ get: () => props.names.length > 0, set: (isOpen) => { if (!isOpen) emit('close') } })
const busy = ref(false)
const error = ref('')
async function apply() {
  if (!field.value) return
  busy.value = true
  error.value = ''
  try {
    await os.bulkUpdate(props.doctype, props.names, { [field.value.fieldname]: valueFor(field.value, value.value) })
    emit('close')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
const TYPES: Record<string, string> = { Check: 'checkbox', Select: 'select', Date: 'date', Datetime: 'datetime', Int: 'number', Float: 'number', Currency: 'number', Percent: 'number', 'Small Text': 'textarea', Text: 'textarea' }
</script>

<template>
  <Dialog v-model:open="open" :title="`Edit ${names.length} ${names.length === 1 ? 'record' : 'records'}`" size="sm">
    <form id="bulk-edit" class="space-y-4" @submit.prevent="apply">
      <Select v-model="fieldname" label="Field" placeholder="Choose a field" :options="fields.map((f) => ({ label: f.label, value: f.fieldname }))" />
      <FormControl v-if="field" :key="fieldname" v-model="value" :type="TYPES[field.fieldtype] ?? 'text'" label="New value"
        :options="field.fieldtype === 'Select' ? field.choices : undefined" :description="field.fieldtype === 'Check' ? undefined : 'Leave it empty to clear the field'" />
      <ErrorMessage v-if="error" :message="error" />
    </form>
    <template #actions>
      <div class="flex justify-end gap-2">
        <Button label="Cancel" @click="open = false" />
        <Button type="submit" form="bulk-edit" variant="solid" label="Update" :loading="busy" :disabled="!field" />
      </div>
    </template>
  </Dialog>
</template>
