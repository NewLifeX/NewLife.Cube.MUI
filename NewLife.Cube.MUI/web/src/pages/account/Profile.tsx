/**
 * 个人资料
 *
 * 用户卡（头像/昵称/角色/在线/登录统计）+ 基础信息编辑 + 第三方授权绑定 + 账号操作入口。
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { CloudDownloadOutlined, Link as LinkIcon, Logout, Security as SafetyIcon, Upload } from '@mui/icons-material';
import type { BindsResult, UserInfo } from '@newlifex/cube';
import api from '@/api';
import { useUserStore, logoutAndRedirect } from '@/stores/user';
import { useConfirm } from '@/components/ConfirmProvider';
import PageHeader from '@/components/PageHeader';
import { notify } from '@/stores/notice';
import { getCurrentLanguage, t } from '@/i18n';
import { formatDate, isMinDate } from '@/utils/format';
import TenantSummary from '@/pages/account/TenantSummary';
import { downloadPersonalData } from '@/utils/personalData';

export default function Profile() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const userInfo = useUserStore((state) => state.userInfo);
  const [profile, setProfile] = useState<UserInfo | null>(null);
  const [binds, setBinds] = useState<BindsResult | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.user
      .profile()
      .then((res) => {
        const data = res.data ?? null;
        setProfile(data);
        setForm({
          displayName: data?.displayName || '',
          sex: String(data?.sex ?? ''),
          birthday: isMinDate(data?.birthday) ? '' : (data?.birthday || '').slice(0, 10),
          mail: data?.mail || '',
          mobile: data?.mobile || '',
        });
      })
      .catch(() => {});
    api.user.binds().then((res) => setBinds(res.data ?? null)).catch(() => {});
  }, []);

  const update = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    if (!form.displayName?.trim()) {
      notify.warning(t('请输入昵称'));
      return;
    }
    setSaving(true);
    try {
      const userName = profile?.name || userInfo?.name || '';
      const payload: Record<string, unknown> = {
        id: profile?.id ?? userInfo?.id,
        name: userName,
        displayName: form.displayName,
        updateUser: form.displayName || userName,
      };
      if (form.sex) payload.sex = Number(form.sex);
      if (form.birthday) payload.birthday = `${form.birthday}T00:00:00`;
      if (form.mail) payload.mail = form.mail;
      if (form.mobile) payload.mobile = form.mobile;
      if (profile?.avatar) payload.avatar = profile.avatar;
      await api.user.updateProfile(payload);
      notify.success(t('保存成功'));
      void useUserStore.getState().fetchUserInfo();
      const refreshed = await api.user.profile();
      setProfile(refreshed.data ?? null);
    } catch (error) {
      notify.error((error as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    setUploading(true);
    try {
      const res = await api.page.uploadFile('/Admin/User', file, { id: profile?.id ?? userInfo?.id });
      const filePath = (res.data as { filePath?: string } | undefined)?.filePath;
      if (filePath) {
        setProfile((prev) => (prev ? { ...prev, avatar: filePath } : prev));
        notify.success(t('头像已上传，点击保存生效'));
      } else {
        notify.error(t('上传失败：未返回文件路径'));
      }
    } catch (error) {
      notify.error((error as Error)?.message || t('上传失败'));
    } finally {
      setUploading(false);
    }
  };

  const unbind = async (provider: string, label: string) => {
    const ok = await confirm({
      title: t('取消绑定'),
      content: t('确定取消绑定「{{label}}」吗？取消后需重新授权才能登录。', { label }),
      okText: t('取消绑定'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.user.unbind(provider);
      notify.success(t('已取消绑定'));
      const res = await api.user.binds();
      setBinds(res.data ?? null);
    } catch (error) {
      notify.error((error as Error)?.message || t('解绑失败'));
    }
  };

  const exportPersonal = async () => {
    setExporting(true);
    try {
      await downloadPersonalData((url, config) => api.client.get(url, config));
      notify.success(t('导出成功'));
    } catch {
      notify.error(t('导出失败'));
    } finally {
      setExporting(false);
    }
  };

  const avatar = profile?.avatar || userInfo?.avatar;
  const roles = profile?.roleName || userInfo?.roleName || t('用户');
  const connects = binds?.connects ?? [];
  const platforms = binds?.oAuthItems ?? [];

  return (
    <>
      <PageHeader title={t('个人资料')} />
      <Box sx={{ maxWidth: 860, mx: 'auto' }}>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { xs: 'flex-start', sm: 'center' } }}>
            <Avatar src={avatar} sx={{ width: 72, height: 72 }} />
            <Box sx={{ flex: 1 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="h6">{profile?.displayName || userInfo?.displayName || t('用户')}</Typography>
                <Chip size="small" color={profile?.online ? 'success' : 'default'} label={profile?.online ? t('在线') : t('离线')} />
                <Chip size="small" color="primary" variant="outlined" label={roles} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {profile?.name || userInfo?.name || '—'}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                startIcon={<CloudDownloadOutlined />}
                disabled={exporting}
                onClick={() => void exportPersonal()}
              >
                {t('导出个人数据')}
              </Button>
              <Button variant="outlined" startIcon={<SafetyIcon />} onClick={() => navigate('/profile/security')}>
                {t('安全设置')}
              </Button>
              <Button color="error" variant="outlined" startIcon={<Logout />} onClick={() => void logoutAndRedirect()}>
                {t('退出登录')}
              </Button>
            </Stack>
          </Stack>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            {[
              { label: t('登录次数'), value: profile?.logins ?? userInfo?.logins },
              { label: t('最近登录'), value: profile?.lastLogin ?? userInfo?.lastLogin },
              { label: t('登录IP'), value: profile?.lastLoginIP ?? userInfo?.lastLoginIP },
              { label: t('注册时间'), value: formatDate(profile?.registerTime ?? userInfo?.registerTime) || '—' },
            ].map((item) => (
              <Grid key={item.label} size={{ xs: 6, sm: 3 }}>
                <Typography variant="caption" color="text.secondary">
                  {item.label}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {item.value ? String(item.value) : '—'}
                </Typography>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

      <TenantSummary enabled={userInfo?.enableTenant === true} user={userInfo} />

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 2 }}>
            {t('基础信息')}
          </Typography>
          <Stack spacing={2} sx={{ maxWidth: 560 }}>
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Avatar src={avatar} sx={{ width: 48, height: 48 }} />
              <Button variant="outlined" startIcon={<Upload />} disabled={uploading} onClick={() => uploadRef.current?.click()}>
                {t('上传头像')}
              </Button>
              <input
                ref={uploadRef}
                type="file"
                hidden
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void uploadAvatar(file);
                }}
              />
            </Stack>
            <TextField
              label={t('昵称')}
              value={form.displayName ?? ''}
              onChange={(event) => update('displayName', event.target.value)}
              required
            />
            <FormControl fullWidth>
              <InputLabel>{t('性别')}</InputLabel>
              <Select label={t('性别')} value={form.sex ?? ''} onChange={(event) => update('sex', event.target.value)}>
                <MenuItem value="">{t('未知')}</MenuItem>
                <MenuItem value="1">{t('男')}</MenuItem>
                <MenuItem value="2">{t('女')}</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label={t('生日')}
              type="date"
              value={form.birthday ?? ''}
              onChange={(event) => update('birthday', event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label={t('邮箱')}
              value={form.mail ?? ''}
              onChange={(event) => update('mail', event.target.value)}
              helperText={profile?.mailVerified ? t('已验证') : t('未验证')}
            />
            <TextField
              label={t('手机')}
              value={form.mobile ?? ''}
              onChange={(event) => update('mobile', event.target.value)}
              helperText={profile?.mobileVerified ? t('已验证') : t('未验证')}
            />
            <Box>
              <Button variant="contained" disabled={saving} onClick={() => void save()}>
                {t('保存')}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 2 }}>
            {t('第三方授权')}
          </Typography>
          {!platforms.length ? (
            <Alert severity="info">{t('未配置第三方登录平台')}</Alert>
          ) : (
            <Stack spacing={1.5}>
              {platforms.map((item) => {
                const name = item.name || '';
                const connect = connects.find(
                  (link) => link.provider?.toLowerCase() === name.toLowerCase() && link.enable,
                );
                const label = item.nickName || item.name || t('第三方');
                return (
                  <Box
                    key={name}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      p: 1.25,
                      border: 1,
                      borderColor: 'divider',
                      borderRadius: 1,
                    }}
                  >
                    <Avatar src={item.logo} sx={{ width: 32, height: 32 }}>
                      <LinkIcon fontSize="small" />
                    </Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {connect
                          ? `${connect.nickName || connect.provider || ''}${connect.createTime ? ` · ${String(connect.createTime).slice(0, 10)}` : ''}`
                          : t('未绑定')}
                      </Typography>
                    </Box>
                    {connect ? (
                      <Button size="small" color="error" onClick={() => void unbind(name, label)}>
                        {t('取消绑定')}
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() =>
                          window.open(
                            `${window.location.origin}/Sso/Bind/${name}?lang=${encodeURIComponent(getCurrentLanguage())}`,
                            '_blank',
                            'noopener',
                          )
                        }
                      >
                        {t('绑定')}
                      </Button>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>
      </Box>
    </>
  );
}
