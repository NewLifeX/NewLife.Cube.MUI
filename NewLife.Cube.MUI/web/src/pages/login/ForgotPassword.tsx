/**
 * 找回密码（A-03）
 *
 * 按账号格式自动选择短信/邮件渠道，允许手动切换；两步重置（发送验证码 → 校验并设置新密码）。
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Radio,
  RadioGroup,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import api from '@/api';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { validateResetPassword, guessChannel, type ResetPasswordForm } from '@/utils/forgot-password';

type Channel = 'Sms' | 'Mail';

export default function ForgotPassword() {
  const navigate = useNavigate();

  const [step, setStep] = useState<'input' | 'verify'>('input');
  const [form, setForm] = useState<ResetPasswordForm>({
    username: '',
    channel: 'Sms',
    code: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ResetPasswordForm, string>>>({});
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const guessed = useMemo(() => guessChannel(form.username), [form.username]);

  const update = (patch: Partial<ResetPasswordForm>) => setForm((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    if (guessed === 'Mail' && form.channel !== 'Mail') update({ channel: 'Mail' });
    if (guessed === 'Sms' && form.channel !== 'Sms') update({ channel: 'Sms' });
    // 只在账号格式明确时自动切换，避免用户手动选择被覆盖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guessed]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const sendCode = async () => {
    setSending(true);
    setError('');
    try {
      await api.user.sendCode({ channel: form.channel, username: form.username, action: 'reset' });
      setStep('verify');
      setCountdown(60);
      notify.success(t('验证码已发送至 {{target}}', { target: form.username }));
    } catch (err) {
      setError((err as Error)?.message || t('发送失败，请稍后重试'));
    } finally {
      setSending(false);
    }
  };

  const onSendCode = async (event: FormEvent) => {
    event.preventDefault();
    setErrors({});
    if (!form.username.trim()) {
      setErrors({ username: t('请输入手机号或邮箱') });
      return;
    }
    await sendCode();
  };

  const onConfirmReset = async (event: FormEvent) => {
    event.preventDefault();
    setErrors({});
    const message = validateResetPassword(form);
    if (message) {
      setErrors({ [message[0]]: t(message[1]) });
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await api.user.resetPassword({
        username: form.username,
        code: form.code,
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      });
      notify.success(t('重置密码成功，请使用新密码登录'));
      navigate('/login');
    } catch (err) {
      setError((err as Error)?.message || t('重置失败'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default', p: 2 }}>
      <Card sx={{ width: 460, maxWidth: '100%' }}>
        <CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          <Typography variant="h5" sx={{ fontWeight: 700, textAlign: 'center', mb: 1 }}>
            {t('找回密码')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mb: 3 }}>
            {step === 'input' ? t('请根据账号类型选择接收渠道') : t('设置新密码')}
          </Typography>

          {step === 'input' ? (
            <form onSubmit={onSendCode}>
              <TextField
                fullWidth
                label={t('手机号或邮箱')}
                margin="normal"
                value={form.username}
                onChange={(event) => update({ username: event.target.value })}
                error={!!errors.username}
                helperText={errors.username}
                autoComplete="username"
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                {t('发送渠道')}
              </Typography>
              <RadioGroup row value={form.channel} onChange={(event) => update({ channel: event.target.value as Channel })}>
                <FormControlLabel value="Sms" control={<Radio />} label={t('短信')} />
                <FormControlLabel value="Mail" control={<Radio />} label={t('邮件')} />
              </RadioGroup>
              {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
              <Button type="submit" fullWidth variant="contained" size="large" disabled={sending}>
                {sending ? t('加载中…') : t('发送验证码')}
              </Button>
            </form>
          ) : (
            <form onSubmit={onConfirmReset}>
              <Alert severity="success" sx={{ mb: 2 }}>
                {t('验证码已发送至 {{target}}', { target: form.username })}
              </Alert>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                <TextField
                  fullWidth
                  label={t('验证码')}
                  margin="normal"
                  value={form.code}
                  onChange={(event) => update({ code: event.target.value })}
                  error={!!errors.code}
                  helperText={errors.code}
                  autoComplete="one-time-code"
                />
                <Button
                  sx={{ mt: 3, whiteSpace: 'nowrap' }}
                  disabled={sending || countdown > 0}
                  onClick={() => void sendCode()}
                >
                  {countdown > 0 ? `${countdown}s` : t('重新发送验证码')}
                </Button>
              </Stack>
              <TextField
                fullWidth
                label={t('新密码')}
                type="password"
                margin="normal"
                value={form.newPassword}
                onChange={(event) => update({ newPassword: event.target.value })}
                error={!!errors.newPassword}
                helperText={errors.newPassword}
                autoComplete="new-password"
              />
              <TextField
                fullWidth
                label={t('确认密码')}
                type="password"
                margin="normal"
                value={form.confirmPassword}
                onChange={(event) => update({ confirmPassword: event.target.value })}
                error={!!errors.confirmPassword}
                helperText={errors.confirmPassword}
                autoComplete="new-password"
              />
              {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
              <Button type="submit" fullWidth variant="contained" size="large" disabled={submitting}>
                {submitting ? <CircularProgress size={20} color="inherit" /> : t('确认重置')}
              </Button>
            </form>
          )}

          <Divider sx={{ my: 2 }} />
          <Box sx={{ textAlign: 'center' }}>
            <Button size="small" onClick={() => (step === 'input' ? navigate('/login') : setStep('input'))}>
              {step === 'input' ? t('返回登录') : t('上一步')}
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
