/**
 * 页面标题栏（对齐设计稿 page-head）
 *
 * 动态实体页由菜单驱动，顶栏面包屑之外再给出页面名、记录数与权限位提示，
 * 右侧承载页面级操作；嵌入场景不渲染。
 */
import type { ReactNode } from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';

/** 权限位提示（0x01/0x02/0x04/0x08/0x20） */
export interface PagePermissionHint {
  label: string;
  code: string;
  granted: boolean;
}

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  permissions?: PagePermissionHint[];
  extra?: ReactNode;
}

export default function PageHeader({ title, description, permissions, extra }: PageHeaderProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 2,
        flexWrap: 'wrap',
        mb: 1.5,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.4 }} noWrap>
          {title}
        </Typography>
        {description || permissions?.length ? (
          <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 0.25, alignItems: 'center', flexWrap: 'wrap' }}>
            {description ? (
              <Typography variant="caption" color="text.secondary">
                {description}
              </Typography>
            ) : null}
            {permissions?.map((item) => (
              <Chip
                key={item.code}
                size="small"
                label={`${item.label} ${item.code}`}
                variant="outlined"
                sx={{
                  height: 20,
                  fontSize: 11,
                  '& .MuiChip-label': { px: 0.75 },
                  borderColor: item.granted ? 'primary.main' : 'divider',
                  bgcolor: item.granted ? 'rgba(25,118,240,.08)' : 'transparent',
                  color: item.granted ? 'primary.dark' : 'text.disabled',
                }}
              />
            ))}
          </Stack>
        ) : null}
      </Box>
      {extra ? (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {extra}
        </Stack>
      ) : null}
    </Box>
  );
}
