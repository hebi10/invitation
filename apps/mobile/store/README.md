# 맞춤모청 Play 등록 자료

한국어 이름은 **맞춤모청 - 모바일 청첩장 · 초대장 만들기**입니다. 앱 식별자는 `kr.msgnote.mobileinvitation`입니다. `app.config.ts`의 설치 이름과 `ko-KR/title.txt`의 제목은 같은 값을 사용합니다.

## 2026년 12월 16일 등록 이미지

- `ko-KR/feature-graphic.png`는 가상 신랑·신부의 아치 사진을 사용한 1024×500 RGB 소개 배너입니다. 배너와 설명 이미지 배경에 사용한 프롬프트는 `image-generation-prompts.txt`에 있습니다.
- [휴대전화 스크린샷 8장](../../../store-assets/invitation/ko-KR/)은 1080×1920 RGB PNG입니다. 첫 장과 여섯 번째 장은 앱에 포함된 기본형·가든 보태니컬 표지를 사용합니다. 나머지는 [Android 검증 캡처](https://github.com/hebi10/invitation/actions/runs/49730863006)에서 디자인 목록, 이름 입력, 인트로와 음악, 오시는 길, 공유 및 방명록 화면을 가져왔습니다.
- 화면에는 테스트용 이름과 사진만 사용합니다. [매니페스트](../../../store-assets/invitation/ko-KR/manifest.json)에 원본 캡처, 자른 범위, 출력 크기, 문구와 SHA-256을 기록합니다. 두 번째 이미지에는 앱 홈에서 청첩장 예시 여섯 장이 보이는 부분만 사용했습니다.

## 확인과 반영

1. 저장소 루트에서 `python scripts/build-store-rebrand.py --screenshots-only`를 실행하면 승인된 PNG를 검증하고 제목과 함께 `artifacts/store-refresh/ko-KR`에 원본 그대로 복사합니다.
2. `python scripts/publish-play-screenshots.py --assets artifacts/store-refresh/ko-KR`는 Play에 접속하지 않고 제목과 파일 순서, 규격, 해시를 확인합니다. `python -m unittest discover -s scripts/ops06 -p 'test_*.py'`는 승인과 등록정보 보호 조건을 검사합니다.
3. 등록정보 변경은 별도 승인 후 검증된 main에서 `invitation-store-screenshots.yml`을 수동 실행합니다. 한국어 제목, 소개 배너, 휴대전화 스크린샷만 비교해 달라진 항목을 한 번에 제출합니다. 기존 설명과 동영상을 보존하고 등록정보를 다시 읽어 확인합니다. Google Play의 심사·노출 상태는 따로 확인합니다.

아이콘은 `apps/mobile/assets/icon-v3.png`와 512×512 Play 아이콘을 유지합니다. 아이콘 동기화, 앱 빌드 및 테스트 트랙 배포는 등록정보 변경과 별도로 관리합니다.
