import dayjs from 'dayjs';

/** 站点内所有日期展示的单一出口。 */
export function formatDate(date: Date | string, pattern = 'YYYY年MM月DD日') {
  return dayjs(date).format(pattern);
}

export function formatDateTime(date: Date | string) {
  return dayjs(date).format('YYYY-MM-DD HH:mm');
}
