<div align="center">

# Tern for Herdr

**[Herdr](https://herdr.dev) をネイティブ・マルチエージェント開発空間へ変えるカスタム Herdr レイアウト（Layout）— Claude Code・Codex・Antigravity をターミナル経由ではなく [Agent Client Protocol (ACP)](https://agentclientprotocol.com) で直接駆動します。**

[![Type](https://img.shields.io/badge/Herdr-Custom%20Layout-8b5cf6?style=flat-square)](https://herdr.dev)
[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

[English](README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern レイアウトのワークスペースプレビュー" width="100%" />

</div>

<br />

> [!NOTE]
> **Tern for Herdr** は、3 つの専用 Mod（`tern`, `tern-tabs`, `tern-pane`）と 1 つのレイアウト定義（`layouts/tern.json`）で構成された **Herdr カスタムレイアウト** です。配色は Herdr 標準の **Atom One Dark** / **Paper** に調和しており、既存レイアウトを壊さず追加できるため、いつでも `Ctrl+Shift+L` で元のレイアウトへ戻せます。
>
> [Tern](https://github.com/stencil-hq/tern) のアイデアに着想を得て新規開発した独立プロジェクトであり、Tern・Herdr および各 AI エージェント開発元とは無関係です。

---

## 🗺️ レイアウト構成

別アプリへ乗り換えるのではなく、Herdr 標準の `main` レイアウトを土台に、ネイティブチャット・ボット・TODO ボード・Git/Diff・HTML/PDF ビューア・リソースモニターを **Herdr のレイアウトブロック** として一体化しています。

```text
┌───────────────┬─────────────────────────────────────────┬──────────────────┐
│ Search / Run  │  Tabs                  Files │ Resource │                  │
├───────────────┼─────────────────────────────────────────┤   Files Tree     │
│ Claude│Codex│A│  ▼ TODO ボード (Todo │ Doing │ Done)    │ ──────────────── │
│ Bots          ├────────────────────┬────────────────────┤   Git & Graph    │
│ ───────────── │                    │                    │   (または複数 PC  │
│ Spaces        │   ネイティブ ACP    │   ターミナル / チャット│    リソース      │
│ ───────────── │   チャット / ボット  │   / HTML·PDF·Diff  │    モニター)     │
│ Agents Roster │                    │                    │                  │
├───────────────┴────────────────────┴────────────────────┴──────────────────┤
│ マシン · ブランチ          使用量 · CPU · メモリ · GPU · ディスク · 時計 (32px) │
└────────────────────────────────────────────────────────────────────────────┘
```

- **左サイドバー**: **Claude Code・Codex・Antigravity** のクイック起動ボタン、**Bots** 一覧、Herdr の **Spaces**、そしてターミナル上のエージェント・ヘルパー・ネイティブチャット・開いているページ／PDF を一元表示する **Agents 一覧**。
- **メインエリア**: 余白（4 / 8 / 12 px）を調整できるカード型分割ペイン、上部の折りたたみ式 **カンバン TODO ボード**、そしてヘッダーボタンと右クリックメニューに即座の **Chatting** 起動を備えたターミナルペイン。
- **右サイドパネル**: **Files + Git**（コミットグラフ・作業ツリー・リッチ Diff ビューア）と **Resource**（マルチマシン CPU / メモリ / GPU / VRAM / ネットワーク監視）をワンクリック切替。
- **下部フッター（32 px）**: フォルダ・ブランチ表示に加え、クリックで詳細グラフや上位プロセスを開ける使用量・CPU・メモリ・GPU・ディスク・時計ウィジェット。

---

## ✨ Tern レイアウトを使うメリット

通常のターミナルペインで AI コーディングエージェントを使うと、流れる ANSI ログを追いかける手間や、ターン完了まで次の指示を待たされるストレス、Diff 確認やドキュメント閲覧・タスク管理のアプリ切り替えが発生します。**Tern レイアウト** に切り替えるだけで以下が手に入ります。

| メリット | 得られる体験 |
|---|---|
| **非破壊の Herdr レイアウト** | 切り替え可能な Herdr レイアウト（`layouts/tern.json`）として導入。既存の Space・ターミナル・レイアウトを保ったまま `Ctrl+Shift+L` でいつでも往復できます。 |
| **ターミナルラップではなくネイティブ ACP** | [ACP](https://agentclientprotocol.com) で直接通信し、構造化ツールカード、インライン Diff、ワンクリック承認カード、選択式質問フォーム、コンテキストメーター、利用上限をネイティブ UI で表示します。 |
| **1 画面マルチエージェント指令室** | **Claude Code**・**Codex**・**Antigravity** をカードペインに並べて並列運用。ターミナル ↔ チャット切替（`tern.mode`）やターミナル隣への即座のチャット起動も可能です。 |
| **待ち時間ゼロのワークフロー（キュー + `/btw`）** | 実行中でもメッセージをキュー投入でき、Claude Code と Codex は現在のツール終了直後に途中反映（Steering）します。`/btw` なら本筋を止めず・汚さずに寄り道質問できます。 |
| **Space を横断する自律ボット（Bots）** | 役割（`SOUL.md`）、長期記憶（`MEMORY.md`）、cron スケジュールを持つボットで、ローカル／リモートの複数 Space へ並列セッションや git worktree ワーカーを投入できます。 |
| **シームレスなリモートマシン連携** | SSH 接続されたリモート Linux / macOS の Space 上で直接チャットを実行。リモートファイル・コマンド・`@` 補完に加え、不足コンポーネントのワンクリック自動導入にも対応します。 |
| **連携し合うオールインワン開発環境** | TODO カードを 1 クリックでエージェントへ送信、エージェントがローカル HTML を更新すると隣のビューアが自動リロード、単語単位 Diff と全マシン監視まで 1 画面で完結します。 |
| **ウィンドウを閉じても消えないセッション** | Herdr を閉じたりリロードしても実行中のターンは継続し、再開時に会話が復元されます。同梱の `herdr-chats` スキルでターミナルのエージェントからチャット履歴を読むことも可能です。 |

---

## 🧩 レイアウトに組み込まれた主な機能

### 💬 ネイティブ・マルチエージェントチャットペイン
- **3 つのエージェントを 1 つのレイアウトで**: サイドバーボタン、ランチャー（`Ctrl+P`）、ターミナルペインのヘッダーボタン／右クリックメニュー（`mods/tern-pane`）から **Claude Code**・**Codex**・**Antigravity** を即座に起動できます。
- **読みやすい構造化ログ**: 完了したターンは 1 行サマリー（所要時間、ツール数、追加／削除行数）に折りたたまれ、クリックで展開できます。実行承認や選択式質問（`AskUserQuestion`, `request_user_input`, `ask_question`, MCP フォーム）は入力欄の上にカード表示されます。
- **高機能コンポーザー**: コンテキストメーター、モデル・推論強度（Effort）・権限モードのチップ、使用量上限とトークン数、画像の貼り付け／ドロップ／添付、ローカル・リモート対応の `@` ファイル補完、MathJax による **LaTeX 数式描画**、`Ctrl+F` 検索＆Markdown コピー、リネーム、削除、会話の巻き戻し（Claude Code `session/rewind`）を備えています。
- **統合チャット履歴（`/resume`）**: 現在のフォルダまたは全フォルダから過去の会話を検索・再開できます。ターミナルで実行した会話も一覧に表示され、Codex がターミナルで開いているセッションは一時フォークで安全に閲覧（未入力なら自動削除）されます。

### ⚡ サブエージェント・スワーム・キュー・`/btw`
- **サブエージェントの可視化**: 親エージェントが起動したサブエージェントの稼働状況、ツール数、経過時間、依頼内容と回答をリアルタイムで確認でき、Claude Code と Codex では個別停止にも対応します。
- **アクティビティチップ**: Antigravity スワーム、スケジュール、`/goal`、Claude Mod のステータスがあるときだけ入力欄上にチップを表示します。
- **メッセージキュー & 途中反映**: 応答待ちの間に入力したメッセージはキューに並び、**今すぐ渡す・編集・削除**が可能。Claude Code と Codex は現在のツール終了直後に自動で取り込み（`_session/steering`）、`Ctrl+Enter` で即時引き渡しできます。
- **`/btw` サイド質問**: 3 エージェントすべてで、進行中の作業を止めずに専用の紫カードで補足質問ができます。読み取り専用のフォークセッションで実行されるため、メイン会話の履歴には残りません。

### 🤖 自律ボット（Bots）& スケジュール
- **ペルソナと永続メモリ**: Orca Bots に着想を得た設計で、ボットごとに `SOUL.md`（目的・方針）と `MEMORY.md`（記憶）を保持し、応答内の `<remember>` / `<forget>` タグで自律的に記憶を更新します。
- **複数 Space 横断ワーク**: ローカル／リモートを問わず複数の Herdr Space と用途を登録可能。ボットが適切な Space を選んで作業したり、複数 Space に対して同時に並列セッションや独立 git worktree のターミナルワーカーを起動できます。
- **定期実行（Cron）**: 毎時〜毎週または 5 フィールドの cron 指定（最短 10 分間隔）に対応。各実行は新しい会話で開始され、オフラインで逃したスケジュールも 12 時間以内なら自動リカバリ実行されます。

### 🌐 リモートマシン上のチャット
- Herdr に登録されたリモートマシン（`hc machine ls`、Linux / macOS）の Space でチャットを開くと、そのマシン上のファイル・コマンド・`@` 補完・過去履歴を使って直接動作します。
- **ワンクリック・リモートセットアップ**: リモート側にエージェント、Node.js 20、ACP アダプターが不足している場合、チャット内の **Install** ボタン 1 つで不足分だけをリモート側ホームの `~/.local/share/herdr-tern`（最大約 1.4 GB）へ導入し、そのままリモートターミナルでのサインインを案内します。
- チャット専用の SSH 接続を使用するため、パスワードなしで接続できる SSH 設定が必要です。

### 🛠️ レイアウト内蔵ワークスペースブロック
- **Web・HTML・PDF 並列ペイン**: チャットの隣に Web ページ、ローカル HTML、高精細 PDF を表示。**Reader** / **Page** モード切替やチャットへの添付に対応し、ローカル HTML はエージェントが編集するたびに自動リロードされます。
- **カンバン TODO ボード**: メインペイン上部に折りたたみ可能な `Todo / Doing / Done` ブロックを搭載。プレーン Markdown（`data/tern/TODO.md`）で保存され、`#カテゴリ` 色タグ、期限（`@fri`, `@+3`, カレンダー）、サブタスク、メモ、ドラッグ移動、そして**ワンクリックでコピーまたはチャット／ターミナル（`hc send`）のエージェントへ送信**できます。
- **Git & リッチ Diff ビューア**: 右 Files パネル下部に HEAD 状態、push/pull 差分、未コミットファイル一覧、レーン付きコミットグラフ、stage / commit / fetch / pull / push / ブランチ操作を統合。ファイルをクリックすると変更に追従する**左右分割／統合・単語単位 Diff ビューア**が開きます。
- **マルチマシン・リソースパネル & フッターウィジェット**: `mods/tern-tabs` によりタブバーへ統合。Space を持つ全マシンの CPU・メモリ・GPU・VRAM・ネットワークを比較し、5 分〜1 時間グラフ、コア別負荷、ディスク、上位プロセスを表示します。
- **エージェント向けチャット閲覧スキル（`herdr-chats`）**: `skills/herdr-chats` を `~/.claude/skills`、`~/.agents/skills`、`~/.gemini/skills` にコピーすると、ターミナル上のエージェントが `mods/tern/read-chats.mjs` を使って Tern のチャット履歴を読み取り専用で参照できます。

---

## 🎛️ 組み込みレイアウトオプション（Layout Options）

ネイティブの Herdr レイアウトとして実装されているため、Herdr の **Layout Options** から見た目や挙動を柔軟にカスタマイズできます。

| オプション | 選択肢 / トグル | 内容 |
|---|---|---|
| **Agent chats open** | `One screen` · `New tab` · `Right` · `Below` | サイドバークリック時にチャットを開く場所 |
| **Helper panes** | On / Off | `hc run` で起動されたヘルパーに隣のペインを自動割り当て |
| **To-do board** | On / Off | メインペイン上部のカンバン TODO ボードの表示切替 |
| **Git under Files** | On / Off | Files ツリー下部の Git パネルの表示切替 |
| **Widget bar & 各ウィジェット** | On / Off *（バー全体 + CPU / メモリ / GPU / ディスク / 使用量 / 時計）* | 32 px フッターバーと個別ウィジェットのオン／オフ |
| **Pane gaps** | `4` · `8` · `12` px | カード型分割ペイン間の余白調整 |
| **Sidebar / Space / Helpers** | Rail または Hide · Color または Letter · Show または Folded | サイドバーの折りたたみ方式・Space 装飾・ヘルパー初期表示 |

---

## 🚀 クイックスタート

### 動作要件
- **[Herdr](https://herdr.dev)** `0.1.21` 以降（一度起動済みであること）
- **Node.js** `20` 以降（`npm` 同梱）
- 利用するエージェント（**Claude Code**・**Codex**・**Antigravity**）のインストールおよびサインイン完了

### レイアウトのインストール

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> Herdr 内のエージェントに次のように頼むだけでもレイアウトを追加できます：
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **レイアウトの切り替え**: いつでも `Ctrl+Shift+L` で元のレイアウトと切り替えられます（または `herdr-app do layout.switch '{"name":"tern"}'`）。
- **アップデート**: `git pull && node install.mjs` を再実行します。置き換えられる Tern のファイルは `~/.local/share/herdr-tern/backup` に自動退避され、ユーザー独自の同名 Mod やレイアウトは決して上書きされません。
- **初回起動時のセットアップ**: 初回起動時に Claude Code / Codex 用 ACP アダプター（約 900 MB）を npm から導入するボタンが表示されます。**ボタンを押す前に自動ダウンロードされることはありません。** HTML/PDF ビューアや LaTeX 数式コンポーネントも必要時にオンデマンドで導入されます。

<details>
<summary><b>レイアウトのアンインストール手順</b></summary>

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

### Diff ビューア & レイアウト切替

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

- **[RECIPE.md](RECIPE.md)** にレイアウト仕様全体、各ビュー、ブリッジ構成、注意点が詳しくまとめられており、AI エージェントやコントリビューターが安心して拡張できます。
- **テストの実行**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 ライセンス

**[MIT License](LICENSE)** の下で公開されています。ただし `mods/tern-tabs` と `mods/tern-pane` は Herdr の `sheet-tabs`、`sheet-pane`、`menu` Mod を改変したものであり、**[Apache License 2.0](licenses/Apache-2.0.txt)** が適用されます。詳細は [NOTICE](NOTICE) をご覧ください。
