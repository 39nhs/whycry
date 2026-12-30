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

## 울음 가리기 모델 (1.4.0, 2026-12-30)
듣는 동안 바로 도는 작은 신경망(숫자 약 1만 1천 개, 20KB). 16ms마다 소리 세기 28칸을 받아 32ms마다 점수를 낸다. 앞에 나온 소리만 보므로 다 들을 때까지 기다리지 않는다. 계산량은 PC에서 실시간의 1%쯤이고 휴대폰에서는 아직 안 재봤다.

녹음은 저장소에 없다. 다시 만들려면 `data/`(다른 곳이면 환경 변수 `CRY_DATA`)에 자료를 받는다.
1. `data/zip/donate.zip`, `data/zip/esc50.zip`: 두 GitHub 저장소의 zip / `python tools/getenes.py wav`: EnesBabyCries 녹음마다 앞 20초 / `powershell -File tools/tts.ps1 data/tts`: 컴퓨터 음성(폴더를 먼저 만들 것) / `python tools/getfsd.py pick` 다음 `python -I tools/getfsd.py`: FSD50K의 CC0 녹음 3,847개, 약 2.7GB
2. `python -I tools/pack.py 이름` -> `python tools/mel.py 이름` (esc, donate, enes, speech, fsd, 시험용 pain)
3. `python tools/net.py a0 0` ~ `a4 4`: 다섯 묶음으로 나눠 시험, `python tools/net.py final -1`: 전부 배움
4. `python tools/export.py final 0.5` -> `www/model.js`, 확인은 `node tools/final.js 이름`

필요한 것: Python(numpy, scipy, torch), Node. `cause.py`와 `pain2.py`는 scikit-learn, joblib도.

결과 (배울 때 뺀 아기, 기기, 올린 사람의 녹음으로만 잼. "모음을 통째로 뺌"은 그 녹음 모음을 아예 안 배운 경우)

| | 1.3.0 | 1.4.0 |
|---|---|---|
| 웃음, 고양이, 비명처럼 헷갈리는 소리를 울음으로 착각 (FSD50K) | 22% | 10% |
| 그중 웃음 / 고양이 / 비명 | 37 / 36 / 48% | 13 / 19 / 13% |
| 생활 소리 착각 (ESC-50) | 12% | 5% |
| 울음을 알아들음, 모음을 통째로 뺌 | 84~92% | 87~96% |
| 한 번도 안 배운 예방접종·목욕 울음 78개 | 78 | 76 |
| 울음인 걸 처음 아는 때 | 다 듣고 나서 | 보통 2초, 열에 아홉은 4.5초 안 |

- 아이 말소리(28%), 노래(22%), 고양이(19%)는 아직 자주 헷갈린다
- FSD50K의 울음 녹음은 18개뿐이라 거기서 알아들은 비율은 믿을 만하지 않다
- 이유 가리기(처음 보는 아기 24명, 세 가지): 32.8~36.3%, 찍으면 33% -> 넣지 않음
- 아픔 가리기(예방접종과 목욕, 아기 19명): 헛알림 10%일 때 53%만 잡음 -> 넣지 않음
