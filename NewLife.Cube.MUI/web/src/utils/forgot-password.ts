/** 重置密码表单输入 */
export interface ResetPasswordForm {
  username: string;
  channel: 'Sms' | 'Mail';
  code: string;
  newPassword: string;
  confirmPassword: string;
}

/** 重置密码校验结果：命中字段与提示文案，校验通过返回 null */
import { t } from '@/i18n';
export type ResetPasswordError = [keyof ResetPasswordForm, string];

/**
 * 校验重置密码第二步表单
 *
 * 与后端 `Auth/ResetPassword` 的入参约束保持一致：验证码必填、新密码不少于 6 位、两次输入一致。
 */
export function validateResetPassword(form: ResetPasswordForm): ResetPasswordError | null {
  if (!form.username) return ['username', t('请输入手机号或邮箱')];
  if (!form.code) return ['code', t('请输入验证码')];
  if (!form.newPassword) return ['newPassword', t('请输入新密码')];
  if (form.newPassword.length < 6) return ['newPassword', t('密码不少于6位')];
  if (!form.confirmPassword) return ['confirmPassword', t('请再次输入新密码')];
  if (form.newPassword !== form.confirmPassword) return ['confirmPassword', t('两次密码不一致')];

  return null;
}

/** 找回密码入口路由。各皮肤登录页据此渲染「忘记密码」链接 */
export const FORGOT_PASSWORD_PATH = '/forgot-password';

/**
 * 根据账号格式推断验证码渠道
 *
 * @param account 手机号或邮箱
 * @returns Mail/Sms；无法识别返回空串
 */
export function guessChannel(account: string): 'Sms' | 'Mail' | '' {
  const text = account.trim();
  if (!text) return '';
  if (text.includes('@')) return 'Mail';
  if (/^\+?\d{6,}$/.test(text.replace(/[\s-]/g, ''))) return 'Sms';
  return '';
}
