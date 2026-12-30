# 맞춤모청 Play 등록 자료

한국어 이름은 **맞춤모청 - 모바일 청첩장 · 초대장 만들기**입니다. 앱 식별자는 `kr.msgnote.mobileinvitation`입니다. `app.config.ts`의 설치 이름과 `ko-KR/title.txt`의 제목은 같은 값을 사용합니다.

## 2026년 12월 21일 휴대전화 설명 이미지

- [한국어 설명 이미지 8장](../../../store-assets/invitation/ko-KR/)은 1080×1920 RGB PNG입니다. [Android API 35 검증 캡처 90건](https://github.com/hebi10/invitation/actions/runs/50708666460)에서 표지, 홈의 디자인 6종, 편집, 인트로 선택, 일정과 장소, 전통 한지 표지, 보내기, 방명록 화면을 골랐습니다. 4번에는 앱의 [인트로 포스터 3장](../../../public/assets/wedding-intro/)을 함께 배치했습니다.
- 테스트용 예시만 사용했습니다. 2번은 홈의 기본 예시이며 나머지 화면의 이름과 사진은 편집 및 보내기 예시입니다. 7번은 여섯 디자인이 함께 보이는 840dp 환경의 보내기 창입니다. 실기기 설치나 카카오톡 수신을 확인한 자료로 사용하지 않습니다.
- 내장 이미지 생성 도구로 배경 두 장을 만들고 원본 화면을 비율대로 배치했습니다. [프롬프트](image-generation-prompts.txt), [화면별 출처와 해시](../../../store-assets/invitation/ko-KR/manifest.json), [이미지 모아보기와 제작 자료](https://drive.google.com/drive/folders/169Nc6c3Fsjw1fweZHIWWIf2wXk8jOnlc)에서 확인할 수 있습니다. 매니페스트의 자르기 범위는 왼쪽과 위쪽 좌표를 포함하고 오른쪽과 아래쪽 좌표를 제외합니다.
- 2026년 12월 16일의 `ko-KR/feature-graphic.png` 소개 배너(1024×500)와 앱 제목은 그대로 유지했습니다.

## 확인과 반영

1. 저장소 루트에서 `python scripts/build-store-rebrand.py --screenshots-only`를 실행하면 승인된 PNG를 검증하고 제목과 함께 `artifacts/store-refresh/ko-KR`에 원본 그대로 복사합니다.
2. `python scripts/publish-play-screenshots.py --assets artifacts/store-refresh/ko-KR`는 Play에 접속하지 않고 제목과 파일 순서, 규격, 해시를 확인합니다. `python -m unittest discover -s scripts/ops06 -p 'test_*.py'`는 승인과 등록정보 보호 조건을 검사합니다.
3. 등록정보 변경은 별도 승인 후 검증된 main에서 `invitation-store-screenshots.yml`을 수동 실행합니다. 한국어 제목, 소개 배너, 휴대전화 스크린샷만 비교해 달라진 항목을 한 번에 제출합니다. 기존 설명과 동영상을 보존하고 등록정보를 다시 읽어 확인합니다. Google Play의 심사·노출 상태는 따로 확인합니다.

아이콘은 `apps/mobile/assets/icon-v3.png`와 512×512 Play 아이콘을 유지합니다. 아이콘 동기화, 앱 빌드 및 테스트 트랙 배포는 등록정보 변경과 별도로 관리합니다.
