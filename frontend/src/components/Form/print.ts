// The record being printed. PrintDialog shows Frappe's own print page for it, because the box's screen
// has no browser tabs to open that page in.
import { ref } from 'vue'

export const printing = ref<{ doctype: string; name: string } | null>(null)

export function printRecord(doctype: string, name: string): void {
  printing.value = { doctype, name }
}

const query = (record: { doctype: string; name: string }) => new URLSearchParams(record).toString()
export const printPageUrl = (record: { doctype: string; name: string }): string => `/printview?${query(record)}`
export const pdfUrl = (record: { doctype: string; name: string }): string =>
  `/api/method/frappe.utils.print_format.download_pdf?${query(record)}`
