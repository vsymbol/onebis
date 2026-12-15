import { useCopy } from '../lib/locale.tsx'
import { PreviewPane } from '../components/PreviewToggle.tsx'

/**
 * 没有可预览的稿件时，在设备外框的屏幕里放品牌空态：水彩书标、产品名和一句口号。
 * 加载中只留设备空屏，避免品牌场景先闪一下再换成真稿。
 */
export function DeskPreviewEmpty({ pending = false }: { pending?: boolean }) {
  const copy = useCopy()
  return (
    <PreviewPane>
      {pending ? null : (
        <div className="preview-empty">
          <span className="preview-empty-mark">
            <img className="preview-empty-logo" src="/app-icon.png" width={88} height={88} alt="" />
          </span>
          <p className="preview-empty-name">{copy.appTitle}</p>
          <p className="preview-empty-slogan">{copy.preview.empty}</p>
        </div>
      )}
    </PreviewPane>
  )
}
