import { describe, it, expect } from 'vitest';
import { formatBytes, formatDuration, formatTime, formatTotalDuration } from '@/lib/format';

describe('formatBytes', () => {
  it('formats units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

describe('formatDuration', () => {
  it('formats m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(600)).toBe('10:00');
  });
});

describe('formatTime', () => {
  it('formats the player clock', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(9.7)).toBe('0:09');
    expect(formatTime(125)).toBe('2:05');
  });

  it('tolerates the NaN/Infinity a media element reports before metadata loads', () => {
    expect(formatTime(NaN)).toBe('0:00');
    expect(formatTime(Infinity)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('formatTotalDuration', () => {
  it('formats collection totals', () => {
    expect(formatTotalDuration(0)).toBe('0 min');
    expect(formatTotalDuration(30)).toBe('1 min');
    expect(formatTotalDuration(48 * 60)).toBe('48 min');
    expect(formatTotalDuration(3600)).toBe('1 hr');
    expect(formatTotalDuration(3600 + 12 * 60)).toBe('1 hr 12 min');
  });

  it('tolerates bad input', () => {
    expect(formatTotalDuration(NaN)).toBe('0 min');
    expect(formatTotalDuration(-10)).toBe('0 min');
  });
});
