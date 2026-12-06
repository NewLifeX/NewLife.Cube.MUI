/**
 * 表单校验（必填 + 常用格式）
 *
 * 必填口径复用共享包 `validateRequiredFields`，这里补充邮箱/手机/网址/JSON/长度校验。
 * 映射字段按共享 `mapValueKey` 读写关联键；后端 PUT 以“显式提交 null”清空字段，
 * 未提交字段保持原值，因此关联字段清空必须显式提交 null（可空）或 0（非空数值键）。
 */
import type { FieldMapping } from '@newlifex/cube';
import { t } from '@/i18n';
import { getFieldValue, mapValueKey, validateRequiredFields } from '@newlifex/cube';

export interface FormError {
  field: string;
  message: string;
}

/** CLR 数值类型名（小写） */
const NUMBER_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal',
]);

/** 是否用户关联字段 */
function isUserField(field: FieldMapping['field']): boolean {
  return String(field.itemType ?? '').trim().toLowerCase() === 'user';
}

/** 是否关联字段（映射字段或用户关联） */
function isAssociationField(field: FieldMapping['field']): boolean {
  return !!field.mapField || isUserField(field);
}

/** 关联字段实际提交值的类型名 */
function associationTypeName(field: FieldMapping['field']): string {
  return String((field.mapField ? field.mapTypeName : field.typeName) ?? '').toLowerCase();
}

/**
 * 关联键是否可空。
 *
 * 非映射字段直接使用自身 nullable；映射字段的 nullable 属于虚拟显示字段，
 * 不能代表关联键。后端目前未下发 mapNullable，缺失时返回 undefined。
 */
function mapKeyNullable(field: FieldMapping['field']): boolean | undefined {
  if (!field.mapField) return field.nullable === true;
  const raw = (field as FieldMapping['field'] & { mapNullable?: unknown }).mapNullable;
  return typeof raw === 'boolean' ? raw : undefined;
}

/** 关联字段缺失（清空或数值 0），用于必填校验 */
function isMissingAssociationValue(field: FieldMapping['field'], value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  return NUMBER_TYPES.has(associationTypeName(field)) && Number(value) === 0;
}

/** 用户显式清空产生的值；初始 0 不属于清空，未触碰时必须保留 */
function isClearAssociationValue(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** 清空关联字段时显式提交的值；映射键可空性未知时返回 undefined，禁止猜测 */
function emptyAssociationValue(field: FieldMapping['field']): number | string | null | undefined {
  const nullable = mapKeyNullable(field);
  if (nullable === undefined) return undefined;
  if (NUMBER_TYPES.has(associationTypeName(field))) return nullable ? null : 0;
  return nullable ? null : '';
}

/** 表单字段是否禁用：映射字段的显示属性通常只读，但关联键仍可编辑 */
export function isFieldDisabled(field: FieldMapping['field']): boolean {
  return field.readOnly === true && !field.mapField;
}

/**
 * 按表单值键归一化服务端模型
 *
 * 映射字段取 `mapField` 关联键，显示名不进入表单，避免误提交只读展示属性。
 *
 * @param data 服务端详情或行数据
 * @param fields 表单字段
 * @returns 以关联键/字段名为键的表单模型
 */
export function normalizeFormModel(
  data: Record<string, unknown> | null | undefined,
  fields: FieldMapping[],
): Record<string, unknown> {
  const model: Record<string, unknown> = {};
  if (!data) return model;
  for (const mapping of fields) {
    const field = mapping.field;
    const key = mapValueKey(field);
    const value = getFieldValue(data, key);
    if (value !== undefined) model[key] = value;
    // 映射显示名仅用于回显，提交前会被 coerceFormValues 移除
    if (key !== field.name) {
      const label = getFieldValue(data, field.name);
      if (label !== undefined) model[field.name] = label;
    }
  }
  return model;
}

/**
 * 表单控件产出的字符串还原为字段声明的类型。
 *
 * MUI Select 的 value 始终是字符串，而后端枚举/数值字段按 JSON number 反序列化；
 * 直接提交会得到“请求数据格式不正确”。带数据源的 String 字段（如 RoleIds="1,2"）保持文本。
 * 关联字段按 mapTypeName 还原，清空时显式提交 null 或 0，保证 PUT 能清除旧值。
 */
export function coerceFormValues(fields: FieldMapping[], values: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...values };
  for (const mapping of fields) {
    const field = mapping.field;
    const key = mapValueKey(field);
    // 未出现在表单中的字段保持原值；PUT 不会因为省略而清空
    if (!Object.prototype.hasOwnProperty.call(values, key)) continue;

    const value = result[key];
    if (isAssociationField(field) && isClearAssociationValue(value)) {
      const empty = emptyAssociationValue(field);
      if (empty === undefined) {
        // 映射键可空性未知：不猜测 null/0；显式空串由校验阻止提交
        if (value === '') delete result[key];
        else result[key] = coerceValue(field, value);
      } else {
        result[key] = empty;
      }
      if (field.mapField && field.mapField !== field.name) delete result[field.name];
      continue;
    }
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      result[key] = value.map((item) => coerceValue(field, item));
      continue;
    }
    result[key] = coerceValue(field, value);
  }

  // 映射字段只提交关联键，不提交只读显示名
  for (const mapping of fields) {
    const field = mapping.field;
    if (field.mapField && field.mapField !== field.name) delete result[field.name];
  }
  return result;
}

/**
 * 配置页（ObjectController/ConfigController）提交前检查。
 *
 * ConfigController 会统一把 nullable 置 true，且 ObjectController 整对象绑定，
 * 没有“0 表示无关联”的配置域契约。itemType=user 显式清空时明确阻止提交；
 * 未触碰的初值 0 原样保留。
 */
export function coerceConfigFormValues(
  fields: FieldMapping[],
  values: Record<string, unknown>,
): { values: Record<string, unknown>; errors: FormError[] } {
  const result: Record<string, unknown> = { ...values };
  const errors: FormError[] = [];
  for (const mapping of fields) {
    const field = mapping.field;
    const key = mapValueKey(field);
    if (isUserField(field) && result[key] === '') {
      errors.push({ field: field.name, message: t('配置页不支持清空用户关联字段') });
    }
    if (field.mapField && field.mapField !== field.name) delete result[field.name];
  }
  return { values: result, errors };
}
function coerceValue(field: FieldMapping['field'], value: unknown): unknown {
  if (value === null || value === undefined || value === '' || value instanceof Date) return value;
  const typeName = String((field.mapField ? field.mapTypeName : field.typeName) ?? '').toLowerCase();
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

/** 按错误里的提交键找回字段，错误定位统一使用显示字段名 */
function findErrorField(fields: FieldMapping[], key: string): FieldMapping | undefined {
  const lower = key.toLowerCase();
  return fields.find(
    (mapping) => mapValueKey(mapping.field).toLowerCase() === lower || mapping.field.name.toLowerCase() === lower,
  );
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
    field: findErrorField(fields, item.name)?.field.name ?? item.name,
    message: item.message,
  }));
  const seen = new Set(errors.map((item) => item.field));

  const add = (field: FieldMapping['field'], message: string) => {
    if (seen.has(field.name)) return;
    errors.push({ field: field.name, message });
    seen.add(field.name);
  };

  // 关联字段必须校验实际提交键；显示名存在不能替代关联键，数值 0 也视为未选择
  for (const mapping of fields) {
    const field = mapping.field;
    if (!isAssociationField(field)) continue;
    const value = getFieldValue(values, mapValueKey(field));
    if (field.required && isMissingAssociationValue(field, value)) {
      add(field, t('{{label}} 不能为空', { label: field.displayName || field.name }));
    }
    // 映射键可空性未知时拒绝“清空”提交，避免猜测 null/0 导致错误写入
    if (field.mapField && value === '' && mapKeyNullable(field) === undefined) {
      add(field, t('映射字段缺少关联键可空性元数据，无法安全清空'));
    }
  }

  for (const mapping of fields) {
    const field = mapping.field;
    if (isFieldDisabled(field) || field.mapField) continue;
    const value = getFieldValue(values, field.name);
    if (value === null || value === undefined || value === '') continue;
    const text = String(value);

    const itemType = (field.itemType || '').toLowerCase();
    if (itemType === 'email' || mapping.widget === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) add(field, t('{{label}} 邮箱格式不正确', { label: field.displayName || field.name }));
    } else if (itemType === 'mobile' || mapping.widget === 'phone') {
      if (!/^1\d{10}$/.test(text)) add(field, t('{{label}} 手机号格式不正确', { label: field.displayName || field.name }));
    } else if (mapping.widget === 'url' || mapping.widget === 'link') {
      if (!/^(https?:\/\/|\/)/i.test(text)) add(field, t('{{label}} 网址格式不正确', { label: field.displayName || field.name }));
    } else if (mapping.widget === 'json' || itemType === 'json') {
      try {
        JSON.parse(text);
      } catch {
        add(field, t('{{label}} 不是合法的 JSON', { label: field.displayName || field.name }));
      }
    }

    if (field.length && field.length > 0 && text.length > field.length) {
      add(field, t('{{label}} 长度不能超过 {{max}}', { label: field.displayName || field.name, max: field.length }));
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
