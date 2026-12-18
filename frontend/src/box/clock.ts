// One shared clock for the lock screen and the menu bar, ticking on the minute.
import { ref } from 'vue'

export const now = ref(new Date())

function tick(): void {
  now.value = new Date()
  setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
}
tick()

// The user's clock style: 12-hour ("9:05 PM") or 24-hour ("21:05", "00:30" — never "0:30").
const twelveHour = /^h1[12]$/.test(new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hourCycle ?? '')
const TIME: Intl.DateTimeFormatOptions = twelveHour
  ? { hour: 'numeric', minute: '2-digit' }
  : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }

export const timeText = (date: Date) => date.toLocaleTimeString([], TIME)
// The lock screen's large clock, which like macOS leaves out AM/PM.
export const lockTimeText = (date: Date) =>
  new Intl.DateTimeFormat([], TIME)
    .formatToParts(date)
    .filter((part) => part.type !== 'dayPeriod')
    .map((part) => part.value)
    .join('')
    .trim()
export const dateText = (date: Date) => date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
// The menu bar clock, exactly as the original Frappe OS draws it: "Fri 12:40 AM".
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function menuBarText(date: Date): string {
  const hour = date.getHours() % 12 || 12
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${DAYS[date.getDay()]} ${hour}:${minute} ${date.getHours() >= 12 ? 'PM' : 'AM'}`
}
