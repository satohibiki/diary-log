import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PrivacyPage } from '../src/features/legal/PrivacyPage.tsx';
import { publicRoutes } from '../src/routes.tsx';

describe('PrivacyPage', () => {
  it('explains what operators can read, how long backups are kept, and how email is used', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('データの取り扱い');
    expect(text).toContain('運営者');
    expect(text).toContain('30日');
    expect(text).toMatch(/メールアドレス.*(復旧|確認)/);
    expect(text).toContain('パスワード');
  });

  // 004 でパスワードでのログインを導入したため、「パスワードを使わない」の記載は誤りになった
  it('says passwords are stored only in a form that cannot be restored', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).not.toContain('パスワードは使わず');
    expect(text).toMatch(/パスワード.*復元できない形/);
  });

  // 005 で、2人の端末だけに公開する形態と、外部の事業者(Tailscale、Resend、Cloudflare)が決まった
  it('names where the service runs and the outside companies involved', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toMatch(/招待された端末/);
    expect(text).toContain('Tailscale');
    expect(text).toContain('Resend');
    expect(text).toContain('Cloudflare');
  });

  it('states that the handwriting font is served by this service, not loaded from outside', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(document.body.textContent).toMatch(/書体.*このサービス/);
  });

  // 011: 「いいね」・コメントの扱い(FR-008b・FR-014・FR-016・FR-019)
  it('explains who sees likes and comments, the unread mark, what remains after unfollowing and what is deleted', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: '「いいね」とコメント' })).toBeTruthy();
    const text = document.body.textContent;
    expect(text).toMatch(/承認済みのフォロワー全員/);
    expect(text).toMatch(/見た日時や回数は記録しません/);
    expect(text).toMatch(/見たかどうかを知らせません/);
    expect(text).toMatch(/フォローの解除.*残ります/);
    expect(text).toMatch(/取り消すことも、削除することもできなくなります/);
    expect(text).toMatch(/退会したときは.*「いいね」とコメントも削除/);
    expect(text).toMatch(/ブロックしている人どうし/);
    expect(text).toMatch(/エクスポートや共有の内容に含めません/);
  });

  it('can be opened without signing in, so it is readable before registration', () => {
    expect(publicRoutes.map((r) => r.path)).toContain('/privacy');
  });

  // 006: 共有したあとの状況を正しく説明する(ADR-0010 の影響、監査 L5)
  it('explains sharing: own diaries only, via the device, what is included, and what cannot be undone', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: '共有' })).toBeTruthy();
    const text = document.body.textContent;
    expect(text).toMatch(/自分の絵日記だけ/);
    expect(text).toMatch(/端末の共有機能/);
    expect(text).toMatch(/送り先.*(あなた|利用者).*選/);
    expect(text).toMatch(/LINE やメール.*直接.*送りません/);
    // 040: 「文章だけ」の言い方をやめ、「1枚の画像」にタグも含めることを書く(research.md §7)
    expect(text).toMatch(/絵.*日付.*天気.*文章です/);
    expect(text).toMatch(/取り消せません/);
    expect(text).toMatch(/管理外/);
    expect(text).toMatch(/共有の履歴.*記録しません/);
  });

  // 010: お気に入りの星マークの公開範囲と、共有に含めないこと(FR-013b の補足)
  it('explains who sees the favorite star and that sharing does not include it', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain('公開中は、承認済みのフォロワーにお気に入りの星マークも表示されます。お気に入りの一覧や件数はフォロワーに表示されません。');
    expect(text).toContain('お気に入りの印は共有の内容に含めません。');
  });

  // 013: 自分の日記の日付が、フォロワーのカレンダーの印として使われること。「誰が書いたか分からない」とは言い切らない
  it('explains that followers’ calendars mark the dates of your diaries, without claiming the writer is hidden', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain(
      '公開中は、承認済みのフォロワーのカレンダーに、あなたが日記を書いた日付が「フォロー中の誰かの日記がある日」として印で表示されます。印は書いた人の名前を示しませんが、フォローしている人が1人だけのときは、その人の日付と同じになります。フォロワーは日付を選ぶと、その日のあなたの日記を「みんなの日記」の一覧で読めます。',
    );
    expect(text).not.toContain('誰が書いたかを示さない');
  });

  // 014 FR-017: 新しい反応は、メニューの印ではなく、画面下部のツールバーの件数で知らせる
  it('explains the unread count on the toolbar, shown only to you and not stored', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toMatch(/画面下部のツールバーの「新しい反応」.*件数を表示します/);
    expect(text).toContain('件数はあなたにだけ表示し、件数や見た日時は保存しません。');
    expect(text).not.toContain('メニューの印');
    expect(text).toMatch(/見たかどうかを知らせません/);
  });

  // 015: メールアドレスは、ID の代わりに入力するログインの識別子としても使う
  it('says the email address is also used to log in', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain('メールアドレス(ログイン、確認、復旧、通知用)');
    // 019: パスキーでのログインの識別子にも使うため、利用目的の説明を実際の動作に合わせて期待を変えた(憲章 III、V)
    expect(text).toMatch(/メールアドレスは、ID の代わりに入力してログインするとき\(パスワード・パスキーのどちらでも\)、.*復旧.*通知.*にのみ使います/);
  });
});


// 020 FR-015: 一覧に件数を表示し、閲覧画面は「コメントを見る」から開く
describe('PrivacyPage about the counts on the lists (020)', () => {
  it('explains the counts, whose reactions they count, and where comments are read', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain('一覧の日記には、「いいね」とコメントの件数を表示します。');
    expect(text).toContain('件数は、その日記を読める人(日記を書いた人と、その人の承認済みのフォロワー)にだけ表示し、');
    expect(text).toContain('あなたが閲覧画面で見られる「いいね」とコメントだけを数えます(お互いにブロックしている人どうしの分は数えません)。');
    expect(text).toContain('件数は保存しません。');
    expect(text).toContain('一覧には、「いいね」を付けた人やコメントの文章は表示されません。');
    // 042 FR-009・FR-012・FR-013 による仕様変更(E12): 説明を、コメントのページ・「いいね」のページに合わせる
    expect(text).toContain('コメントは、コメントのページで読み書きします。「いいね」を付けた人は「いいね」のページで見られます。');
    expect(text).not.toContain('一覧の「コメントを見る」から開く閲覧画面');
    expect(text).not.toContain('この日記を開く');
    expect(text).not.toContain('他の人の「いいね」やコメントは表示されません');
  });
});

// 035 research.md §12: 表紙の飾りの保存・表示の範囲・エクスポート・削除を示す
describe('PrivacyPage about cover decorations (035)', () => {
  it('explains what is stored, who sees it, and that it is exported and deleted', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain('表紙の飾り(テキスト・絵文字と、その位置・大きさ)');
    expect(text).toContain('暗号化して保存し、ノートを閲覧できる承認済みのフォロワーにも表示します。');
    expect(text).toContain('表紙の飾りもエクスポートに含め、退会するとすぐに削除します。');
    expect(document.body.querySelector('li')?.parentElement?.textContent).toContain('表紙の飾り');
  });
});

// 038 research.md §12: 保存するデータの説明が、表紙・裏表紙の飾りになる
describe('PrivacyPage about back cover decorations (038)', () => {
  it('lists 表紙・裏表紙の飾り as stored data and explains both sides in the cover decorations section', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const stored = [...document.body.querySelectorAll('li')].map((li) => li.textContent);
    expect(stored.some((t) => t.startsWith('表紙・裏表紙の飾り(テキスト・絵文字と、その位置・大きさ。ノートの表紙・裏表紙に置いたもの)'))).toBe(true);
    const text = document.body.textContent;
    expect(text).toContain('表紙・裏表紙の飾りもエクスポートに含め、退会するとすぐに削除します。');
    expect(text).toContain('編集中の内容は、保存するまでこの端末にだけ一時的に残し');
  });

  // 040: 「1枚の画像」にタグを含めることを、データの取り扱いの説明で正しく示す(research.md §7)
  it('explains that the one-image share includes the diary tags, without the old "only" wording', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent;
    expect(text).toContain('「1枚の画像」では、日記のタグも画像に含めます');
    expect(text).not.toContain('文章だけ');
    expect(text).toContain('ID、ニックネーム、URL は含めません');
  });
});

// 051 FR-020・US2-6: 音声入力で、声と文字にした文章がどう扱われるか
describe('PrivacyPage about voice input (051)', () => {
  it('explains that the voice is not saved or sent outside, how the text is handled, and when the microphone is used', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: '音声入力' })).toBeTruthy();
    const text = document.body.textContent;
    // 声を保存しない(サーバーでも端末でも)
    expect(text).toMatch(/声(の録音)?は.*保存しません/);
    expect(text).toMatch(/サーバー.*端末|端末.*サーバー/);
    // 外へ送らない(ブラウザーや OS の提供元の音声認識サービスも使わない)
    expect(text).toMatch(/このサービスの外.*送りません/);
    expect(text).toMatch(/ブラウザー.*OS.*提供元.*音声認識/);
    // 文字にした文章は、ほかの日記の文章と同じ扱い
    expect(text).toMatch(/文字にした文章は.*ほかの(日記の)?文章と同じ/);
    // OS やキーボードアプリの音声入力は、このサービスの外の機能
    expect(text).toMatch(/OS やキーボードアプリの音声入力.*このサービスの外/);
    // ボタンを押したときだけマイクを使う
    expect(text).toMatch(/ボタンを押したときだけ.*マイク/);
    // 「計測と広告」の記載はそのまま
    expect(text).toContain('外部のサーバーからスクリプトや画像を読み込むこともありません。');
  });
});
