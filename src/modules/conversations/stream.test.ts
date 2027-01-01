import { describe, expect, it } from 'vitest'
import type { Message } from '@aippt/protocol/types'
import { mergeUpdate } from './stream'
import { onEnter } from './input'
import { branchOrigin, questionVersions } from './message-window'

const chatId = '00000000-0000-4000-8000-000000000001'
const id = '00000000-0000-4000-8000-000000000002'
const taskId = '00000000-0000-4000-8000-000000000003'
const row: Message = {
  chatId,
  taskId,
  id,
  deckId: null,
  role: 'assistant',
  streaming: true,
  createdAt: '2026-12-17T09:26:00.000Z',
  proposal: null,
  text: '明天📅',
}
it('版本导航只接受同站消息路径和本页提问的锚点', () => {
  const question: Message = { ...row, role: 'user' }
  const link =
    '</api/v1/agent/chats/' +
    chatId +
    '/messages#' +
    taskId +
    '>; rel="next"; anchor="#' +
    id +
    '"; position=1; total=2'
  expect(questionVersions(link, [question]).get(id)).toEqual({
    position: 1,
    total: 2,
    next: { chatId, messageId: taskId },
  })
  for (const other of [
    link.replace('</', '<https://example.org/'),
    link.replace('position=1', 'position=2'),
    link.replace('anchor="#' + id, 'anchor="#' + taskId),
  ]) {
    expect(questionVersions(other, [question]).size).toBe(0)
  }
  expect(questionVersions(link, [row]).size).toBe(0)
})
it('分支来源只能指向另一个本站对话，并锚定本页已经完成的回答', () => {
  const parent = '00000000-0000-4000-8000-000000000004'
  const reply: Message = { ...row, streaming: false }
  const link = `</api/v1/agent/chats/${parent}/messages#${taskId}>; rel="up"; anchor="#${id}"`
  expect(branchOrigin('other, ' + link, chatId, [reply])).toEqual({
    chatId: parent,
    messageId: taskId,
    anchor: id,
  })
  for (const other of [
    link.replace('</', '<https://example.org/'),
    link.replace(parent, chatId),
    link.replace('anchor="#' + id, 'anchor="#' + taskId),
    link.replace('rel="up"', 'rel="next"'),
    'x'.repeat(4608) + ', ' + link,
  ])
    expect(branchOrigin(other, chatId, [reply])).toBeUndefined()
  for (const message of [row, { ...reply, stopped: true }, { ...reply, chatId: parent }])
    expect(branchOrigin(link, chatId, [message])).toBeUndefined()
  expect(branchOrigin(link, chatId, [{ ...reply, role: 'user' }])).toBeUndefined()
  expect(branchOrigin(link, chatId, [])).toBeUndefined()
})

describe('对话事件流', () => {
  const frame = (...messages: Message[]) => ({ taskId, messages })
  it('重复、较短和空快照都不会让正文倒退，终态不会回滚到输出中', () => {
    const longer = { ...row, text: '明天📅下午三点' }
    const completed = { ...longer, streaming: false }
    const next = mergeUpdate([row], frame(longer), 'chat', chatId)!
    expect(next).toEqual([longer])
    for (const snapshot of [frame(longer), frame(row), frame()]) {
      expect(mergeUpdate(next, snapshot, 'chat', chatId)).toEqual(next)
      expect(mergeUpdate([completed], snapshot, 'chat', chatId)).toEqual([completed])
    }
    expect(row.text).toBe('明天📅')
  })
  it('只替换本任务的临时内容，保留相邻任务和既有历史', () => {
    const other = { ...row, taskId: id, id: chatId }
    const final = { ...row, id: taskId, text: '正式回答', streaming: false }
    expect(mergeUpdate([row, other], frame(final), 'chat', chatId)).toEqual([other, final])
    expect(mergeUpdate([row], frame({ ...row, text: '新正文' }), 'chat', chatId)?.[0]?.text).toBe(
      '新正文'
    )
  })
  it('跨任务、重复 ID、角色或会话不符时整帧丢弃', () => {
    expect(mergeUpdate([], frame(row), 'deck', chatId)).toBeNull()
    expect(mergeUpdate([], frame(row), 'chat', id)).toBeNull()
    expect(mergeUpdate([], frame(row, row), 'chat', chatId)).toBeNull()
    expect(mergeUpdate([row], frame({ ...row, role: 'user' }), 'chat', chatId)).toBeNull()
    expect(mergeUpdate([row], frame({ ...row, taskId: id }), 'chat', chatId)).toBeNull()
    expect(mergeUpdate([{ ...row, taskId: id }], frame(row), 'chat', chatId)).toBeNull()
  })
})
it('组合输入、换行和长按不会提交，普通回车只提交一次', () => {
  let sends = 0
  for (const flag of [
    { isComposing: true },
    { keyCode: 229 },
    { shiftKey: true },
    { altKey: true },
    { repeat: true },
    {},
  ]) {
    onEnter({ preventDefault: () => undefined, ...flag } as KeyboardEvent, () => sends++)
  }
  expect(sends).toBe(1)
})
