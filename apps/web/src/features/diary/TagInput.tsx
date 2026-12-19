// 記入画面のタグ欄(022 contracts/ui.md)。チップ・入力欄・候補(combobox)。文字はすべて文字列として描画する(FR-020)
// 037: チップは付箋の見た目。色の番号だけを data-color に出す(色は styles.css。タグの文字を属性・CSS に入れない)
import { useId, useImperativeHandle, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent, type Ref } from 'react';
import { TAG_MAX_COUNT, TAG_MAX_LENGTH, graphemeLength, normalizeTag, splitTagInput, tagKey } from '@diary/shared';
import { PlusIcon } from '../../components/icons.tsx';
import { useDismissibleNames } from '../../components/use-dismissible-names.ts';
import { suggestTags } from '../../lib/own-tags.ts';
import { tagColor } from '../../lib/tag-color.ts';

/** 保存時に、入力欄に残っている文字を確定する。失敗したら、入力欄に示したものと同じメッセージを返す */
export type TagInputHandle = { commit: () => { tags: string[] } | { error: string } };

type Message = { kind: 'status' | 'alert'; text: string };
type Added = { tags: string[]; rest: string[]; message: Message | null };

/** サーバーの 422(field: tags)のコードを、タグ欄に示す文にする。値は含めない(FR-019) */
export function tagErrorText(code: string): string {
  switch (code) {
    case 'too_many':
      return `タグは${String(TAG_MAX_COUNT)}個までです。`;
    case 'too_long':
      return `タグは${String(TAG_MAX_LENGTH)}文字までです。`;
    case 'empty':
      return 'タグが空です。';
    case 'invalid_character':
      return 'タグに空白・改行・制御文字は使えません。';
    case 'duplicate':
      return '同じタグが重複しています。';
    default:
      return 'タグの形式が正しくありません。';
  }
}

/**
 * 入力した語を、順にタグへ加える。加えられない語に当たったらそこで止め、その語以降を rest に残す(切り詰めない)。
 * 同じタグ(tagKey が等しい)は加えずにまとめ、そのことを示す(FR-006)
 */
function addTokens(current: string[], tokens: string[]): Added {
  const tags = [...current];
  let message: Message | null = null;
  for (const [index, raw] of tokens.entries()) {
    const tag = normalizeTag(raw);
    if (tag === '') continue;
    const over = graphemeLength(tag) - TAG_MAX_LENGTH;
    if (over > 0) {
      return { tags, rest: tokens.slice(index), message: { kind: 'alert', text: `タグは${String(TAG_MAX_LENGTH)}文字までです(${String(over)}文字超えています)。` } };
    }
    if (/\p{Cc}/u.test(tag)) {
      return { tags, rest: tokens.slice(index), message: { kind: 'alert', text: tagErrorText('invalid_character') } };
    }
    const same = tags.find((t) => tagKey(t) === tagKey(tag));
    if (same !== undefined) {
      message = { kind: 'status', text: `「${same}」は既に付いています。同じタグとしてまとめました。` };
      continue;
    }
    if (tags.length >= TAG_MAX_COUNT) {
      return { tags, rest: tokens.slice(index), message: { kind: 'alert', text: tagErrorText('too_many') } };
    }
    tags.push(tag);
  }
  return { tags, rest: [], message };
}

type Props = {
  value: string[];
  onChange: (tags: string[]) => void;
  /** 本人のタグ(候補の元)。絞り込みはここで行う */
  suggestions: string[];
  /** 候補を読み込めなかったとき true。そのことを示す(記入は続けられる) */
  suggestionsFailed?: boolean;
  /** ラベル。既定は記入画面の「タグ(任意・10個まで)」 */
  label?: string;
  /** 注意書きなど、入力欄を説明する要素の id */
  describedBy?: string;
  /** 保存の失敗(422)など、外から示すエラー */
  error?: string | null;
  handleRef?: Ref<TagInputHandle | null>;
};

export function TagInput({ value, onChange, suggestions, suggestionsFailed = false, label = `タグ(任意・${String(TAG_MAX_COUNT)}個まで)`, describedBy, error, handleRef }: Props) {
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const messageId = `${id}-message`;
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState<Message | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nameHandlers = useDismissibleNames();

  const options = open ? suggestTags(suggestions, text, value) : [];
  const expanded = options.length > 0;

  /** 語を確定する。入力欄には、加えられなかった語以降を残す */
  const commitTokens = (tokens: string[], base: string[]) => {
    const added = addTokens(base, tokens);
    onChange(added.tags);
    setText(added.rest.join(' '));
    setMessage(added.message);
    setOpen(false);
    setActive(-1);
    return added;
  };

  // Enter・「+」・保存時の確定はこの1か所(037 SC-005)。経路で結果が食い違わないようにする
  // 空(空白だけを含む)なら何もしない(FR-012)。onChange・メッセージを触らない: 呼ぶと記入画面が「変更あり」と扱って書きかけを保存し、
  // 保存失敗(422)のエラーやタグ欄のメッセージも消えてしまう
  const commitField = () => {
    const tokens = splitTagInput(text);
    if (tokens.length === 0) {
      if (text !== '') setText('');
      return { tags: value, rest: [], message: null } satisfies Added;
    }
    return commitTokens(tokens, value);
  };

  useImperativeHandle(handleRef, () => ({
    commit: () => {
      const added = commitField();
      if (added.message?.kind === 'alert') return { error: added.message.text };
      return { tags: added.tags };
    },
  }));

  const select = (tag: string) => {
    commitTokens([tag], value);
    inputRef.current?.focus();
  };

  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setOpen(true);
    setActive(-1);
    // 変換中(IME)の空白は区切りではない
    const composing = 'isComposing' in event.nativeEvent && event.nativeEvent.isComposing === true;
    if (composing || !/\p{White_Space}/u.test(next)) {
      setText(next);
      return;
    }
    commitValue(next);
  };

  /** 空白を含む入力欄の値を、そこまでの語を確定して分ける。最後の語は、空白で終わっているときだけ確定する */
  const commitValue = (next: string) => {
    const tokens = splitTagInput(next);
    const endsWithSpace = /\p{White_Space}$/u.test(next);
    commitTokens(endsWithSpace ? tokens : tokens.slice(0, -1), value);
    if (!endsWithSpace) setText((rest) => [rest, tokens.at(-1) ?? ''].filter((t) => t !== '').join(' '));
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!/\p{White_Space}/u.test(pasted)) return;
    event.preventDefault();
    // 貼り付けた文字列を、選択範囲(なければカーソルの位置)に差し込んでから分ける。入力欄の文字を消さない
    const field = event.currentTarget;
    const start = field.selectionStart ?? text.length;
    const end = field.selectionEnd ?? start;
    setOpen(true);
    setActive(-1);
    // カーソルの後ろに文字が残っていなければ、貼り付けた最後の語まで確定する(末尾に空白を足して扱う)
    const tail = text.slice(end);
    commitValue(text.slice(0, start) + pasted + (tail === '' ? ' ' : tail));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'Enter': {
        // 記入画面のフォームを送信しない
        event.preventDefault();
        const picked = open && active >= 0 ? options[active] : undefined;
        if (picked !== undefined) select(picked);
        else commitField();
        break;
      }
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const shown = suggestTags(suggestions, text, value);
        if (shown.length === 0) break;
        setOpen(true);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((index) => (index < 0 ? (step === 1 ? 0 : shown.length - 1) : (index + step + shown.length) % shown.length));
        break;
      }
      case 'Escape':
        if (expanded) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        break;
      case 'Backspace': {
        // 入力欄が空のとき、最後のチップにフォーカスを移す(消さない)
        if (text === '') {
          const buttons = event.currentTarget.closest('[role="group"]')?.querySelectorAll<HTMLButtonElement>('.tag-chip button');
          buttons?.[buttons.length - 1]?.focus();
        }
        break;
      }
    }
  };

  const remove = (tag: string) => {
    onChange(value.filter((t) => t !== tag));
    setMessage(null);
    inputRef.current?.focus();
  };

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="tag-input">
      <label id={`${id}-label`} htmlFor={inputId}>
        {label}
      </label>
      {value.length > 0 && (
        <ul className="tag-chips">
          {value.map((tag) => (
            <li key={tag} className="tag-chip sticky-note" data-color={String(tagColor(tag))}>
              <span>{tag}</span>
              <button
                type="button"
                aria-label={`タグ「${tag}」を外す`}
                onClick={() => {
                  remove(tag);
                }}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="tag-input__row">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && active >= 0 ? `${id}-option-${String(active)}` : undefined}
          aria-describedby={[describedBy, messageId].filter((v) => v !== undefined).join(' ')}
          value={text}
          onChange={onInput}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => {
            setOpen(false);
          }}
        />
        <button
          type="button"
          className="icon-link"
          // mousedown を止めない: 押すと入力欄のフォーカスが外れ、ブラウザーが変換中の文字を確定してから click が来る。
          // 止めると変換中の文字が残ったまま確定され、後で変換の確定が二重に入るおそれがある(037 research.md §6)
          onClick={() => {
            commitField();
            inputRef.current?.focus();
          }}
          {...nameHandlers}
        >
          <PlusIcon />
          <span className="icon-link__name">タグを追加</span>
        </button>
      </div>
      {expanded && (
        <ul role="listbox" id={listId} className="tag-suggestions">
          {options.map((tag, index) => (
            <li
              key={tag}
              id={`${id}-option-${String(index)}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                // 入力欄のフォーカスを外さずに選ぶ
                event.preventDefault();
                select(tag);
              }}
            >
              {tag}
            </li>
          ))}
        </ul>
      )}
      <div id={messageId}>
        {message?.kind === 'status' && <p role="status">{message.text}</p>}
        {message?.kind === 'alert' && (
          <p role="alert" className="error">
            {message.text}
          </p>
        )}
        {suggestionsFailed && <p role="status">タグの候補を読み込めませんでした。タグの入力と保存はできます。</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
