/**
 * 安全设置
 *
 * 1. 联系方式验证/更换（发码 action=bind → /Auth/VerifyContact）
 * 2. 修改密码（/Admin/User/ChangePassword）
 * 3. MFA 启停（二维码 + 备用码）
 * 4. 注销账号（不可恢复，成功后清理登录态并回登录页）
 */
import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import api from '@/api';
import { useUserStore } from '@/stores/user';
import { useConfirm } from '@/components/ConfirmProvider';
import { notify } from '@/stores/notice';
import { logoutAndRedirect } from '@/stores/user';
import { t } from '@/i18n';
import { computeSecurityScore, PASSWORD_STRENGTH_MAX, scorePasswordStrength } from '@/utils/security';

export default function Security() {
  const confirm = useConfirm();
  const userInfo = useUserStore((state) => state.userInfo);
  const [panel, setPanel] = useState<'mail' | 'sms' | null>(null);
  const [account, setAccount] = useState('');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [changing, setChanging] = useState(false);

  const [mfaAvailable, setMfaAvailable] = useState(false);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ qrCodeUri: string; secret: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [closing, setClosing] = useState(false);
  const [requireOldPass, setRequireOldPass] = useState(true);
  const strength = scorePasswordStrength(newPassword);
  const securityScore = computeSecurityScore({
    enable: userInfo?.enable === true,
    mailVerified: userInfo?.mailVerified === true,
    mobileVerified: userInfo?.mobileVerified === true,
    mfaEnabled,
    mfaAvailable,
  });
  const strengthColor = strength >= 3 ? 'success.main' : strength === 2 ? 'warning.main' : 'error.main';

  useEffect(() => {
    api.user
      .mfaStatus()
      .then((res) => {
        setMfaEnabled(!!res.data?.enabled);
        setMfaAvailable(!!res.data?.available);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.user
      .changePasswordPolicy()
      .then((res) => {
        if (res.code === 0 && typeof res.data?.requireOldPass === 'boolean') {
          setRequireOldPass(res.data.requireOldPass);
        }
      })
      // 接口不可用时保持保守默认：仍要求原密码，避免 SSO 判断缺失导致安全降级
      .catch(() => {});
  }, []);

  const sendCode = async () => {
    if (!account) {
      notify.warning(panel === 'mail' ? t('请输入邮箱') : t('请输入手机号'));
      return;
    }
    setSending(true);
    try {
      await api.user.sendCode({ channel: panel === 'mail' ? 'Mail' : 'Sms', username: account, action: 'bind' });
      notify.success(t('验证码已发送'));
    } catch (error) {
      notify.error((error as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const verifyContact = async () => {
    if (!account || !code) {
      notify.warning(t('请输入'));
      return;
    }
    setVerifying(true);
    try {
      await api.user.verifyContact({ channel: panel === 'mail' ? 'Mail' : 'Sms', account, code });
      notify.success(t('验证成功'));
      setPanel(null);
      setAccount('');
      setCode('');
      void useUserStore.getState().fetchUserInfo();
    } catch (error) {
      notify.error((error as Error)?.message || t('验证失败'));
    } finally {
      setVerifying(false);
    }
  };

  const changePassword = async () => {
    if (requireOldPass && !oldPassword) {
      notify.warning(t('请输入原密码'));
      return;
    }
    if (!newPassword || !newPassword2) {
      notify.warning(t('请输入新密码'));
      return;
    }
    if (newPassword !== newPassword2) {
      notify.warning(t('两次输入的密码不一致'));
      return;
    }
    setChanging(true);
    try {
      await api.user.changePassword({
        ...(requireOldPass ? { oldPassword } : {}),
        newPassword,
        newPassword2,
      });
      notify.success(t('密码修改成功'));
      setOldPassword('');
      setNewPassword('');
      setNewPassword2('');
    } catch (error) {
      notify.error((error as Error)?.message || t('修改失败'));
    } finally {
      setChanging(false);
    }
  };

  const setupMfa = async () => {
    setMfaBusy(true);
    try {
      const res = await api.user.mfaSetup();
      setMfaSetup(res.data ?? null);
    } catch (error) {
      notify.error((error as Error)?.message || t('修改失败'));
    } finally {
      setMfaBusy(false);
    }
  };

  const activateMfa = async () => {
    if (!mfaCode) return;
    setMfaBusy(true);
    try {
      const res = await api.user.mfaActivate(mfaCode);
      setBackupCodes(res.data?.backupCodes ?? []);
      setMfaEnabled(true);
      setMfaSetup(null);
      setMfaCode('');
      notify.success(t('MFA 已开启'));
    } catch (error) {
      notify.error((error as Error)?.message || t('验证失败'));
    } finally {
      setMfaBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!disableCode) return;
    setMfaBusy(true);
    try {
      await api.user.mfaDisable(disableCode);
      setMfaEnabled(false);
      setDisableOpen(false);
      setDisableCode('');
      notify.success(t('MFA 已关闭'));
    } catch (error) {
      notify.error((error as Error)?.message || t('修改失败'));
    } finally {
      setMfaBusy(false);
    }
  };

  const closeAccount = async () => {
    const ok = await confirm({
      title: t('注销账号'),
      content: t('确定要注销账号吗？注销后账号将被禁用，个人数据将删除或匿名化，且不可恢复，且无法再次登录。'),
      okText: t('确认注销'),
      danger: true,
    });
    if (!ok) return;
    setClosing(true);
    try {
      await api.user.closeAccount();
      notify.success(t('账号已注销'));
      await logoutAndRedirect();
    } catch (error) {
      notify.error((error as Error)?.message || t('注销失败'));
    } finally {
      setClosing(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 820, mx: 'auto' }}>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}>
            <Box sx={{ minWidth: 140 }}>
              <Typography variant="subtitle1" color="text.secondary">
                {t('安全评分')}
              </Typography>
              <Typography variant="h3" sx={{ fontWeight: 700, lineHeight: 1.1 }} aria-label={`${t('安全评分')} ${securityScore}`}>
                {securityScore}
                <Typography component="span" variant="body2" color="text.secondary">
                  {' '}
                  / 100
                </Typography>
              </Typography>
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <LinearProgress variant="determinate" value={securityScore} sx={{ height: 8, borderRadius: 4, mb: 1.5 }} />
              <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
                <Chip
                  size="small"
                  color={userInfo?.mailVerified ? 'success' : 'default'}
                  variant={userInfo?.mailVerified ? 'filled' : 'outlined'}
                  label={`${t('邮箱')} · ${userInfo?.mailVerified ? t('已验证') : t('未验证')}`}
                />
                <Chip
                  size="small"
                  color={userInfo?.mobileVerified ? 'success' : 'default'}
                  variant={userInfo?.mobileVerified ? 'filled' : 'outlined'}
                  label={`${t('手机')} · ${userInfo?.mobileVerified ? t('已验证') : t('未验证')}`}
                />
                {mfaAvailable ? (
                  <Chip
                    size="small"
                    color={mfaEnabled ? 'success' : 'default'}
                    variant={mfaEnabled ? 'filled' : 'outlined'}
                    label={`MFA · ${mfaEnabled ? t('已开启') : t('未开启')}`}
                  />
                ) : null}
              </Stack>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 2 }}>
            {t('联系方式验证')}
          </Typography>
          <Stack spacing={1.5}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" sx={{ width: 80, color: 'text.secondary' }}>
                {t('邮箱')}
              </Typography>
              <Typography variant="body2" sx={{ flex: 1 }}>
                {userInfo?.mail || t('未绑定')}
              </Typography>
              {userInfo?.mail ? (
                <Chip size="small" color={userInfo.mailVerified ? 'success' : 'warning'} label={userInfo.mailVerified ? t('已验证') : t('未验证')} />
              ) : null}
              {userInfo?.mail ? (
                <Button size="small" variant="outlined" onClick={() => setPanel(panel === 'mail' ? null : 'mail')}>
                  {userInfo.mailVerified ? t('更换') : t('验证')}
                </Button>
              ) : null}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" sx={{ width: 80, color: 'text.secondary' }}>
                {t('手机')}
              </Typography>
              <Typography variant="body2" sx={{ flex: 1 }}>
                {userInfo?.mobile || t('未绑定')}
              </Typography>
              {userInfo?.mobile ? (
                <Chip size="small" color={userInfo.mobileVerified ? 'success' : 'warning'} label={userInfo.mobileVerified ? t('已验证') : t('未验证')} />
              ) : null}
              {userInfo?.mobile ? (
                <Button size="small" variant="outlined" onClick={() => setPanel(panel === 'sms' ? null : 'sms')}>
                  {userInfo.mobileVerified ? t('更换') : t('验证')}
                </Button>
              ) : null}
            </Box>

            {panel ? (
              <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, p: 2, mt: 1 }}>
                <Stack spacing={1.5}>
                  <TextField
                    label={panel === 'mail' ? t('新邮箱') : t('新手机号')}
                    value={account}
                    onChange={(event) => setAccount(event.target.value)}
                    fullWidth
                  />
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <TextField
                      label={t('验证码')}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      fullWidth
                      slotProps={{ htmlInput: { maxLength: 6 } }}
                    />
                    <Button sx={{ whiteSpace: 'nowrap' }} disabled={sending} onClick={() => void sendCode()}>
                      {t('发送验证码')}
                    </Button>
                  </Box>
                  <Box>
                    <Button variant="contained" disabled={verifying} onClick={() => void verifyContact()}>
                      {t('验证')}
                    </Button>
                  </Box>
                </Stack>
              </Box>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="subtitle1">{t('修改密码')}</Typography>
          <Typography variant="caption" color="text.secondary">
            {t('SSO 第三方登录用户可留空')}
          </Typography>
          <Stack spacing={2} sx={{ mt: 1.5, maxWidth: 480 }}>
            {requireOldPass ? (
              <TextField
                type="password"
                label={t('原密码')}
                value={oldPassword}
                onChange={(event) => setOldPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            ) : (
              <Alert severity="info">{t('当前登录方式无需输入原密码')}</Alert>
            )}
            <TextField
              type="password"
              label={t('新密码')}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              helperText={t('要求 8 位起且包含数字、大小写字母和符号')}
            />
            {newPassword ? (
              <Box>
                <Stack direction="row" spacing={0.5} sx={{ mb: 0.5 }} aria-hidden="true">
                  {Array.from({ length: PASSWORD_STRENGTH_MAX }, (_, index) => (
                    <Box
                      key={index}
                      sx={{
                        flex: 1,
                        height: 4,
                        borderRadius: 2,
                        bgcolor: index < strength ? strengthColor : 'action.disabledBackground',
                      }}
                    />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary" data-testid="password-strength">
                  {t('密码强度')} {strength} / {PASSWORD_STRENGTH_MAX}
                </Typography>
              </Box>
            ) : null}
            <TextField
              type="password"
              label={t('确认新密码')}
              value={newPassword2}
              onChange={(event) => setNewPassword2(event.target.value)}
              autoComplete="new-password"
            />
            <Box>
              <Button variant="contained" disabled={changing} onClick={() => void changePassword()}>
                {t('修改密码')}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
            {t('双重验证（MFA）')}
          </Typography>
          {!mfaAvailable ? (
            <Alert severity="info">{t('当前系统未开放 MFA 功能')}</Alert>
          ) : (
            <Stack spacing={1.5}>
              {mfaEnabled ? (
                <Alert
                  severity="success"
                  action={
                    <Button color="error" size="small" onClick={() => setDisableOpen(true)}>
                      {t('关闭 MFA')}
                    </Button>
                  }
                >
                  {t('登录时需要输入身份验证器动态验证码。')}
                </Alert>
              ) : (
                <Alert
                  severity="warning"
                  action={
                    <Button size="small" variant="contained" disabled={mfaBusy} onClick={() => void setupMfa()}>
                      {t('开启 MFA')}
                    </Button>
                  }
                >
                  {t('开启后登录将需要身份验证器动态验证码，提升账号安全性。')}
                </Alert>
              )}

              {mfaSetup ? (
                <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    {t('绑定 MFA')}
                  </Typography>
                  <Stack spacing={1.5} sx={{ alignItems: 'center' }}>
                    <Box component="img" src={mfaSetup.qrCodeUri} alt="MFA" sx={{ width: 160, height: 160 }} />
                    <Alert severity="info" sx={{ width: '100%' }}>
                      {t('使用身份验证器 App 扫码，或手动输入密钥')}
                      <Typography component="div" variant="caption" sx={{ fontFamily: 'monospace', mt: 0.5 }}>
                        {mfaSetup.secret}
                      </Typography>
                    </Alert>
                    <Box sx={{ display: 'flex', gap: 1, width: '100%' }}>
                      <TextField
                        fullWidth
                        size="small"
                        label={t('输入 App 中显示的 6 位验证码')}
                        value={mfaCode}
                        onChange={(event) => setMfaCode(event.target.value)}
                        slotProps={{ htmlInput: { maxLength: 6 } }}
                      />
                      <Button variant="contained" disabled={mfaBusy} onClick={() => void activateMfa()}>
                        {t('激活')}
                      </Button>
                    </Box>
                  </Stack>
                </Box>
              ) : null}

              {backupCodes ? (
                <Alert
                  severity="warning"
                  action={
                    <Button size="small" onClick={() => setBackupCodes(null)}>
                      {t('我已保存')}
                    </Button>
                  }
                >
                  {t('每个备用码仅可使用一次，用于无法使用验证器时恢复登录：')}
                  <Typography component="pre" variant="caption" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
                    {backupCodes.join('\n')}
                  </Typography>
                </Alert>
              ) : null}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
            {t('注销账号')}
          </Typography>
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            {t('注销后账号将被禁用，个人数据将删除或匿名化，且不可恢复')}
          </Alert>
          <Button color="error" variant="outlined" disabled={closing} onClick={() => void closeAccount()}>
            {t('注销账号')}
          </Button>
        </CardContent>
      </Card>

      <Dialog open={disableOpen} onClose={() => setDisableOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t('关闭 MFA')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>{t('请输入当前身份验证器中的 6 位动态验证码以确认关闭：')}</DialogContentText>
          <TextField
            fullWidth
            label={t('6 位动态验证码')}
            value={disableCode}
            onChange={(event) => setDisableCode(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 6 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDisableOpen(false)}>{t('取消')}</Button>
          <Button color="error" variant="contained" disabled={mfaBusy} onClick={() => void disableMfa()}>
            {t('关闭 MFA')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
