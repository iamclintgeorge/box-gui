// The machine as the desktop shows it: its load, and its sound, network and screen where Box GUI is
// allowed to control them. Loaded while something that shows it is open.
import { reactive } from 'vue'
import { state } from '@/desktop/state'
import { boxApi } from './session'

interface Use { used: number | null; total: number | null }
export interface Metrics { cpu_percent: number | null; memory: Use; disk: Use }
export interface Volume { level: number; muted: boolean }
export interface Network { kind: 'ethernet' | 'wifi' | null; name: string | null; has_wifi: boolean }
export interface WifiNetwork { name: string; signal: number; secure: boolean; connected: boolean }
export interface Screen { name: string; mode: string | null; modes: string[]; scale: number; scales: number[] }
interface HostStatus { power: boolean; volume: Volume | null; network: Network | null; display: Screen | null }
export interface Updates { pilot: boolean; apps: string[] }
export type PowerAction = 'restart' | 'shutdown' | 'sleep'

const NO_HOST: HostStatus = { power: false, volume: null, network: null, display: null }
export const system = reactive<{ metrics: Metrics | null; host: HostStatus }>({ metrics: null, host: NO_HOST })

export async function loadSystem(): Promise<void> {
  const latest = await boxApi<{ metrics: Metrics | null; host: HostStatus }>('GET', '/system').catch(() => null)
  if (!latest) return
  Object.assign(system, latest)
  state.canPower = latest.host.power
}

// Keep it current until the returned function is called.
export function watchSystem(everyMs = 4000): () => void {
  void loadSystem()
  const timer = setInterval(loadSystem, everyMs)
  return () => clearInterval(timer)
}

export async function setVolume(volume: Volume): Promise<void> {
  system.host.volume = volume
  system.host.volume = await boxApi<Volume>('PUT', '/host/volume', volume)
}

export const wifiNetworks = (rescan = false): Promise<WifiNetwork[]> => boxApi('GET', `/host/wifi${rescan ? '?rescan=1' : ''}`)
export async function joinWifi(name: string, password: string): Promise<void> {
  system.host.network = await boxApi<Network>('PUT', '/host/wifi', { name, password })
}

export async function setScreen(mode: string, scale: number): Promise<void> {
  system.host.display = await boxApi<Screen>('PUT', '/host/display', { mode, scale })
}

export const power = (action: PowerAction): Promise<unknown> => boxApi('POST', '/host/power', { action })

export const getUpdates = (): Promise<Updates> => boxApi('GET', '/updates')
export const checkUpdates = (): Promise<Updates> => boxApi('POST', '/updates', {}, 200_000)

export const percent = ({ used, total }: Use): number => (used && total ? Math.round((used / total) * 100) : 0)

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']
export function sizeText(bytes: number | null): string {
  if (!bytes) return '0 B'
  const power = Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** power
  return `${value >= 10 || power === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[power]}`
}
