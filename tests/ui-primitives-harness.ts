import { createApp, h, ref } from 'vue'
import Dialog from '../src/components/ui/Dialog.vue'
import Sheet from '../src/components/ui/Sheet.vue'
import Textarea from '../src/components/ui/Textarea.vue'
import MultiSelect from '../src/components/ui/MultiSelect.vue'
import NativeModal from '../src/components/Modal.vue'
import NativePopover from '../src/components/Popover.vue'
import Accordion from '../src/components/ui/Accordion.vue'
import AccordionItem from '../src/components/ui/AccordionItem.vue'

/** 浏览器夹具只挂载真实共享组件，用于核验布局和 Reka 的原生焦点事件。 */
export function mountPrimitives() {
  const root = document.createElement('div')
  root.id = 'primitives-proof'
  root.style.cssText = 'position:fixed;inset:0;z-index:40;background:white;padding:32px'
  document.body.append(root)
  const app = createApp({
    setup() {
      const text = ref('')
      const narrow = ref(false)
      const autosize = ref(true)
      const kind = ref<'dialog' | 'sheet' | null>(null)
      const locked = ref(false)
      const trigger = ref<HTMLElement | null>(null)
      const selected = ref<string[]>([])
      const nativeOpen = ref(false)
      const expanded = ref<string[]>([])
      return () => [
        h('label', { for: 'proof-text' }, '输入内容'),
        h('div', { style: { width: narrow.value ? '220px' : '640px' } }, [
          h(Textarea, {
            id: 'proof-text',
            modelValue: text.value,
            'onUpdate:modelValue': (value: string) => (text.value = value),
            autosize: autosize.value ? { minRows: 3, maxRows: 7 } : false,
          }),
        ]),
        h('button', { onClick: () => (narrow.value = !narrow.value) }, '切换宽度'),
        h('button', { onClick: () => (autosize.value = !autosize.value) }, '切换自动高度'),
        h(MultiSelect, {
          ariaLabel: '选择页面',
          'aria-describedby': 'selection-help',
          modelValue: selected.value,
          options: [
            { value: 'first', label: '第一页' },
            { value: 'second', label: '第二页', disabled: true },
          ],
          'onUpdate:modelValue': (value: string[]) => (selected.value = value),
        }),
        h('p', { id: 'selection-help' }, '可选择多个页面'),
        h(
          Accordion,
          {
            modelValue: expanded.value,
            'onUpdate:modelValue': (value: string | string[] | undefined) =>
              (expanded.value = Array.isArray(value) ? value : []),
          },
          () =>
            h(AccordionItem, { value: 'search', title: '可查找的折叠内容' }, () => [
              h('p', { id: 'proof-find-target' }, '季度复盘查找核验'),
              h('input', { 'aria-label': '折叠项输入' }),
            ])
        ),
        h('button', { onClick: () => (nativeOpen.value = true) }, '原生弹窗'),
        h(
          NativeModal,
          {
            visible: nativeOpen.value,
            title: '原生弹窗核验',
            closeButton: true,
            'onUpdate:visible': (value: boolean) => (nativeOpen.value = value),
          },
          () => h('input', { 'aria-label': '原生弹窗输入' })
        ),
        h(
          NativePopover,
          { trigger: 'click', focusContent: true },
          {
            default: () => h('button', '原生属性弹层'),
            content: () => h('input', { 'aria-label': '原生属性输入' }),
          }
        ),
        ...(['dialog', 'sheet'] as const).map((value) =>
          h(
            'button',
            {
              onClick: (event: MouseEvent) => {
                trigger.value = event.currentTarget as HTMLElement
                locked.value = false
                kind.value = value
              },
            },
            value
          )
        ),
        kind.value &&
          h(
            kind.value === 'dialog' ? Dialog : Sheet,
            {
              title: '共享组件核验',
              trigger: trigger.value,
              showClose: true,
              closeOnOutside: true,
              closeDisabled: locked.value,
              // 沿业务窗口的卸载方式关闭，验证实际焦点恢复。
              open: !!kind.value,
              onDismiss: () => (kind.value = null),
            },
            () => [
              h(
                'button',
                { onClick: () => (locked.value = !locked.value) },
                locked.value ? '解除关闭锁' : '锁定关闭'
              ),
              h('input', { 'aria-label': '弹层输入' }),
            ]
          ),
      ]
    },
  })
  app.mount(root)
}
