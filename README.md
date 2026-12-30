# 왜 울어?

아기가 왜 우는지 어림해 주는 안드로이드 앱. 먹고 잔 시간, 보이는 모습, 부모가 적어 준 이유로 추측하고, 쓸수록 그 아기에게 맞춰진다.

- **울음 번역기가 아니다.** 소리만으로 이유를 맞히는 건 직접 재봐도 찍는 수준이었다(아래 숫자).
- **의료 기기가 아니다.** 병을 진단하지 않는다. 3개월이 안 됐는데 38도가 넘거나, 축 처지거나, 숨쉬기 힘들어하면 바로 병원이나 119.
- 인터넷 권한이 없다. 기록과 녹음은 휴대폰 안에만 남는다.
- 진짜 휴대폰과 우는 아기 옆에서는 아직 시험하지 못했다.

코드는 MIT, 녹음으로 배운 `www/model.js`는 **비상업 용도만**(CC BY-NC 3.0). 자세한 건 [NOTICE.md](NOTICE.md).

## 어떻게 추측하나
개월 수별 상식(먹은 간격, 깨어 있는 시간, 기저귀) + 보이는 모습 + 적어 준 이유로 배운 만큼.
네 방식(개월 수 기준만, 천천히, 빨리, 소리도)이 울 때마다 따로 답하고, 이유가 적히면 채점한다. 앞서는 방식으로 갈아타고 뒤집히면 되돌린다(`engine.js`의 `watch`).
소리는 그중 하나로만 들어 있어서 점수가 앞설 때만 쓰인다.

## 만들기
- `www/` 앱 화면. `engine.js`가 소리 분석과 추측, `app.js`가 화면과 저장
- `android/` 껍데기. `bash android/build.sh` (윈도우 Git Bash, 안드로이드 SDK 37과 build-tools 36, JDK 17 이상). Gradle은 안 쓴다. 플레이 스토어용은 `bash android/build.sh aab`
- 서명 키가 없으면 새로 만든다. 비밀번호는 환경 변수 `KEY_PASS`(안 정하면 `android`). 키가 바뀌면 깔린 앱 위에 덮어 깔 수 없다
- 새 판을 낼 때는 `AndroidManifest.xml`의 versionCode를 올린다
- 시험: `node test/engine.test.js`, `node test/watch.sim.js odd 10`

## 근거 (2026-12-30 확인)
- 소리로 이유 맞히기: Lockhart-Bouron 외 2023, https://www.nature.com/articles/s44271-023-00022-z (아기 24명, 39,201개; AI 36%, 사람 약 35%, 찍으면 33%, 한 아기만 배워도 38%). 아픔은 표본이 적어 빠짐
- 배고픔 신호·먹는 간격: CDC / 졸림 신호·깨어 있는 시간: 클리블랜드 클리닉(연구 출처는 없음)
- engine.js의 점수(SIGNS, priorLogits)와 기저귀 3시간, 다리 오므림=가스는 자료 없이 어림한 값

## 울음 가리기 모델 (2026-12-30)
녹음은 저장소에 없다. 다시 만들려면 `data/`(다른 곳이면 환경 변수 `CRY_DATA`)에 자료를 받는다.
1. `data/zip/donate.zip`, `data/zip/esc50.zip`: 두 GitHub 저장소의 zip / `python tools/getenes.py wav`: EnesBabyCries 녹음마다 앞 20초 / `powershell -File tools/tts.ps1 data/tts`: 컴퓨터 음성(폴더를 먼저 만들 것)
2. `python tools/pack.py esc|donate|enes|speech` -> `node tools/feat.js 이름 5 1`(enes는 `5 2`)
3. `python tools/export.py` -> `data/model.json`. 이 숫자를 `www/model.js`에 넣고 기준 `t`는 0.33

필요한 것: Python(numpy, scipy, scikit-learn, joblib), Node

결과
- 배운 적 없는 녹음 모음에서 울음 84~92%를 알아들음, 생활 소리 헛알림 12%(예전 규칙 35%), 안 배운 컴퓨터 목소리 헛알림 14%(배우기 전 42%)
- 앱에 들어간 판정 그대로(배운 자료 포함, `tools/final.js`): 생활 소리 171/1960(9%), 컴퓨터 음성 1/144, Donate-a-Cry 419/457, ESC-50 울음 40/40
- 이유 가리기(처음 보는 아기 24명, 세 가지): 32.8~36.3%, 찍으면 33% -> 넣지 않음
- 아픔 가리기(예방접종과 목욕, 아기 19명): 헛알림 10%일 때 53%만 잡음 -> 넣지 않음
