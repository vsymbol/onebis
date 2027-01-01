export const COVER_ART_FILE = /^[\w.-]+\.(?:png|jpe?g|webp)$/i

export function isSafeAssetFileName(file: string): boolean {
  if (
    file.length === 0 ||
    file.length > 255 ||
    file === '.' ||
    file === '..' ||
    /[/\\]/.test(file) ||
    /^[A-Za-z]:/.test(file)
  ) {
    return false
  }
  return [...file].every((character) => {
    const code = character.codePointAt(0) ?? 0
    return code > 0x1f && code !== 0x7f
  })
}

export function isImageAssetFileName(file: string): boolean {
  return isSafeAssetFileName(file) && /\.(?:png|jpe?g|webp|gif)$/i.test(file)
}

export function isCoverAssetFileName(file: string): boolean {
  return isSafeAssetFileName(file) && /\.(?:png|jpe?g|webp)$/i.test(file)
}

export function isVideoAssetFileName(file: string): boolean {
  return isSafeAssetFileName(file) && /\.(?:mp4|webm|mov)$/i.test(file)
}
