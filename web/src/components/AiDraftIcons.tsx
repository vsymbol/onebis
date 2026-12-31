import type { ReactNode } from 'react'

/**
 * AI 成稿环轨的五个独立插画：提交想法、读取平台与技能、定题与取证、撰写稿件、校验并写回。
 * 颜色全部取主题令牌：未运行节点由 CSS 灰度过滤，只有当前运行的节点还原彩色。
 */
function Illustration({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {children}
    </svg>
  )
}

function AiDraftIdeaIcon() {
  return (
    <Illustration>
      <rect className="ai-ill-paper ai-ill-line" x="12" y="9" width="33" height="43" rx="8" strokeWidth="2.4" />
      <path className="ai-ill-line-soft" d="M21 21h15M21 29h10" strokeWidth="2.8" strokeLinecap="round" />
      <path className="ai-ill-line-faint" d="M24 37h8" strokeWidth="2.8" strokeLinecap="round" />
      <path className="ai-ill-fill-soft ai-ill-line" d="M43.5 43.5 52 35l4.4 4.4-8.5 8.5-5.5 1.1z" strokeWidth="2.2" strokeLinejoin="round" />
      <path className="ai-ill-line" d="m52 35 4.4 4.4" strokeWidth="2.2" />
      <path className="ai-ill-fill-bright" d="M47.5 11.5c.5 2.7 1.8 4 4.5 4.5-2.7.5-4 1.8-4.5 4.5-.5-2.7-1.8-4-4.5-4.5 2.7-.5 4-1.8 4.5-4.5Z" />
    </Illustration>
  )
}

function AiDraftSkillIcon() {
  return (
    <Illustration>
      <rect className="ai-ill-paper-soft ai-ill-line-soft" x="9" y="20" width="30" height="34" rx="7" strokeWidth="2.2" />
      <rect className="ai-ill-paper ai-ill-line" x="17" y="12" width="31" height="36" rx="8" strokeWidth="2.4" />
      <path className="ai-ill-fill-soft ai-ill-line" d="M32.5 19.5 35 26l6.5 2.5L35 31l-2.5 6.5L30 31l-6.5-2.5L30 26z" strokeWidth="2" strokeLinejoin="round" />
      <circle className="ai-ill-paper ai-ill-line" cx="48" cy="43" r="7" strokeWidth="2.2" />
      <path className="ai-ill-line" d="M48 39.4v7.2M44.4 43h7.2" strokeWidth="2.2" strokeLinecap="round" />
    </Illustration>
  )
}

function AiDraftResearchIcon() {
  return (
    <Illustration>
      <rect className="ai-ill-paper-soft ai-ill-line-soft" x="8" y="11" width="26" height="33" rx="6" strokeWidth="2.2" />
      <path className="ai-ill-line-soft" d="M15 20h12M15 27h8" strokeWidth="2.6" strokeLinecap="round" />
      <circle className="ai-ill-paper ai-ill-line" cx="36" cy="34" r="14" strokeWidth="2.6" />
      <circle className="ai-ill-paper ai-ill-line-faint" cx="36" cy="34" r="9.5" strokeWidth="1.6" />
      <path className="ai-ill-fill-soft" d="M36 28.4 37.9 32.1 41.6 34l-3.7 1.9L36 39.6l-1.9-3.7L30.4 34l3.7-1.9z" />
      <path className="ai-ill-line" d="m46 44 8 8" strokeWidth="3.6" strokeLinecap="round" />
    </Illustration>
  )
}

function AiDraftWriteIcon() {
  return (
    <Illustration>
      <rect className="ai-ill-paper ai-ill-line" x="11" y="8" width="35" height="48" rx="8" strokeWidth="2.4" />
      <rect className="ai-ill-fill" x="18.5" y="17" width="20" height="4.2" rx="2.1" />
      <rect className="ai-ill-fill-soft" x="18.5" y="25.5" width="14" height="3.2" rx="1.6" />
      <rect className="ai-ill-fill-paper" x="18.5" y="32.5" width="19" height="3.2" rx="1.6" />
      <rect className="ai-ill-fill-paper" x="18.5" y="39.5" width="13" height="3.2" rx="1.6" />
      <path className="ai-ill-fill-soft ai-ill-line" d="M43.5 43.5 52.5 34.5l4.6 4.6-9 9-5.6 1z" strokeWidth="2.2" strokeLinejoin="round" />
      <path className="ai-ill-line" d="m52.5 34.5 4.6 4.6" strokeWidth="2.2" />
    </Illustration>
  )
}

function AiDraftSaveIcon() {
  return (
    <Illustration>
      <path className="ai-ill-paper ai-ill-line" d="M9 35h13.5l4 5.5h11l4-5.5H55v14a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6z" strokeWidth="2.4" strokeLinejoin="round" />
      <rect className="ai-ill-paper ai-ill-line" x="21" y="9" width="23" height="29" rx="6.5" strokeWidth="2.4" />
      <path className="ai-ill-line-soft" d="M27 18.5h11M27 25h7.5" strokeWidth="2.6" strokeLinecap="round" />
      <circle className="ai-ill-fill ai-ill-line-paper" cx="44" cy="35" r="10" strokeWidth="2" />
      <path className="ai-ill-check" d="m39.4 35.4 3 3 5.8-6" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </Illustration>
  )
}

export const AI_DRAFT_ICONS = [
  AiDraftIdeaIcon,
  AiDraftSkillIcon,
  AiDraftResearchIcon,
  AiDraftWriteIcon,
  AiDraftSaveIcon,
] as const