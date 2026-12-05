import { createTranslator } from '../i18n'

export const translate = createTranslator({
  'zh-CN': {
    会话读取失败: '会话读取失败',
    团队列表读取失败: '团队列表读取失败',
    登录启动失败: '登录启动失败',
    退出失败: '退出失败',
    账号密码登录失败: '账号密码登录失败',
    本地缓存清理失败: '本地缓存清理失败',
    '已退出登录，但本地页面预览缓存未能完全清理，请检查浏览器存储。':
      '已退出登录，但本地页面预览缓存未能完全清理，请检查浏览器存储。',
    API必须使用本站相对路径: 'API必须使用本站相对路径',
    '页面版本或数据环境已变化，请保存本地编辑后刷新。':
      '页面版本或数据环境已变化，请保存本地编辑后刷新。',
    服务暂时无法处理请求: '服务暂时无法处理请求',
    '服务器响应不符合协议，请保留当前内容后重试': '服务器响应不符合协议，请保留当前内容后重试',
    '上传回执与原请求不一致。': '上传回执与原请求不一致。',
    '已验证文件的摘要或资产身份与原上传不一致。': '已验证文件的摘要或资产身份与原上传不一致。',
    '上传分片范围不完整，请核对原上传。': '上传分片范围不完整，请核对原上传。',
    '文件分片上传失败（HTTP {value1}），请核对原上传后重试。':
      '文件分片上传失败（HTTP {value1}），请核对原上传后重试。',
    '文件已上传，但无法读取ETag，请核对存储跨域响应头后重试。':
      '文件已上传，但无法读取ETag，请核对存储跨域响应头后重试。',
    '历史版本与当前文稿不一致。': '历史版本与当前文稿不一致。',
    '页面或权限已变化，请重新读取当前预览。': '页面或权限已变化，请重新读取当前预览。',
    '当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。':
      '当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。',
    '需要重新准备原页面预览后继续上传。': '需要重新准备原页面预览后继续上传。',
    '页面预览上传失败或存储未返回ETag。': '页面预览上传失败或存储未返回ETag。',
    '页面预览验证失败。': '页面预览验证失败。',
    '页面预览仍在后台验证，请稍后核对原上传。': '页面预览仍在后台验证，请稍后核对原上传。',
    发现跨环境未提交草稿: '发现跨环境未提交草稿',
    '此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。':
      '此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。',
    页面版本或数据环境已变化: '页面版本或数据环境已变化',
    '正在保存本地编辑，请保留当前页面…': '正在保存本地编辑，请保留当前页面…',
    '本地编辑已保留，请刷新页面后继续。': '本地编辑已保留，请刷新页面后继续。',
    重试保存本地编辑: '重试保存本地编辑',
    刷新页面: '刷新页面',
    '资源读取资格已变化。': '资源读取资格已变化。',
    '当前范围没有匹配的资源。': '当前范围没有匹配的资源。',
    '尚未核对服务版本与数据环境，请等待会话加载。': '尚未核对服务版本与数据环境，请等待会话加载。',
    '本地草稿保存失败，请保留当前页面并释放浏览器存储空间后重试。':
      '本地草稿保存失败，请保留当前页面并释放浏览器存储空间后重试。',
    '下载链接无效，请重试。': '下载链接无效，请重试。',
  },
  'en-US': {
    会话读取失败: 'Could not read the session',
    团队列表读取失败: 'Could not read the team list',
    登录启动失败: 'Could not start login',
    退出失败: 'Could not sign out',
    账号密码登录失败: 'Account login failed',
    本地缓存清理失败: 'Local cache cleanup failed',
    '已退出登录，但本地页面预览缓存未能完全清理，请检查浏览器存储。':
      'Signed out, but some local preview data could not be cleared. Check browser storage.',
    API必须使用本站相对路径: 'The API must use a same-origin relative path',
    '页面版本或数据环境已变化，请保存本地编辑后刷新。':
      'The application version or data environment changed. Save local edits and refresh.',
    服务暂时无法处理请求: 'The service cannot process this request right now',
    '服务器响应不符合协议，请保留当前内容后重试':
      'The server response does not match the protocol. Preserve your content and retry.',
    '上传回执与原请求不一致。': 'The upload receipt differs from the original request.',
    '已验证文件的摘要或资产身份与原上传不一致。':
      'The verified digest or asset identity differs from the original upload.',
    '上传分片范围不完整，请核对原上传。':
      'Upload parts do not cover the complete file. Verify the original upload.',
    '文件分片上传失败（HTTP {value1}），请核对原上传后重试。':
      'File part upload failed (HTTP {value1}). Verify the original upload before retrying.',
    '文件已上传，但无法读取ETag，请核对存储跨域响应头后重试。':
      'The file was uploaded, but its ETag is unavailable. Check storage CORS response headers and retry.',
    '历史版本与当前文稿不一致。': 'The history version belongs to another presentation.',
    '页面或权限已变化，请重新读取当前预览。':
      'The slide or permissions changed. Reload the current preview.',
    '当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。':
      'The current preview differs from the original upload. Reload the original draft preview before continuing.',
    '需要重新准备原页面预览后继续上传。':
      'Prepare the original slide preview again before continuing the upload.',
    '页面预览上传失败或存储未返回ETag。':
      'Preview upload failed or storage did not return an ETag.',
    '页面预览验证失败。': 'Preview verification failed.',
    '页面预览仍在后台验证，请稍后核对原上传。':
      'The preview is still being verified. Check the original upload shortly.',
    发现跨环境未提交草稿: 'Unsaved drafts from another environment',
    '此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。':
      'This browser holds drafts from another version or data environment. The original records are preserved and cannot be submitted here.',
    页面版本或数据环境已变化: 'Application version or data environment changed',
    '正在保存本地编辑，请保留当前页面…': 'Saving local edits. Keep this page open…',
    '本地编辑已保留，请刷新页面后继续。': 'Local edits preserved. Refresh the page to continue.',
    重试保存本地编辑: 'Retry saving local edits',
    刷新页面: 'Refresh page',
    '资源读取资格已变化。': 'Resource access changed.',
    '当前范围没有匹配的资源。': 'No matching resource in this scope.',
    '尚未核对服务版本与数据环境，请等待会话加载。':
      'The service version and data environment are not verified yet. Wait for the session to load.',
    '本地草稿保存失败，请保留当前页面并释放浏览器存储空间后重试。':
      'Could not save the local draft. Keep this page open, free browser storage, and retry.',
    '下载链接无效，请重试。': 'Invalid download link. Try again.',
  },
})
