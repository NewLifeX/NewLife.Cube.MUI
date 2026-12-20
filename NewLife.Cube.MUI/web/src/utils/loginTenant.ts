/**
 * 登录页租户上下文（A-09 / A-11）。
 *
 * 后端在 EnableTenant 且 LoginShowTenant 时下发 loginShowTenant、loginTenantSwitch、
 * tenantName、code 与可切换的 tenants；这里集中做归一化，页面只消费解析结果。
 */
import type { LoginConfig, TenantOption } from '@newlifex/cube';

/** 登录页可切换租户 */
export type LoginTenantOption = TenantOption;

/** 带租户上下文字段的登录配置 */
export type LoginTenantConfig = LoginConfig;

/** 登录页租户视图状态 */
export interface LoginTenantView {
  /** 是否显示租户提示条 */
  showBanner: boolean;
  /** 是否显示租户切换下拉 */
  showSwitch: boolean;
  /** 可切换租户 */
  options: LoginTenantOption[];
  /** 当前租户编号 */
  currentId: number | null;
  /** 当前租户名称（缺失时回退编码） */
  currentName: string;
}

/**
 * 归一化后端租户配置，过滤非法编号并按编号去重。
 *
 * @param options 后端 tenants
 * @returns 合法租户列表
 */
export function normalizeLoginTenants(options?: LoginTenantOption[] | null): LoginTenantOption[] {
  if (!Array.isArray(options)) return [];
  const seen = new Set<number>();
  const list: LoginTenantOption[] = [];
  for (const option of options) {
    const id = Number(option?.id);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    list.push({ ...option, id });
  }
  return list;
}

/**
 * 计算登录页租户提示与下拉状态。
 *
 * @param config 登录配置
 * @param selectedId 本地刚切换的租户编号
 * @returns 页面展示所需的租户视图
 */
export function resolveLoginTenant(config?: LoginTenantConfig | null, selectedId?: number | null): LoginTenantView {
  const options = normalizeLoginTenants(config?.tenants);
  let currentId = typeof selectedId === 'number' && Number.isInteger(selectedId) && selectedId > 0 ? selectedId : null;
  if (currentId == null && config?.code) {
    currentId = options.find((item) => item.code === config.code)?.id ?? null;
  }
  const selected = options.find((item) => item.id === currentId);
  const currentName = String(config?.tenantName || selected?.name || selected?.code || config?.code || '').trim();
  return {
    showBanner: config?.loginShowTenant === true && !!currentName,
    showSwitch: config?.loginTenantSwitch === true && options.length > 0,
    options,
    currentId: currentId ?? selected?.id ?? null,
    currentName,
  };
}

/**
 * 切换租户时传给 /Auth/LoginConfig 的标识：优先编码，缺失时退回编号。
 *
 * @param option 目标租户
 * @returns 查询参数值
 */
export function loginTenantKey(option?: LoginTenantOption | null): string {
  if (!option) return '';
  return option.code || String(option.id);
}
