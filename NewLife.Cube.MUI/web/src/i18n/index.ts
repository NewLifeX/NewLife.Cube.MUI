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

/**
 * 判断语言是否从右向左书写
 *
 * @param language 语言代码
 * @returns RTL 返回 true
 */
export function isRtlLanguage(language?: string | null): boolean {
  if (!language) return false;
  return /^(ar|he|iw|fa|ur|yi|dv|ku|ps|sd)(-|$)/i.test(language.trim());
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
  // Node 24 也提供 navigator.language（CI/Linux 多为 en-US），它不代表浏览器偏好；
  // 非浏览器环境回退站点默认语言 / zh-CN，避免单元测试结果随宿主语言变化。
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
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
    // 语言切换后重新加载元数据；清空多标签，避免遗留旧语言标题
    sessionStorage.removeItem('cube-tabs');
  } catch {
    /* 忽略 */
  }
  try {
    document.documentElement.lang = next;
    document.documentElement.dir = isRtlLanguage(next) ? 'rtl' : 'ltr';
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
    sessionStorage.removeItem('cube-tabs');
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
  'MUI 皮肤设置': 'MUI 皮膚設定',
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
  '用户搜索失败，请重试': '使用者搜尋失敗，請重試',
  '映射字段缺少关联键可空性元数据，无法安全清空': '映射欄位缺少關聯鍵可空性中繼資料，無法安全清空',
  '配置页不支持清空用户关联字段': '設定頁不支援清空使用者關聯欄位',
  重置: '重設',
  关键字: '關鍵字',
  '请输入{{name}}': '請輸入{{name}}',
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

  // 我的租户
  我的租户: '我的租戶',
  '查看你加入的全部租户，并在可切换的租户之间切换。': '檢視你加入的全部租戶，並在可切換的租戶之間切換。',
  '正在登录：{{name}}': '正在登入：{{name}}',
  当前租户: '目前租戶',
  返回管理后台: '返回管理後台',
  加载租户失败: '載入租戶失敗',
  切换租户: '切換租戶',
  切换租户失败: '切換租戶失敗',
  系统管理后台: '系統管理後台',
  租户: '租戶',
  角色: '角色',
  状态: '狀態',
  加入时间: '加入時間',
  停用原因: '停用原因',
  已启用: '已啟用',
  已停用: '已停用',
  成员关系已停用: '成員關係已停用',
  租户已停用: '租戶已停用',
  不可切换: '不可切換',
  查看全部: '檢視全部',
  重试: '重試',
  '加载中…': '載入中…',
  当前系统未启用多租户: '目前系統未啟用多租戶',
  '你还没有加入任何租户。': '你尚未加入任何租戶。',

  // 关联字段远程搜索（SPA-20r）
  输入关键字搜索: '輸入關鍵字搜尋',
  关联搜索失败请重试: '關聯搜尋失敗，請重試',
  '未找到匹配项，请换个关键字': '未找到符合項目，請換個關鍵字',

  // Cron 表达式编辑器（SPA-34r）
  'Cron 秒': '秒',
  'Cron 分': '分',
  'Cron 时': '時',
  'Cron 日': '日',
  'Cron 月': '月',
  'Cron 周': '週',
  'Cron 表达式': 'Cron 運算式',
  'Cron 表达式不足六段（秒 分 时 日 月 周），请补全后再保存': 'Cron 運算式不足六段（秒 分 時 日 月 週），請補全後再儲存',
  'Cron 表达式存在越界取值：{{segments}}': 'Cron 運算式存在越界取值：{{segments}}',
  每分钟: '每分鐘',
  '每 5 分钟': '每 5 分鐘',
  每小时: '每小時',
  '每天 9 点': '每天 9 點',
  '工作日 9 点': '工作日 9 點',
  '每周一 9 点': '每週一 9 點',
  '每月 1 日零点': '每月 1 日零點',
  '每{{unit}}': '每{{unit}}',
  '任意{{unit}}': '任意{{unit}}',
  '每 {{step}} {{unit}}': '每 {{step}} {{unit}}',
  '{{from}} 到 {{to}} {{unit}}': '{{from}} 到 {{to}} {{unit}}',
  '{{unit}} {{list}}': '{{unit}} {{list}}',
  '第 {{value}} {{unit}}': '第 {{value}} {{unit}}',
  周日: '週日',
  周一: '週一',
  周二: '週二',
  周三: '週三',
  周四: '週四',
  周五: '週五',
  周六: '週六',

  // 权限整菜单快捷操作（SPA-49r）
  全部权限: '全部權限',
  只读权限: '唯讀權限',
  清空权限: '清空權限',
  '受限模式：只能改动你自身拥有的权限位，其余权限保持不变。': '受限模式：只能改動你自身擁有的權限位，其餘權限保持不變。',
  全部: '全部',
  只读: '唯讀',
  清空: '清空',

  // 成员管理入口（SPA-63r）
  成员管理: '成員管理',
  '在租户列表中进入成员管理，按用户模糊搜索后加入。': '在租戶列表中進入成員管理，按使用者模糊搜尋後加入。',
  '未指定租户，请从租户列表的「成员管理」进入。': '未指定租戶，請從租戶列表的「成員管理」進入。',
  成员: '成員',
  '搜索用户后加入': '搜尋使用者後加入',
  加入成员: '加入成員',
  '{{name}} - 成员管理': '{{name}} - 成員管理',
  请先选择用户: '請先選擇使用者',
  移除成员: '移除成員',
  '确定把「{{name}}」移出该租户吗？': '確定把「{{name}}」移出該租戶嗎？',
  移除: '移除',
  停用: '停用',
  租户管理员: '租戶管理員',
  用户导航: '使用者導覽',
  系统管理员视图: '系統管理員檢視',
  只读查看: '唯讀檢視',
  我的账户: '我的帳戶',
  资料: '資料',
  账号安全: '帳號安全',
  资料详情: '資料詳情',
  关联账号: '關聯帳號',
  令牌: '權杖',
  'OAuth 日志': 'OAuth 日誌',
  操作日志: '操作日誌',
  通知记录: '通知記錄',
  用户详情: '使用者詳情',
  返回用户列表: '返回使用者列表',
  没有权限查看该用户: '無權限檢視該使用者',
  用户不存在: '找不到使用者',
  加载失败: '載入失敗',
  基础资料: '基本資料',
  请选择租户: '請選擇租戶',
  登录配置加载失败: '登入設定載入失敗',
  '当前租户「{{name}}」下没有访问该页面的权限。': '目前租戶「{{name}}」下沒有存取此頁面的權限。',
  安全评分: '安全評分',
  密码强度: '密碼強度',
  请输入原密码: '請輸入原密碼',
  当前登录方式无需输入原密码: '目前登入方式無需輸入原密碼',
  导出个人数据: '匯出個人資料',
  已开启: '已開啟',
  未开启: '未開啟',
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
  'MUI 皮肤 · 魔方快速开发平台': 'MUI skin · Cube rapid development platform',
  '第三代 SPA 皮肤 · Material Design': 'Third-gen SPA skin · Material Design',
  '统一身份，进入你的业务工作台': 'One identity, one workspace for your business',
  '把登录、组织、权限、通知与附件放进同一条产品链路，不再拼接多套页面。':
    'Sign-in, org, permissions, notifications and files share one product path — no stitched-together consoles.',
  'RSA Challenge 加密与双令牌会话，401 统一回登录':
    'RSA challenge encryption and dual-token sessions; 401 returns to sign-in',
  '角色 + 菜单 + 权限位三层校验，无权限按钮直接不渲染':
    'Role, menu and permission-bit checks; unauthorized actions never render',
  '界面词表 11 语，实体名与字段名由后端按 Accept-Language 下发':
    '11 UI locales; entity and field names follow Accept-Language',
  权限位: 'Permission bits',
  侧栏宽度: 'Sidebar width',
  功能项: 'Features',
  '使用账号密码、短信或邮箱验证码进入系统': 'Use your account, SMS or email code to continue',
  '共 {{count}} 条': '{{count}} record(s)',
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
  关键字: 'Keyword',
  '请输入{{name}}': 'Enter {{name}}',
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
  '用户搜索失败，请重试': 'Failed to search users. Try again.',
  '映射字段缺少关联键可空性元数据，无法安全清空': 'Mapped field is missing association-key nullability metadata; clearing is not supported.',
  '配置页不支持清空用户关联字段': 'Clearing user association fields is not supported on the settings page.',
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
  格式化: 'Format',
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
  // 找回密码 / 激活
  '手机号或邮箱': 'Mobile or email',
  '短信验证码': 'SMS code',
  '邮件验证码': 'Email code',
  '发送渠道': 'Delivery channel',
  '短信': 'SMS',
  '邮件': 'Email',
  '请根据账号类型选择接收渠道': 'Choose the channel that matches your account',
  '设置新密码': 'Set a new password',
  '验证码已发送至 {{target}}': 'Code sent to {{target}}',
  '重新发送验证码': 'Resend code',
  '邮箱或手机号格式不正确': 'Invalid email or mobile number',
  '重发激活验证码': 'Resend activation code',
  '激活验证码': 'Activation code',
  '激活链接已过期，请在下方重新获取验证码': 'The link expired. Request a new code below.',
  // OAuth / SSO
  '使用第三方账号登录': 'Sign in with a third-party account',
  '单点登录': 'Single sign-on',
  '使用企业账号登录': 'Sign in with your organization account',
  '第三方回跳注册': 'Complete third-party sign-up',
  '已从 {{provider}} 获取以下信息，请补全后完成注册': 'We received the following from {{provider}}. Complete the form to finish signing up.',
  '授权信息已过期，请重新发起登录': 'Authorization expired. Please sign in again.',
  '第三方账号已绑定': 'Third-party account linked',
  // 通知
  '通知': 'Notifications',
  '消息通知': 'Notifications',
  '暂无通知': 'No notifications',
  '未读': 'Unread',
  '全部': 'All',
  '已读': 'Read',
  '全部已读': 'Mark all read',
  '查看全部': 'View all',
  '标记已读': 'Mark read',
  '处理': 'Handle',
  '处理完成': 'Handled',
  '删除通知': 'Delete notification',
  '通知详情': 'Notification details',
  '通知分类': 'Category',
  '通知偏好': 'Preferences',
  '保存偏好': 'Save preferences',
  '站内信': 'In-app',
  '推送': 'Push',
  '系统': 'System',
  '业务': 'Business',
  '安全': 'Security',
  '任务': 'Task',
  '营销': 'Marketing',
  '实时连接已断开，已切换为轮询': 'Live connection lost. Switched to polling.',
  实时连接: 'Live connection',
  '新消息': 'New message',
  '设备注册': 'Device registration',
  '注册本机推送': 'Register this device for push',
  '注销本机推送': 'Unregister this device',
  '设备已注册': 'Device registered',
  '设备已注销': 'Device unregistered',
  '推送设备': 'Push devices',
  轮询: 'Polling',
  设备令牌: 'Device token',
  请选择用户: 'Select a user',
  生效权限预览: 'Effective permissions',
  // 附件
  '点击或拖拽文件到此处上传': 'Click or drag files here to upload',
  '支持单个文件，最大 {{size}}': 'One file, up to {{size}}',
  '上传中…': 'Uploading…',
  '上传成功': 'Uploaded',
  '移除附件': 'Remove attachment',
  '下载附件': 'Download attachment',
  账号注册: 'Account sign-up',
  手机注册: 'Mobile sign-up',
  邮箱注册: 'Email sign-up',
  手机短信: 'SMS',
  可选: 'optional',
  请检查输入信息: 'Check your input',
  '注册成功，请先激活邮箱/手机后再登录': 'Registered. Activate your email/phone before signing in.',
  '注册成功，正在进入系统...': 'Registered. Signing you in…',
  '注册成功，请登录': 'Registered. Please sign in.',
  '系统未开放注册，请联系管理员。': 'Sign-up is disabled. Contact your administrator.',
  '激活信息已发送至：': 'Activation sent to: ',
  '请查收{{pendingChannelText}}中的激活信息。': 'Check your {{pendingChannelText}} for the activation message.',
  去登录: 'Sign in',
  '用户名至少 2 个字符': 'Username must be at least 2 characters',
  '需要邮箱验证，请填写邮箱': 'Email verification is required. Enter your email.',
  '需要手机验证，请填写手机号': 'Mobile verification is required. Enter your mobile number.',
  请输入手机验证码: 'Enter the SMS code',
  请输入邮箱验证码: 'Enter the email code',
  请再次输入密码: 'Re-enter your password',
  两次输入密码不一致: 'Passwords do not match',
  密码强度不符合要求: 'Password does not meet the strength requirement',
  请先输入密码: 'Enter the password first',
  '注册失败，请稍后重试': 'Registration failed. Try again later.',
  '密码不少于6位': 'Password must be at least 6 characters',
  请再次输入新密码: 'Re-enter the new password',
  '图片验证码加载失败，请点击刷新重试': 'Failed to load the captcha. Click refresh to retry.',
  '图片验证码加载失败，请刷新': 'Failed to load the captcha. Please refresh.',
  请刷新: 'Please refresh',
  省: 'Province',
  下级地区: 'Sub-region',
  时: 'Hours',
  分: 'Minutes',
  秒: 'Seconds',
  起: 'From',
  止: 'To',
  '颜色值，如 #1976d2': 'Color value, e.g. #1976d2',
  请选择文件: 'Select a file',
  仅支持上传图片文件: 'Only image files are allowed',
  不支持的文件类型: 'Unsupported file type',
  '文件大小超过限制（最大 {{size}}）': 'File exceeds the limit ({{size}})',
  附件: 'Attachment',
  下载: 'Download',
  '预览': 'Preview',
  '附件类型不支持': 'File type not allowed',
  '附件数量超过限制（最多 {{count}} 个）': 'Too many attachments (max {{count}})',
  '图片地址': 'Image URL',
  '附件地址': 'Attachment URL',
  '未命名附件': 'Untitled attachment',
  // 表单
  '未保存的修改': 'Unsaved changes',
  '确定关闭并放弃未保存的修改吗？': 'Close and discard unsaved changes?',
  '继续编辑': 'Keep editing',
  '放弃修改': 'Discard',
  '字段校验未通过': 'Validation failed',
  '必填项': 'Required',
  '* 为必填': '* Required',
  '只读': 'Read only',
  '分组': 'Group',
  '全部字段': 'All fields',
  '高级搜索': 'Advanced search',
  '更多条件': 'More filters',
  '收起条件': 'Fewer filters',
  '清除条件': 'Clear filters',
  '加载中…': 'Loading…',
  '加载失败': 'Failed to load',
  '请重试': 'Try again',
  '没有匹配的数据': 'No matching records',
  '没有数据，点击新增创建第一条记录': 'No records yet. Create the first one.',
  // 列设置/表格
  '固定左侧': 'Pin left',
  '固定右侧': 'Pin right',
  '不固定': 'Unpin',
  '固定列': 'Pinned',
  '导入结果': 'Import result',
  '成功 {{ok}} 行，失败 {{failed}} 行': '{{ok}} succeeded, {{failed}} failed',
  '导入文件解析失败': 'Failed to parse the import file',
  '总计': 'Total',
  '成功': 'Succeeded',
  审计失败: 'Failed',
  '无效': 'Invalid',
  '失败明细': 'Failure details',
  '行号': 'Row',
  '来源': 'Source',
  '原因': 'Reason',
  '批次': 'Batch',
  '下载失败行 CSV': 'Download failed rows (CSV)',
  '没有失败行': 'No failed rows',
  '批量操作': 'Batch actions',
  '已选择 {{count}} 项': '{{count}} selected',
  '取消选择': 'Clear selection',
  // 布局/主题
  '外观设置': 'Appearance',
  '主题模式': 'Theme',
  '浅色': 'Light',
  '深色': 'Dark',
  '布局模式': 'Layout',
  '侧边布局': 'Sidebar',
  '顶部布局': 'Top navigation',
  '混合布局': 'Mixed',
  '刷新当前页': 'Refresh page',
  '关闭当前标签': 'Close tab',
  '工作台与个人中心': 'Dashboard and profile',
  '系统管理': 'System',
  '设置中心': 'Settings center',
  'MUI 皮肤设置': 'MUI skin settings',
  // 管理页
  '角色权限': 'Role permissions',
  '角色列表': 'Roles',
  '选择角色以配置权限': 'Select a role to configure permissions',
  '权限树': 'Permission tree',
  '保存权限': 'Save permissions',
  '权限已保存': 'Permissions saved',
  '展开全部': 'Expand all',
  '收起全部': 'Collapse all',
  '全选': 'Select all',
  '用户角色': 'User roles',
  '主角色': 'Primary role',
  '角色组': 'Role groups',
  '分配角色': 'Assign roles',
  '角色已分配': 'Roles assigned',
  '搜索用户': 'Search users',
  '文件管理': 'File management',
  '根目录 ../ · 路径受白名单限制 · 所有写操作二次确认': 'Root ../ · Whitelisted paths only · Destructive actions require confirmation',
  '当前路径': 'Current path',
  '上传文件': 'Upload file',
  '新建文件夹': 'New folder',
  '重命名': 'Rename',
  '压缩': 'Compress',
  '解压': 'Extract',
  '复制': 'Copy',
  '剪切': 'Cut',
  '粘贴': 'Paste',
  '移动': 'Move',
  '清空剪贴板': 'Clear clipboard',
  '大小': 'Size',
  '修改时间': 'Modified',
  '上一级': 'Parent folder',
  '当前目录为空': 'This folder is empty',
  '个文件夹': 'folders',
  '个文件': 'files',
  '名称不能为空': 'Name is required',
  '名称不能包含 / \\ 或 ..': 'Name cannot contain / \\ or ..',
  '输入文件夹名称': 'Enter a folder name',
  '输入新的文件或文件夹名称': 'Enter a new file or folder name',
  '确认删除文件': 'Delete files',
  '确定删除选中的 {{count}} 个条目吗？': 'Delete the selected {{count}} item(s)?',
  '文件管理未启用': 'File manager is not enabled',
  '请在系统设置中开启 EnableFileManager': 'Enable EnableFileManager in the system settings',
  '配置中心': 'Configuration',
  系统核心: 'Core',
  魔方设置: 'Cube settings',
  系统配置: 'System settings',
  数据中间件: 'Data middleware',
  星标设置: 'Star settings',
  邮件配置: 'Mail settings',
  短信配置: 'SMS settings',
  参数配置: 'Parameters',
  查看数据库: 'Browse databases',
  维护下拉: 'Maintain dropdowns, enums and value sets',
  调度任务: 'Scheduled tasks and runs',
  工作台卡片: 'Dashboard widget configuration and preview',
  按用户角色租户发送: 'Send in-app, email and SMS to users, roles or tenants',
  '查看数据库、表结构与实体映射': 'Browse databases, tables and entity mappings',
  '数据中间件与模型迁移设置': 'Data middleware and model migration settings',
  '维护下拉、枚举与值集数据源': 'Maintain dropdowns, enums and value-set data sources',
  '调度任务与执行记录': 'Scheduled tasks and run history',
  '工作台卡片部件的配置与预览': 'Configure and preview dashboard widgets',
  '按用户/角色/租户发送站内信、邮件与短信': 'Send in-app messages, email and SMS to users, roles or tenants',
  '单对象配置': 'Single-object settings',
  '列表型配置': 'List settings',
  '特殊功能': 'Special features',
  '数据库': 'Database',
  '数据模型': 'Data model',
  '值集': 'Value sets',
  '定时作业': 'Scheduled jobs',
  '工作台部件': 'Dashboard widgets',
  '通知发送': 'Send notification',
  '打开': 'Open',
  '该页面暂无专用界面': 'No dedicated UI for this page yet',
  '可继续使用后端提供的原始页面或等待后续版本': 'Use the backend-provided page for now or wait for a later release',
  '无可用元数据': 'No metadata available',
  '该页面没有返回 /meta 元数据，可能是接口型控制器或尚未适配的模块。': 'This page returned no /meta metadata. It may be an API-only controller or not adapted yet.',
  '打开原始页面': 'Open the original page',
  '期望的元数据': 'Expected metadata',
  'AI 诊断': 'AI diagnosis',
  '开始诊断': 'Run diagnosis',
  '正在诊断…': 'Diagnosing…',
  '诊断完成': 'Diagnosis complete',
  'AI 诊断仅对管理员开放': 'AI diagnosis is for administrators only',
  '仅系统管理员可见': 'Visible to system administrators only',
  // 状态页
  '服务器错误': 'Server error',
  '服务暂不可用': 'Service unavailable',
  '请求过于频繁': 'Too many requests',
  '请稍后重试，或检查网络连接': 'Try again later or check your network connection',
  '网络已断开': 'You are offline',
  '登录已失效，请重新登录': 'Your session expired. Sign in again.',
  '返回上一页': 'Go back',
  '回到工作台': 'Back to dashboard',
  '刷新重试': 'Reload',
  // 注册 / 找回密码 / 通用补充
  '魔方管理平台': 'Cube Admin',
  '图片验证码': 'Image captcha',
  '已有账号？': 'Already have an account?',
  '找回密码': 'Reset password',
  '提交中...': 'Submitting...',
  '注册并登录': 'Sign up and sign in',
  '清空': 'Clear',
  '语言已锁定': 'Language is locked',
  '请输入图片验证码': 'Enter the image captcha',
  '验证码已发送，请查收': 'Verification code sent. Please check your inbox.',

  // 注册 / 表单校验 / 通用错误
  '响应为空': 'Empty response',
  '缺少业务消息编号': 'Missing business message ID',
  '响应不支持流式读取': 'The response does not support streaming',
  '{{label}} 邮箱格式不正确': '{{label}} is not a valid email address',
  '{{label}} 手机号格式不正确': '{{label}} is not a valid mobile number',
  '{{label}} 网址格式不正确': '{{label}} is not a valid URL',
  '{{label}} 不是合法的 JSON': '{{label}} is not valid JSON',
  '{{label}} 长度不能超过 {{max}}': '{{label}} cannot exceed {{max}} characters',
  '令牌过期或未登录，登录后会回到原页面。': 'Your token expired or you are not signed in. After signing in you will return to this page.',
  '当前角色无权访问该页面，请联系管理员分配权限。': 'Your role cannot access this page. Ask an administrator to grant permission.',
  '链接可能已失效，或页面尚未部署到当前站点。': 'The link may be stale, or the page is not deployed on this site.',
  '请稍后重试。频繁操作会触发服务端限流。': 'Try again later. Frequent requests trigger server rate limiting.',
  '服务端处理失败，可重试或联系管理员查看日志。': 'The server failed to process the request. Retry or ask an administrator to check the logs.',
  '服务正在维护或过载，请稍后再试。': 'The service is under maintenance or overloaded. Try again later.',
  '请检查网络连接，恢复后刷新页面。': 'Check your network connection and refresh after it recovers.',
  内存: 'Memory',

  // 我的租户
  我的租户: 'My tenants',
  '查看你加入的全部租户，并在可切换的租户之间切换。': 'View all tenants you have joined and switch between the ones you can use.',
  '正在登录：{{name}}': 'Signing in to: {{name}}',
  当前租户: 'Current tenant',
  返回管理后台: 'Back to admin console',
  加载租户失败: 'Failed to load tenants',
  切换租户失败: 'Failed to switch tenant',
  租户: 'Tenant',
  角色: 'Role',
  加入时间: 'Joined at',
  停用原因: 'Disabled reason',
  已启用: 'Enabled',
  已停用: 'Disabled',
  成员关系已停用: 'Membership disabled',
  租户已停用: 'Tenant disabled',
  不可切换: 'Cannot switch',
  当前系统未启用多租户: 'Multi-tenancy is not enabled on this system',
  '你还没有加入任何租户。': 'You have not joined any tenants yet.',

  // 关联字段远程搜索（SPA-20r）
  输入关键字搜索: 'Type keywords to search',
  '关联搜索失败请重试': 'Failed to search related records. Try again.',
  '未找到匹配项，请换个关键字': 'No matching records. Try a different keyword.',

  // Cron 表达式编辑器（SPA-34r）
  'Cron 秒': 'Sec',
  'Cron 分': 'Min',
  'Cron 时': 'Hour',
  'Cron 日': 'Day',
  'Cron 月': 'Month',
  'Cron 周': 'Week',
  'Cron 表达式': 'Cron expression',
  'Cron 表达式不足六段（秒 分 时 日 月 周），请补全后再保存':
    'The cron expression needs six parts (second minute hour day month week). Complete it before saving.',
  'Cron 表达式存在越界取值：{{segments}}': 'The cron expression has out-of-range values: {{segments}}',
  每分钟: 'Every minute',
  '每 5 分钟': 'Every 5 minutes',
  每小时: 'Every hour',
  '每天 9 点': 'Daily at 9:00',
  '工作日 9 点': 'Weekdays at 9:00',
  '每周一 9 点': 'Mondays at 9:00',
  '每月 1 日零点': 'Monthly on day 1 at 00:00',
  '每{{unit}}': 'every {{unit}}',
  '任意{{unit}}': 'any {{unit}}',
  '每 {{step}} {{unit}}': 'every {{step}} {{unit}}',
  '{{from}} 到 {{to}} {{unit}}': '{{unit}} from {{from}} to {{to}}',
  '{{unit}} {{list}}': '{{unit}} {{list}}',
  '第 {{value}} {{unit}}': '{{unit}} {{value}}',
  周日: 'Sunday',
  周一: 'Monday',
  周二: 'Tuesday',
  周三: 'Wednesday',
  周四: 'Thursday',
  周五: 'Friday',
  周六: 'Saturday',

  // 权限整菜单快捷操作（SPA-49r）
  全部权限: 'All permissions',
  只读权限: 'Read-only',
  清空权限: 'Clear permissions',
  '受限模式：只能改动你自身拥有的权限位，其余权限保持不变。':
    'Restricted mode: you can only change the permission bits you own; other permissions stay unchanged.',

  // 成员管理入口（SPA-63r）
  成员管理: 'Members',
  '在租户列表中进入成员管理，按用户模糊搜索后加入。':
    'Open members from the tenant list, then search for a user to add.',
  '未指定租户，请从租户列表的「成员管理」进入。': 'No tenant selected. Open members from the tenant list.',
  成员: 'Member',
  '搜索用户后加入': 'Search for a user to add',
  加入成员: 'Add member',
  '{{name}} - 成员管理': '{{name}} - Members',
  请先选择用户: 'Select a user first',
  移除成员: 'Remove member',
  '确定把「{{name}}」移出该租户吗？': 'Remove "{{name}}" from this tenant?',
  移除: 'Remove',
  停用: 'Disable',
  租户管理员: 'Tenant administrator',
  用户导航: 'User navigation',
  系统管理员视图: 'System administrator view',
  只读查看: 'Read only',
  我的账户: 'My account',
  资料: 'Profile',
  资料详情: 'Profile details',
  关联账号: 'Linked accounts',
  令牌: 'Tokens',
  'OAuth 日志': 'OAuth log',
  操作日志: 'Activity log',
  通知记录: 'Notification records',
  用户详情: 'User details',
  返回用户列表: 'Back to users',
  没有权限查看该用户: 'You do not have permission to view this user',
  用户不存在: 'User not found',
  基础资料: 'Basic information',
  请选择租户: 'Select a tenant',
  登录配置加载失败: 'Failed to load sign-in configuration',
  '当前租户「{{name}}」下没有访问该页面的权限。': 'You do not have permission to access this page in tenant "{{name}}".',
  安全评分: 'Security score',
  密码强度: 'Password strength',
  请输入原密码: 'Enter your current password',
  当前登录方式无需输入原密码: 'No current password is required for this sign-in method',
  导出个人数据: 'Export my data',
  已开启: 'Enabled',
  未开启: 'Not enabled',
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
