// Turns a photo the user picked into the two files a wallpaper needs: a desktop image that is sharp on
// a 4K screen, and a small tile for the picker. Done here so a huge original is never sent or kept.
const DESKTOP = { edge: 3840, quality: 0.88 }
const THUMBNAIL = { edge: 480, quality: 0.72 }

export async function sizeWallpaper(file: File): Promise<{ image: string; thumbnail: string }> {
  const bitmap = await createImageBitmap(file) // applies a phone photo's rotation
  try {
    return { image: await toWebp(bitmap, DESKTOP), thumbnail: await toWebp(bitmap, THUMBNAIL) }
  } finally {
    bitmap.close()
  }
}

// The image fitted within `edge` on its longest side (never enlarged), as base64 WebP.
async function toWebp(bitmap: ImageBitmap, { edge, quality }: { edge: number; quality: number }): Promise<string> {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality })
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
