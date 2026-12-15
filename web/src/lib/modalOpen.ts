const openIds = new Set<string>()

export function setStudioModal(id: string, open: boolean) {
  if (open) openIds.add(id)
  else openIds.delete(id)
}

export function isStudioModalOpen(): boolean {
  return openIds.size > 0
}
