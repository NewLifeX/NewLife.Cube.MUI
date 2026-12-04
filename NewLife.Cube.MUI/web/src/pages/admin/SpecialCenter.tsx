/**
 * 特殊功能入口（H-06）
 *
 * 数据库、数据模型、值集、定时作业、工作台部件、通知发送。P2 阶段先提供入口与说明，
 * 目标页无专用界面时由 H-07 降级页承接。
 */
import { useNavigate } from 'react-router-dom';
import { Box, Button, Card, CardContent, Chip, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { t } from '@/i18n';

interface SpecialItem {
  key: string;
  label: string;
  path: string;
  icon: string;
  description: string;
  route?: boolean;
}

const ITEMS: SpecialItem[] = [
  { key: 'db', label: '数据库', path: '/Admin/Db', icon: '🗄️', description: '查看数据库、表结构与实体映射' },
  { key: 'model', label: '数据模型', path: '/Admin/XCode', icon: '🧩', description: '数据中间件与模型迁移设置' },
  { key: 'lov', label: '值集', path: '/Admin/Lov', icon: '📚', description: '维护下拉、枚举与值集数据源' },
  { key: 'cron', label: '定时作业', path: '/Cube/CronJob', icon: '⏱️', description: '调度任务与执行记录' },
  { key: 'widget', label: '工作台部件', path: '/Cube/Widget', icon: '🧱', description: '工作台卡片部件的配置与预览' },
  { key: 'notify', label: '通知发送', path: '/Admin/NotificationSend', icon: '📣', description: '按用户/角色/租户发送站内信、邮件与短信' },
];

export default function SpecialCenter() {
  const navigate = useNavigate();

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Box sx={{ mb: 2 }}>
        <Typography variant="h6">{t('特殊功能')}</Typography>
        <Typography variant="caption" color="text.secondary">
          {t('该页面暂无专用界面')} · {t('可继续使用后端提供的原始页面或等待后续版本')}
        </Typography>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 2 }}>
        {ITEMS.map((item) => (
          <Card key={item.key} sx={{ '&:hover': { boxShadow: 3 } }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <Typography variant="h4">{item.icon}</Typography>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="subtitle1">{t(item.label)}</Typography>
                  <Chip size="small" variant="outlined" label={item.path} />
                </Box>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2, minHeight: 40 }}>
                {t(item.description)}
              </Typography>
              <Button variant="outlined" size="small" endIcon={<OpenInNewIcon />} onClick={() => navigate(item.path)}>
                {t('打开')}
              </Button>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Box>
  );
}
