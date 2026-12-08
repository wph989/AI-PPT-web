// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import Accordion from './Accordion.vue'
import AccordionItem from './AccordionItem.vue'

const wrappers: VueWrapper[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

it('折叠项保留内容，并在查找揭示后只展开一次', async () => {
  const expanded = ref<string[]>([])
  const wrapper = mount({
    components: { Accordion, AccordionItem },
    setup: () => ({ expanded }),
    template: `
      <Accordion v-model="expanded">
        <AccordionItem value="outline" title="大纲">
          <p>第一部分：季度回顾</p>
        </AccordionItem>
      </Accordion>
    `,
  })
  wrappers.push(wrapper)

  // jsdom 的 hidden 仍是布尔属性，枚举值和真实查找由 Chrome 回归覆盖。
  const panel = wrapper.get('[data-state="closed"].studio-disclosure')
  expect(panel.text()).toContain('第一部分：季度回顾')

  panel.element.dispatchEvent(new Event('beforematch', { bubbles: true }))
  await vi.waitFor(() => expect(expanded.value).toEqual(['outline']))
  expect(panel.attributes('hidden')).toBeUndefined()
})
