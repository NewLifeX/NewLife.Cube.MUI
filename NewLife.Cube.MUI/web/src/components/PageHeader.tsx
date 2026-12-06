/**
 * 页面标题栏（对齐设计稿 page-head）
 *
 * 动态实体页由菜单驱动，左侧给出菜单名、记录数与权限位提示，
 * 右侧展示菜单描述（`/Cube/MenuTree` 的 `remark`）与页面级操作；嵌入场景不渲染。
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
  /** 菜单描述（`/Cube/MenuTree` 的 `remark`），显示在页头右侧 */
  remark?: ReactNode;
  description?: ReactNode;
  permissions?: PagePermissionHint[];
  extra?: ReactNode;
}

export default function PageHeader({ title, remark, description, permissions, extra }: PageHeaderProps) {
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
        <Typography component="h1" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.4 }} noWrap>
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
      {remark || extra ? (
        <Stack
          direction="row"
          spacing={1.5}
          useFlexGap
          sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', ml: 'auto' }}
        >
          {remark ? (
            <Typography
              data-testid="page-header-remark"
              variant="body2"
              color="text.secondary"
              sx={{
                maxWidth: 560,
                textAlign: { xs: 'left', sm: 'right' },
                wordBreak: 'break-word',
              }}
            >
              {remark}
            </Typography>
          ) : null}
          {extra ? (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {extra}
            </Stack>
          ) : null}
        </Stack>
      ) : null}
    </Box>
  );
}
