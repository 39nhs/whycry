# 라이선스와 자료 출처

## 무엇에 어떤 라이선스가 붙나

| 부분 | 라이선스 |
|---|---|
| 코드 전부 (`www/model.js` 제외) | MIT (`LICENSE`) |
| `www/model.js` (녹음으로 배운 숫자) | [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/), 비상업 용도만 |

`www/model.js`가 든 앱을 그대로 팔거나 광고를 붙이면 안 된다. 상업 용도로 쓰려면 이 파일을 빼거나(`www/index.html`에서 `model.js` 줄을 지우면 간단한 규칙으로 돌아간다) 다른 자료로 다시 배워야 한다.

이 저장소에는 녹음도, 녹음에서 뽑은 값의 모음도 들어 있지 않다.

## `www/model.js`가 배운 자료

### Donate-a-Cry corpus
- https://github.com/gveres/donateacry-corpus (정리본: A. N. Rizal, J. Jan, L. Dürlich, S. Chen, KTH)
- 모음은 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), 개별 내용은 [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/)
- Contains information from donateacry-corpus, which is made available here under the Open Database License (ODbL).
- 자료를 가공한 방법은 `tools/pack.py`, `tools/mel.py`, `tools/net.py`, `tools/export.py`에 전부 있다 (ODbL 4.6조 b)

### ESC-50: Dataset for Environmental Sound Classification
- K. J. Piczak. "ESC: Dataset for Environmental Sound Classification". Proceedings of the 23rd Annual ACM Conference on Multimedia, Brisbane, 2015. https://doi.org/10.1145/2733373.2806390
- https://github.com/karolpiczak/ESC-50, [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/)
- 녹음마다의 원작자와 조건은 그 저장소의 `LICENSE` 파일에 있다
- 바꾼 점: 16kHz로 바꾸고 소리 세기 그림(로그 멜)을 뽑아 신경망을 가르침

### FSD50K (저작권을 푼 CC0 녹음만)
- E. Fonseca, X. Favory, J. Pons, F. Font, X. Serra. "FSD50K: An Open Dataset of Human-Labeled Sound Events". IEEE/ACM Transactions on Audio, Speech, and Language Processing 30, 829-852 (2022). https://arxiv.org/abs/2010.00475
- https://zenodo.org/records/4060432, 모음과 분류표는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 받은 곳은 사본 https://huggingface.co/datasets/Fhrozen/FSD50k
- 녹음은 Freesound에 올라온 것이고 저마다 조건이 다르다. 그중 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)으로 표시된 3,847개만 골라 받았다
- 바꾼 점: 16kHz로 바꾸고 소리 세기 그림을 뽑아 신경망을 가르침. 우는 낱말이 붙은 다른 분류의 녹음은 뺐다

### EnesBabyCries1
- M. Lockhart-Bouron, A. Anikin, K. Pisanski, S. Corvin, C. Cornec, L. Papet, F. Levréro, C. Fauchon, H. Patural, D. Reby, N. Mathevon. "Infant cries convey both stable and dynamic information about age and identity". Communications Psychology 1, 26 (2023). https://doi.org/10.1038/s44271-023-00022-z
- https://osf.io/ru7na
- 녹음 이름에 적힌 시각과 이유로 하루 중 시각마다 이유가 흔한 정도도 셌다(`www/engine.js`의 `HOUR`)
- 논문은 CC BY이고 녹음을 다시 쓸 수 있게 공개한다고 적었지만, 자료를 받는 곳(OSF)에는 라이선스 표시가 없다 (2026-12-30 확인)

### 컴퓨터 음성
- 윈도우에 든 음성으로 만든 문장(`tools/tts.ps1`). 소리 파일은 들어 있지 않다

## 시험에만 쓴 자료 (모델에 안 들어감)
- 예방접종·목욕 울음: C. Fauchon 외, https://zenodo.org/records/12517397. `tools/cause.py pain`, `tools/pain2.py`로 아픈 울음을 가려 보는 데만 썼다
