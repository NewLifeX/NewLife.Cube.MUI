/**
 * 表单校验（必填 + 常用格式）
 *
 * 必填口径复用共享包 `validateRequiredFields`，这里补充邮箱/手机/网址/JSON/长度校验。
 */
import type { FieldMapping } from '@newlifex/cube';
import { t } from '@/i18n';
import { getFieldValue, validateRequiredFields } from '@newlifex/cube';

export interface FormError {
  field: string;
  message: string;
}

/** CLR 数值类型名（小写） */
const NUMBER_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal',
]);

/**
 * 表单控件产出的字符串还原为字段声明的类型。
 *
 * MUI Select 的 value 始终是字符串，而后端枚举/数值字段按 JSON number 反序列化；
 * 直接提交会得到“请求数据格式不正确”。带数据源的 String 字段（如 RoleIds="1,2"）保持文本。
 */
export function coerceFormValues(fields: FieldMapping[], values: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...values };
  for (const mapping of fields) {
    const field = mapping.field;
    const value = result[field.name];
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      result[field.name] = value.map((item) => coerceValue(field, item));
      continue;
    }
    result[field.name] = coerceValue(field, value);
  }
  return result;
}

function coerceValue(field: FieldMapping['field'], value: unknown): unknown {
  if (value === null || value === undefined || value === '' || value instanceof Date) return value;
  const typeName = (field.typeName ?? '').toLowerCase();
  if (NUMBER_TYPES.has(typeName)) {
    const number = Number(value);
    return Number.isFinite(number) ? number : value;
  }
  if (field.dataSource && typeName !== 'string' && typeName !== 'boolean' && typeName !== 'guid') {
    const text = String(value);
    if (/^-?\d+$/.test(text)) return Number(text);
  }
  return value;
}

/**
 * 校验表单值
 *
 * @param fields 表单字段
 * @param values 表单值
 * @returns 错误列表；空数组表示通过
 */
export function validateFormFields(fields: FieldMapping[], values: Record<string, unknown>): FormError[] {
  const errors: FormError[] = validateRequiredFields(fields, values).map((item) => ({
    field: item.name,
    message: item.message,
  }));
  const seen = new Set(errors.map((item) => item.field));

  for (const mapping of fields) {
    const field = mapping.field;
    if (field.readOnly) continue;
    const value = getFieldValue(values, field.name);
    if (value === null || value === undefined || value === '') continue;
    const text = String(value);
    const add = (message: string) => {
      if (!seen.has(field.name)) {
        errors.push({ field: field.name, message });
        seen.add(field.name);
      }
    };

    const itemType = (field.itemType || '').toLowerCase();
    if (itemType === 'email' || mapping.widget === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) add(t('{{label}} 邮箱格式不正确', { label: field.displayName || field.name }));
    } else if (itemType === 'mobile' || mapping.widget === 'phone') {
      if (!/^1\d{10}$/.test(text)) add(t('{{label}} 手机号格式不正确', { label: field.displayName || field.name }));
    } else if (mapping.widget === 'url' || mapping.widget === 'link') {
      if (!/^(https?:\/\/|\/)/i.test(text)) add(t('{{label}} 网址格式不正确', { label: field.displayName || field.name }));
    } else if (mapping.widget === 'json' || itemType === 'json') {
      try {
        JSON.parse(text);
      } catch {
        add(t('{{label}} 不是合法的 JSON', { label: field.displayName || field.name }));
      }
    }

    if (field.length && field.length > 0 && text.length > field.length) {
      add(t('{{label}} 长度不能超过 {{max}}', { label: field.displayName || field.name, max: field.length }));
    }
  }

  return errors;
}

/**
 * 按字段 Category 分组：无分类字段归入默认组并置首，其余分类按首次出现顺序。
 *
 * @param fields 字段映射
 * @param defaultLabel 默认组标题
 * @returns [分组标题, 字段列表] 数组；全部无分类时只有一个默认组
 */
export function groupFieldsByCategory(fields: FieldMapping[], defaultLabel: string): [string, FieldMapping[]][] {
  const defaults: FieldMapping[] = [];
  const map = new Map<string, FieldMapping[]>();
  for (const mapping of fields) {
    const key = mapping.field.category?.trim();
    if (!key || key === defaultLabel) defaults.push(mapping);
    else map.set(key, [...(map.get(key) ?? []), mapping]);
  }
  const groups = [...map.entries()];
  if (defaults.length) groups.unshift([defaultLabel, defaults]);
  return groups;
}
