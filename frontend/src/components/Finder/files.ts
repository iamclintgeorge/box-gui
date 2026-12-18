// The site's files as folders, for the Finder's Files location: Frappe's own File records.
import { reactive } from 'vue'
import { call, callPost, deleteDoc, uploadFile } from '@/data/api'

export interface SiteFile { name: string; file_name: string; file_url: string | null; is_folder: 0 | 1 | boolean; modified: string }
const API = 'frappe.core.api.file'
const PAGE = 100
export const HOME = 'Home'

export const files = reactive<{ folder: string; items: SiteFile[]; hasMore: boolean; loading: boolean; error: string }>({
  folder: HOME, items: [], hasMore: false, loading: false, error: '',
})
let asked = 0

async function show(read: () => Promise<{ files: SiteFile[]; has_more: boolean }>, keep: SiteFile[] = []): Promise<void> {
  const mine = ++asked
  files.loading = true
  files.error = ''
  try {
    const page = await read()
    if (mine !== asked) return // the user has gone to another folder
    files.items = inOrder([...keep, ...page.files.filter(Boolean)])
    files.hasMore = page.has_more
  } catch (e) {
    if (mine === asked) Object.assign(files, { items: keep, hasMore: false, error: (e as Error).message })
  } finally {
    if (mine === asked) files.loading = false
  }
}

const page = (start: number) => () => call(`${API}.get_files_in_folder`, { folder: files.folder, start, page_length: PAGE })
export function openFolder(folder: string): Promise<void> {
  if (folder !== files.folder) files.items = []
  files.folder = folder
  return show(page(0))
}
export const refreshFiles = (): Promise<void> => show(page(0))
export const loadMoreFiles = (): Promise<void> => show(page(files.items.length), files.items)
export const searchFiles = (text: string): Promise<void> =>
  show(async () => ({ files: await call(`${API}.get_files_by_search_text`, { text }), has_more: false }))

export async function addFolder(name: string): Promise<void> {
  await callPost(`${API}.create_new_folder`, { file_name: name, folder: files.folder })
  await refreshFiles()
}
// One after the other, so a failure says which file it was. The ones before it stay.
export async function addFiles(list: File[]): Promise<void> {
  try {
    for (const file of list) await uploadFile(file, files.folder).catch((e) => { throw new Error(`${file.name}: ${e.message}`) })
  } finally {
    await refreshFiles()
  }
}
export async function removeFiles(items: SiteFile[]): Promise<void> {
  try {
    for (const item of items) await deleteDoc('File', item.name)
  } finally {
    await refreshFiles()
  }
}

// Folders first, then by name.
export function inOrder(items: SiteFile[]): SiteFile[] {
  return [...items].sort((a, b) => Number(!!b.is_folder) - Number(!!a.is_folder) || a.file_name.localeCompare(b.file_name, undefined, { numeric: true }))
}

// "Home/Contracts/2026" as steps. A folder's name is its whole path.
export function stepsOf(folder: string): { label: string; folder: string }[] {
  const parts = folder.split('/')
  return parts.map((part, i) => ({ label: part === HOME && i === 0 ? 'Files' : part, folder: parts.slice(0, i + 1).join('/') }))
}
