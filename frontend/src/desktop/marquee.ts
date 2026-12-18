// Marquee selection, as in the macOS Finder: press on empty space and drag a box, and every item it
// touches is selected while you drag. The desktop and the Finder each own one Marquee; what they
// select and how they store it stays theirs.
import { shallowRef } from 'vue'

export interface Box { x: number; y: number; w: number; h: number }
interface Point { x: number; y: number }
interface Item { key: string; box: Box }

export interface MarqueeOptions {
  // The area the box is drawn in. With `scrolls`, dragging to its top or bottom scrolls it.
  area: () => HTMLElement | null
  // The attribute that marks a selectable item and holds its key.
  itemAttribute: string
  selected: () => string[]
  select: (keys: string[]) => void
  scrolls?: boolean
}

// A press that moves less than this is a click, so a shaky click draws nothing.
const THRESHOLD = 3
const SCROLL_STEP_MAX = 18
// Scrolling starts this far inside the edge: in a maximized window the pointer can't go past it.
const SCROLL_EDGE = 16

export class Marquee {
  // The box to draw, in the area's own (scrolled) coordinates, or null when there is none.
  readonly box = shallowRef<Box | null>(null)

  private start: Point | null = null
  private pointer: Point = { x: 0, y: 0 }
  private items: Item[] = []
  private before: string[] = []
  private additive = false
  private frame = 0
  private release: AbortController | null = null

  constructor(private readonly options: MarqueeOptions) {}

  // Begin on a press on empty space. A plain press clears the selection at once; with Shift, Cmd or
  // Ctrl the selection is kept and the box flips what it touches.
  begin(e: PointerEvent): void {
    const area = this.options.area()
    if (!area || e.button !== 0 || this.isOnScrollbar(area, e)) return
    this.stop()
    this.before = [...this.options.selected()]
    this.additive = e.shiftKey || e.metaKey || e.ctrlKey
    if (!this.additive) this.options.select([])
    this.pointer = { x: e.clientX, y: e.clientY }
    this.start = this.toArea(area, this.pointer)
    this.items = this.measureItems(area)
    this.listen(e)
  }

  stop(): void {
    this.release?.abort()
    this.release = null
    cancelAnimationFrame(this.frame)
    this.frame = 0
    if (this.start) document.body.style.userSelect = ''
    this.start = null
    this.box.value = null
  }

  private cancel(): void {
    this.options.select(this.before)
    this.stop()
  }

  // Capturing the pointer keeps the drag alive over framed apps and outside the page.
  private listen(e: PointerEvent): void {
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture?.(e.pointerId)
    document.body.style.userSelect = 'none'
    this.release = new AbortController()
    const { signal } = this.release
    target.addEventListener('pointermove', (move) => this.onMove(move), { signal })
    target.addEventListener('pointerup', () => this.stop(), { signal })
    target.addEventListener('pointercancel', () => this.stop(), { signal })
    window.addEventListener('blur', () => this.stop(), { signal })
    window.addEventListener('keydown', (key) => this.onKey(key), { signal, capture: true })
  }

  private onMove(e: PointerEvent): void {
    if (e.buttons === 0) return this.stop()
    this.pointer = { x: e.clientX, y: e.clientY }
    this.update()
    if (this.options.scrolls && this.box.value && !this.frame) this.frame = requestAnimationFrame(() => this.scroll())
  }

  // Escape drops the box and puts the old selection back, and does nothing else on the desktop.
  private onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !this.box.value) return
    e.preventDefault()
    e.stopPropagation()
    this.cancel()
  }

  private update(): void {
    const area = this.options.area()
    if (!area || !this.start) return
    const box = boxBetween(this.start, this.toArea(area, this.pointer))
    if (!this.box.value && Math.max(box.w, box.h) < THRESHOLD) return
    this.box.value = box
    const touched = this.items.filter((item) => overlaps(box, item.box)).map((item) => item.key)
    this.options.select(marqueeSelection(this.before, touched, this.additive))
  }

  // Runs each frame, because a pointer held still at the edge sends no more moves.
  private scroll(): void {
    this.frame = 0
    const area = this.options.area()
    if (!area || !this.box.value) return
    const { top, bottom } = area.getBoundingClientRect()
    // A window may hang off the screen, so its edge is the part of it that shows.
    const step = scrollStep(this.pointer.y, Math.max(top, 0), Math.min(bottom, window.innerHeight))
    const from = area.scrollTop
    if (step) area.scrollTop += step
    if (area.scrollTop === from) return
    this.update()
    this.frame = requestAnimationFrame(() => this.scroll())
  }

  private measureItems(area: HTMLElement): Item[] {
    const name = this.options.itemAttribute
    return [...area.querySelectorAll<HTMLElement>(`[${name}]`)].map((el) => {
      const rect = el.getBoundingClientRect()
      const { x, y } = this.toArea(area, { x: rect.left, y: rect.top }, false)
      return { key: el.getAttribute(name)!, box: { x, y, w: rect.width, h: rect.height } }
    })
  }

  // Keeping the pointer inside the area stops the drawn box from growing the scrollable height.
  private toArea(area: HTMLElement, p: Point, keepInside = true): Point {
    const rect = area.getBoundingClientRect()
    const x = p.x - rect.left + area.scrollLeft
    const y = p.y - rect.top + area.scrollTop
    if (!keepInside) return { x, y }
    return { x: clamp(x, 0, area.scrollWidth), y: clamp(y, 0, area.scrollHeight) }
  }

  private isOnScrollbar(area: HTMLElement, e: PointerEvent): boolean {
    const rect = area.getBoundingClientRect()
    return e.clientX - rect.left >= area.clientWidth || e.clientY - rect.top >= area.clientHeight
  }
}

// The new selection: the touched items, or with a modifier key the old selection with them flipped.
export function marqueeSelection(before: string[], touched: string[], additive: boolean): string[] {
  if (!additive) return touched
  return [...before.filter((key) => !touched.includes(key)), ...touched.filter((key) => !before.includes(key))]
}

export function boxBetween(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

// Faster the further the pointer goes.
export function scrollStep(y: number, top: number, bottom: number): number {
  const first = top + SCROLL_EDGE, last = bottom - SCROLL_EDGE
  const past = y < first ? y - first : y > last ? y - last : 0
  return clamp(Math.round(past / 4) || Math.sign(past), -SCROLL_STEP_MAX, SCROLL_STEP_MAX)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
