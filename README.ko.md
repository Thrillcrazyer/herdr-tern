<div align="center">

# Tern for Herdr

**[Herdr](https://herdr.dev)를 네이티브 멀티 에이전트 작업실로 바꿔주는 커스텀 Herdr 레이아웃(Layout) — Claude Code, Codex, Antigravity를 터미널 래핑 없이 [Agent Client Protocol (ACP)](https://agentclientprotocol.com)로 직접 실행합니다.**

[![Type](https://img.shields.io/badge/Herdr-Custom%20Layout-8b5cf6?style=flat-square)](https://herdr.dev)
[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

[English](README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern 레이아웃 작업 화면 미리보기" width="100%" />

</div>

<br />

> [!NOTE]
> **Tern for Herdr**는 3개의 전용 모드(`tern`, `tern-tabs`, `tern-pane`)로 구성된 **Herdr 커스텀 레이아웃(`layouts/tern.json`)**이며, Herdr 기본 테마인 **Atom One Dark**와 **Paper**를 그대로 따릅니다. 기존 레이아웃을 건드리지 않고 추가되므로 언제든 `Ctrl+Shift+L`로 원래 레이아웃으로 돌아갈 수 있습니다.
>
> [Tern](https://github.com/stencil-hq/tern)에서 아이디어를 얻어 처음부터 새로 작성한 독립 프로젝트이며, Tern·Herdr 또는 각 AI 에이전트 제작사와는 무관합니다.

---

## 🎬 이럴 때 이렇게

매일 마주치는 상황에서 Tern이 어떻게 보이는지 모았습니다. *창은 실제 화면이고, 쇼핑몰 프로젝트와 에이전트의 답변, 프로그램 목록은 예시입니다.*

### 에이전트 둘이 일하는 중, 하나 더 묻고 싶을 때

왼쪽 에이전트는 리뷰를 도우미 셋에게 나눠 맡겼고, 하나씩 따로 멈출 수 있습니다. 오른쪽 에이전트는 아직 바빠서 다음 메시지가 대기열에서 기다립니다. `/btw`로 물으면 하던 일을 건드리지 않고 곁가지 질문에 답합니다.

<img src="docs/images/agents.png" alt="에이전트 둘이 일하는 중, 하나 더 묻고 싶을 때" width="100%" />

### 에이전트가 내 답을 기다릴 때

승인과 질문이 입력창 바로 위에 카드로 뜹니다. 타이핑 없이 답을 클릭하면 됩니다. 사이드바에서도 **Needs you**로 올라오므로 어느 Space에 있든 바로 보입니다.

<img src="docs/images/approve.png" alt="에이전트가 내 답을 기다릴 때" width="100%" />

### 아이디어를 끝난 일로 만들 때

아이디어를 적고 **Plan**을 누르면 채팅이 몇 가지를 묻고 답을 단계로 나눕니다. 단계마다 에이전트가 붙고, 선택지·동시 작업·검토까지 흐름으로 이어집니다. **Auto start**를 켜면 알아서 나아가다가 내가 정해야 할 곳에서 멈춥니다.

<img src="docs/images/board.png" alt="아이디어를 끝난 일로 만들 때" width="100%" />

### 에이전트가 뭘 고쳤는지 볼 때

바뀐 파일을 클릭하면 단어 단위로 비교해 보여주고, 자리가 넓으면 좌우로 나눠 보여줍니다. 바로 옆에서 stage와 commit까지 합니다. 파일 목록과 커밋 그래프는 오른쪽 패널에 있습니다.

<img src="docs/images/diff.png" alt="에이전트가 뭘 고쳤는지 볼 때" width="100%" />

### 보고서가 써지는 동안 바로 볼 때

HTML과 PDF는 새 칸에 원래 모양 그대로 열립니다. 에이전트가 파일을 다시 쓰면 새 내용으로 저절로 바뀝니다.

<img src="docs/images/pages.png" alt="보고서가 써지는 동안 바로 볼 때" width="100%" />

### Markdown을 GitHub처럼 읽을 때

표, 할 일 목록, 알림 상자, 코드, 수식을 그려 줍니다. 연필 버튼이나 `Ctrl+Shift+V`로 원문을 고칠 수 있습니다.

<img src="docs/images/markdown.png" alt="Markdown을 GitHub처럼 읽을 때" width="78%" />

### 매일 아침 돌아오는 일을 맡길 때

봇에는 역할과 기억, 일정이 있습니다. 이 봇은 평일 9시마다 열린 PR을 리뷰하고, 팀이 중요하게 여기는 것을 기억합니다.

<img src="docs/images/bots.png" alt="매일 아침 돌아오는 일을 맡길 때" width="100%" />

### 컴퓨터가 버티고 있는지 볼 때

Space가 있는 모든 컴퓨터의 CPU, 메모리, GPU, 네트워크, 디스크와 가장 많이 쓰는 프로그램을 보여줍니다.

<img src="docs/images/resource.png" alt="컴퓨터가 버티고 있는지 볼 때" width="56%" />

---

## 🗺️ 레이아웃 구조

별도의 앱을 띄우거나 Herdr를 대체하는 대신, Herdr 기본 `main` 레이아웃 위에 네이티브 채팅 패널, 봇, TODO 보드, Git/Diff, HTML/PDF 뷰어, 리소스 모니터를 하나의 일관된 **레이아웃 블록**으로 통합했습니다.

```text
┌───────────────┬─────────────────────────────────────────┬──────────────────┐
│ Search / Run  │  Tabs                  Files │ Resource │                  │
├───────────────┼─────────────────────────────────────────┤   Files Tree     │
│ Claude│Codex│A│  ▼ TODO 보드 (아이디어 │ 단계의 흐름)    │ ──────────────── │
│ Bots          ├────────────────────┬────────────────────┤   Git & Graph    │
│ ───────────── │                    │                    │   (또는 멀티 PC  │
│ Spaces        │   네이티브 ACP 채팅 │   터미널 / 채팅     │    리소스        │
│ ───────────── │   / 봇 패인         │   / HTML·PDF·Diff  │    모니터)       │
│ Agents Roster │                    │                    │                  │
├───────────────┴────────────────────┴────────────────────┴──────────────────┤
│ 머신 · 브랜치                       CPU · 메모리 · GPU · 디스크 · 시계 (32px) │
└────────────────────────────────────────────────────────────────────────────┘
```

- **좌측 사이드바**: **에이전트 사용량**(Claude·Codex·Antigravity의 사용 %와 리셋 시각), **Bots** 목록, Herdr **Spaces**, 그리고 터미널 에이전트·헬퍼·네이티브 채팅·열린 페이지/PDF를 한눈에 보여주는 통합 **Agents 목록**.
- **중앙 작업 영역**: 간격(4 / 8 / 12 px)을 조절할 수 있는 카드형 분할 패인, 상단에 접고 펼 수 있는 Space별 **TODO 보드**, 그리고 헤더 버튼과 우클릭 메뉴에 즉시 **Chatting** 실행을 추가한 터미널 패인.
- **우측 사이드 패널**: **Files + Git**(커밋 그래프, 작업 트리, 고급 Diff 뷰어)과 **Resource**(멀티 머신 CPU/메모리/GPU/VRAM/네트워크 모니터), **Live**(이 Space의 에이전트들에게 요청한 내용의 시간순 기록)를 탭 하나로 전환.
- **하단 위젯 바 (32 px)**: 현재 폴더·브랜치와 함께 클릭해서 상세 그래프·프로세스를 열 수 있는 CPU·메모리·GPU·디스크·시계 위젯.

---

## ✨ 왜 Tern 레이아웃을 써야 할까요?

AI 코딩 에이전트를 일반 터미널 패인에서 쓰다 보면 쏟아지는 ANSI 로그를 스크롤해야 하고, 턴이 끝날 때까지 다음 지시를 못 보내며, Diff 확인·문서 열람·할 일 관리를 위해 창을 계속 오가야 합니다. **Tern 레이아웃**으로 전환하면 다음이 한 번에 해결됩니다.

| 핵심 장점 | 체감되는 차이 |
|---|---|
| **비파괴적 Herdr 레이아웃** | 전환 가능한 Herdr 레이아웃(`layouts/tern.json`)으로 깔끔하게 추가됩니다. 기존 Space·터미널·레이아웃을 그대로 유지하며 `Ctrl+Shift+L`로 언제든 복귀할 수 있습니다. |
| **터미널 래핑이 아닌 네이티브 ACP** | [ACP](https://agentclientprotocol.com)로 직접 통신해 도구 실행 카드, 인라인 Diff, 클릭형 승인 카드, 객관식 질문 폼, 컨텍스트 게이지, 사용량 한도를 네이티브 UI로 렌더링합니다. |
| **한 화면 멀티 에이전트 지휘소** | **Claude Code**, **Codex**, **Antigravity**를 카드형 패인에 나란히 띄워 동시에 작업하세요. 터미널 ↔ 채팅 전환(`tern.mode`)이나 터미널 옆 즉시 채팅 열기도 지원합니다. |
| **기다림 없는 Non-Blocking 워크플로** | 에이전트가 작업 중에도 메시지를 예약(Queue)할 수 있으며, Claude Code와 Codex는 현재 도구가 끝나자마자 중간 개입(Steering)으로 반영합니다. `/btw`로 메인 대화를 끊지 않고 곁가지 질문도 가능합니다. |
| **Space를 넘나드는 자율 봇(Bots)** | 고유한 역할(`SOUL.md`), 장기 기억(`MEMORY.md`), 크론 스케줄을 가진 봇으로 로컬·원격 여러 Space에 병렬 세션이나 git worktree 워커를 띄울 수 있습니다. |
| **원격 머신 채팅 완벽 지원** | SSH로 연결된 원격 Linux/macOS Space에서 로컬처럼 채팅하세요. 원격 파일·명령·`@` 자동완성은 물론, 에이전트/Node/ACP 원클릭 원격 설치까지 지원합니다. |
| **유기적으로 연결된 올인원 콕핏** | TODO 단계의 에이전트를 클릭 한 번으로 시작하고, 에이전트가 로컬 HTML을 수정하면 옆 뷰어가 자동 새로고침되며, 단어 단위 Diff와 전체 머신 리소스를 한 화면에서 봅니다. |
| **창을 닫아도 끊기지 않는 세션** | Herdr를 닫거나 새로고침해도 진행 중인 턴은 살아 있으며, 다시 열면 대화가 복원됩니다. `herdr-chats` 스킬로 터미널 에이전트가 채팅 내역을 읽을 수도 있습니다. |

---

## 🧩 레이아웃에 통합된 주요 기능

### 💬 네이티브 멀티 에이전트 채팅 패인
- **3대 에이전트 통합 실행**: 런처(`Ctrl+P`), 또는 터미널 패인의 헤더 버튼 및 우클릭 메뉴(`mods/tern-pane`)에서 **Claude Code**, **Codex**, **Antigravity** 채팅을 즉시 엽니다.
- **구조화된 대화 화면**: 완료된 턴은 한 줄 요약(소요 시간, 도구 수, 추가/삭제 줄 수)으로 접히고 클릭하면 펼쳐집니다. 권한 승인 요청과 에이전트의 선택형 질문(`AskUserQuestion`, `request_user_input`, `ask_question`, MCP 폼)이 입력창 위 카드로 깔끔하게 표시됩니다.
- **강력한 입력창(Composer)**: 상단 컨텍스트 사용량 바, 모델·추론 강도(Effort)·권한 모드 칩, 사용량 한도 및 토큰 수, 이미지 붙여넣기/드래그 앤 드롭/첨부, 로컬·원격 `@` 파일 선택기, MathJax 기반 **LaTeX 수식 렌더링**, `Ctrl+F` 검색 및 Markdown 복사, 이름 변경, 삭제, 되감기(Claude Code `session/rewind`)를 지원합니다.
- **통합 과거 대화(`/resume`)**: 현재 폴더 또는 전체 폴더의 과거 대화를 검색해 불러옵니다. 터미널에서 실행한 대화도 함께 표시되며, Codex가 터미널에서 열어 둔 대화는 임시 복제본(fork)으로 안전하게 열리고 입력하지 않으면 자동 정리됩니다.

### ⚡ 서브에이전트 · 스웜 · 메시지 큐 · `/btw`
- **서브에이전트 실시간 모니터링**: 에이전트가 띄운 하위 에이전트들의 상태, 도구 호출 수, 소요 시간, 지시 내용과 결과를 카드에서 펼쳐 볼 수 있으며, Claude Code와 Codex는 개별 중지도 가능합니다.
- **실시간 액티비티 칩**: Antigravity 스웜(Swarm), 예약 작업, `/goal`, Claude 모드 상태가 활성화되면 입력창 위에 전용 칩이 나타나 한눈에 확인할 수 있습니다.
- **스마트 메시지 큐 & 중간 개입**: 에이전트가 일하는 동안 보낸 메시지가 입력창 위에 대기하며 **지금 전달**, **수정**, **취소**가 가능합니다. Claude Code와 Codex는 실행 중인 도구가 끝나면 즉시 내용을 반영(`_session/steering`)하며, `Ctrl+Enter`로 바로 넘길 수 있습니다.
- **`/btw` 사이드 질문**: 3개 에이전트 모두에서 작업 흐름을 멈추지 않고 별도 보라색 카드로 곁가지 질문을 던질 수 있습니다. 읽기 전용 포크 세션으로 실행되므로 메인 대화 기록을 전혀 오염시키지 않습니다.

### 🤖 자율 봇(Bots) & 예약 실행
- **정체성과 장기 기억**: Orca Bots에서 착안한 구조로, 각 봇은 고유한 `SOUL.md`(목적/역할)와 `MEMORY.md`(장기 기억)를 가지며 대화 중 `<remember>` / `<forget>` 태그로 기억을 스스로 관리합니다.
- **멀티 Space 협업**: 로컬 및 원격의 여러 Herdr Space와 각 Space의 용도를 지정해 두면, 봇이 상황에 맞는 Space를 선택하거나 여러 Space에 동시에 병렬 세션·독립 git worktree 터미널 워커를 실행합니다.
- **크론 스케줄러**: 매시간~매주 또는 5필드 크론 표현식(최소 10분 간격)으로 새 대화에서 자동 실행됩니다. 컴퓨터가 꺼져 놓친 스케줄은 12시간 이내에 보충 실행됩니다.

### 🌐 원격 머신(다른 컴퓨터) 채팅
- Herdr에 등록된 원격 Linux/macOS 컴퓨터(`hc machine ls`)의 Space에서 채팅을 열면, 해당 컴퓨터의 파일·명령·`@` 파일 목록·과거 터미널 대화로 직접 실행됩니다.
- **원클릭 원격 설치**: 원격 머신에 에이전트, Node.js 20, ACP 어댑터 중 빠진 요소가 있으면 채팅창의 **Install** 버튼 하나로 빠진 항목만 원격 홈의 `~/.local/share/herdr-tern`에 설치(최대 약 1.4 GB)한 뒤 터미널 로그인을 안내합니다.
- 원격 채팅은 독립된 SSH 연결을 사용하므로 비밀번호 없는 SSH 접속이 설정되어 있어야 합니다.

### 🛠️ 레이아웃 내장 워크스페이스 블록
- **웹 · HTML · PDF 사이드 바이 사이드 패인**: 채팅 옆 패인에 웹페이지, 로컬 HTML, 선명한 PDF를 바로 띄웁니다. **Reader** / **Page** 모드 전환, 채팅 첨부를 지원하며, 에이전트가 로컬 HTML 파일을 수정하면 뷰어가 자동으로 새로고침됩니다.
- **TODO 보드**: 메인 패인 위에 Space마다 하나씩 있고 접을 수 있습니다. **Plan**을 누르면 채팅으로 아이디어를 다듬어 단계로 나누고, 순서·동시 작업·선택지·검토를 흐름으로 보여줍니다. 단계마다 클릭으로 에이전트를 시작하거나 **Auto start**에 맡깁니다. `#카테고리` 색상 태그와 마감일(`@fri`, `@+3`)을 지원하며 일반 Markdown(`data/tern/todo-<space>.md`)으로 저장됩니다.
- **Git & 고급 Diff 뷰어**: 우측 Files 패널 하단에서 현재 커밋, push/pull 대기 수, 변경 파일, 레인 커밋 그래프와 stage/commit/fetch/pull/push/branch 작업을 바로 처리합니다. 파일을 클릭하면 실시간으로 갱신되는 **좌우 분할(Side-by-Side) / 통합 단어 단위 Diff 뷰어**가 열립니다.
- **멀티 머신 리소스 패널 & 하단 위젯**: `mods/tern-tabs`를 통해 상단 탭 바에 통합되어 있습니다. Space가 연결된 모든 컴퓨터의 CPU, 메모리, GPU, VRAM, 네트워크를 비교하고, 5분~1시간 그래프·코어별 사용률·디스크·상위 프로세스를 확인합니다.
- **에이전트용 채팅 읽기 스킬 (`herdr-chats`)**: `skills/herdr-chats` 폴더를 `~/.claude/skills`, `~/.agents/skills`, `~/.gemini/skills`에 복사하면 터미널 에이전트가 `mods/tern/read-chats.mjs`를 통해 채팅 내역을 읽기 전용으로 조회할 수 있습니다.

---

## 🎛️ 내장 레이아웃 옵션 (Layout Options)

네이티브 Herdr 레이아웃이므로, Herdr의 **Layout Options**에서 화면 구성과 동작을 바로 커스터마이징할 수 있습니다.

| 옵션 | 선택지 / 토글 | 설명 |
|---|---|---|
| **Agent chats open** | `One screen` · `New tab` · `Right` · `Below` | 새 채팅이 열리는 위치 |
| **Helper panes** | On / Off | 에이전트가 `hc run`으로 실행한 헬퍼에 옆 패인을 자동 할당 |
| **To-do board** | On / Off | 메인 패인 상단 TODO 보드 표시 여부 |
| **Git under Files** | On / Off | Files 트리 하단 Git 패널 표시 여부 |
| **Widget bar & 개별 위젯** | On / Off *(바 전체 + CPU, 메모리, GPU, 디스크, 시계)* | 32 px 하단 바 및 각 위젯 개별 토글 |
| **Pane gaps** | `4` · `8` · `12` px | 카드형 분할 패인 사이 간격 조절 |
| **Sidebar / Space / Helpers** | Rail 또는 Hide · Color 또는 Letter · Show 또는 Folded | 사이드바 접기 방식, Space 표시 스타일, 헬퍼 기본 접힘 설정 |

---

## 🚀 빠른 시작

### 사전 요구 사항
- **[Herdr](https://herdr.dev)** `0.1.21` 이상 (설치 후 최소 1회 실행)
- **Node.js** `20` 이상 (`npm` 포함)
- 사용할 에이전트(**Claude Code**, **Codex**, **Antigravity**) 설치 및 로그인 완료

### 레이아웃 설치 방법

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> Herdr 안의 에이전트에게 아래처럼 직접 요청해도 레이아웃을 추가할 수 있습니다.
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **레이아웃 전환**: 언제든 `Ctrl+Shift+L`로 원래 레이아웃과 오갈 수 있습니다 (`herdr-app do layout.switch '{"name":"tern"}'`).
- **업데이트**: `git pull && node install.mjs` 실행. 덮어씌워지는 기존 Tern 파일은 `~/.local/share/herdr-tern/backup`에 자동 백업되며, 사용자가 직접 만든 동명의 모드나 레이아웃은 절대 덮어쓰지 않습니다.
- **최초 실행 시 컴포넌트 설치**: 처음 실행하면 Claude Code 및 Codex ACP 어댑터를 npm으로 설치하는 버튼이 표시됩니다(약 900 MB). **버튼을 누르기 전에는 아무것도 다운로드하지 않습니다.** HTML/PDF 뷰어와 LaTeX 수식 구성 요소도 필요할 때 동일한 방식으로 설치됩니다.

<details>
<summary><b>레이아웃 제거(삭제) 방법</b></summary>

1. 다른 레이아웃으로 전환합니다(`Ctrl+Shift+L`).
2. Herdr 홈 폴더(`~/.config/herdr-app`)에서 `mods/tern`, `mods/tern-tabs`, `mods/tern-pane`, `layouts/tern.json`을 삭제합니다.
3. `~/.local/share/herdr-tern` 폴더를 삭제합니다.

</details>

---

## ⌨️ 단축키 안내

### 채팅 패널

| 단축키 | 동작 |
|---|---|
| `Enter` | 메시지 전송 (에이전트 작업 중에는 메시지 큐에 추가) |
| `Ctrl+Enter` | 메시지를 즉시 전달 (Antigravity에서는 현재 턴을 먼저 중단 후 전달) |
| `Shift+Enter` | 줄바꿈 |
| `↑` / `↓` | 에이전트·폴더별 이전 입력 기록 탐색 (채팅을 닫아도 유지되며, 여러 줄일 때는 커서 이동 우선) |
| `↑` *(입력창이 비었을 때)* | 마지막으로 큐에 넣은 메시지를 다시 불러와 수정 |
| `/` 후 `↑` `↓` `Tab` | 에이전트 슬래시 명령어 선택 |
| `Ctrl+F` | 현재 채팅 내용 검색 및 전체 Markdown 복사 |
| `Esc` | 팝업 닫기, 히스토리 종료 또는 현재 턴 중지 *(두 번 누르면 프로세스 재시작)* |

> **메시지 큐 동작 방식:** Claude Code와 Codex는 현재 실행 중인 도구가 끝나는 즉시(또는 턴 종료 시) 대기 메시지를 받아들입니다. Antigravity는 턴 도중 입력을 받을 수 없어 다음 턴으로 실행되며, `Ctrl+Enter`를 누르면 현재 턴을 먼저 중지합니다. **중지(Stop)**를 누르면 대기 중인 메시지는 직접 보내거나 취소할 때까지 보류됩니다.

### Diff 뷰어 & 레이아웃 전환

| 단축키 / 명령 | 동작 |
|---|---|
| `N` / `P` | 다음 / 이전 변경 블록(Hunk)으로 이동 |
| `J` / `K` | 다음 / 이전 변경 파일로 이동 |
| `S` / `W` | 좌우 분할 보기 전환 / 전체 파일 보기 전환 |
| `Ctrl+Shift+L` | Herdr 레이아웃 전환 |
| `tern.mode` | 명령 팔레트에서 터미널 ↔ 채팅 전환 *(`keys.json`에 `ctrl-shift-m` 등으로 바인딩 가능)* |
| `tern-tabs.detach` | 탭을 별도 창으로 분리. 탭 줄 밖으로 끌어내도 되고, 그 창을 닫으면 탭이 돌아옵니다 *(`keys.json`에서 바인딩 가능)* |

---

## 🔒 보안, 권한 및 설정

- **로컬 전용 브리지**: Node.js 브리지는 `127.0.0.1`의 랜덤 포트에만 바인딩되며 랜덤 토큰으로 인증됩니다.
- **에이전트 실행 권한**: 각 에이전트는 터미널에서 실행할 때와 동일한 권한을 가집니다. 입력창 아래의 **모드 칩(mode chip)**을 항상 확인하세요.
- **입력 히스토리 저장**: `↑` 키 탐색을 위해 보낸 메시지가 `~/.local/share/herdr-tern/history.json`에 평문으로 저장됩니다.
- **질문 없이 전체 권한(Full Access)으로 시작하기**: 기본값은 각 에이전트의 확인 요청 모드입니다. 원격 컴퓨터를 포함해 Codex나 Antigravity를 처음부터 전체 권한으로 시작하려면 `~/.local/share/herdr-tern/settings.json`에 아래 내용을 작성하세요.

```json
{
  "modes": {
    "codex": "agent-full-access",
    "agy": "full"
  }
}
```

*(입력창의 모드 칩으로 개별 채팅마다 변경할 수 있으며, 봇은 자체 권한 설정을 유지합니다.)*

- **지원 OS 참고**: **Windows 11**에서 개발 및 검증되었습니다. macOS 및 Linux용 경로도 코드에 구현되어 있으나 실환경 테스트는 아직 진행되지 않았습니다.

---

## 🛠️ 아키텍처 & 테스트

- **[RECIPE.md](RECIPE.md)**에 전체 레이아웃 명세, 뷰 구성, 브리지 동작 및 주의 사항이 정리되어 있어 AI 에이전트나 기여자가 쉽게 레이아웃을 파악하고 확장할 수 있습니다.
- **테스트 실행**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 라이선스

**[MIT License](LICENSE)**를 따릅니다. 단, `mods/tern-tabs`와 `mods/tern-pane`은 Herdr의 `sheet-tabs`, `sheet-pane`, `menu` 모드를 수정한 파생물로 **[Apache License 2.0](licenses/Apache-2.0.txt)**이 적용됩니다. 자세한 내용은 [NOTICE](NOTICE)를 참고하세요.
