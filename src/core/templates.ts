type TemplateBeat = { label: string; text: string }
type TemplateSource = { name: string; url: string }

/** 稿件模板：一套标准稿件类型的格式、结构、风格、避坑与来源。 */
export type Template = {
  id: string
  name: string
  when: string
  format: string
  beats: TemplateBeat[]
  style: string
  avoid: string[]
  sources: TemplateSource[]
}

/** 每个平台内置一份平台资料，不随用户稿件目录变化。 */
export type PlatformMaterial = {
  positioning: string
  templates: Template[]
  rules: string
}