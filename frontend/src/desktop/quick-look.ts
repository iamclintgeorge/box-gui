// What Quick Look is showing: a record or a file, opened with Space and closed the same way.
import { ref } from 'vue'
import type { SurfaceRef } from '@/types'

export interface RecordRef { doctype: string; name: string }
export interface FileRef { name: string; file_name: string; file_url: string | null }
export type Looked = { kind: 'record'; record: RecordRef } | { kind: 'file'; file: FileRef }

export const looked = ref<Looked | null>(null)
export const quickLook = (record: RecordRef): void => { looked.value = { kind: 'record', record } }
export const quickLookFile = (file: FileRef): void => { looked.value = { kind: 'file', file } }
export const closeQuickLook = (): void => { looked.value = null }

// The record an icon opens, or null when it opens an app or a list.
export const recordOf = (ref: SurfaceRef): RecordRef | null =>
  ref.view === 'form' && ref.doctype && ref.name ? { doctype: ref.doctype, name: ref.name } : null

export type FileKind = 'image' | 'pdf' | 'video' | 'audio' | 'text' | 'other'
const KINDS: Record<string, FileKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', avif: 'image', pdf: 'pdf',
  mp4: 'video', webm: 'video', mov: 'video', mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio',
  // Web pages are shown as their text: a page someone uploaded must not run here.
  txt: 'text', md: 'text', csv: 'text', json: 'text', log: 'text', xml: 'text', py: 'text', js: 'text', css: 'text', html: 'text', htm: 'text', yml: 'text', yaml: 'text',
}
export const fileKind = (name: string): FileKind => KINDS[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'other'
