import type { AgentToolActivity, AgentToolGroup } from '@aippt/protocol/types'

const englishTools = new Map<string, [string, string]>([
  ['calculator', ['Calculator', 'Calculate totals, percentages and budgets']],
  ['clock', ['Date and time', 'Check the time or convert between time zones']],
  ['history', ['Chat history', 'Find earlier messages in this conversation']],
  [
    'attachments',
    ['Read files', 'Read images, text, CSV, PDF, Word and PowerPoint files in this chat'],
  ],
  ['work_files', ['Documents and tables', 'Create, read and download Markdown, text or CSV files']],
  ['memory', ['Memory suggestions', 'Suggest personal or project memories for you to review']],
  ['evidence', ['Search sources', 'Find passages in files and sources linked to a presentation']],
  [
    'web_search',
    ['Search the web', 'For your next message only. Send keywords from it to Brave Search.'],
  ],
  ['presentation', ['Presentations', 'Create slides, write outlines and edit slide content']],
])

// 未知扩展沿用注册表的名称和说明，用户可以直接使用服务端新增的工具。
export function toolLabel(group: AgentToolGroup, english: boolean) {
  const labels = english && englishTools.get(group.id)
  return labels ? { ...group, label: labels[0], description: labels[1] } : group
}

const actions = new Map(
  Object.entries({
    calculate: 'Calculation',
    get_time: 'Time lookup',
    search_conversation: 'Chat history search',
    search_web: 'Web search',
    read_attached_asset: 'File reading',
    find_in_attachment: 'File search',
    create_document: 'Document creation',
    create_spreadsheet: 'Spreadsheet creation',
    read_generated_file: 'Chat file lookup',
    suggest_memory: 'Memory suggestion',
    create_presentation: 'Presentation setup',
    propose_text_slides: 'Slide preview',
    request_user_decision: 'Review request',
    adjust_generation: 'Slide adjustments',
    search_evidence: 'Source search',
    read_evidence: 'Source review',
    read_current_document: 'Slide review',
    read_skill_reference: 'Design guidelines',
    read_skill_schema: 'Format check',
    read_generation_environment: 'Canvas and template details',
    read_workspace_artifact: 'Progress check',
    register_generation_pages: 'Slide sequence',
    prepare_page_generation: 'Slide preparation',
    register_page_keys: 'Slide elements',
    write_workspace_artifact: 'Draft save',
    propose_document_changes: 'Suggested changes',
    publish_outline: 'Outline submission',
  })
)

const statusLabels = {
  running: 'In progress…',
  completed: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
}

/** 只把搜索工具的成功回执转成链接。按纯文本解析标题，不让网页返回的标记触发渲染或额外请求。 */
export function webSources(item: AgentToolActivity | undefined, text: string) {
  const sources: { title: string; href: string; domain: string }[] = []
  if (item?.tool !== 'search_web' || item.status !== 'completed') return sources
  const links = new Set<string>()
  for (const line of text.split('\n', 6).slice(1)) {
    const match = line.match(
      /^- \[([^\[\]\p{Cc}\p{Cf}]{1,120})\]\((https:\/\/[^\s()\\\p{Cc}\p{Cf}]{1,2040})\)$/u
    )
    if (!match || !URL.canParse(match[2]!)) continue
    const url = new URL(match[2]!)
    if (
      url.username ||
      url.password ||
      url.port ||
      !/^[a-z\d.-]+\.[a-z][a-z\d-]*$/i.test(url.hostname) ||
      /\.(?:localhost|local|internal|lan|home|arpa|invalid)$/i.test(url.hostname) ||
      links.has(url.href)
    )
      continue
    links.add(url.href)
    sources.push({ title: match[1]!, href: url.href, domain: url.hostname })
  }
  return sources
}

export function activityLabel(item: AgentToolActivity | undefined, text: string, english: boolean) {
  if (item?.tool === 'search_web') {
    const headline = text.split('\n', 1)[0]!
    if (!english) return headline
    if (headline === '联网搜索暂不可用') return 'Web search is currently unavailable'
    if (headline === '没有找到可用的网页来源') return 'No usable web sources found'
    const count = headline.match(/^已找到 (\d+) 个网页来源$/u)?.[1]
    if (count) return count === '1' ? 'Found 1 web source' : `Found ${count} web sources`
  }
  if (english && item?.tool === 'calculate' && text.startsWith('计算完成 · '))
    return text.replace('计算完成', 'Calculation')
  if (!item || !english) return text || item?.label
  if (text.startsWith('暂时无法识别扫描页'))
    return 'Scanned pages are unavailable. Upload a searchable PDF or paste the text.'
  if (text.startsWith('PDF 解析组件暂不可用'))
    return 'PDF reading is unavailable. Upload a Word or text file, or paste the text.'
  const action = actions.get(item.tool)
  return action ? action + ' · ' + statusLabels[item.status] : text || item.label
}
