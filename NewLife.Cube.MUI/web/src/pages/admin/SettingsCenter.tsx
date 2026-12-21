/**
 * 设置中心（H-04）
 *
 * 6 个单对象配置（Core/Cube/MUI/Sys/XCode/Star）复用 ConfigPage 按分类 Tabs 编辑；
 * 4 个列表型配置（邮件/短信/OAuth/参数）给出入口，跳转通用实体页。
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ConfigPage from '@/pages/config/ConfigPage';
import { t } from '@/i18n';

const CONFIG_PAGES = [
  { key: 'core', type: '/Admin/Core', label: '系统核心' },
  { key: 'cube', type: '/Admin/Cube', label: '魔方设置' },
  { key: 'mui', type: '/Admin/MUI', label: 'MUI 皮肤设置' },
  { key: 'sys', type: '/Admin/Sys', label: '系统配置' },
  { key: 'xcode', type: '/Admin/XCode', label: '数据中间件' },
  { key: 'star', type: '/Admin/Star', label: '星标设置' },
];

const LIST_PAGES = [
  { type: '/Admin/MailConfig', label: '邮件配置', icon: '✉️' },
  { type: '/Admin/SmsConfig', label: '短信配置', icon: '📱' },
  { type: '/Admin/OAuthConfig', label: '第三方登录', icon: '🔗' },
  { type: '/Admin/Parameter', label: '参数配置', icon: '⚙️' },
];

export default function SettingsCenter() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabKey = params.get('tab') ?? CONFIG_PAGES[0].key;
  const active = CONFIG_PAGES.find((item) => item.key === tabKey) ?? CONFIG_PAGES[0];
  const [listMode, setListMode] = useState(false);

  const changeTab = (key: string) => {
    const next = new URLSearchParams(params);
    next.set('tab', key);
    next.delete('mode');
    setParams(next, { replace: true });
    setListMode(false);
  };

  return (
    <Box sx={{ maxWidth: 1320, mx: 'auto' }}>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
            <Typography variant="h6" sx={{ flex: 1 }}>
              {t('设置中心')}
            </Typography>
            <Button size="small" variant={listMode ? 'contained' : 'outlined'} onClick={() => setListMode((value) => !value)}>
              {t('列表型配置')}
            </Button>
          </Box>
          <Tabs value={listMode ? '__list__' : active.key} onChange={(_, value) => changeTab(value)} variant="scrollable" sx={{ mb: 1 }}>
            {CONFIG_PAGES.map((item) => (
              <Tab key={item.key} value={item.key} label={t(item.label)} />
            ))}
          </Tabs>
          <Typography variant="caption" color="text.secondary">
            {t('单对象配置')} · {active.type}
          </Typography>
        </CardContent>
      </Card>

      {listMode ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' }, gap: 2 }}>
          {LIST_PAGES.map((item) => (
            <Card key={item.type} sx={{ '&:hover': { boxShadow: 3 } }}>
              <CardContent>
                <Typography variant="h4" sx={{ mb: 1 }}>
                  {item.icon}
                </Typography>
                <Typography variant="subtitle1">{t(item.label)}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                  {item.type}
                </Typography>
                <Button size="small" variant="outlined" endIcon={<OpenInNewIcon />} onClick={() => navigate(item.type)}>
                  {t('打开')}
                </Button>
              </CardContent>
            </Card>
          ))}
        </Box>
      ) : (
        <ConfigPage key={active.type} type={active.type} />
      )}

      {!listMode ? (
        <>
          <Divider sx={{ my: 3 }} />
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t('列表型配置')}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
            {LIST_PAGES.map((item) => (
              <Chip
                key={item.type}
                label={`${item.icon} ${t(item.label)}`}
                variant="outlined"
                clickable
                onClick={() => navigate(item.type)}
              />
            ))}
          </Stack>
        </>
      ) : null}
    </Box>
  );
}
