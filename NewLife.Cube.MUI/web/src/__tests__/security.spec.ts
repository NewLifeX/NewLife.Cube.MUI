import { describe, expect, it } from 'vitest';
import { computeSecurityScore, PASSWORD_STRENGTH_MAX, scorePasswordStrength } from '@/utils/security';

describe('账户安全评分', () => {
  it('按账号、邮箱、手机与 MFA 权重计算', () => {
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: true,
        mfaEnabled: true,
      }),
    ).toBe(100);
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: true,
        mfaEnabled: false,
      }),
    ).toBe(60);
    expect(computeSecurityScore({ enable: true, mfaAvailable: false })).toBe(33);
  });

  it('MFA 不可用时不把该项计入分母', () => {
    expect(
      computeSecurityScore({ enable: true, mailVerified: true, mobileVerified: true, mfaAvailable: false }),
    ).toBe(100);
    expect(computeSecurityScore({ mfaAvailable: false })).toBe(0);
  });
});

describe('密码强度', () => {
  it('空密码为 0，非空至少 1 且不超过上限', () => {
    expect(scorePasswordStrength('')).toBe(0);
    expect(scorePasswordStrength('a')).toBe(1);
    expect(scorePasswordStrength('Abcd1234!')).toBe(PASSWORD_STRENGTH_MAX);
    expect(scorePasswordStrength('VeryLongPassword123!')).toBe(PASSWORD_STRENGTH_MAX);
  });

  it('长度、大小写、数字与符号越多强度越高', () => {
    expect(scorePasswordStrength('abcdefgh')).toBeLessThan(scorePasswordStrength('Abcdef12'));
    expect(scorePasswordStrength('Abcdef12')).toBeLessThanOrEqual(scorePasswordStrength('Abcdef12!'));
  });
});
