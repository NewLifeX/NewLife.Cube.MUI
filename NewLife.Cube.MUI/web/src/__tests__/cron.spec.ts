import { describe, expect, it } from 'vitest';
import {
  CRON_PRESETS,
  checkCronSegments,
  cronSegments,
  describeCron,
  isCronComplete,
  normalizeCronWeek,
  setCronSegment,
  type CronMessages,
} from '@/utils/cron';

const messages: CronMessages = {
  everyUnit: (unit) => `每${unit}`,
  anyUnit: (unit) => `任意${unit}`,
  everyStep: (step, unit) => `每${step}${unit}`,
  rangeUnit: (from, to, unit) => `${from}到${to}${unit}`,
  listUnit: (list, unit) => `${unit}${list}`,
  atUnit: (value, unit) => `第${value}${unit}`,
  unitName: (segment) =>
    ({ second: '秒', minute: '分', hour: '时', day: '日', month: '月', week: '周' })[segment],
  weekName: (value) => ({ '0': '周日', '1': '周一', '2': '周二', '3': '周三', '4': '周四', '5': '周五', '6': '周六' })[value] ?? value,
  joiner: '，',
};

describe('cron 段处理', () => {
  it('六段判定与补全', () => {
    expect(isCronComplete('0 0 9 * * *')).toBe(true);
    expect(isCronComplete('0 0 9 * *')).toBe(false);
    expect(cronSegments('0 0 9')).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(cronSegments('')).toEqual(['*', '*', '*', '*', '*', '*']);
  });

  it('星期英文缩写归一为数字（支持区间与列表）', () => {
    expect(normalizeCronWeek('0 0 9 ? * mon')).toBe('0 0 9 ? * 1');
    expect(normalizeCronWeek('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCronWeek('0 0 9 ? * MON,WED,SAT')).toBe('0 0 9 ? * 1,3,6');
  });

  it('只归一星期段，不误改其它段的字母', () => {
    expect(normalizeCronWeek('0 0 9 ? JAN *')).toBe('0 0 9 ? JAN *');
  });

  it('写入单个段并保持六段（星期自动归一）', () => {
    expect(setCronSegment('', 2, '9')).toBe('* * 9 * * *');
    expect(setCronSegment('0 0 9 * * *', 5, 'MON')).toBe('0 0 9 * * 1');
    expect(setCronSegment('0 0 9 * * *', 1, '  ')).toBe('0 0 9 * * *'.replace('0 0 9', '0 * 9'));
  });
});

describe('checkCronSegments', () => {
  it('合法表达式全部通过', () => {
    expect(checkCronSegments('0 0 9 ? * 1-5').every((item) => item.valid)).toBe(true);
  });

  it('越界段被标记为非法', () => {
    const result = checkCronSegments('70 0 25 * * *');
    expect(result[0].valid).toBe(false);
    expect(result[2].valid).toBe(false);
    expect(result[1].valid).toBe(true);
  });

  it('段数不足时缺段不算非法（由 isCronComplete 单独提示）', () => {
    const result = checkCronSegments('0 0 9');
    expect(result.every((item) => item.valid)).toBe(true);
    expect(result[5].value).toBe('');
  });
});

describe('describeCron', () => {
  it('把常用模板翻译成人话', () => {
    expect(describeCron('0 0 9 * * *', messages)).toBe('第0秒，第0分，第9时，每日，每月，每周');
    expect(describeCron('0 */5 * * * *', messages)).toBe('第0秒，每5分，每时，每日，每月，每周');
  });

  it('星期区间用星期名，表达式不完整时返回空串', () => {
    expect(describeCron('0 0 9 ? * 1-5', messages)).toBe('第0秒，第0分，第9时，任意日，每月，周一到周五周');
    expect(describeCron('0 0 9', messages)).toBe('');
  });

  it('常用模板全部是合法六段表达式', () => {
    for (const preset of CRON_PRESETS) {
      expect(isCronComplete(preset.value)).toBe(true);
      expect(checkCronSegments(preset.value).every((item) => item.valid)).toBe(true);
    }
  });
});
