/**
 * 账号安全展示层的纯函数。
 *
 * 安全评分只使用服务端返回的真实保护状态：账号启用、邮箱验证、手机验证与 MFA。
 * 后端未提供 MFA 能力时不计入分母，避免无端扣分；密码强度仅作即时反馈，
 * 不改变服务端的提交校验。
 */

/** 安全评分输入 */
export interface SecurityPosture {
  enable?: boolean;
  mailVerified?: boolean;
  mobileVerified?: boolean;
  mfaEnabled?: boolean;
  mfaAvailable?: boolean;
}

/** 密码强度档位上限 */
export const PASSWORD_STRENGTH_MAX = 4;

/**
 * 为密码输入打分（0-4）：空串为 0，非空至少 1。
 *
 * @param password 新密码原文
 * @returns 强度档位
 */
export function scorePasswordStrength(password: string): number {
  if (!password) return 0;
  let points = 0;
  if (password.length >= 8) points++;
  if (password.length >= 12) points++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points++;
  if (/\d/.test(password)) points++;
  if (/[^a-zA-Z0-9]/.test(password)) points++;
  return Math.max(1, Math.min(PASSWORD_STRENGTH_MAX, Math.ceil((points / 5) * PASSWORD_STRENGTH_MAX)));
}

/**
 * 按真实保护状态计算 0-100 的安全评分。
 *
 * 权重：账号启用 20、邮箱验证 20、手机验证 20、MFA 40。
 *
 * @param posture 当前账号安全状态
 * @returns 0-100 的整数评分
 */
export function computeSecurityScore(posture: SecurityPosture): number {
  const factors: Array<{ weight: number; earned: boolean }> = [
    { weight: 20, earned: posture.enable === true },
    { weight: 20, earned: posture.mailVerified === true },
    { weight: 20, earned: posture.mobileVerified === true },
  ];
  if (posture.mfaAvailable) factors.push({ weight: 40, earned: posture.mfaEnabled === true });
  const total = factors.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0) return 0;
  const earned = factors.reduce((sum, item) => sum + (item.earned ? item.weight : 0), 0);
  return Math.round((earned / total) * 100);
}
