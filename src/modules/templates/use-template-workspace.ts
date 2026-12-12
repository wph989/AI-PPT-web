import { translate } from './messages'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type { Accepted, Template, TemplateVersion, UploadSession } from '@aippt/protocol/types'
import useImport from '@/hooks/useImport'
import { loadDocumentFonts } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import { api, ApiError, isAccessDenied } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { clientRuntime } from '../shared/runtime-protocol'
import { useUnloadGuard } from '../shared/unload-guard'
import {
  readTemplateFile,
  readTemplatePreviewBundle,
  readTemplateVersion,
} from './template-content'
import {
  canResetTemplateEdit,
  readTemplateEdit,
  removeTemplateEdit,
  resumeTemplateEdit,
  saveTemplateEdit,
  type TemplateEditSave,
} from './template-edit-save'
import { templateMime } from './template-import'
import { templatePreviewView } from './template-preview-view'

interface WorkspaceHooks {
  /** 取编辑画布当前的内容；画布还没有就绪时返回 undefined。 */
  capture(): PptistDocument | undefined
  /** 新版本已被受理。 */
  saved(receipt: Accepted): void
  /** 当前账号已读不到这个模板。 */
  denied(): void
}
/** 原件在后台验证期间读取上传状态的间隔。 */
const uploadFollowInterval = 1800

/**
 * 模板在线预览与编辑的状态：读取原件或预览样本、在画布上调整、把调整保存为新的模板版本。
 * 生成的新原件和各步请求身份先落在本机；结果不明、刷新或重新打开后按原请求继续核对，不重复创建版本。
 */
export function useTemplateWorkspace(
  props: Readonly<{
    template: Template
    workspaceId?: string
    canManage: boolean
    actions: string[]
  }>,
  on: WorkspaceHooks
) {
  const session = useSession(),
    ownerId = session.me?.user.id ?? ''
  const guest = computed(() => !session.me)
  const { readPPTXFile } = useImport()
  const view = shallowRef<PptistDocument>(),
    version = shallowRef<TemplateVersion>(),
    /** 本机保留的保存记录：有它就表示有一次保存还没有结束。 */
    state = shallowRef<TemplateEditSave | null>(null)
  const loading = ref(true),
    busy = ref(false),
    editing = ref(false),
    dirty = ref(false),
    denied = ref(false),
    error = ref(''),
    notice = ref('')
  let active = true,
    generation = 0,
    poll: ReturnType<typeof setTimeout> | undefined,
    /** 开始编辑时的画布内容，用来判断有没有调整。 */
    baseline = '',
    sourceSha256 = ''
  const fontReleases: Array<() => void> = []

  const canRead = computed(
    () =>
      guest.value ||
      (!denied.value && session.me?.user.id === ownerId && props.actions.includes('template.read'))
  )
  const canSave = computed(
    () =>
      !guest.value &&
      canRead.value &&
      props.canManage &&
      props.template.ownerId === ownerId &&
      ['asset.read', 'asset.create', 'asset.owner'].every((action) =>
        props.actions.includes(action)
      )
  )
  /** 保存被明确拒绝或上传已终止：可以结束这次保存，带着调整继续编辑。 */
  const canReset = computed(() => canResetTemplateEdit(state.value))
  const editReason = computed(() => {
    if (props.template.ownerId !== ownerId) return translate('templates.detail.ownerSavePermission')
    return canSave.value
      ? translate('templates.detail.editAndSave')
      : translate('templates.detail.editorPermission')
  })
  /** “保存为新版本”置灰的原因；可点时为空。 */
  const saveReason = computed(() => {
    if (!canSave.value) return editReason.value
    if (busy.value || loading.value) return translate('templates.detail.busy')
    return !state.value && !dirty.value ? translate('templates.detail.noEdits') : ''
  })
  /** “查看版本与发布”置灰的原因；可点时为空。 */
  const leaveReason = computed(() => {
    if (busy.value) return translate('templates.detail.busyViewVersions')
    return dirty.value ? translate('templates.detail.saveBeforeVersions') : ''
  })
  const valid = () => active && canRead.value
  const writable = () => valid() && canSave.value

  /** 按画布当前内容重新判断有没有未保存的调整。 */
  function refreshDirty() {
    const captured = on.capture()
    if (captured && !state.value) dirty.value = JSON.stringify(captured) !== baseline
  }
  async function failure(value: unknown) {
    if (!active) return
    if (isAccessDenied(value)) {
      denied.value = true
      generation++
      clearTimeout(poll)
      loading.value = false
      view.value = undefined
      state.value = null
      editing.value = false
      dirty.value = false
      // 清理失败时由模板页再清一次并说明，这里不让它挡住收起。
      await removeTemplateEdit(ownerId, props.template.id).catch(() => undefined)
      on.denied()
    }
    if (active)
      error.value =
        value instanceof Error ? value.message : translate('templates.detail.retryOperation')
  }

  /** 读取要显示的内容：有原件读取权限时解析原件（可编辑），否则用预览样本拼出只读画面。 */
  async function load() {
    const current = ++generation
    const fresh = () => valid() && current === generation
    loading.value = true
    error.value = ''
    fontReleases.splice(0).forEach((release) => release())
    try {
      if (guest.value) {
        const versionId = props.template.publishedVersionId
        if (!versionId) throw new Error(translate('templates.detail.noPreviewVersion'))
        const bundle = await readTemplatePreviewBundle(versionId, undefined, true)
        const originals = bundle.samples.filter((sample) => sample.kind === 'original')
        if (!originals.length) throw new Error(translate('templates.detail.previewNotParsed'))
        const pages: PptistDocument[] = []
        for (const sample of originals) pages.push(templatePreviewView(sample.model))
        if (!fresh()) return
        version.value = {
          id: versionId,
          templateId: props.template.id,
          revision: props.template.revision,
          status: 'published',
        } as TemplateVersion
        view.value = { ...pages[0]!, slides: pages.flatMap((page) => page.slides) }
        return
      }
      state.value = await readTemplateEdit(ownerId, props.template.id)
      if (!fresh()) return
      const saved = state.value
      if (saved && (saved.input.workspaceId ?? undefined) !== props.workspaceId)
        throw new Error(translate('templates.detail.saveScopeChanged'))
      const selected = saved
        ? (
            await api.request<TemplateVersion>(`/template-versions/${saved.sourceVersionId}`, {
              schema: 'TemplateVersion',
              workspaceId: props.workspaceId,
            })
          ).data
        : await readTemplateVersion(props.template, props.workspaceId)
      if (!fresh()) return
      if (selected.templateId !== props.template.id)
        throw new Error(translate('templates.detail.versionOwnershipMismatch'))
      let content: PptistDocument
      if (props.actions.includes('asset.read')) {
        // 有未结束的保存时显示本机保留的新原件，否则读取所选版本的原件。
        const file = saved
          ? new File([saved.blob], saved.input.filename, { type: templateMime })
          : await readTemplateFile(selected, props.workspaceId, fresh)
        content = await readPPTXFile(file)
        sourceSha256 = await fileSha256(file)
      } else {
        // 模板读取权限已经允许浏览实际样本；原件下载权限单独控制，不能因此取消只读预览。
        const bundle = await readTemplatePreviewBundle(selected.id, props.workspaceId)
        const originals = bundle.samples.filter((sample) => sample.kind === 'original')
        if (!originals.length) throw new Error(translate('templates.detail.previewNotParsed'))
        const pages: PptistDocument[] = []
        for (const sample of originals) {
          await loadDocumentFonts(
            sample.model,
            fresh,
            (release) => {
              if (fresh()) fontReleases.push(release)
              else release()
            },
            props.workspaceId
          )
          pages.push(templatePreviewView(sample.model))
        }
        content = { ...pages[0], slides: pages.flatMap((page) => page.slides) }
      }
      if (!fresh()) return
      version.value = selected
      view.value = content
    } catch (value) {
      await failure(value)
    } finally {
      if (active && current === generation) loading.value = false
    }
  }
  function edit() {
    if (!canSave.value || !view.value || state.value) return
    baseline = JSON.stringify(view.value)
    editing.value = true
  }

  async function persist() {
    if (!state.value) throw new Error(translate('templates.detail.missingSaveRequest'))
    await saveTemplateEdit(state.value, writable)
    triggerRef(state)
  }
  /** 把画布内容导出成新的原件并连同请求身份落盘；此后刷新或断网都按这份文件继续。 */
  async function prepareLocalSave() {
    if (!view.value || !version.value || state.value) return
    // 先让正在输入的文字框提交内容，再取画布。
    ;(document.activeElement as HTMLElement | null)?.blur()
    await nextTick()
    const captured = on.capture()
    if (!captured) throw new Error(translate('templates.detail.editorNotReady'))
    notice.value = translate('templates.detail.generatingFile')
    // 导出库只在保存时加载；打开、预览和编辑模板都不需要它。
    const { default: useExport } = await import('@/hooks/useExport')
    const exporter = useExport({
      kind: 'template',
      ...captured,
      title: props.template.name,
      viewportSize: captured.width,
      pageSizePt: { width: (captured.width * 72) / 96, height: (captured.height * 72) / 96 },
      sourceSha256,
    })
    const blob = await exporter.exportPPTX(captured.slides, false, false)
    if (!(blob instanceof Blob)) throw new Error(translate('templates.detail.missingGeneratedFile'))
    if (!writable()) return
    state.value = {
      ownerId,
      templateId: props.template.id,
      sourceVersionId: version.value.id,
      blob,
      input: {
        purpose: 'template',
        filename: `${props.template.name}.pptx`,
        mimeType: templateMime,
        sizeBytes: blob.size,
        sha256: await fileSha256(blob),
        visibility: props.template.visibility,
        workspaceId: props.workspaceId ?? null,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      versionKey: crypto.randomUUID(),
    }
    await persist()
    dirty.value = false
  }

  // 原件在后台验证期间只读上传状态，状态有变化才走完整的保存流程：按钮和提示不随每次读取闪动，
  // 也不必每轮重写本地文件。新版本要靠这里接着提交，所以标签页隐藏或切到别的页面时也不停。
  function followUpload() {
    clearTimeout(poll)
    poll = setTimeout(() => void probeUpload(), uploadFollowInterval)
  }
  async function probeUpload() {
    const saved = state.value
    const current = () => state.value === saved && !busy.value && writable()
    if (!saved?.uploadId || !current() || clientRuntime.state.blocked) return
    try {
      const { data } = await api.request<UploadSession>(`/uploads/${saved.uploadId}`, {
        schema: 'UploadSession',
        workspaceId: saved.input.workspaceId ?? undefined,
      })
      if (!current()) return
      if (data.status === 'verifying') {
        followUpload()
        return
      }
    } catch (value) {
      if (!current()) return
      // 临时读不到时接着等；访问资格变化交给完整流程处理。
      if (!isAccessDenied(value)) {
        followUpload()
        return
      }
    }
    void save()
  }
  async function performSave() {
    if (
      busy.value ||
      !writable() ||
      !view.value ||
      !version.value ||
      state.value?.accepted ||
      canReset.value
    )
      return
    busy.value = true
    error.value = ''
    clearTimeout(poll)
    try {
      await prepareLocalSave()
      if (!state.value || clientRuntime.state.blocked) return
      const accepted = await resumeTemplateEdit(state.value, persist, writable, (message) => {
        notice.value = message
      })
      if (!writable()) return
      if (accepted) {
        notice.value = ''
        on.saved(accepted)
      } else followUpload()
    } catch (value) {
      // 失败后不自动重试，由用户决定何时再核对。
      await failure(value)
    } finally {
      if (active) busy.value = false
    }
  }
  let saveWork: Promise<void> | undefined
  /** 保存为新版本，或继续核对上次保存；同一时刻只有一次在进行。 */
  function save() {
    saveWork ??= performSave().finally(() => {
      saveWork = undefined
    })
    return saveWork
  }
  /** 结束被拒绝或已终止的保存，带着这次调整回到编辑；返回是否已结束。 */
  async function resetSave() {
    if (busy.value || !canReset.value || !writable() || !view.value) return false
    await removeTemplateEdit(ownerId, props.template.id)
    if (!writable() || !view.value) return false
    clearTimeout(poll)
    state.value = null
    // 刷新后恢复时 view 来自冻结的新原件：继续编辑这份文件，并允许原样重新保存。
    if (!editing.value) baseline = ''
    editing.value = true
    dirty.value = true
    error.value = ''
    notice.value = ''
    return true
  }

  // 客户端需要升级前，先把还没有落盘的调整和保存进度留在本机。
  const removeProtocolPreserver = clientRuntime.preserve(async () => {
    clearTimeout(poll)
    await saveWork
    if (editing.value && !state.value) await prepareLocalSave()
    if (state.value) await persist()
  })
  useUnloadGuard(() => {
    refreshDirty()
    return dirty.value || busy.value
  })
  watch(canRead, (value) => {
    if (!value && !denied.value)
      void failure(
        new ApiError(403, 'PERMISSION_DENIED', translate('templates.detail.accessChanged'), null)
      )
  })
  onMounted(load)
  onBeforeUnmount(() => {
    removeProtocolPreserver()
    active = false
    generation++
    clearTimeout(poll)
    fontReleases.splice(0).forEach((release) => release())
    // 已受理的保存没有需要核对的内容，离开时结束本机记录。
    if (state.value?.accepted) void removeTemplateEdit(ownerId, props.template.id)
  })

  return {
    guest,
    view,
    version,
    state,
    loading,
    busy,
    editing,
    dirty,
    error,
    notice,
    canSave,
    canReset,
    editReason,
    saveReason,
    leaveReason,
    refreshDirty,
    load,
    edit,
    save,
    resetSave,
  }
}
