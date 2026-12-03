/**
 * 表单校验（必填 + 常用格式）
 *
 * 必填口径复用共享包 `validateRequiredFields`，这里补充邮箱/手机/网址/JSON/长度校验。
 */
import type { FieldMapping } from '@newlifex/cube';
import { getFieldValue, validateRequiredFields } from '@newlifex/cube';

export interface FormError {
  field: string;
  message: string;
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
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) add(`${field.displayName || field.name} 邮箱格式不正确`);
    } else if (itemType === 'mobile' || mapping.widget === 'phone') {
      if (!/^1\d{10}$/.test(text)) add(`${field.displayName || field.name} 手机号格式不正确`);
    } else if (mapping.widget === 'url' || mapping.widget === 'link') {
      if (!/^(https?:\/\/|\/)/i.test(text)) add(`${field.displayName || field.name} 网址格式不正确`);
    } else if (mapping.widget === 'json' || itemType === 'json') {
      try {
        JSON.parse(text);
      } catch {
        add(`${field.displayName || field.name} 不是合法的 JSON`);
      }
    }

    if (field.length && field.length > 0 && text.length > field.length) {
      add(`${field.displayName || field.name} 长度不能超过 ${field.length}`);
    }
  }

  return errors;
}
