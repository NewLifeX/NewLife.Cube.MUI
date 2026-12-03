/**
 * 轻量国际化（无第三方运行时依赖）
 *
 * 以中文源文作为词条键：`t('登录')` 在简体中文下原样返回，英文词典负责翻译。
 * 语言来源顺序：`?lang=` → localStorage → 浏览器语言 → 站点默认语言 → zh-CN。
 * 切换语言后需刷新页面：菜单与实体元数据由后端按 Accept-Language 返回，只切静态文案会与服务端数据不一致。
 */

/** 语言存储键 */
export const LANGUAGE_STORAGE_KEY = 'cube-language';

/** 前端内置词典语言。未内置的语言统一回退英文，避免出现半中半英 */
export const supportedLanguages = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en-US', label: 'English' },
] as const;

export type CubeLanguage = (typeof supportedLanguages)[number]['value'];

const supportedValues = supportedLanguages.map((item) => item.value) as readonly string[];

/** 旧语言别名，与服务端 NormalizeCulture 保持一致的常见映射 */
const legacyAliases: Record<string, string> = { in: 'id', iw: 'he', no: 'nb', mo: 'ro' };

/**
 * 归一化语言代码
 *
 * @param language 原始语言代码
 * @returns 受支持语言；无法识别时回退 en-US（英文兜底）
 */
export function normalizeLanguage(language: string): CubeLanguage {
  if (!language) return 'en-US';
  const text = language.trim();
  if (supportedValues.includes(text)) return text as CubeLanguage;

  const lower = text.toLowerCase().replace(/_/g, '-');
  if (lower.startsWith('zh')) {
    return lower.includes('hant') || lower.endsWith('-tw') || lower.endsWith('-hk') || lower.endsWith('-mo')
      ? 'zh-TW'
      : 'zh-CN';
  }

  const rawPrefix = lower.split('-')[0];
  const prefix = legacyAliases[rawPrefix] ?? rawPrefix;
  const matched = supportedLanguages.find((item) => item.value.split('-')[0].toLowerCase() === prefix);
  return (matched?.value as CubeLanguage) ?? 'en-US';
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 隐私模式/配额不足：仅本次生效 */
  }
}

function readQueryLanguage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get('lang');
  } catch {
    return null;
  }
}

function readBrowserLanguage(): string | null {
  if (typeof navigator === 'undefined') return null;
  const list = navigator.languages?.length ? navigator.languages : [navigator.language];
  return list.find(Boolean) ?? null;
}

let siteDefaultLanguage = '';

/**
 * 记录站点默认语言（/Cube/Site 的 language.default）
 *
 * @param language 站点默认语言
 */
export function setSiteDefaultLanguage(language?: string | null): void {
  if (language) siteDefaultLanguage = language;
}

/**
 * 读取当前界面语言
 *
 * @returns 归一化后的语言代码
 */
export function getCurrentLanguage(): CubeLanguage {
  return normalizeLanguage(
    readQueryLanguage() || readStorage(LANGUAGE_STORAGE_KEY) || readBrowserLanguage() || siteDefaultLanguage || 'zh-CN',
  );
}

/**
 * 是否为用户明确选择（而非浏览器/站点默认）
 *
 * @returns 有显式选择返回 true
 */
export function hasExplicitLanguage(): boolean {
  return !!readStorage(LANGUAGE_STORAGE_KEY);
}

/**
 * 切换界面语言并刷新页面
 *
 * @param language 目标语言
 */
export function setLanguage(language: string): void {
  const next = normalizeLanguage(language);
  writeStorage(LANGUAGE_STORAGE_KEY, next);
  try {
    document.documentElement.lang = next;
  } catch {
    /* SSR/测试环境忽略 */
  }
  if (typeof window !== 'undefined') {
    // 移除 URL 上的 lang 参数，否则其优先级高于本地存储，切换后仍停留在旧语言
    const url = new URL(window.location.href);
    url.searchParams.delete('lang');
    window.location.replace(url.toString());
  }
}

/**
 * 恢复为自动识别（跟随浏览器/站点默认），刷新后生效
 */
export function setAutoLanguage(): void {
  try {
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  } catch {
    /* 忽略 */
  }
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.delete('lang');
    window.location.replace(url.toString());
  }
}

/**
 * 从站点语言配置中筛出前端有词典的语言
 *
 * @param options 站点下发的语言列表
 * @returns 可选语言；站点未下发时返回内置清单
 */
export function resolveSelectableLanguages(
  options?: Array<{ name?: string; nativeName?: string }> | null,
): Array<{ value: string; label: string }> {
  if (!options?.length) return supportedLanguages.map((item) => ({ ...item }));

  const result: Array<{ value: string; label: string }> = [];
  for (const item of options) {
    if (!item?.name) continue;
    const value = normalizeLanguage(item.name);
    // 只有前端实际有词典的语言才进入列表；其它语言会回退英文，展示出来会误导
    if (!supportedValues.includes(value) || result.some((x) => x.value === value)) continue;
    result.push({ value, label: item.nativeName || item.name });
  }
  return result.length ? result : supportedLanguages.map((item) => ({ ...item }));
}

type Dictionary = Record<string, string>;

const zhTW: Dictionary = {
  登录: '登入',
  登录中: '登入中',
  退出登录: '登出',
  用户名: '使用者名稱',
  密码: '密碼',
  记住我: '記住我',
  忘记密码: '忘記密碼',
  立即注册: '立即註冊',
  注册: '註冊',
  首页: '首頁',
  工作台: '工作台',
  个人资料: '個人資料',
  安全设置: '安全設定',
  界面语言: '介面語言',
  深浅主题: '深淺主題',
  搜索菜单: '搜尋選單',
  关闭: '關閉',
  取消: '取消',
  保存: '儲存',
  新增: '新增',
  编辑: '編輯',
  删除: '刪除',
  刷新: '重新整理',
  导出: '匯出',
  导入: '匯入',
  详情: '詳情',
  操作: '操作',
  搜索: '搜尋',
  重置: '重設',
  高级: '進階',
  表格: '表格',
  图表: '圖表',
  列设置: '欄位設定',
  关闭其他: '關閉其他',
  关闭全部: '關閉全部',
  'AI 助手': 'AI 助理',
  发送: '傳送',
  清空会话: '清空對話',
  最大化: '最大化',
  还原: '還原',
};

const enUS: Dictionary = {
  // 布局与导航
  首页: 'Home',
  工作台: 'Dashboard',
  个人资料: 'Profile',
  安全设置: 'Security',
  账号中心: 'Account',
  界面语言: 'Language',
  跟随系统: 'Follow system',
  深浅主题: 'Theme',
  切换深色: 'Switch to dark',
  切换浅色: 'Switch to light',
  搜索菜单: 'Search menu',
  '搜索菜单（Ctrl+K）': 'Search menu (Ctrl+K)',
  输入菜单名称或拼音: 'Type a menu name or pinyin',
  无匹配菜单: 'No matching menu',
  关闭其他: 'Close others',
  关闭全部: 'Close all',
  关闭: 'Close',
  取消: 'Cancel',
  确定: 'OK',
  保存: 'Save',
  提交: 'Submit',
  返回: 'Back',
  返回登录: 'Back to sign in',
  上一步: 'Previous',
  登录: 'Sign in',
  登录中: 'Signing in',
  退出登录: 'Sign out',
  切换租户: 'Switch tenant',
  系统管理后台: 'System console',
  用户名: 'Username',
  密码: 'Password',
  记住我: 'Remember me',
  保存密码: 'Remember me',
  忘记密码: 'Forgot password',
  立即注册: 'Sign up',
  注册: 'Register',
  注册账号: 'Create account',
  注册中: 'Registering',
  还没有账号: 'No account yet?',
  其他登录方式: 'Other sign-in methods',
  第三方登录: 'Third-party sign-in',
  密码登录: 'Password',
  短信登录: 'SMS',
  邮箱登录: 'Email',
  图形验证码: 'Captcha',
  请输入图形验证码: 'Enter the captcha',
  点击刷新: 'Click to refresh',
  请输入用户名: 'Enter your username',
  请输入密码: 'Enter your password',
  请输入验证码: 'Enter the verification code',
  验证码: 'Verification code',
  发送验证码: 'Send code',
  重新发送: 'Resend',
  验证: 'Verify',
  '6 位动态验证码': '6-digit code',
  双重验证: 'Two-factor authentication',
  '请输入身份验证器应用中的 6 位动态验证码。': 'Enter the 6-digit code from your authenticator app.',
  账号未激活: 'Account not activated',
  '请通过邮箱或手机验证激活账号后登录。': 'Activate your account via email or SMS before signing in.',
  验证码错误: 'Incorrect code',
  登录失败: 'Sign-in failed',
  登录成功: 'Signed in',
  用户名或密码错误: 'Invalid username or password',
  // 列表
  新增: 'New',
  编辑: 'Edit',
  删除: 'Delete',
  查看: 'View',
  操作: 'Actions',
  刷新: 'Refresh',
  搜索: 'Search',
  重置: 'Reset',
  重置密码: 'Reset password',
  导出: 'Export',
  导入: 'Import',
  导入文件: 'Import file',
  备份: 'Backup',
  还原: 'Restore',
  备份导出: 'Backup & export',
  清空数据表: 'Clear table',
  删除全部: 'Delete all',
  删除选中: 'Delete selected',
  批量删除: 'Batch delete',
  表格: 'Table',
  图表: 'Chart',
  暂无图表: 'No chart',
  高级: 'Advanced',
  列设置: 'Columns',
  全部列: 'All columns',
  可见列: 'Visible columns',
  上移: 'Move up',
  下移: 'Move down',
  恢复默认: 'Reset to default',
  合计: 'Total',
  是: 'Yes',
  否: 'No',
  详情: 'Details',
  关闭弹窗: 'Close',
  请输入: 'Required',
  请选择: 'Please select',
  暂无数据: 'No data',
  保存成功: 'Saved',
  操作成功: 'Done',
  操作失败: 'Operation failed',
  删除成功: 'Deleted',
  删除失败: 'Delete failed',
  新增成功: 'Created',
  更新成功: 'Updated',
  保存失败: 'Save failed',
  导出成功: 'Export started',
  导出失败: 'Export failed',
  导入成功: 'Import completed',
  导入失败: 'Import failed',
  备份成功: 'Backup completed',
  备份失败: 'Backup failed',
  还原成功: 'Restore completed',
  还原失败: 'Restore failed',
  备份导出成功: 'Backup exported',
  备份导出失败: 'Backup export failed',
  清空成功: 'Table cleared',
  清空失败: 'Clear failed',
  '确定删除选中的 {{count}} 条数据吗？': 'Delete the selected {{count}} record(s)?',
  '确定删除当前查询条件下的所有数据吗？此操作不可恢复！': 'Delete all records matching the current filter? This cannot be undone.',
  '确定删除数据表所有数据并不可恢复？确认清空？': 'Delete all rows in this table? This cannot be undone.',
  '确定删除该记录吗？': 'Delete this record?',
  '确定取消绑定「{{label}}」吗？取消后需重新授权才能登录。': 'Unbind "{{label}}"? You will need to authorize again to sign in with it.',
  恢复: 'Restore',
  已恢复: 'Restored',
  // 账号中心
  基础信息: 'Basic information',
  头像: 'Avatar',
  上传头像: 'Upload avatar',
  昵称: 'Display name',
  性别: 'Gender',
  生日: 'Birthday',
  邮箱: 'Email',
  手机: 'Mobile',
  手机号: 'Mobile',
  未知: 'Unknown',
  男: 'Male',
  女: 'Female',
  第三方授权: 'Linked accounts',
  绑定: 'Link',
  取消绑定: 'Unlink',
  未绑定: 'Not linked',
  未配置第三方登录平台: 'No third-party platform configured',
  绑定于: 'Linked at',
  密码修改: 'Change password',
  修改密码: 'Change password',
  原密码: 'Current password',
  新密码: 'New password',
  确认新密码: 'Confirm new password',
  确认密码: 'Confirm password',
  密码修改成功: 'Password changed',
  修改失败: 'Update failed',
  修改成功: 'Updated',
  两次输入的密码不一致: 'Passwords do not match',
  '密码至少 8 位': 'Password must be at least 8 characters',
  'SSO 第三方登录用户可留空': 'Leave blank for SSO accounts',
  '要求 8 位起且包含数字、大小写字母和符号': 'At least 8 characters with digits, upper/lower case and symbols',
  联系方式验证: 'Contact verification',
  已验证: 'Verified',
  未验证: 'Not verified',
  更换: 'Change',
  新邮箱: 'New email',
  新手机号: 'New mobile',
  验证成功: 'Verified',
  验证失败: 'Verification failed',
  验证码已发送: 'Code sent',
  发送失败: 'Send failed',
  '双重验证（MFA）': 'Two-factor authentication (MFA)',
  '当前系统未开放 MFA 功能': 'MFA is not enabled on this site',
  'MFA 已开启': 'MFA is on',
  'MFA 未开启': 'MFA is off',
  '登录时需要输入身份验证器动态验证码。': 'A dynamic code is required when signing in.',
  '开启后登录将需要身份验证器动态验证码，提升账号安全性。': 'Require an authenticator code when signing in.',
  '开启 MFA': 'Enable MFA',
  '关闭 MFA': 'Disable MFA',
  '绑定 MFA': 'Set up MFA',
  '使用身份验证器 App 扫码，或手动输入密钥': 'Scan with your authenticator app, or enter the secret manually',
  '输入 App 中显示的 6 位验证码': 'Enter the 6-digit code from the app',
  激活: 'Activate',
  'MFA 已关闭': 'MFA disabled',
  请妥善保存备用验证码: 'Save your backup codes',
  '每个备用码仅可使用一次，用于无法使用验证器时恢复登录：': 'Each backup code can be used once to recover sign-in:',
  我已保存: 'I have saved them',
  '请输入当前身份验证器中的 6 位动态验证码以确认关闭：': 'Enter the current 6-digit code to confirm:',
  注销账号: 'Delete account',
  '注销后账号将被禁用，个人数据将删除或匿名化，且不可恢复': 'The account will be disabled and personal data deleted or anonymized. This cannot be undone.',
  '依据《中华人民共和国个人信息保护法》与 GDPR 等法规，你享有账号删除权。注销为不可逆操作：账号将无法再次登录，下游业务系统中与该账号关联的数据将一并删除。':
    'You have the right to delete your account. Deletion is irreversible: you will not be able to sign in again and related data in downstream systems will be removed.',
  确认注销: 'Delete account',
  '确定要注销账号吗？注销后账号将被禁用，个人数据将删除或匿名化，且不可恢复，且无法再次登录。':
    'Delete this account? It will be disabled and cannot be recovered.',
  账号已注销: 'Account deleted',
  注销失败: 'Delete failed',
  登录次数: 'Sign-in count',
  最近登录: 'Last sign-in',
  登录IP: 'Last IP',
  注册时间: 'Registered at',
  在线: 'Online',
  离线: 'Offline',
  用户: 'User',
  账号安全: 'Account security',
  上传失败: 'Upload failed',
  '上传失败：未返回文件路径': 'Upload failed: no file path returned',
  头像已上传: 'Avatar uploaded, save to apply',
  '头像已上传，点击保存生效': 'Avatar uploaded, save to apply',
  基本信息: 'Basic information',
  // AI
  'AI 助手': 'AI assistant',
  发送: 'Send',
  清空会话: 'Clear chat',
  最大化: 'Maximize',
  '我是 AI 助手，可以分析数据、填写表单、检查系统状态': 'I can analyze data, fill forms and diagnose the system.',
  深度: 'Deep',
  输入问题: 'Ask a question',
  '输入问题，Enter 发送': 'Ask a question, press Enter to send',
  '调用中...': 'Running...',
  完成: 'done',
  失败: 'failed',
  工具: 'tool',
  '（中断）': ' (interrupted)',
  '分析当前数据': 'Analyze current data',
  '帮我填表': 'Fill the form',
  '系统诊断': 'Diagnose system',
  '分析当前列表数据': 'Analyze the current list data',
  '帮我填写当前表单': 'Fill in the current form',
  '分析当前记录': 'Analyze the current record',
  '检查系统运行状态': 'Check the system status',
  'AI 未启用': 'AI is not enabled',
  'AI 请求失败': 'AI request failed',
  'AI 调用失败': 'AI call failed',
  请求失败: 'Request failed',
  '请确认 AI 服务已启用（系统设置中开启 AISwitch）': 'Make sure AI is enabled in the system settings (AISwitch).',
  'AI 已预填 {{count}} 个字段，请检查后保存': 'AI filled {{count}} field(s). Review and save.',
  '深度推理更准确，但耗时更长': 'Deeper reasoning is more accurate but slower',
  // 激活
  账号激活: 'Account activation',
  '正在激活账号…': 'Activating your account…',
  '账号已激活，可以登录了': 'Account activated. You can sign in now.',
  '激活失败，请重新获取邮件或短信链接': 'Activation failed. Request a new link.',
  '缺少激活令牌': 'Missing activation token',
  // 错误页
  页面不存在: 'Page not found',
  没有访问权限: 'Access denied',
  '页面暂不支持': 'This page is not supported yet',
  '该页面暂不支持当前皮肤，请返回工作台。': 'This page is not supported by this skin. Return to the dashboard.',
  // 工作台
  编辑布局: 'Edit layout',
  完成编辑: 'Done',
  拖动卡片调整顺序: 'Drag cards to reorder',
  隐藏: 'Hide',
  '已隐藏的卡片': 'Hidden cards',
  '布局已保存': 'Layout saved',
  '布局保存失败': 'Failed to save layout',
  '布局已重置': 'Layout reset',
  '布局重置失败': 'Failed to reset layout',
  '工作台加载失败': 'Failed to load dashboard',
  重试: 'Retry',
  暂无工作台数据: 'No dashboard data',
  最近登录记录: 'Recent sign-ins',
  暂无登录记录: 'No sign-in records',
  在线用户: 'Online users',
  暂无在线用户: 'No online users',
  暂无快捷入口: 'No shortcuts',
  系统信息: 'System information',
  // 注册/找回
  '重置密码成功，请使用新密码登录': 'Password reset. Sign in with the new password.',
  重置失败: 'Reset failed',
  重置成功: 'Reset succeeded',
  确认重置: 'Apply reset',
  新密码不能为空: 'New password is required',
  两次密码不一致: 'Passwords do not match',
  手机号格式不正确: 'Invalid mobile number',
  邮箱格式不正确: 'Invalid email address',
  '发送失败，请稍后重试': 'Send failed, try again later',
  请输入手机号或邮箱: 'Enter your mobile or email',
  // 其他
  标题: 'Title',
  名称: 'Name',
  编码: 'Code',
  状态: 'Status',
  启用: 'Enabled',
  禁用: 'Disabled',
  时间: 'Time',
  类型: 'Type',
  备注: 'Remark',
  用户管理: 'Users',
  页面: 'Page',
  标签操作: 'Tab actions',
  收起: 'Collapse',
  展开: 'Expand',
  每页行数: 'Rows per page',
  列设置已保存: 'Column settings saved',
  '已保存到本机（服务端同步失败）': 'Saved locally (server sync failed)',
  已恢复默认列设置: 'Column settings reset',
  '勾选显示的列，可调整顺序': 'Choose visible columns and reorder them',
  请先设置查询条件: 'Set a filter first',
  '请先设置查询条件，避免误删全部数据': 'Set a filter first to avoid deleting all data',
  'AI 未返回可填充的字段': 'AI returned no fillable fields',
  无法获取配置字段: 'Unable to load configuration fields',
  '无法获取配置字段，请确认该页面为配置控制器': 'Unable to load configuration fields. Make sure this is a config controller.',
  常规: 'General',
  保存设置: 'Save settings',
  请输入昵称: 'Enter a display name',
  已取消绑定: 'Unlinked',
  解绑失败: 'Unlink failed',
  第三方: 'Third-party',
  返回工作台: 'Back to dashboard',
  请输入新密码: 'Enter the new password',
  请输入手机号: 'Enter your mobile number',
  请输入邮箱: 'Enter your email address',
  请输入验证码完成激活: 'Enter the verification code to activate',
  邮箱或手机号: 'Email or mobile',
  夜深了: 'Working late',
  早上好: 'Good morning',
  中午好: 'Good afternoon',
  下午好: 'Good afternoon',
  晚上好: 'Good evening',
  '正在采集监控数据…': 'Collecting monitoring data…',
  '拖动卡片调整顺序，点击隐藏按钮可隐藏卡片': 'Drag cards to reorder; use Hide to remove a card',
  '（点击恢复）': ' (click to restore)',
  登录地址: 'Sign-in IP',
  '信息': 'Information',
};

const dictionaries: Partial<Record<CubeLanguage, Dictionary>> = {
  'en-US': enUS,
  'zh-TW': zhTW,
};

/**
 * 词条参数替换：`{{name}}` 形式
 *
 * @param template 模板
 * @param params 参数
 * @returns 替换后的文本
 */
export function formatMessage(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

/**
 * 翻译词条
 *
 * @param key 中文源文（词条键）
 * @param params 可选参数
 * @returns 当前语言文本；缺少词条时回退源文
 */
export function t(key: string, params?: Record<string, string | number>): string {
  const language = getCurrentLanguage();
  const text = dictionaries[language]?.[key] ?? key;
  return formatMessage(text, params);
}

/**
 * 指定语言翻译（测试/非 React 场景使用）
 *
 * @param language 语言代码
 * @param key 词条键
 * @param params 可选参数
 * @returns 翻译结果
 */
export function translate(language: string, key: string, params?: Record<string, string | number>): string {
  const lang = normalizeLanguage(language);
  return formatMessage(dictionaries[lang]?.[key] ?? key, params);
}