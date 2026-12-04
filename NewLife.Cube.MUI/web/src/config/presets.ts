/**
 * 页面呈现配置（C-13 preset）
 *
 * 只改呈现（列宽/顺序/表单分组/树形父字段），不改字段类型与提交语义。
 * 需要在应用启动时导入一次，PageLogic 会在加载 `/meta` 后应用。
 */
import { registerPagePreset } from '@newlifex/cube';

// 树形实体：按 ParentId 自动识别父字段
registerPagePreset('/Admin/Menu', {
  treeBy: 'ParentId',
  form: { columns: 2, groupBy: 'category' },
});

registerPagePreset('/Admin/Department', {
  treeBy: 'ParentId',
  form: { columns: 2, groupBy: 'category' },
});

registerPagePreset('/Admin/Area', {
  treeBy: 'ParentId',
  list: { remove: ['FullName'] },
});

// 用户：列表不展示密码与敏感字段；表单按分类分组两列
registerPagePreset('/Admin/User', {
  list: { remove: ['Password', 'Question', 'Answer'] },
  form: { columns: 2, groupBy: 'category' },
});

// 角色：两列表单
registerPagePreset('/Admin/Role', {
  form: { columns: 2, groupBy: 'category' },
});

// 日志：只读列表，隐藏扩展字段
registerPagePreset('/Admin/Log', {
  list: { remove: ['Ex1', 'Ex2', 'Ex3', 'Ex4', 'Ex5', 'Ex6'] },
});

export {};
