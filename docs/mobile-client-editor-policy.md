# 모바일 청첩장 연동 정책

## 목적
- Expo 모바일 앱, Next API, Firebase 저장소가 같은 기준으로 청첩장 연동을 처리하도록 정책을 고정한다.
- 로그인 UX, 생성 규칙, 권한 모델, 고위험 작업 보호, 1회용 연동 링크를 구현할 때 공통 기준으로 사용한다.

## 사용자 노출 용어
- 사용자 문구는 `청첩장 연동`, `고객 로그인`, `앱 연동 링크`로 통일한다.
- `slug`, `pageSlug`, `slugBase`는 개발 내부 용어로만 사용한다.
- 로그인과 운영 화면에서는 raw slug를 기본값으로 노출하지 않는다.

## 로그인과 생성 기준
- 청첩장 관리는 Firebase 고객 로그인 또는 1회용 앱 연동 링크를 기준으로 진입한다.
- 기존 고객 편집 비밀번호로 청첩장을 claim하거나 로그인하는 흐름은 사용하지 않는다.
- 청첩장 생성은 `자동 주소 제안 + 선택 수정`을 기본으로 한다.
- 최종 unique slug는 서버가 확정한다.
- 주소 규칙, 예약어, 중복 판단은 프론트와 서버가 같은 기준을 사용한다.

## 모바일 세션과 권한
- 모바일 관리 기능은 서버 세션 기준으로만 검증한다.
- `pageSlug` 파라미터만으로 권한을 판단하지 않는다.
- 청첩장 편집 세션의 권한은 아래 기준으로 운영한다.
  - `canViewDashboard`
  - `canEditInvitation`
  - `canUploadImages`
  - `canManagePublication`
  - `canManageDisplayPeriod`
  - `canManageTickets` (과거 구매 티켓의 정산·이용을 위한 호환 권한, 신규 판매·관리 UI 없음)
  - `canIssueLinkToken`
- 클라이언트는 capability를 버튼 노출 제어에만 사용하고, 최종 허용 여부는 서버가 결정한다.

## 방명록 운영 정책
- 고객은 마이페이지의 내 청첩장에서 해당 카드의 방명록을 연다. 고객용 API는 매 요청에서 로그인·이메일 인증, 현재 계정의 소유권, 청첩장과 글의 소속을 확인한다. 유효한 로그인 중에는 매번 비밀번호를 다시 입력하지 않는다.
- 앱 연동 링크나 편집 세션만으로는 관리용 건수·본문·상태를 조회하거나 변경할 수 없다. 기존 세션의 `canManageGuestbook` 값과 관계없이 소유 계정으로 로그인해야 한다. 청첩장 편집과 운영자 업무 권한은 유지한다.
- 소유자는 글을 숨기거나 다시 공개하고, 삭제 예정으로 옮길 수 있다. 삭제 예정 글은 즉시 하객 화면에서 숨기고 30일간 복구를 허용한다. 복구하면 공개되므로 대상 글과 공개 결과를 먼저 확인받는다.
- 복구 기한이 지나면 관리 목록에서 제외하고 복구를 차단한다. 이후 인증된 소유자가 방명록 목록을 조회할 때만 만료 글을 정리한다. 서버는 Firestore 트랜잭션에서 현재 소유자, 청첩장, 글의 소속, 원본의 `pending_delete` 상태와 기한을 다시 확인한다. 복구됐거나 기한이 달라진 글, 삭제 표시만 있고 원본 상태가 불분명한 글은 영구 삭제하지 않는다.
- 하객은 공개 기간에 방명록이 켜진 공개 청첩장에서 공개 글을 읽고 작성할 수 있다. 하객 조회와 기기 연동 대시보드 조회는 만료 글을 정리하지 않는다.

## 고위험 작업 보호
- 모든 작업에 재인증을 요구하지 않는다.
- 아래 작업은 최근 인증과 감사 로그를 포함한 고위험 보호를 적용한다.
  - 비공개 청첩장의 공개 전환
  - 노출 기간 연장 또는 유료 노출 기간 변경
  - 과거 구매 티켓 이동 (기존 권리 보존을 위한 호환 기능)
  - 앱 연동 링크 발급 및 폐기
  - 향후 추가될 청첩장 삭제, 방명록 전체 삭제
- 보호 방식은 아래 순서를 따른다.
  - 공개 전환은 ‘저장 후 공개’ 또는 ‘공개로 전환’으로 의사를 확인하고 별도 모달 없이 검증한다. 앱 연동 링크 발급·폐기 등 나머지 작업의 확인 모달은 유지한다.
  - 기존 owner session을 verify API로 재확인
  - 10분 TTL의 step-up 세션 발급
  - 기존 mutation rate limit + 재인증 전용 rate limit 적용
  - 서버 audit log 기록

## 1회용 앱 연동 링크 정책
- 앱 연동 링크는 `mobile-login` 목적의 1회용 토큰으로 발급한다.
- 저장소에는 raw token을 남기지 않고 `tokenHash`만 저장한다.
- 기본 정책은 아래와 같다.
  - 유효시간 15분
  - 1회 사용 후 즉시 `usedAt` 기록
  - 새 링크 발급 시 기존 활성 링크 자동 폐기
  - 수동 폐기 시 `revokedAt` 기록
  - owner session version이 바뀌면 기존 링크는 자동 무효화
- 반환 링크는 아래 두 종류를 제공한다.
  - 앱 스킴: `mobileinvitation://login?...`
  - 웹 fallback: `https://msgnote.kr/app/login?...`

## 현재 구현 기준
- 모바일 API Base URL은 운영 `https://msgnote.kr`와 로컬 개발용 `http://localhost:3000`, `http://localhost:3001` 계열을 허용한다.
  - 실제 기기/Android 에뮬레이터에서는 같은 포트의 개발 PC LAN IP 또는 `10.0.2.2`를 사용한다.
- 모바일 로그인은 Firebase 고객 로그인과 1회용 앱 연동 링크 교환을 사용한다.
  - `apps/mobile/src/app/login.tsx`
- 모바일 owner session은 서버에서 `pageSlug`, owner session version, 만료 시간을 검증한다.
  - `src/server/clientEditorSessionAuth.ts`
- 고위험 재인증은 전용 verify API와 step-up 토큰으로 처리한다.
  - `src/app/api/mobile/client-editor/high-risk/verify/route.ts`
  - `src/server/mobileClientEditorHighRisk.ts`
- 앱 연동 링크는 발급, 교환, 폐기 API와 Firestore 컬렉션으로 관리한다.
  - `src/app/api/mobile/client-editor/link-tokens/route.ts`
  - `src/app/api/mobile/client-editor/link-tokens/exchange/route.ts`
  - `src/server/mobileClientEditorLinkToken.ts`
- 앱은 `login?linkToken=...` 딥링크를 받으면 로그인 화면에서 자동 교환을 시도한다.
  - `apps/mobile/src/lib/appDeepLink.ts`
  - `apps/mobile/src/app/login.tsx`
- Expo 앱은 custom scheme과 HTTPS 앱 링크를 모두 받는다.
  - custom scheme: `mobileinvitation://...`
  - HTTPS app link: `https://msgnote.kr/app/...`, `https://msgnote.kr/mobile/...`
  - 출시 전 도메인에 Android Asset Links와 iOS Apple App Site Association 설정이 필요하다.
- 모바일 편집기 이미지 관리는 서버 세션 기반 업로드를 사용하고, 대표/공유/카카오 단건 제거와 갤러리 index 기반 제거를 분리한다.
  - `apps/mobile/src/features/manage/hooks/useImageUpload.ts`
  - `apps/mobile/src/features/manage/components/ManageEditorStepContent.tsx`
  - `apps/mobile/src/features/manage/components/steps/ImagesEditorStep.tsx`
- 신규 판매 상품은 `page_creation_premium` 5,000원 하나이며, 모든 디자인과 기능을 포함한다.
- 신규 제작은 결제 확인 시 6개월을 제공한다. 신규 유료 기간 연장·티켓 상품을 판매하지 않으며 과거에 이미 결제된 거래의 복구 권리만 보존한다.
- 기존 미처리 거래 복구 시 고객 UID·이메일 인증·청첩장 소유권 및 RevenueCat의 실제 구매 시각을 검증하고, 결제 기록과 Firestore 지급의 멱등성을 보존한다. 정책 전환 구매 시각 이후의 신규 연장·티켓 거래는 신규 지급하지 않고 고객 지원으로 확인한다.
- 과거 티켓팩 구매 기록과 `customerWallets/{uid}/ledger` 내역은 삭제하지 않는다. 이전 앱의 구매 이행 및 호환 서버 로직은 기존 권리 보존을 위해 유지하되, 새 앱에서는 구매·이동·사용 UI를 제공하지 않는다.
  - `src/server/mobileBillingServerService.ts`
  - `src/server/repositories/billingFulfillmentRepository.ts`
  - `apps/mobile/src/features/manage/hooks/usePeriodExtensionPurchase.ts`
- 결제 없는 모바일 직접 초안 생성 API는 운영에서 기본 차단하고, `MOBILE_DRAFT_CREATION_ENABLED=true`일 때만 허용한다.
  - `src/app/api/mobile/client-editor/drafts/route.ts`

## 후속 작업
- 앱 연동 링크의 사용 이력 조회 UI가 필요하면 운영 화면에 최근 발급 상태를 추가한다.
- 앱 미설치 사용자를 위한 설치 안내 분기나 스토어 이동 문구는 fallback 페이지에서 확장할 수 있다.
- 청첩장 삭제, 방명록 전체 삭제 API가 추가되면 같은 high-risk helper를 재사용한다.
- 모바일 RevenueCat `appUserId`와 Firebase 고객 UID를 연결하면 모바일에서 산 미사용 제작권도 PC 고객 페이지에서 소비할 수 있다.

## 2026-04 모바일 생성 흐름 확정
- 모바일 앱은 PC 관리자 지급 흐름으로 축소하지 않고, RevenueCat/Google Play 구매 기반 생성을 유지한다.
- 모바일 생성 화면은 신랑/신부 한글 이름을 필수로, 영문 이름을 선택으로 받는다.
- 청첩장 주소는 영문 이름으로 추천하고, 영문 이름이 없으면 wedding 접두사와 임의 식별자를 사용한다.
- 모바일 생성 결제의 `appUserId`는 Firebase Auth 고객 UID를 사용한다.
- 생성 이행 API는 Firebase ID 토큰을 검증한 뒤 `ownerUid`를 이벤트에 연결하므로, 모바일에서 만든 청첩장도 PC `/my-invitations`에 바로 노출된다.
- 개발 환경을 포함해 데모 결제와 검증 우회는 허용하지 않는다. Android 앱의 Google Play 구매와 RevenueCat 서버 검증이 모두 완료된 거래만 처리한다. 키가 없거나 Test Store 키이면 구매를 차단한다.
- 모바일 신규 제작은 PREMIUM 단일 상품 5,000원이며 기본 이용 기간 6개월이다. 신규 유료 기간 연장과 티켓팩 신규 판매는 종료하며 과거 구매 기록만 호환 관리한다.


## 결제 이후 제작 및 기존 거래 복구
- 프리미엄 5,000원에는 생성일부터 기본 6개월이 포함된다. 제작 중인 기간도 포함하며 기존 청첩장의 종료일은 변경하지 않는다. PC와 모바일 모두 한국 시간 기준으로 생성 시각에서 달력상 6개월 뒤에 이용 기간이 끝난다. 같은 날짜가 없으면 해당 월 마지막 날로 맞춘다. 이용 기간이 끝나면 하객의 열람이 차단된다.
- 결제 완료 안내에서 제작을 시작하고, 저장 → 편집자 미리보기 → 공개 → 공유 순서로 진행한다.
- 새 모바일 청첩장은 비공개 초안으로 만든다. 처음 완성할 때는 공개 권한이 있는 편집자의 7단계에서 ‘하객에게 공개’가 기본으로 선택된다. 1~6단계와 내용 저장은 공개 상태를 변경하지 않는다. 최종 저장 시 필수 정보와 서버 인증을 확인한 뒤 공개하거나 사용자가 선택한 비공개를 유지한다. 기존 비공개 청첩장에는 기본 선택을 소급 적용하지 않는다.
- 미처리 결제는 동일 계정·API 환경에서 저장된 원래 입력과 영수증으로 복구하며 추가 구매를 실행하지 않는다.
- 모바일 계정 페이지는 `from=mobile`일 때 고정 앱 복귀 링크를 제공하며 임의 redirect URL은 받지 않는다.
- `POST /api/mobile/client-editor/pages/[slug]/preview`는 인증된 세션에서 최대 15분의 읽기 전용 미리보기 토큰을 발급한다. 앱은 토큰을 URL fragment로 전달하고 브라우저는 즉시 제거한다.
- 같은 경로의 GET은 미리보기 토큰과 원본 세션의 만료·폐기·이벤트·소유자를 검사한다. 실제 공개 설정을 변경하지 않으며 방명록 작성과 외부 공유를 비활성화한다.
- 기존 미처리 연장·티켓 영수증은 `POST /api/mobile/billing/fulfill`의 호환 경로에서 실제 구매 시각이 정책 전환 전인지 확인한 뒤 기존 권리를 멱등하게 복구한다. 신규 연장 구매 CTA와 SKU 구매 호출은 제거했으며, 처리 불가하거나 영수증 날짜가 없는 거래는 신규 결제 없이 고객 지원의 검토를 요구한다.
- 이전 앱의 `redeemDisplayPeriodTicket` 및 `mobileTicketExtensions`는 과거 구매자의 잔여 티켓 사용을 위한 호환 경로로만 유지한다.
- 기존 모바일 `adjustTicketCount`, `setDisplayPeriod`, `extendDisplayPeriod` 요청은 409로 차단한다. 관리자 서버 기능은 유지한다. 서버와 새 앱을 함께 배포해야 한다.
