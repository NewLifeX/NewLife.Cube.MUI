/**
 * 账号激活页
 *
 * 支持两种入口：
 * - 邮件激活链接：`/activate?token=xxx&account=xxx`
 * - 短信/邮件验证码：`/activate?channel=Sms&account=xxx&code=xxx`
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import api from '@/api';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';

export default function Activate() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [channel, setChannel] = useState(params.get('channel') ?? 'Sms');
  const [account, setAccount] = useState(params.get('account') ?? '');
  const [code, setCode] = useState(params.get('code') ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const resend = async () => {
    if (!account) {
      notify.warning(t('请输入手机号'));
      return;
    }
    setSending(true);
    try {
      await api.user.sendActivateCode(channel, account);
      notify.success(t('验证码已发送'));
      setCountdown(60);
    } catch (err) {
      notify.error((err as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const token = params.get('token') ?? '';

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (token && account) {
        try {
          await api.user.activateByLink(token, account);
          if (!cancelled) setSuccess(true);
        } catch (err) {
          if (!cancelled) setError((err as Error)?.message || t('激活失败，请重新获取邮件或短信链接'));
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }
      if (params.get('code') && account) {
        try {
          await api.user.activateByCode({ channel, account, code });
          if (!cancelled) setSuccess(true);
        } catch (err) {
          if (!cancelled) setError((err as Error)?.message || t('激活失败，请重新获取邮件或短信链接'));
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }
      if (!cancelled) {
        setLoading(false);
        if (!token && !params.get('code')) setError(t('缺少激活令牌'));
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // 仅在首次进入时按链接参数激活
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitCode = async () => {
    if (!account || !code) {
      notify.warning(t('请输入'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.user.activateByCode({ channel, account, code });
      setSuccess(true);
    } catch (err) {
      setError((err as Error)?.message || t('激活失败，请重新获取邮件或短信链接'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.default',
        p: 2,
      }}
    >
      <Card sx={{ width: 440, maxWidth: '100%' }}>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h5" sx={{ fontWeight: 600, textAlign: 'center', mb: 3 }}>
            {t('账号激活')}
          </Typography>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress />
            </Box>
          ) : success ? (
            <Stack spacing={2}>
              <Alert severity="success">{t('账号已激活，可以登录了')}</Alert>
              <Button variant="contained" onClick={() => navigate('/login')}>
                {t('返回登录')}
              </Button>
            </Stack>
          ) : (
            <Stack spacing={2}>
              {error ? <Alert severity="error">{error}</Alert> : null}
              <Typography variant="body2" color="text.secondary">
                {t('请输入验证码完成激活')}
              </Typography>
              <TextField fullWidth label={t('邮箱或手机号')} value={account} onChange={(event) => setAccount(event.target.value)} />
              <TextField fullWidth label={t('激活验证码')} value={code} onChange={(event) => setCode(event.target.value)} />
              <RadioGroup row value={channel} onChange={(event) => setChannel(event.target.value)}>
                <FormControlLabel value="Sms" control={<Radio />} label={t('短信')} />
                <FormControlLabel value="Mail" control={<Radio />} label={t('邮件')} />
              </RadioGroup>
              <Button variant="contained" disabled={submitting} onClick={() => void submitCode()}>
                {t('验证')}
              </Button>
              <Button disabled={sending || countdown > 0} onClick={() => void resend()}>
                {countdown > 0 ? `${countdown}s` : t('重发激活验证码')}
              </Button>
              <Button onClick={() => navigate('/login')}>{t('返回登录')}</Button>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
