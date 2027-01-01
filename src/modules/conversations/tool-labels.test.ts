import { expect, it } from 'vitest'
import { activityLabel, webSources } from './tool-labels'
import { persistentOptions } from './options'

const activity = { tool: 'search_web', label: '搜索网页', status: 'completed' as const }

it('只解析搜索工具已完成的来源，忽略不可直接打开的链接和重复网页', () => {
  const text = [
    '已找到 1 个网页来源',
    '- [市区交通](https://docs.example.org/bus)',
    '- [重复](https://docs.example.org/bus)',
    '- [无效](javascript:void(0))',
    '- [本地](https://127.0.0.1/read)',
    '- [无效](https://user@example.org/)',
  ].join('\n')
  expect(webSources(activity, text)).toEqual([
    { title: '市区交通', domain: 'docs.example.org', href: 'https://docs.example.org/bus' },
  ])
  expect(webSources({ ...activity, tool: 'unknown' }, text)).toEqual([])
  expect(webSources({ ...activity, status: 'failed' }, text)).toEqual([])
  expect(activityLabel(activity, text, false)).toBe('已找到 1 个网页来源')
  expect(activityLabel(activity, text, true)).toBe('Found 1 web source')
  expect(activityLabel(activity, '没有找到可用的网页来源', true)).toBe(
    'No usable web sources found'
  )
  expect(activityLabel(activity, '联网搜索暂不可用', true)).toBe(
    'Web search is currently unavailable'
  )
})

it('草稿偏好不带一次性联网许可，原始待核对请求仍保留许可', () => {
  const sent = { toolIds: ['clock', 'web_search'], memory: 'user' as const }
  expect(persistentOptions(sent)).toEqual({ toolIds: ['clock'], memory: 'user' })
  expect(sent.toolIds).toEqual(['clock', 'web_search'])
  expect(persistentOptions({ toolIds: ['web_search'] })).toEqual({ toolIds: [] })
})
