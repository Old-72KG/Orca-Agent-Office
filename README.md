# Orca Agent Office

A local, animated office for agents and orchestration runs in Orca IDE. Watch agents code, research, supervise workers, and take breaks while an office cat patrols the room.

- **Zero dependencies and zero tokens.** The dashboard uses Node.js built-ins and Canvas. It reads existing Orca status through the CLI and makes no model calls.
- Cycle the Seoul window through rainy night, sunset, and daylight. Select an agent to see its activity or click the cat to pet it.
- Demo uses sample agents. Privacy Mode hides messages, project and session details, and recent runs on screen. The local API still serves live data.

## Run locally

Use Node.js 22 or later. Start Orca IDE for live data and run this command from the repository folder.

    node server.mjs

Open <http://127.0.0.1:4789/> and use Demo if Orca is unavailable. On Windows, you can also run `start-office.bat`.

| Environment variable | Purpose |
| --- | --- |
| `PORT` | Local HTTP port. Default is 4789. |
| `ORCA_CLI_COMMAND` | Path or executable name for the Orca CLI. Without an override, Windows checks `%LOCALAPPDATA%/Programs/orca/resources/bin/orca.exe` if it exists. The fallback is `orca` on PATH. |

## 한국어 안내

Orca IDE의 에이전트와 작업 실행 내역을 보여 주는 로컬 오피스입니다. 코딩·조사·감독 모션, 커피 라운지, 창밖 날씨 세 가지와 쓰다듬을 수 있는 고양이가 있습니다.

Node.js 22 이상에서 `node server.mjs`를 실행하고 <http://127.0.0.1:4789/>를 엽니다. 실제 에이전트를 보려면 Orca IDE를 실행하세요. 데모만으로도 둘러볼 수 있습니다. `PORT`는 포트, `ORCA_CLI_COMMAND`는 Orca CLI 실행 파일을 지정합니다.

설치할 패키지가 없으며, 오피스는 모델을 호출하거나 토큰을 소비하지 않습니다. 화면을 공유할 때 프라이버시 모드로 메시지와 작업 기록을 숨길 수 있습니다.
