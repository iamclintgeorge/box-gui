// Makes the image of an app icon: from a picture the user chose, or from a glyph on a colour. Both
// end as one small PNG, so the rest of the desktop treats them like any app's logo.
const SIZE = 256

const FILES = import.meta.glob<string>(
  '/node_modules/lucide-static/icons/{bot,box,briefcase,calendar,camera,chart-column,cloud,code,database,file-text,folder,gamepad-2,globe,heart,house,image,lock,mail,message-circle,music,play,shopping-cart,terminal,users}.svg',
  { query: '?raw', import: 'default', eager: true },
)
export const GLYPHS = Object.entries(FILES).map(([path, svg]) => ({ name: path.split('/').pop()!.replace('.svg', ''), svg }))

// Each is a top-to-bottom gradient, as the shipped app icons have.
export const COLOURS = [
  { name: 'Blue', from: '#38a6fb', to: '#0a62b6' },
  { name: 'Violet', from: '#8b7cf6', to: '#5138c9' },
  { name: 'Pink', from: '#f472b6', to: '#be2a72' },
  { name: 'Red', from: '#f87171', to: '#c02626' },
  { name: 'Orange', from: '#fb9a4b', to: '#d05a0c' },
  { name: 'Green', from: '#4ccb7f', to: '#12813f' },
  { name: 'Teal', from: '#3ec9c0', to: '#0f766e' },
  { name: 'Graphite', from: '#5b626b', to: '#25282d' },
]
export type Colour = (typeof COLOURS)[number]

export function glyphIcon(glyph: string, { from, to }: Colour): string {
  const drawing = glyph
    .slice(glyph.indexOf('<svg'))
    .replace('width="24"', 'x="60" y="60" width="136"')
    .replace('height="24"', 'height="136"')
    .replace('currentColor', '#ffffff')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
    `<linearGradient id="g" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>` +
    `<rect width="${SIZE}" height="${SIZE}" rx="57" fill="url(#g)"/>${drawing}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export async function fileIcon(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    return await toPng(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// The whole picture fitted in a square, as a PNG data URL. An SVG without a size counts as square.
export async function toPng(url: string): Promise<string> {
  const image = new Image()
  image.src = url
  await image.decode().catch(() => {
    throw new Error("This file isn't a picture the box can show.")
  })
  const [width, height] = [image.naturalWidth || SIZE, image.naturalHeight || SIZE]
  const scale = SIZE / Math.max(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale)
  return canvas.toDataURL('image/png')
}
