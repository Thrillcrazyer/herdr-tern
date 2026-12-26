<div align="center">

# Tern for Herdr

**Claude Code・Codex・Antigravity をターミナル経由ではなく、[Agent Client Protocol (ACP)](https://agentclientprotocol.com) で直接駆動するネイティブチャットパネルとして [Herdr](https://herdr.dev) に統合します。**

[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

[English](README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern for Herdr ワークスペースのプレビュー" width="100%" />

</div>

<br />

> [!NOTE]
> [Tern](https://github.com/stencil-hq/tern) のアイデアに着想を得て新規開発した Herdr 用レイアウトおよび 3 つの Mod（`tern`, `tern-tabs`, `tern-pane`）です。Tern、Herdr、および各 AI エージェントの開発元とは無関係の独立プロジェクトです。

---

## ✨ Tern for Herdr の強み

通常のターミナルペインで AI コーディングエージェントを使うと、流れる ANSI ログを追いかける手間や、ターン完了まで次の指示を待たされるストレス、Diff 確認やドキュメント閲覧・タスク管理のアプリ切り替えが発生します。**Tern for Herdr** は Herdr を洗練されたマルチエージェント開発コックピットへ進化させます。

| メリット | 得られる体験 |
|---|---|
| **ターミナルラップではなくネイティブ ACP** | [ACP](https://agentclientprotocol.com) で直接通信し、構造化されたツールカード、インライン Diff、ワンクリック承認カード、選択式質問フォーム、コンテキスト使用量メーター、利用上限をネイティブ UI で表示します。 |
| **マルチエージェント指令室** | **Claude Code**・**Codex**・**Antigravity** を 1 画面に並べて並列運用。ターミナルとチャットの素早い切り替え（`tern.mode`）や、ターミナルのすぐ隣へのチャット起動も可能です。 |
| **待ち時間ゼロのワークフロー** | エージェントの実行中でもメッセージをキューに投入可能。Claude Code と Codex は実行中のツール完了直後に割り込み反映（Steering）します。`/btw` を使えば本筋を止めず・汚さずに寄り道質問もできます。 |
| **Space を横断する自律ボット（Bots）** | 独自の役割（`SOUL.md`）、長期記憶（`MEMORY.md`）、cron スケジュールを持つボットを作成し、ローカル／リモートの複数 Space へ並列セッションや git worktree ワーカーを投入できます。 |
| **シームレスなリモートマシン連携** | SSH 経由でリモート Linux / macOS の Space 上で直接チャットを実行。リモートファイル・コマンド・`@` 補完に加え、不足コンポーネントのワンクリック自動導入にも対応しています。 |
| **オールインワン開発環境** | エージェントへ 1 クリック送信できる **カンバン TODO ボード**、**Git コミットグラフ＆高機能 Diff ビューア**、自動リロード対応の **HTML / PDF ビューア**、**LaTeX 数式描画**、**マルチマシン・リソースモニター**を内蔵。 |
| **ウィンドウを閉じても消えないセッション** | Herdr を閉じたりリロードしても進行中のターンは中断されず、再開時に会話がそのまま復元されます。同梱の `herdr-chats` スキルを使えばターミナルのエージェントからチャット履歴を読むことも可能です。 |

---

## 🧩 主な機能

### 💬 ネイティブ・マルチエージェントチャット
- **3 つのエージェントを統一 UI で**: サイドバーのボタン、ランチャー（`Ctrl+P`）、あるいはターミナルのヘッダーボタン／右クリックメニューから **Claude Code**・**Codex**・**Antigravity** を即座に起動できます。
- **読みやすい構造化ログ**: 完了したターンは 1 行サマリー（所要時間、ツール数、追加／削除行数）に折りたたまれ、クリックで展開できます。実行承認や選択式質問（`AskUserQuestion`, `request_user_input`, `ask_question`, MCP フォーム）は入力欄の上にカード表示されます。
- **高機能コンポーザー**: コンテキストメーター、モデル・推論強度（Effort）・権限モードのチップ、使用量上限とトークン数、画像の貼り付け／ドロップ／添付、ローカル・リモート対応の `@` ファイル補完、MathJax による **LaTeX 数式描画**、`Ctrl+F` 検索＆Markdown コピー、リネーム、削除、会話の巻き戻し（Claude Code の `session/rewind`）を備えています。
- **統合チャット履歴（`/resume`）**: 現在のフォルダまたは全フォルダから過去の会話を検索・再開できます。ターミナルで実行した会話も一覧に表示され、Codex がターミナルで開いているセッションは一時フォークで安全に閲覧（未入力なら自動削除）されます。

### ⚡ サブエージェント・スワーム・キュー・`/btw`
- **サブエージェントの可視化**: 親エージェントが起動したサブエージェントの稼働状況、ツール実行数、経過時間、依頼内容と回答をリアルタイムで確認でき、Claude Code と Codex では個別停止にも対応します。
- **アクティビティチップ**: Antigravity のスワーム、スケジュール、`/goal`、Claude Mod のステータスがあるときだけ入力欄上にチップを表示します。
- **メッセージキュー & 途中反映**: 応答待ちの間に入力したメッセージはキューに並び、**今すぐ渡す・編集・削除**が可能。Claude Code と Codex は現在のツール終了直後に自動で取り込み（`_session/steering`）、`Ctrl+Enter` で即時引き渡しできます。
- **`/btw` サイド質問**: 3 エージェントすべてで、進行中の作業を止めずに専用の紫カードで補足質問ができます。読み取り専用のフォークセッションで実行されるため、メイン会話の履歴には残りません。

### 🤖 自律ボット（Bots）& スケジュール
- **ペルソナと永続メモリ**: Orca Bots に着想を得た設計で、ボットごとに `SOUL.md`（目的・方針）と `MEMORY.md`（記憶）を保持し、応答内の `<remember>` / `<forget>` タグで自律的に記憶を更新します。
- **複数 Space 横断ワーク**: ローカル／リモートを問わず複数の Herdr Space と用途を登録可能。ボットが適切な Space を選んで作業したり、複数 Space に対して同時に並列セッションや独立 git worktree のターミナルワーカーを起動できます。
- **定期実行（Cron）**: 毎時〜毎週または 5 フィールドの cron 指定（最短 10 分間隔）に対応。各実行は新しい会話で開始され、PC がオフラインで逃したスケジュールも 12 時間以内なら自動リカバリ実行されます。

### 🌐 リモートマシン上のチャット
- Herdr に登録されたリモートマシン（`hc machine ls`、Linux / macOS）の Space でチャットを開くと、そのマシン上のファイル・コマンド・`@` 補完・過去履歴を使って直接動作します。
- **ワンクリック・リモートセットアップ**: リモート側にエージェント、Node.js 20、ACP アダプターが不足している場合、チャット内の **Install** ボタン 1 つで不足分だけをリモート側ホームの `~/.local/share/herdr-tern`（最大約 1.4 GB）へ導入し、そのままリモートターミナルでのサインインを案内します。
- チャット専用の SSH 接続を使用するため、パスワードなしで接続できる SSH 設定が必要です。

### 🛠️ 内蔵ワークスペースツール
- **Web・HTML・PDF 並列ビューア**: チャットの隣に Web ページ、ローカル HTML、高精細 PDF を表示。**Reader** / **Page** モード切替やチャットへの添付に対応し、ローカル HTML はエージェントが編集するたびに自動リロードされます。
- **カンバン TODO ボード**: ペイン上部に `Todo / Doing / Done` ボードを搭載。プレーンな Markdown（`data/tern/TODO.md`）で保存され、`#カテゴリ` 色タグ、期限（`@fri`, `@+3`, カレンダー）、サブタスク、メモ、ドラッグ移動、そして**ワンクリックでコピーまたはチャット／ターミナル（`hc send`）のエージェントへ送信**できます。
- **Git & リッチ Diff ビューア**: Files パネル下部に HEAD 状態、push/pull 差分、未コミットファイル一覧、レーン付きコミットグラフ、stage / commit / fetch / pull / push / ブランチ操作を統合。ファイルをクリックすると変更に追従する**左右分割／統合・単語単位 Diff ビューア**が開きます。
- **マルチマシン・リソースモニター & フッターウィジェット**: Space を持つ全マシンの CPU・メモリ・GPU・VRAM・ネットワークを比較し、選択マシンの 5 分〜1 時間グラフ、コア別負荷、ディスク、上位プロセスを表示します。下部 32 px バーにも常駐ウィジェットを備えます。
- **エージェント向けチャット閲覧スキル（`herdr-chats`）**: `skills/herdr-chats` を `~/.claude/skills`、`~/.agents/skills`、`~/.gemini/skills` にコピーすると、ターミナル上のエージェントが `mods/tern/read-chats.mjs` を使って Tern のチャット履歴を読み取り専用で参照できます。

---

## 🚀 クイックスタート

### 動作要件
- **[Herdr](https://herdr.dev)** `0.1.21` 以降（一度起動済みであること）
- **Node.js** `20` 以降（`npm` 同梱）
- 利用するエージェント（**Claude Code**・**Codex**・**Antigravity**）のインストールおよびサインイン完了

### インストール

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> Herdr 内のエージェントに次のように頼むだけでも導入できます：
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **元のレイアウトへ戻す**: `Ctrl+Shift+L`
- **アップデート**: `git pull && node install.mjs` を再実行します。置き換えられるファイルは `~/.local/share/herdr-tern/backup` に自動退避され、ユーザー独自の同名 Mod やレイアウトは決して上書きされません。
- **初回起動時のセットアップ**: 初回起動時に Claude Code / Codex 用 ACP アダプター（約 900 MB）を npm から導入するボタンが表示されます。**ボタンを押す前に自動ダウンロードされることはありません。** HTML/PDF ビューアや LaTeX 数式コンポーネントも必要時にオンデマンドで導入されます。

<details>
<summary><b>アンインストール手順</b></summary>

1. 別のレイアウトへ切り替えます（`Ctrl+Shift+L`）。
2. Herdr ホーム（`~/.config/herdr-app`）から `mods/tern`、`mods/tern-tabs`、`mods/tern-pane`、`layouts/tern.json` を削除します。
3. `~/.local/share/herdr-tern` フォルダを削除します。

</details>

---

## ⌨️ キーボードショートカット

### チャットパネル

| キー | 動作 |
|---|---|
| `Enter` | 送信（エージェント稼働中はメッセージキューに追加） |
| `Ctrl+Enter` | キューのメッセージを即時引き渡し（Antigravity では現在のターンを停止してから送信） |
| `Shift+Enter` | 改行 |
| `↑` / `↓` | エージェント＆フォルダ別の送信履歴を辿る（チャットを閉じても保持。複数行入力中はカーソル移動を優先） |
| `↑` *（入力欄が空のとき）* | 最後にキューへ入れたメッセージを取り戻して編集 |
| `/` の後に `↑` `↓` `Tab` | エージェントのスラッシュコマンドを選択 |
| `Ctrl+F` | チャット内検索および全文の Markdown コピー |
| `Esc` | 候補リストを閉じる、履歴から抜ける、または現在のターンを停止 *（2 回押しでプロセス再起動）* |

> **キューの挙動:** Claude Code と Codex は現在実行中のツールが終了したタイミング（またはターン終了時）に待機メッセージを受け取ります。Antigravity はターン中の割り込みに対応していないため次ターンとして実行され、`Ctrl+Enter` を押すと現在のターンを停止してから送信します。**停止（Stop）**を押すと待機中のメッセージは手動で送信または破棄するまで保持されます。

### Diff ビューア & レイアウト

| キー / コマンド | 動作 |
|---|---|
| `N` / `P` | 次／前の変更箇所（Hunk）へ移動 |
| `J` / `K` | 次／前の変更ファイルへ移動 |
| `S` / `W` | 左右分割表示の切替／ファイル全体表示の切替 |
| `Ctrl+Shift+L` | Herdr レイアウトの切り替え |
| `tern.mode` | コマンドパレットからターミナル ↔ チャットを切替 *（`keys.json` で `ctrl-shift-m` 等に割り当て可能）* |

---

## 🔒 セキュリティ・権限・設定

- **ローカル専用ブリッジ**: Node.js ブリッジは `127.0.0.1` のランダムポートのみにバインドされ、ランダムトークンで保護されます。
- **エージェントの実行権限**: 各エージェントはターミナル実行時と同等の権限を持ちます。入力欄下の **モードチップ（mode chip）** を確認してください。
- **入力履歴の保存**: `↑` キー履歴のため、送信メッセージは `~/.local/share/herdr-tern/history.json` にプレーンテキストで保存されます。
- **確認なし（Full Access）での起動設定**: 既定では各エージェントの確認付きモードで起動します。リモートマシンを含め Codex や Antigravity を最初からフルアクセスで起動したい場合は、`~/.local/share/herdr-tern/settings.json` に以下を記述してください。

```json
{
  "modes": {
    "codex": "agent-full-access",
    "agy": "full"
  }
}
```

*（チャットごとのモードチップで個別変更でき、ボットは独自の設定を保持します。）*

- **対応 OS について**: **Windows 11** で開発・検証されています。macOS および Linux 向けのコードパスも実装されていますが、実機検証は未完了です。

---

## 🛠️ アーキテクチャ & テスト

- **[RECIPE.md](RECIPE.md)** にレイアウト全体、各ビュー、ブリッジ構成、注意点が詳しくまとめられており、AI エージェントやコントリビューターが安心して拡張できます。
- **テストの実行**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 ライセンス

**[MIT License](LICENSE)** の下で公開されています。ただし `mods/tern-tabs` と `mods/tern-pane` は Herdr の `sheet-tabs`、`sheet-pane`、`menu` Mod を改変したものであり、**[Apache License 2.0](licenses/Apache-2.0.txt)** が適用されます。詳細は [NOTICE](NOTICE) をご覧ください。
