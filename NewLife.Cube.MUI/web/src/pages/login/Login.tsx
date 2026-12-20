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
  IconButton,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Brightness4Outlined,
  Brightness7Outlined,
  CheckCircleOutlined,
  LanguageOutlined,
  LockOutlined,
  PersonOutlined,
  SecurityOutlined,
} from '@mui/icons-material';
import { useAppStore } from '@/stores/app';
import { MfaLoginLogic, type AuthCategory, type CaptchaResult, type LoginConfig, type LoginResult, type SiteConfig } from '@newlifex/cube';
import api from '@/api';
import LanguageSwitch from '@/components/LanguageSwitch';
import { useUserStore } from '@/stores/user';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { loginTenantKey, resolveLoginTenant, type LoginTenantConfig } from '@/utils/loginTenant';
import { applyRefreshCredentials, getRememberLogin } from '@/utils/tokenRefresh';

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
  const ssoName = params.get('sso') ?? params.get('provider') ?? '';
  const oauthCallbackToken = params.get('token') ?? params.get('oauthToken') ?? '';

  const [config, setConfig] = useState<LoginConfig | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [mode, setMode] = useState<Mode>('password');
  const [username, setUsername] = useState(params.get('username') ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [remember, setRemember] = useState(() => getRememberLogin());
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
  const [mfaRemember, setMfaRemember] = useState(false);
  const [mfaAccount, setMfaAccount] = useState('');
  const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
  const [activeTenant, setActiveTenant] = useState(tenant ?? '');
  const [tenantSwitching, setTenantSwitching] = useState(false);
  const [configError, setConfigError] = useState('');

  // 多租户：后端已用 EnableTenant && LoginShowTenant 合成该开关，解析到租户时提示
  const tenantView = resolveLoginTenant(config as LoginTenantConfig | null, selectedTenantId);
  const tenantTip = tenantView.showBanner
    ? t('正在登录：{{name}}', { name: tenantView.currentName })
    : '';
  const loginCfg = config?.login;
  const registerCfg = config?.register;
  const showPassword = loginCfg?.password !== false;
  const showSms = !!loginCfg?.sms;
  const showMail = !!loginCfg?.mail;
  const showCaptcha = !!loginCfg?.captcha;
  const showRegister = registerCfg?.enabled === true;
  const oauthProviders = config?.oauth ?? [];
  const siteName = siteConfig?.name || t('魔方管理平台');
  const darkMode = useAppStore((state) => state.darkMode);
  const toggleDark = useAppStore((state) => state.toggleDark);

  useEffect(() => {
    // OAuth/SSO 回跳未绑定：带着临时令牌进入注册补齐资料
    if ((params.get('category') ?? '').toLowerCase() === 'oauth' && oauthCallbackToken) {
      navigate(`/register?category=oauth&token=${encodeURIComponent(oauthCallbackToken)}`, { replace: true });
      return;
    }
    let cancelled = false;
    setConfigError('');
    setSelectedTenantId(null);
    setActiveTenant(tenant ?? '');
    void Promise.allSettled([api.user.getLoginConfig(tenant), api.site.getSite(tenant)]).then(([loginResult, siteResult]) => {
      if (cancelled) return;
      if (loginResult.status === 'fulfilled') {
        if (loginResult.value.code !== 0) {
          setConfigError(loginResult.value.message || t('登录配置加载失败'));
        } else {
          setConfig(loginResult.value.data ?? null);
        }
      } else {
        setConfigError((loginResult.reason as Error)?.message || t('登录配置加载失败'));
      }
      if (siteResult.status === 'fulfilled' && siteResult.value.data) {
        setSiteConfig(siteResult.value.data);
      }
    });
    return () => {
      cancelled = true;
    };
    // 仅在租户/回跳参数变化时重新加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, oauthCallbackToken]);

  const refreshCaptcha = useCallback(async () => {
    try {
      const res = await api.user.getCaptcha();
      setCaptcha(res.data ?? null);
      setCaptchaCode('');
    } catch {
      setCaptcha(null);
    }
  }, []);

  /** 登录页换租户：不改变登录态，只重新拉取该租户的登录配置与站点品牌 */
  const switchLoginTenant = async (tenantId: number) => {
    if (tenantSwitching) return;
    const target = tenantView.options.find((item) => item.id === tenantId);
    const key = loginTenantKey(target);
    if (!key) return;
    setTenantSwitching(true);
    try {
      const [loginRes, siteRes] = await Promise.all([api.user.getLoginConfig(key), api.site.getSite(key)]);
      if (loginRes.code !== 0 || !loginRes.data) throw new Error(loginRes.message || t('切换租户失败'));
      setConfig(loginRes.data);
      setSelectedTenantId(tenantId);
      setActiveTenant(key);
      setConfigError('');
      setCaptchaCode('');
      if (siteRes.data) setSiteConfig(siteRes.data);
      if (loginRes.data.login?.captcha) void refreshCaptcha();
    } catch (error) {
      // 切换失败保留原租户与当前配置，避免登录页整体不可用
      notify.error((error as Error)?.message || t('切换租户失败'));
    } finally {
      setTenantSwitching(false);
    }
  };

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
        setMfaAccount(username);
        setMfaRemember(mode === 'password' ? remember : true);
        return;
      }

      if (data?.pendingActivation) {
        setActivation(data);
        return;
      }

      if (data?.accessToken) {
        applyRefreshCredentials(data, mode === 'password' ? remember : true, username);
        afterLogin();
      }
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
    if (result?.accessToken) {
      applyRefreshCredentials(result, mfaRemember, mfaAccount);
      afterLogin();
    }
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
        flexDirection: 'column',
        bgcolor: 'background.default',
        background: siteConfig?.loginBackground ? `center / cover no-repeat url(${siteConfig.loginBackground})` : undefined,
      }}
    >
      {/* 品牌栏：站点标识 + 语言/主题（对齐设计稿登录页 auth-header） */}
      <Box
        component="header"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          px: { xs: 2, md: 4 },
          py: 2,
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Avatar
            src={siteConfig?.logo || undefined}
            variant="rounded"
            sx={{ width: 38, height: 38, bgcolor: 'primary.main', borderRadius: 2.5 }}
          >
            <SecurityOutlined />
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }} noWrap>
              {siteName}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {t('MUI 皮肤 · 魔方快速开发平台')}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <LanguageSwitch />
          <Tooltip title={darkMode ? t('切换浅色') : t('切换深色')}>
            <IconButton size="small" onClick={toggleDark} aria-label={darkMode ? t('切换浅色') : t('切换深色')}>
              {darkMode ? <Brightness7Outlined fontSize="small" /> : <Brightness4Outlined fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      <Box
        sx={{
          flex: 1,
          width: '100%',
          maxWidth: 1280,
          mx: 'auto',
          px: { xs: 2, md: 4 },
          pb: { xs: 3, md: 5 },
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.15fr) minmax(360px, 440px)' },
          gap: { xs: 2, md: 5 },
          alignItems: 'center',
        }}
      >
        {/* 品牌介绍面板（桌面端；设计稿左侧蓝色主视觉） */}
        <Box
          sx={{
            display: { xs: 'none', md: 'flex' },
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 3,
            minHeight: 520,
            p: 5,
            borderRadius: 4,
            color: 'common.white',
            background: 'linear-gradient(135deg, #1976d2 0%, #42a5f5 100%)',
            boxShadow: '0 24px 60px rgba(25, 118, 210, .28)',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              width: 360,
              height: 360,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,.18)',
              top: -80,
              right: -80,
            }}
          />
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <CheckCircleOutlined fontSize="small" />
            <Typography variant="caption" sx={{ letterSpacing: '.08em', textTransform: 'uppercase', opacity: 0.9 }}>
              {t('第三代 SPA 皮肤 · Material Design')}
            </Typography>
          </Stack>
          <Typography sx={{ fontSize: 40, fontWeight: 700, lineHeight: 1.25, maxWidth: 520 }}>
            {t('统一身份，进入你的业务工作台')}
          </Typography>
          <Typography sx={{ fontSize: 15, lineHeight: 1.8, opacity: 0.85, maxWidth: 520 }}>
            {t('把登录、组织、权限、通知与附件放进同一条产品链路，不再拼接多套页面。')}
          </Typography>
          <Stack spacing={1.25}>
            {[
              t('RSA Challenge 加密与双令牌会话，401 统一回登录'),
              t('角色 + 菜单 + 权限位三层校验，无权限按钮直接不渲染'),
              t('界面词表 11 语，实体名与字段名由后端按 Accept-Language 下发'),
            ].map((text) => (
              <Stack key={text} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <LanguageOutlined fontSize="small" sx={{ opacity: 0.9 }} />
                <Typography variant="body2" sx={{ opacity: 0.92 }}>
                  {text}
                </Typography>
              </Stack>
            ))}
          </Stack>
          <Stack direction="row" spacing={4} sx={{ pt: 1 }}>
            {[
              { value: '11', label: t('界面语言') },
              { value: '6', label: t('权限位') },
              { value: '248px', label: t('侧栏宽度') },
              { value: '60', label: t('功能项') },
            ].map((item) => (
              <Box key={item.label}>
                <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>{item.value}</Typography>
                <Typography variant="caption" sx={{ opacity: 0.8 }}>
                  {item.label}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>

        <Card sx={{ width: '100%', maxWidth: 460, justifySelf: 'center' }}>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box sx={{ mb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {t('登录')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {siteConfig?.loginTip || t('使用账号密码、短信或邮箱验证码进入系统')}
              </Typography>
            </Box>

          {tenantTip ? (
            <Alert
              severity="info"
              data-testid="login-tenant-context"
              data-cy="login-tenant-context"
              sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap', '& .MuiAlert-action': { pl: 1, pt: 0 } }}
              action={
                tenantView.showSwitch ? (
                  <Select
                    size="small"
                    displayEmpty
                    value={tenantView.currentId ?? ''}
                    disabled={tenantSwitching}
                    onChange={(event) => void switchLoginTenant(Number(event.target.value))}
                    inputProps={{ 'aria-label': t('切换租户') }}
                    data-testid="login-tenant-switch"
                    data-cy="login-tenant-switch"
                    sx={{ minWidth: 140, bgcolor: 'background.paper' }}
                  >
                    <MenuItem value="" disabled>
                      {t('请选择租户')}
                    </MenuItem>
                    {tenantView.options.map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.name || item.code || String(item.id)}
                      </MenuItem>
                    ))}
                  </Select>
                ) : undefined
              }
            >
              {tenantTip}
            </Alert>
          ) : null}

          {configError ? (
            <Alert severity="error" data-testid="login-config-error" sx={{ mb: 2 }}>
              {configError}
            </Alert>
          ) : null}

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
                    slotProps={{ input: { startAdornment: <PersonOutlined fontSize="small" sx={{ mr: 1 }} /> } }}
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
                  <Button
                    size="small"
                    onClick={() => {
                      const query = new URLSearchParams(params);
                      if (activeTenant) query.set('tenant', activeTenant);
                      const search = query.toString();
                      navigate(`/register${search ? `?${search}` : ''}`);
                    }}
                  >
                    {t('注册账号')}
                  </Button>
                ) : (
                  <span />
                )}
                {loginCfg?.sms || loginCfg?.mail ? (
                  <Button
                    size="small"
                    onClick={() => {
                      const query = new URLSearchParams(params);
                      if (activeTenant) query.set('tenant', activeTenant);
                      const search = query.toString();
                      navigate(`/forgot-password${search ? `?${search}` : ''}`);
                    }}
                  >
                    {t('忘记密码')}
                  </Button>
                ) : null}
              </Box>
            </>
          )}

          {!mfaToken && !activation && ssoName ? (
            <Alert severity="info" sx={{ mt: 2 }} action={
              <Button color="inherit" size="small" onClick={() => startOAuth(ssoName)}>
                {t('使用企业账号登录')}
              </Button>
            }>
              {t('单点登录')}：{ssoName}
            </Alert>
          ) : null}

          {!mfaToken && !activation && oauthProviders.length ? (
            <>
              <Divider sx={{ my: 2 }}>{t('使用第三方账号登录')}</Divider>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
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
    </Box>
  );
}
