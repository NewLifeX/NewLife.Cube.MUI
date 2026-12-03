/** 错误页（403/404/不支持） */
import { Box, Button, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { t } from '@/i18n';

export default function ErrorPage({ status = 404 }: { status?: number }) {
  const navigate = useNavigate();
  const title = status === 403 ? t('没有访问权限') : t('页面不存在');
  return (
    <Box sx={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <Typography variant="h1" sx={{ fontSize: 72, fontWeight: 700, color: 'text.disabled' }}>
        {status}
      </Typography>
      <Typography variant="h6">{title}</Typography>
      <Button variant="contained" onClick={() => navigate('/home')}>
        {t('返回工作台')}
      </Button>
    </Box>
  );
}
