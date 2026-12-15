import { blocksText, type Block } from '../../../src/core/blocks.ts'
import { diffHunks } from '../../../src/llm/diff.ts'
import { useCopy } from '../lib/locale.tsx'
import { HunkList } from './RevisionPanel.tsx'

export type RemoteShot = { title: string; digest: string; blocks: Block[] }

/** 远端稿件与当前编辑的差异。放在页头保存状态弹层里，不占用正文布局。 */
export function RemoteDiff({ remote, local }: { remote: RemoteShot; local: RemoteShot }) {
  const copy = useCopy()
  const mine = [local.title, local.digest, blocksText(local.blocks)].filter(Boolean).join('\n')
  const theirs = [remote.title, remote.digest, blocksText(remote.blocks)].filter(Boolean).join('\n')
  const hunks = diffHunks(mine, theirs)
  if (hunks.length === 0) return <p className="revision-same">{copy.sync.same}</p>
  return (
    <HunkList
      hunks={hunks}
      beforeLabel={copy.revisions.currentBase}
      afterLabel={copy.revisions.remoteTarget}
    />
  )
}
