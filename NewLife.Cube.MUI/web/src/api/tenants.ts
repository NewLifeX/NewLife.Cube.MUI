/**
 * 我的租户 API（/Auth/Tenants、/Auth/SwitchTenant）
 *
 * 共享包 @newlifex/cube@0.2.0 的 `switchTenant` 把 tenantId 放进 JSON 体，且没有 tenants 方法；
 * 后端 `SwitchTenant(Int32 tenantId)` 按查询字符串绑定。这里用静默客户端按真实契约直连：
 * 不触发全局错误提示（由调用页统一展示一次），401 仍沿用全局登录失效处理。
 */
import { ApiError, clearPageMetaCache, createRequest, type ApiResponse } from '@newlifex/cube';
import { silentServiceClient } from '@/api';
import { useTenantSwitchStore } from '@/stores/tenantSwitch';
import {
  buildSwitchTenantRequest,
  isSwitchTenantSuccess,
  isTenantsResponseOk,
  normalizeTenantResult,
  type TenantMembershipResult,
} from '@/utils/tenant';

const request = createRequest(silentServiceClient);

/** 已有切换进行中，调用被拒绝（调用方应静默忽略） */
export class TenantSwitchBusyError extends Error {
  constructor() {
    super('Tenant switch already in progress');
    this.name = 'TenantSwitchBusyError';
  }
}

/** 是否为“切换进行中”拒绝 */
export function isTenantSwitchBusy(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'TenantSwitchBusyError';
}

/** 响应不是约定的信封（204、空体、HTML 错页等）：消息留空，由调用方使用本地化兜底文案 */
function unexpectedResponse(code?: unknown): ApiError {
  return new ApiError({ code: typeof code === 'number' && code !== 0 ? code : -1, message: '' } as ApiResponse<unknown>);
}

/**
 * 读取当前用户全部租户成员关系（含停用关系与停用租户）
 *
 * @returns 归一化后的租户开关、当前租户、系统管理员标记与成员关系
 */
export async function fetchTenants(): Promise<TenantMembershipResult> {
  const res = await request<TenantMembershipResult>({ url: '/Auth/Tenants', method: 'get' });
  if (!isTenantsResponseOk(res)) throw unexpectedResponse((res as { code?: unknown } | undefined)?.code);
  return normalizeTenantResult(res.data);
}

/**
 * 切换当前租户
 *
 * 只有 `{ code: 0, data: true }` 才算成功；其余（204、空体、HTML 错页、code!=0）都抛错，且不清缓存。
 * 成功后新租户已写入服务端 HttpOnly Cookie；MUI 不在本地保存租户编码，因此无需清理本地租户存储。
 * 这里只清理页面元数据缓存，调用方随后整页刷新；成功时锁保持到刷新，失败时释放。
 *
 * @param tenantId 租户编号。0=管理后台（仅系统管理员），大于 0=租户
 * @throws TenantSwitchBusyError 已有切换进行中
 */
export async function switchTenant(tenantId: number): Promise<void> {
  const config = buildSwitchTenantRequest(tenantId);
  if (!useTenantSwitchStore.getState().begin(tenantId)) throw new TenantSwitchBusyError();

  try {
    const res = await request<boolean>({ url: '/Auth/SwitchTenant', method: 'post', ...config });
    if (!isSwitchTenantSuccess(res)) throw unexpectedResponse((res as { code?: unknown } | undefined)?.code);
    clearPageMetaCache();
  } catch (error) {
    useTenantSwitchStore.getState().end();
    throw error;
  }
}
