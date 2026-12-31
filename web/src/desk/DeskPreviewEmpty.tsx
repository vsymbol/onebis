import { useCopy } from '../lib/locale.tsx'
import { PreviewPane } from '../components/PreviewToggle.tsx'
import { Wordmark } from '../components/Wordmark.tsx'

/**
 * 没有可预览的稿件时，在设备外框的屏幕里放品牌空态：文字标和一句预览说明。
 * 加载中只留设备空屏，避免品牌场景先闪一下再换成真稿。
 */
export function DeskPreviewEmpty({ pending = false }: { pending?: boolean }) {
  const copy = useCopy()
  return (
    <PreviewPane>
      {pending ? null : (
        <div className="preview-empty">
          <Wordmark className="preview-empty-wordmark" />
          <p className="preview-empty-slogan">{copy.preview.empty}</p>
        </div>
      )}
    </PreviewPane>
  )
}
