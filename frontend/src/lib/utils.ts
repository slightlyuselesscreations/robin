import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** The first of this month at local midnight. Nothing dated before it is shown but in search. */
export function monthStart(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1)
}

/**
 * Whether something came out before the first of this month: a YYYY-MM-DD day, or a release
 * timestamp in seconds read as its UTC day. Search finds it, to favourite who made it, and
 * nothing offers to monitor it. Undated never is.
 */
export function outBeforeMonth(when: string | number | null): boolean {
  if (when === null) return false
  if (typeof when === 'string') return new Date(`${when.slice(0, 10)}T00:00:00`) < monthStart()
  const utc = new Date(when * 1000)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()) < monthStart()
}

/**
 * Whether a game can be monitored: coming, or out and on PC with Prowlarr set, to be grabbed
 * once a clean release is listed.
 */
export function gameMonitorable(
  released: number | null,
  platforms: string[],
  prowlarrReady: boolean,
): boolean {
  return !outBeforeMonth(released) || (prowlarrReady && platforms.includes('PC'))
}

/** Whether a day, YYYY-MM-DD, is today or ahead. Undated never is. */
export function ahead(day: string | null): boolean {
  return day !== null && day.slice(0, 10) >= isoDay(new Date())
}

/** A YYYY-MM-DD as the local calendar day it names. */
export function localDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Whole days from today to a day, negative once it is past. */
export function daysTo(day: Date): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((day.getTime() - today.getTime()) / 86_400_000)
}

/** Days to a release in words. Past ones count back. */
export function countdown(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  return days > 0 ? `${days} days` : `${-days} days ago`
}

/** A day written out, Thursday, December 31. */
export const longDay = (day: Date) =>
  day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

/** A day in a narrow column, Dec 31, with its year once it is most of a year off. */
export const shortDay = (day: Date) =>
  day.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: Math.abs(daysTo(day)) > 300 ? 'numeric' : undefined,
  })

/** `n` days after a day. */
export const addDays = (day: Date, n: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + n)

/**
 * Where on Home a day from `today` on is listed: this week, next week, the week after by its
 * dates, what is left of that week's month, then month by month. Weeks start on Monday.
 */
export function stretchOf(day: Date, today: Date): string {
  const month = (d: Date) => d.toLocaleDateString(undefined, { month: 'long' })
  const monday = addDays(today, -((today.getDay() + 6) % 7))
  const third = addDays(monday, 14)
  const end = addDays(monday, 20)
  if (day < addDays(monday, 7)) return 'This week'
  if (day < third) return 'Next week'
  if (day <= end) {
    const to = end.getMonth() === third.getMonth() ? '' : `${month(end)} `
    return `${month(third)} ${third.getDate()} to ${to}${end.getDate()}`
  }
  if (day.getMonth() === end.getMonth() && day.getFullYear() === end.getFullYear())
    return `Later in ${month(end)}`
  // A year on, the month alone would name two.
  return daysTo(day) > 300 ? `${month(day)} ${day.getFullYear()}` : month(day)
}

/** A local calendar day as YYYY-MM-DD. */
export function isoDay(day: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const INPUT = 'border-line-strong bg-ground'

/**
 * A chip that is on or off, and any small action that looks like one. On carries the accent.
 */
export function controlClass(active = false) {
  return cn(
    'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors max-md:h-11 max-md:px-3.5 disabled:pointer-events-none disabled:opacity-40',
    active
      ? 'border-accent bg-raised text-accent'
      : 'border-line-strong bg-raised text-ink hover:border-ink-faint',
  )
}
