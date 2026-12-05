import type { DiaryStyle } from '@diary/shared';

/** 008: 日記のスタイルの表示名(タブの順は DIARY_STYLES) */
export const STYLE_LABELS: Record<DiaryStyle, string> = {
  picture: '絵日記',
  text: 'テキスト日記',
  line: '1行日記',
};
