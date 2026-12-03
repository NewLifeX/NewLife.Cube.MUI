/**
 * 登录页
 *
 * 1. 并行加载 /Cube/Site（品牌/语言/功能开关）与 /Auth/LoginConfig（登录能力），支持 ?tenant= 租户标识
 * 2. 密码登录自动 RSA Challenge 加密（共享包内置）
 * 3. 图片验证码、记住登录、短信/邮箱验证码登录
 * 4. MFA 二步验证、账号未激活提示与重发
 * 5. OAuth 第三方登录（source=front-end 回调）
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Divider,
  FormControlLabel,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { LockOutlined, PersonOutline, SecurityOutlined } from '@mui/icons-material';
import { MfaLoginLogic, type AuthCategory, type CaptchaResult, type LoginConfig, type LoginResult, type SiteConfig } from '@newlifex/cube';
import api from '@/api';
import { useUserStore } from '@/stores/user';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';

type Mode = 'password' | 'sms' | 'mail';

/** 从登录响应消息中提取 MFA 令牌（消息形如 "mfa_required:xxx"） */
function extractMfaToken(message?: string): string {
  if (!message) return '';
  const index = message.indexOf('mfa_required:');
  return index >= 0 ? message.slice(index + 'mfa_required:'.length).trim() : '';
}

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const login = useUserStore((state) => state.login);
  const loginByCode = useUserStore((state) => state.loginByCode);

  const tenant = params.get('tenant') ?? params.get('tenantCode') ?? params.get('code') ?? undefined;
  const redirect = params.get('redirect') ?? params.get('r') ?? '/';

  const [config, setConfig] = useState<LoginConfig | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [mode, setMode] = useState<Mode>('password');
  const [username, setUsername] = useState(params.get('username') ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [remember, setRemember] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaVerifying, setMfaVerifying] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const mfaRef = useRef<MfaLoginLogic | null>(null);
  const [activation, setActivation] = useState<Partial<LoginResult> | null>(null);

  const loginCfg = config?.login;
  const registerCfg = config?.register;
  const showPassword = loginCfg?.password !== false;
  const showSms = !!loginCfg?.sms;
  const showMail = !!loginCfg?.mail;
  const showCaptcha = !!loginCfg?.captcha;
  const showRegister = registerCfg?.enabled === true;
  const oauthProviders = config?.oauth ?? [];
  const siteName = siteConfig?.name || '魔方管理平台';

  useEffect(() => {
    api.user.getLoginConfig(tenant).then((res) => setConfig(res.data)).catch(() => {});
    api.site
      .getSite(tenant)
      .then((res) => setSiteConfig(res.data))
      .catch(() => {});
  }, [tenant]);

  const refreshCaptcha = useCallback(async () => {
    try {
      const res = await api.user.getCaptcha();
      setCaptcha(res.data ?? null);
      setCaptchaCode('');
    } catch {
      setCaptcha(null);
    }
  }, []);

  useEffect(() => {
    if (showCaptcha) void refreshCaptcha();
  }, [showCaptcha, refreshCaptcha]);

  // 验证码倒计时
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const modes = useMemo(() => {
    const list: Array<{ value: Mode; label: string }> = [];
    if (showPassword) list.push({ value: 'password', label: t('密码登录') });
    if (showSms) list.push({ value: 'sms', label: t('短信登录') });
    if (showMail) list.push({ value: 'mail', label: t('邮箱登录') });
    return list;
  }, [showPassword, showSms, showMail]);

  useEffect(() => {
    if (modes.length && !modes.some((item) => item.value === mode)) setMode(modes[0].value);
  }, [modes, mode]);

  const sendLoginCode = async () => {
    if (!username) {
      setError(mode === 'sms' ? t('请输入手机号') : t('请输入邮箱'));
      return;
    }
    setSending(true);
    setError('');
    try {
      await api.user.sendCode({
        channel: mode === 'sms' ? 'Sms' : 'Mail',
        username,
        action: 'login',
        ...(showCaptcha && captcha ? { captchaId: captcha.captchaId, captchaCode } : {}),
      });
      notify.success(t('验证码已发送'));
      setCountdown(60);
      if (showCaptcha) void refreshCaptcha();
    } catch (err) {
      setError((err as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const afterLogin = () => {
    notify.success(t('登录成功'));
    navigate(redirect || '/', { replace: true });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const captchaId = showCaptcha ? captcha?.captchaId : undefined;
      const captchaAnswer = showCaptcha ? captchaCode : undefined;
      const response =
        mode === 'password'
          ? await login(username, password, captchaId, captchaAnswer, remember)
          : await loginByCode(username, code, (mode === 'sms' ? 'mobile' : 'mail') as AuthCategory, captchaId, captchaAnswer);

      const data = response.data as LoginResult | undefined;
      const mfa = extractMfaToken(response.message);

      if (mfa && !data?.accessToken) {
        mfaRef.current = new MfaLoginLogic(api, mfa, (partial) => setMfaVerifying(!!partial.verifying));
        setMfaToken(mfa);
        setMfaCode('');
        setMfaError('');
        return;
      }

      if (data?.pendingActivation) {
        setActivation(data);
        return;
      }

      if (data?.accessToken) afterLogin();
      else setError(response.message || t('用户名或密码错误'));
    } catch (err) {
      setError((err as Error)?.message || t('登录失败'));
      if (showCaptcha) void refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const verifyMfa = async () => {
    if (!mfaRef.current || !mfaCode) return;
    const result = await mfaRef.current.verify(mfaCode);
    if (result?.accessToken) afterLogin();
    else setMfaError(mfaRef.current.state.error || t('验证码错误'));
  };

  const resendActivation = async (channel: string, account: string) => {
    try {
      await api.user.sendActivateCode(channel, account);
      notify.success(t('验证码已发送'));
    } catch (err) {
      notify.error((err as Error)?.message || t('发送失败'));
    }
  };

  const startOAuth = (name: string) => {
    const redirectUri = `${window.location.origin}${redirect || '/'}`;
    window.location.href = `/Sso/Login/${encodeURIComponent(name)}?source=front-end&redirect_uri=${encodeURIComponent(redirectUri)}`;
  };

  const passwordLoginEnabled = showPassword;
  // 密码禁用且只有一个 OAuth 时自动跳转第三方
  useEffect(() => {
    if (config && !passwordLoginEnabled && oauthProviders.length === 1) startOAuth(oauthProviders[0].name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
        background: siteConfig?.loginBackground
          ? `center / cover no-repeat url(${siteConfig.loginBackground})`
          : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      }}
    >
      <Card sx={{ width: 420, maxWidth: '100%', p: 1 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Box textAlign="center" mb={2}>
            {siteConfig?.logo ? (
              <Avatar src={siteConfig.logo} sx={{ width: 60, height: 60, mx: 'auto', mb: 1 }} />
            ) : (
              <SecurityOutlined color="primary" sx={{ fontSize: 48, mb: 1 }} />
            )}
            <Typography variant="h5" fontWeight={600}>
              {siteName}
            </Typography>
            {siteConfig?.loginTip ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {siteConfig.loginTip}
              </Typography>
            ) : null}
          </Box>

          {error ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          ) : null}

          {activation ? (
            <Stack spacing={2}>
              <Alert severity="warning">{t('请通过邮箱或手机验证激活账号后登录。')}</Alert>
              {(activation.targets ?? []).map((target, index) => {
                const channel = (activation.channels ?? [])[index] === 'sms' ? 'Sms' : 'Mail';
                return (
                  <Box key={`${target}-${index}`} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ flex: 1 }}>
                      {target}
                    </Typography>
                    <Button size="small" onClick={() => void resendActivation(channel, target)}>
                      {t('重新发送')}
                    </Button>
                  </Box>
                );
              })}
              <Button onClick={() => setActivation(null)}>{t('返回登录')}</Button>
            </Stack>
          ) : mfaToken ? (
            <Stack spacing={2}>
              <Alert severity="info">{t('请输入身份验证器应用中的 6 位动态验证码。')}</Alert>
              <TextField
                autoFocus
                fullWidth
                label={t('6 位动态验证码')}
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                slotProps={{ htmlInput: { maxLength: 6, inputMode: 'numeric' } }}
                error={!!mfaError}
                helperText={mfaError}
              />
              <Button variant="contained" size="large" disabled={mfaVerifying} onClick={() => void verifyMfa()}>
                {t('验证')}
              </Button>
              <Button
                onClick={() => {
                  mfaRef.current = null;
                  setMfaToken('');
                }}
              >
                {t('返回登录')}
              </Button>
            </Stack>
          ) : (
            <>
              {modes.length > 1 ? (
                <ToggleButtonGroup
                  fullWidth
                  exclusive
                  size="small"
                  value={mode}
                  onChange={(_, value: Mode | null) => value && setMode(value)}
                  sx={{ mb: 2 }}
                >
                  {modes.map((item) => (
                    <ToggleButton key={item.value} value={item.value}>
                      {item.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              ) : null}

              <form onSubmit={handleSubmit}>
                <Stack spacing={2}>
                  <TextField
                    fullWidth
                    autoFocus
                    label={mode === 'password' ? t('用户名') : mode === 'sms' ? t('手机号') : t('邮箱')}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                    slotProps={{ input: { startAdornment: <PersonOutline fontSize="small" sx={{ mr: 1 }} /> } }}
                  />
                  {mode === 'password' ? (
                    <TextField
                      fullWidth
                      type="password"
                      label={t('密码')}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      slotProps={{ input: { startAdornment: <LockOutlined fontSize="small" sx={{ mr: 1 }} /> } }}
                    />
                  ) : (
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                      <TextField
                        fullWidth
                        label={t('验证码')}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        autoComplete="one-time-code"
                      />
                      <Button
                        sx={{ mt: 1, whiteSpace: 'nowrap' }}
                        disabled={sending || countdown > 0}
                        onClick={() => void sendLoginCode()}
                      >
                        {countdown > 0 ? `${countdown}s` : t('发送验证码')}
                      </Button>
                    </Box>
                  )}

                  {showCaptcha ? (
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                      <TextField
                        fullWidth
                        label={t('图形验证码')}
                        value={captchaCode}
                        onChange={(event) => setCaptchaCode(event.target.value)}
                      />
                      {captcha?.image ? (
                        <Box
                          component="img"
                          alt="captcha"
                          title={t('点击刷新')}
                          src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.image)}`}
                          onClick={() => void refreshCaptcha()}
                          sx={{ height: 40, cursor: 'pointer', borderRadius: 1, border: 1, borderColor: 'divider' }}
                        />
                      ) : (
                        <Button sx={{ mt: 1 }} onClick={() => void refreshCaptcha()}>
                          {t('点击刷新')}
                        </Button>
                      )}
                    </Box>
                  ) : null}

                  {mode === 'password' ? (
                    <FormControlLabel
                      control={<Checkbox checked={remember} onChange={(event) => setRemember(event.target.checked)} />}
                      label={t('保存密码')}
                    />
                  ) : null}

                  <Button type="submit" variant="contained" size="large" disabled={loading}>
                    {loading ? t('登录中') : t('登录')}
                  </Button>
                </Stack>
              </form>

              <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
                {showRegister ? (
                  <Button size="small" onClick={() => navigate(`/register${params.toString() ? `?${params}` : ''}`)}>
                    {t('注册账号')}
                  </Button>
                ) : (
                  <span />
                )}
                {loginCfg?.sms || loginCfg?.mail ? (
                  <Button size="small" onClick={() => navigate('/forgot-password')}>
                    {t('忘记密码')}
                  </Button>
                ) : null}
              </Box>
            </>
          )}

          {!mfaToken && !activation && oauthProviders.length ? (
            <>
              <Divider sx={{ my: 2 }}>{t('第三方登录')}</Divider>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="center">
                {oauthProviders.map((provider) => (
                  <Button
                    key={provider.name}
                    variant="outlined"
                    size="small"
                    onClick={() => startOAuth(provider.name)}
                    startIcon={provider.logo ? <Avatar src={provider.logo} sx={{ width: 18, height: 18 }} /> : undefined}
                  >
                    {provider.nickName || provider.name}
                  </Button>
                ))}
              </Stack>
            </>
          ) : null}
        </CardContent>
      </Card>
    </Box>
  );
}
