/** 一次模型写入是一条提案。接受之前不进稿；请再改会留下新的一版。 */

type ProposalKind = 'create' | 'update'
type ProposalStatus = 'pending' | 'rejected'

type ProposalVersion = {
  text: string
  instruction: string
}

export type Proposal = {
  id: string
  kind: ProposalKind
  versions: ProposalVersion[]
  viewing: number
  status: ProposalStatus
}

export function proposalsFromDrafts(
  slots: { id: string }[],
  drafts: string[],
  original: string,
  instruction: string,
): Proposal[] {
  const kind: ProposalKind = original.trim() ? 'update' : 'create'
  return slots.map((slot, index) => ({
    id: slot.id,
    kind,
    versions: [{ text: drafts[index] ?? '', instruction }],
    viewing: 0,
    status: 'pending',
  }))
}

export function viewedText(proposal: Proposal): string {
  return proposal.versions[proposal.viewing]?.text ?? ''
}

export function appendRevision(proposal: Proposal, text: string, instruction: string): Proposal {
  const versions = [...proposal.versions, { text, instruction }]
  return { ...proposal, versions, viewing: versions.length - 1, status: 'pending' }
}

export function rejectProposal(proposal: Proposal): Proposal {
  return { ...proposal, status: 'rejected' }
}

/** 拒绝当前条之后，下一条仍待决定的提案。没有则返回 -1。 */
export function nextPendingIndex(rows: Proposal[], from: number): number {
  for (let step = 1; step <= rows.length; step += 1) {
    const index = (from + step) % rows.length
    if (rows[index]?.status === 'pending') return index
  }
  return -1
}
