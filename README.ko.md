<div align="center">

# Tern for Herdr

**Claude Code, Codex, Antigravity를 터미널 래핑이 아닌 [Agent Client Protocol (ACP)](https://agentclientprotocol.com) 기반의 네이티브 채팅 패널로 [Herdr](https://herdr.dev) 안에서 바로 실행하세요.**

[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

[English](README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern for Herdr 작업 화면 미리보기" width="100%" />

</div>

<br />

> [!NOTE]
> [Tern](https://github.com/stencil-hq/tern)에서 아이디어를 얻어 새로 작성한 Herdr 레이아웃 및 3개의 모드(`tern`, `tern-tabs`, `tern-pane`) 프로젝트입니다. Tern, Herdr 또는 각 AI 에이전트 제작사와는 무관한 독립 프로젝트입니다.

---

## ✨ 왜 Tern for Herdr인가요?

AI 코딩 에이전트를 일반 터미널에서 쓰다 보면 쏟아지는 ANSI 로그를 스크롤해야 하고, 턴이 끝날 때까지 다음 지시를 못 보내며, Diff 확인·문서 열람·할 일 관리를 위해 창을 계속 오가야 합니다. **Tern for Herdr**는 Herdr를 네이티브 멀티 에이전트 통합 작업실로 바꿔줍니다.

| 핵심 장점 | 체감되는 차이 |
|---|---|
| **터미널 래핑이 아닌 네이티브 ACP** | [ACP](https://agentclientprotocol.com)로 직접 통신해 도구 실행 카드, 인라인 Diff, 클릭형 승인 카드, 객관식 질문 폼, 컨텍스트 게이지, 사용량 한도를 깔끔한 네이티브 UI로 보여줍니다. |
| **멀티 에이전트 멀티 패인 지휘소** | **Claude Code**, **Codex**, **Antigravity**를 한 화면에 나란히 띄워 동시에 작업하세요. 터미널과 채팅을 즉시 전환(`tern.mode`)하거나 터미널 옆에 바로 채팅을 열 수 있습니다. |
| **기다림 없는 Non-Blocking 워크플로** | 에이전트가 작업 중에도 메시지를 예약(Queue)할 수 있으며, Claude Code와 Codex는 현재 도구가 끝나자마자 중간 개입(Steering)으로 바로 반영합니다. `/btw`로 메인 대화를 끊지 않고 곁가지 질문도 가능합니다. |
| **Space를 넘나드는 자율 봇(Bots)** | 고유한 역할(`SOUL.md`), 장기 기억(`MEMORY.md`), 크론 스케줄을 가진 봇을 만들어 로컬·원격 여러 Space에 병렬 세션이나 git worktree 워커를 띄울 수 있습니다. |
| **원격 머신 채팅 완벽 지원** | SSH로 연결된 원격 Linux/macOS Space에서 로컬처럼 채팅하세요. 원격 파일·명령·`@` 자동완성은 물론, 에이전트/Node/ACP 원클릭 원격 설치까지 지원합니다. |
| **올인원 개발 콕핏** | 에이전트에게 원클릭 전송되는 **칸반 TODO 보드**, **Git 커밋 그래프 & 고급 Diff 뷰어**, 자동 새로고침 **HTML/PDF 뷰어**, **LaTeX 수식 렌더링**, **멀티 머신 리소스 모니터**를 한곳에 통합했습니다. |
| **창을 닫아도 끊기지 않는 세션** | Herdr를 닫거나 새로고침해도 진행 중인 턴은 살아 있으며, 다시 열면 대화가 복원됩니다. 함께 제공되는 `herdr-chats` 스킬로 터미널 에이전트가 채팅 내역을 읽을 수도 있습니다. |

---

## 🧩 주요 기능

### 💬 네이티브 멀티 에이전트 채팅 패널
- **3대 에이전트 통합 실행**: 사이드바 버튼, 런처(`Ctrl+P`), 또는 터미널 헤더 버튼 및 우클릭 메뉴에서 **Claude Code**, **Codex**, **Antigravity** 채팅을 즉시 열 수 있습니다.
- **구조화된 대화 화면**: 완료된 턴은 한 줄 요약(소요 시간, 도구 수, 추가/삭제 줄 수)으로 접히고 클릭하면 펼쳐집니다. 권한 승인 요청과 에이전트의 선택형 질문(`AskUserQuestion`, `request_user_input`, `ask_question`, MCP 폼)이 입력창 위 카드로 깔끔하게 표시됩니다.
- **강력한 입력창(Composer)**: 상단 컨텍스트 사용량 바, 모델·추론 강도(Effort)·권한 모드 칩, 사용량 한도 및 토큰 수 표시, 이미지 붙여넣기/드래그 앤 드롭/첨부, 로컬·원격 `@` 파일 선택기, MathJax 기반 **LaTeX 수식 렌더링**, `Ctrl+F` 검색 및 Markdown 복사, 제목 클릭 이름 변경, 대화 삭제 및 되감기(Claude Code `session/rewind`)를 지원합니다.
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

### 🛠️ 내장 개발 · 생산성 도구
- **웹 · HTML · PDF 사이드 바이 사이드 뷰어**: 채팅 옆 패인에 웹페이지, 로컬 HTML, 선명한 PDF를 바로 띄웁니다. **Reader** / **Page** 모드 전환, 채팅 첨부를 지원하며, 에이전트가 로컬 HTML 파일을 수정하면 뷰어가 자동으로 새로고침됩니다.
- **칸반 TODO 보드**: 패인 상단에 접고 펼 수 있는 `Todo / Doing / Done` 보드를 제공합니다. 일반 Markdown(`data/tern/TODO.md`)으로 저장되며 `#카테고리` 색상 태그, 마감일(`@fri`, `@+3`, 캘린더), 하위 작업, 메모, 드래그 이동, 그리고 **클릭 한 번으로 복사하거나 활성 채팅/터미널(`hc send`) 에이전트에게 전송**하는 기능을 지원합니다.
- **Git & 고급 Diff 뷰어**: Files 패널 하단에서 현재 커밋, push/pull 대기 수, 변경 파일, 레인 커밋 그래프와 stage/commit/fetch/pull/push/branch 작업을 바로 처리할 수 있습니다. 파일을 클릭하면 실시간으로 갱신되는 **좌우 분할(Side-by-Side) / 통합 단어 단위 Diff 뷰어**가 열립니다.
- **멀티 머신 리소스 패널 & 하단 위젯**: Space가 연결된 모든 컴퓨터의 CPU, 메모리, GPU, VRAM, 네트워크를 비교하고, 선택한 머신의 5분~1시간 그래프·코어별 사용률·디스크·상위 프로세스를 확인합니다. 하단 32 px 바에도 실시간 위젯이 표시됩니다.
- **에이전트용 채팅 읽기 스킬 (`herdr-chats`)**: `skills/herdr-chats` 폴더를 `~/.claude/skills`, `~/.agents/skills`, `~/.gemini/skills`에 복사하면 터미널 에이전트가 `mods/tern/read-chats.mjs`를 통해 채팅 내역을 읽기 전용으로 조회할 수 있습니다.

---

## 🚀 빠른 시작

### 사전 요구 사항
- **[Herdr](https://herdr.dev)** `0.1.21` 이상 (설치 후 최소 1회 실행)
- **Node.js** `20` 이상 (`npm` 포함)
- 사용할 에이전트(**Claude Code**, **Codex**, **Antigravity**) 설치 및 로그인 완료

### 설치 방법

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> Herdr 안의 에이전트에게 아래처럼 직접 요청해도 설치할 수 있습니다.
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **원래 레이아웃으로 복귀**: `Ctrl+Shift+L`
- **업데이트**: `git pull && node install.mjs` 실행. 덮어씌워지는 기존 파일은 `~/.local/share/herdr-tern/backup`에 자동 백업되며, 사용자가 직접 만든 동명의 모드나 레이아웃은 절대 덮어쓰지 않습니다.
- **최초 실행 시 컴포넌트 설치**: 처음 실행하면 Claude Code 및 Codex ACP 어댑터를 npm으로 설치하는 버튼이 표시됩니다(약 900 MB). **버튼을 누르기 전에는 아무것도 다운로드하지 않습니다.** HTML/PDF 뷰어와 LaTeX 수식 구성 요소도 필요할 때 동일한 방식으로 설치됩니다.

<details>
<summary><b>제거(삭제) 방법</b></summary>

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

### Diff 뷰어 & 레이아웃

| 단축키 / 명령 | 동작 |
|---|---|
| `N` / `P` | 다음 / 이전 변경 블록(Hunk)으로 이동 |
| `J` / `K` | 다음 / 이전 변경 파일로 이동 |
| `S` / `W` | 좌우 분할 보기 전환 / 전체 파일 보기 전환 |
| `Ctrl+Shift+L` | Herdr 레이아웃 전환 |
| `tern.mode` | 명령 팔레트에서 터미널 ↔ 채팅 전환 *(`keys.json`에 `ctrl-shift-m` 등으로 바인딩 가능)* |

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

- **[RECIPE.md](RECIPE.md)**에 전체 레이아웃 구조, 뷰 구성, 브리지 동작 및 주의 사항이 정리되어 있어 AI 에이전트나 기여자가 쉽게 구조를 파악하고 확장할 수 있습니다.
- **테스트 실행**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 라이선스

**[MIT License](LICENSE)**를 따릅니다. 단, `mods/tern-tabs`와 `mods/tern-pane`은 Herdr의 `sheet-tabs`, `sheet-pane`, `menu` 모드를 수정한 파생물로 **[Apache License 2.0](licenses/Apache-2.0.txt)**이 적용됩니다. 자세한 내용은 [NOTICE](NOTICE)를 참고하세요.
