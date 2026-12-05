import { useRef, type KeyboardEvent } from 'react';
import { DIARY_STYLES, type DiaryStyle } from '@diary/shared';
import { STYLE_LABELS } from '../../lib/styles.ts';

type Props = {
  value: DiaryStyle;
  /** タブが切り替える欄の領域(role=tabpanel)の ID */
  panelId: string;
  onChange: (style: DiaryStyle) => void;
};

export const styleTabId = (style: DiaryStyle) => `diary-style-tab-${style}`;

/**
 * 008: 日記のスタイルのタブ(WAI-ARIA の Tabs パターン。research.md §11)。
 * 選ばれているタブだけを Tab の対象にし、矢印キー・Home・End で移動と同時に選ぶ(自動選択)。
 * 切り替えは通信も確認も伴わない(FR-004)
 */
export function StyleTabs({ value, panelId, onChange }: Props) {
  const tabsRef = useRef(new Map<DiaryStyle, HTMLButtonElement>());

  const select = (style: DiaryStyle) => {
    onChange(style);
    tabsRef.current.get(style)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = DIARY_STYLES.indexOf(value);
    const last = DIARY_STYLES.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const style = DIARY_STYLES[next];
    if (style) select(style);
  };

  return (
    <div role="tablist" aria-label="日記のスタイル" className="style-tabs">
      {DIARY_STYLES.map((style) => (
        <button
          key={style}
          ref={(el) => {
            if (el) tabsRef.current.set(style, el);
            else tabsRef.current.delete(style);
          }}
          id={styleTabId(style)}
          type="button"
          role="tab"
          className="style-tabs__tab"
          aria-selected={style === value}
          aria-controls={panelId}
          tabIndex={style === value ? 0 : -1}
          onClick={() => {
            select(style);
          }}
          onKeyDown={onKeyDown}
        >
          {STYLE_LABELS[style]}
        </button>
      ))}
    </div>
  );
}
