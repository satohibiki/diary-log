// 022: 記入画面のタグ欄(contracts/ui.md の TagInput)
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState, type SyntheticEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TagInput, type TagInputHandle } from '../src/features/diary/TagInput.tsx';
import { tagColor } from '../src/lib/tag-color.ts';

const OWN = ['旅行', '旅館', '家族', 'Travel', '旅1', '旅2', '旅3', '旅4', '旅5', '旅6'];

function Harness({ initial = [], suggestions = OWN, onCommit }: { initial?: string[]; suggestions?: string[]; onCommit?: (result: unknown) => void }) {
  const [tags, setTags] = useState<string[]>(initial);
  const commitRef = useRef<TagInputHandle | null>(null);
  return (
    <>
      <TagInput value={tags} onChange={setTags} suggestions={suggestions} handleRef={commitRef} />
      <ul aria-label="現在のタグ">
        {tags.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          onCommit?.(commitRef.current?.commit());
        }}
      >
        確定する
      </button>
    </>
  );
}

const input = () => screen.getByRole('combobox', { name: /タグ/ });
const chips = () => within(screen.getByRole('list', { name: '現在のタグ' })).queryAllByRole('listitem').map((li) => li.textContent);

describe('TagInput', () => {
  it('shows up to 8 suggestions that start with the typed text and picks one with the keyboard (US1-8)', async () => {
    render(<Harness />);
    await userEvent.type(input(), '旅');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(8);
    expect(options.map((o) => o.textContent).slice(0, 2)).toEqual(['旅行', '旅館']);
    expect(screen.queryByRole('option', { name: '家族' })).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('true');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(chips()).toEqual(['旅行']);
    expect((input() as HTMLInputElement).value).toBe('');
  });

  it('matches suggestions regardless of case and width', async () => {
    render(<Harness />);
    await userEvent.type(input(), 'ｔｒａ');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Travel']);
  });

  it('does not suggest tags that are already attached', async () => {
    render(<Harness initial={['旅行']} />);
    await userEvent.type(input(), '旅');
    expect(screen.queryByRole('option', { name: '旅行' })).toBeNull();
    expect(screen.getByRole('option', { name: '旅館' })).toBeTruthy();
  });

  it('confirms a tag with Enter and with a space', async () => {
    render(<Harness />);
    await userEvent.type(input(), '旅行{Enter}');
    await userEvent.type(input(), '家族 ');
    expect(chips()).toEqual(['旅行', '家族']);
  });

  it('splits pasted text on spaces into several tags (US1-7)', async () => {
    render(<Harness />);
    await userEvent.click(input());
    await userEvent.paste('旅行 家族');
    expect(chips()).toEqual(['旅行', '家族']);
  });

  it('joins pasted text with what is already typed around the cursor instead of dropping it', async () => {
    render(<Harness />);
    await userEvent.type(input(), '夏休');
    await userEvent.paste('み 旅行');
    // 「夏休」+「み」が1語になる。入力欄の文字は消えない
    expect(chips()).toEqual(['夏休み', '旅行']);
    expect((input() as HTMLInputElement).value).toBe('');
  });

  it('keeps the text after the cursor when pasting in the middle', async () => {
    render(<Harness />);
    await userEvent.type(input(), '前後');
    (input() as HTMLInputElement).setSelectionRange(1, 1);
    await userEvent.paste('A B');
    expect(chips()).toEqual(['前A']);
    expect((input() as HTMLInputElement).value).toBe('B後');
  });

  it('drops a leading # when confirming (US1-7)', async () => {
    render(<Harness />);
    await userEvent.type(input(), '#旅行{Enter}');
    expect(chips()).toEqual(['旅行']);
  });

  it('does nothing for a tag that is empty after normalization', async () => {
    render(<Harness />);
    await userEvent.type(input(), '#{Enter}');
    expect(chips()).toEqual([]);
  });

  it('merges a duplicate and says so with role=status (US1-6)', async () => {
    render(<Harness />);
    await userEvent.type(input(), 'Travel{Enter}');
    await userEvent.type(input(), 'ｔｒａｖｅｌ{Enter}');
    expect(chips()).toEqual(['Travel']);
    expect(screen.getByRole('status').textContent).toBe('「Travel」は既に付いています。同じタグとしてまとめました。');
  });

  it('refuses an 11th tag with role=alert (US1-4)', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `t${String(i)}`);
    render(<Harness initial={ten} suggestions={[]} />);
    await userEvent.type(input(), 'もう1つ{Enter}');
    expect(chips()).toHaveLength(10);
    expect(screen.getByRole('alert').textContent).toBe('タグは10個までです。');
  });

  it('keeps a tag longer than 20 characters in the field and shows the excess (US1-5)', async () => {
    render(<Harness />);
    await userEvent.type(input(), `${'あ'.repeat(23)}{Enter}`);
    expect(chips()).toEqual([]);
    expect((input() as HTMLInputElement).value).toBe('あ'.repeat(23));
    expect(screen.getByRole('alert').textContent).toBe('タグは20文字までです(3文字超えています)。');
  });

  it('removes a tag with its remove button', async () => {
    render(<Harness initial={['旅行', '家族']} />);
    await userEvent.click(screen.getByRole('button', { name: 'タグ「旅行」を外す' }));
    expect(chips()).toEqual(['家族']);
  });

  it('closes the suggestions with Escape', async () => {
    render(<Harness />);
    await userEvent.type(input(), '旅');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });

  it('can be used with the keyboard only (SC-007)', async () => {
    render(<Harness initial={['家族']} />);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'タグ「家族」を外す' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(input());
    await userEvent.keyboard('旅{ArrowDown}{ArrowDown}{Enter}');
    expect(chips()).toEqual(['家族', '旅館']);
    await userEvent.tab({ shift: true });
    await userEvent.keyboard('{Enter}');
    expect(chips()).toEqual(['家族']);
  });

  it('shows <script> as plain text (US1-11)', () => {
    const { container } = render(<Harness initial={['<script>']} />);
    expect(chips()).toEqual(['<script>']);
    expect(container.querySelector('script')).toBeNull();
  });

  it('commits the text still in the field when asked (so nothing typed is lost)', async () => {
    const results: unknown[] = [];
    render(<Harness onCommit={(r) => results.push(r)} />);
    await userEvent.type(input(), '旅行 家族');
    await userEvent.click(screen.getByRole('button', { name: '確定する' }));
    expect(results).toEqual([{ tags: ['旅行', '家族'] }]);
    expect(chips()).toEqual(['旅行', '家族']);
  });

  it('refuses to commit a too-long tag and shows the same error', async () => {
    const results: unknown[] = [];
    render(<Harness initial={['旅行']} onCommit={(r) => results.push(r)} />);
    await userEvent.type(input(), 'あ'.repeat(21));
    await userEvent.click(screen.getByRole('button', { name: '確定する' }));
    expect(results).toEqual([{ error: 'タグは20文字までです(1文字超えています)。' }]);
    expect(screen.getByRole('alert').textContent).toBe('タグは20文字までです(1文字超えています)。');
    expect(chips()).toEqual(['旅行']);
  });
});

// 037 US1: チップは付箋の見た目(クラスと色の番号。色そのものは styles.css で決める)
describe('TagInput sticky notes (037 US1)', () => {
  it('gives each chip the sticky-note class and the color number, without a style attribute (FR-001、FR-005、FR-018)', () => {
    render(<Harness initial={['旅行', 'Travel', '散歩']} />);
    const items = [...document.querySelectorAll<HTMLElement>('li.tag-chip')];
    expect(items).toHaveLength(3);
    for (const li of items) {
      expect(li.classList.contains('sticky-note')).toBe(true);
      expect(li.hasAttribute('style')).toBe(false);
    }
    expect(items.map((li) => li.dataset.color)).toEqual([tagColor('旅行'), tagColor('Travel'), tagColor('散歩')].map(String));
  });

  it('keeps the remove button name and shows hostile text only as text (FR-017)', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    render(<Harness initial={[hostile]} />);
    expect(document.querySelector('.tag-chip img')).toBeNull();
    expect(screen.getByRole('button', { name: `タグ「${hostile}」を外す` })).toBeTruthy();
    expect(document.querySelector<HTMLElement>('li.tag-chip')?.dataset.color).toMatch(/^[0-5]$/);
  });
});

// 037 US2・US3: 「+」(タグを追加)。確定の規則は Enter と同じ(SC-005)
describe('TagInput add button (037 US2, US3)', () => {
  const addButton = () => screen.getByRole('button', { name: 'タグを追加' });
  const field = () => input() as HTMLInputElement;
  const messages = () => screen.queryAllByRole('status').concat(screen.queryAllByRole('alert')).map((el) => el.textContent);

  it('has one add button with a type of button, enabled, and a name from the text (no aria-label or title) (FR-009, FR-014)', () => {
    render(<Harness />);
    expect(screen.getAllByRole('button', { name: 'タグを追加' })).toHaveLength(1);
    const button = addButton();
    expect(button.getAttribute('type')).toBe('button');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.hasAttribute('title')).toBe(false);
  });

  const OVER = 'あ'.repeat(21);
  const TEN = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10'];
  it.each<[string, string, string[]]>([
    ['one word', '旅行', []],
    ['two words', '旅行 ごはん', []],
    ['a word with #', '#カフェ', []],
    ['an already attached tag', '旅行', ['旅行']],
    ['a word over the limit', OVER, []],
    ['ten tags already attached', '仕事', TEN],
    ['a good word, an over-limit word, a good word', `旅行 ${OVER} ごはん`, []],
    ['empty', '', []],
    ['only spaces', '   ', []],
  ])('gives the same result with the add button as with Enter: %s (SC-005, FR-010〜FR-012)', async (_name, typed, initial) => {
    const run = async (press: () => Promise<void>) => {
      const view = render(<Harness initial={initial} />);
      if (typed !== '') await userEvent.type(input(), typed);
      await press();
      const result = { chips: chips(), messages: messages(), rest: field().value };
      view.unmount();
      return result;
    };
    // 空白を打つとその時点でそこまでの語が確定する。どちらの経路も同じ入力の仕方(打鍵)にそろえ、最後に押すものだけを変える
    const viaEnter = await run(async () => {
      await userEvent.keyboard('{Enter}');
    });
    const viaPlus = await run(async () => {
      await userEvent.click(addButton());
    });
    expect(viaPlus).toEqual(viaEnter);
  });

  it('adds the typed word and shows the exact messages for the main cases', async () => {
    render(<Harness initial={['旅行']} />);
    await userEvent.type(input(), '旅行');
    await userEvent.click(addButton());
    expect(screen.getByRole('status').textContent).toBe('「旅行」は既に付いています。同じタグとしてまとめました。');
    expect(chips()).toEqual(['旅行']);
    await userEvent.type(input(), 'あ'.repeat(21));
    await userEvent.click(addButton());
    expect(screen.getByRole('alert').textContent).toBe('タグは20文字までです(1文字超えています)。');
    expect(field().value).toBe('あ'.repeat(21));
  });

  it('says the limit and keeps the text when ten tags are already attached', async () => {
    render(<Harness initial={TEN} />);
    await userEvent.type(input(), '仕事');
    await userEvent.click(addButton());
    expect(screen.getByRole('alert').textContent).toBe('タグは10個までです。');
    expect(field().value).toBe('仕事');
    expect(chips()).toEqual(TEN);
  });

  it('adds only the good word before an over-limit word and leaves the rest in the field (US2-5)', async () => {
    render(<Harness />);
    const over = 'あ'.repeat(21);
    await userEvent.click(input());
    await userEvent.paste(`旅行 ${over} ごはん`);
    // 貼り付けは、最後の語まで確定を試みる(Enter と同じ規則)
    expect(chips()).toEqual(['旅行']);
    expect(field().value).toBe(`${over} ごはん`);
    await userEvent.click(addButton());
    expect(chips()).toEqual(['旅行']);
    expect(field().value).toBe(`${over} ごはん`);
  });

  it('does nothing and shows no message when the field is empty or only spaces (FR-012)', async () => {
    render(<Harness />);
    await userEvent.click(addButton());
    expect(chips()).toEqual([]);
    expect(messages()).toEqual([]);
    await userEvent.type(input(), '   ');
    await userEvent.click(addButton());
    expect(chips()).toEqual([]);
    expect(messages()).toEqual([]);
  });

  it('moves the focus back to the field after adding (US2-1, FR-013)', async () => {
    render(<Harness />);
    await userEvent.type(input(), '旅行');
    await userEvent.click(addButton());
    expect(document.activeElement).toBe(input());
  });

  it('closes the suggestions and commits the typed text, not a suggestion (US2-8)', async () => {
    render(<Harness />);
    await userEvent.type(input(), '旅');
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    await userEvent.click(addButton());
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(chips()).toEqual(['旅']);
  });

  it('adds one tag only when the IME composition is finished before pressing the button (Edge Cases, plan.md T7)', async () => {
    render(<Harness />);
    const el = input();
    el.focus();
    fireEvent.compositionStart(el);
    fireEvent.change(el, { target: { value: 'りょこう' }, nativeEvent: { isComposing: true } });
    fireEvent.compositionEnd(el);
    fireEvent.change(el, { target: { value: '旅行' } });
    await userEvent.click(addButton());
    expect(chips()).toEqual(['旅行']);
    expect(field().value).toBe('');
  });

  it('does not submit a surrounding form (plan.md T4)', async () => {
    const onSubmit = vi.fn((event: SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Harness />
      </form>,
    );
    await userEvent.type(input(), '旅行');
    await userEvent.click(addButton());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is next in the tab order after the field and works with Enter and Space (US3-1)', async () => {
    render(<Harness />);
    await userEvent.click(input());
    await userEvent.keyboard('旅行');
    await userEvent.tab();
    expect(document.activeElement).toBe(addButton());
    await userEvent.keyboard('{Enter}');
    expect(chips()).toEqual(['旅行']);
    expect(document.activeElement).toBe(input());
    await userEvent.keyboard('ごはん');
    await userEvent.tab();
    expect(document.activeElement).toBe(addButton());
    await userEvent.keyboard(' ');
    expect(chips()).toEqual(['旅行', 'ごはん']);
    expect(document.activeElement).toBe(input());
  });

  it('can have its name bubble dismissed with Esc while focused (FR-014)', async () => {
    render(<Harness />);
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(addButton());
    expect(addButton().hasAttribute('data-name-dismissed')).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(addButton().hasAttribute('data-name-dismissed')).toBe(true);
  });

  it('shows the result message of the button as status or alert (US3-4)', async () => {
    render(<Harness initial={['旅行']} />);
    await userEvent.type(input(), '旅行');
    await userEvent.click(addButton());
    expect(screen.getByRole('status').textContent).toContain('既に付いています');
    await userEvent.type(input(), 'あ'.repeat(21));
    await userEvent.click(addButton());
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

describe('TagInput add button with an empty field (037 FR-012)', () => {
  it('does not call onChange or clear the message when the field is empty or only spaces', async () => {
    const onChange = vi.fn();
    render(<TagInput value={['旅行']} onChange={onChange} suggestions={[]} error="既存のエラー" />);
    const field = screen.getByRole('combobox', { name: /タグ/ });
    await userEvent.click(screen.getByRole('button', { name: 'タグを追加' }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.type(field, '   ');
    onChange.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'タグを追加' }));
    expect(onChange).not.toHaveBeenCalled();
    expect((field as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('alert').textContent).toBe('既存のエラー');
  });
});
