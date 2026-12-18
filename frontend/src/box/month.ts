// The days a month calendar shows: whole weeks, starting on the user's first day of the week.
export interface CalendarDay { date: Date; inMonth: boolean; isToday: boolean }

export function monthDays(shown: Date, today: Date, firstDay = firstDayOfWeek()): CalendarDay[] {
  const [year, month] = [shown.getFullYear(), shown.getMonth()]
  const lead = (new Date(year, month, 1).getDay() - firstDay + 7) % 7
  const weeks = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7)
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = new Date(year, month, 1 - lead + i)
    return { date, inMonth: date.getMonth() === month, isToday: date.toDateString() === today.toDateString() }
  })
}

// 0 is Sunday. Not every browser can say, and then the week starts on Monday.
export function firstDayOfWeek(): number {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } }
  return (locale.getWeekInfo?.() ?? locale.weekInfo ?? { firstDay: 1 }).firstDay % 7
}
