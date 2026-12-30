export type ExperienceGuideStep = {
  id: string;
  stage: string;
  title: string;
  description: string;
  tasks: string[];
  action: string;
};

const steps: Record<string, ExperienceGuideStep> = {
  customer: {
    id: 'customer', stage: '고객 화면', title: '샘플 청첩장의 인사말을 바꿔 보세요',
    description: '「금일 체험 청첩장」은 여러 사람이 함께 편집합니다. 실제 개인정보는 입력하지 마세요.',
    tasks: ['「내용 수정」을 눌러 인사말을 한 줄 바꿔 보세요. 미리보기에서 바뀐 문장을 바로 읽을 수 있어요.', '저장한 뒤 목록의 「디자인 미리보기」에서 같은 내용이 여섯 가지 디자인에 어떻게 보이는지 비교해 보세요.'],
    action: '안내 닫고 목록 보기',
  },
  basic: {
    id: 'basic', stage: '1단계 · 기본 정보 및 가족', title: '두 분의 이름이 표지에 들어가요',
    description: '편집기 미리보기에는 저장 전 내용도 보여요. 「새 창에서 보기」에서는 마지막으로 저장한 내용을 확인할 수 있어요.',
    tasks: ['「가족 정보 표시」를 켜고 끄며 초대의 글에 나오는 가족 소개를 비교해 보세요.', '이름과 연락처는 샘플로 두고 아래 「저장하고 다음」을 눌러 보세요.'],
    action: '안내 닫고 기본 정보 보기',
  },
  schedule: {
    id: 'schedule', stage: '2단계 · 일정과 장소', title: '예식 시간과 오시는 길을 확인해 보세요',
    description: '날짜와 시간은 표지에, 예식장 이름과 주소는 오시는 길에 표시돼요.',
    tasks: ['「기본 일정·지도」에서 예식 시간을 바꾸고 미리보기에서 확인해 보세요. 주소는 샘플 그대로 두세요.', '「주차·교통」에서 주차 안내를 한 줄 넣으면 「교통·방문 안내」에 표시돼요.'],
    action: '안내 닫고 일정 보기',
  },
  greeting: {
    id: 'greeting', stage: '3단계 · 인사말', title: '인사말이 초대의 글로 보여요',
    description: '두 분이 하객에게 전하고 싶은 말을 적는 곳이에요.',
    tasks: ['인사말 끝에 줄을 바꿔 「함께해 주셔서 감사합니다.」를 넣어 보세요.', '미리보기의 「초대의 글」에서 문장과 줄바꿈을 확인하고 「저장하고 다음」을 누르세요.'],
    action: '안내 닫고 인사말 보기',
  },
  media: {
    id: 'media', stage: '4단계 · 사진', title: '표지와 갤러리에 들어갈 사진을 살펴보세요',
    description: '체험에서는 준비된 샘플 사진을 사용해요.',
    tasks: ['「체험용 샘플 이미지」에서 다른 사진을 골라 표지의 대표 사진을 바꿔 보세요.', '미리보기에서 표지 사진을 확인한 뒤 아래로 내려 갤러리 사진과 비교해 보세요.'],
    action: '안내 닫고 사진 보기',
  },
  intro: {
    id: 'intro', stage: '5단계 · 첫 화면 연출', title: '하객이 링크를 열면 무엇이 먼저 보일까요?',
    description: '「디자인에 맞춤」은 선택한 디자인의 연출로 시작해요. 「사용 안 함」을 고르면 바로 표지가 열려요.',
    tasks: ['「변경」을 눌러 시작 방식을 고르고 「미리보기」로 확인해 보세요.', '음악과 계좌번호는 선택 설정이에요. 필요 없으면 「저장하고 최종 확인」으로 넘어가세요.'],
    action: '안내 닫고 연출 보기',
  },
  music: {
    id: 'music', stage: '선택 설정 · 배경음악', title: '청첩장과 어울리는 곡을 들어 보세요',
    description: '이 편집기에서는 곡을 미리 들을 수 있어요. 저장한 체험 청첩장을 열 때는 음악이 재생되지 않아요.',
    tasks: ['「배경음악 사용」을 켜고 원하는 곡을 골라 보세요.', '곡을 들으며 볼륨을 조절해 보세요. 음악을 끄더라도 고른 곡과 볼륨은 유지돼요.'],
    action: '안내 닫고 배경음악 보기',
  },
  accounts: {
    id: 'accounts', stage: '선택 설정 · 계좌번호', title: '계좌번호는 「마음 전하실 곳」에 보여요',
    description: '실제 계좌번호는 입력하지 마세요. 체험은행의 가상 계좌로 표시 방식을 확인할 수 있어요.',
    tasks: ['「계좌번호(마음 전하실 곳) 표시」를 켜고 축의금 안내 문구를 골라 보세요.', '미리보기에서 안내 문구와 양가 계좌를 확인해 보세요. 표시를 끄면 입력한 내용은 유지되고 안내가 숨겨져요.'],
    action: '안내 닫고 계좌 설정 보기',
  },
  review: {
    id: 'review', stage: '6단계 · 최종 확인 및 공유', title: '공유할 때 보이는 카드를 확인해 보세요',
    description: '「입력 내용 검수」에서 이름과 예식 정보를 확인한 뒤 「공유 카드 설정」을 열어 보세요.',
    tasks: ['공유 제목이나 설명을 바꾸고 「공유 카드」 미리보기에서 링크와 카카오톡 예시를 비교하세요. 실제로 전송되지는 않아요.', '하단의 저장 버튼을 눌러 체험 청첩장에 반영하세요. 안내를 닫는 것만으로는 저장되지 않아요.'],
    action: '안내 닫고 검수하기',
  },
  result: {
    id: 'result', stage: '저장 결과', title: '저장한 인사말과 사진을 확인해 보세요',
    description: '「청첩장 열기」를 누르면 저장한 디자인으로 하객 화면이 열려요.',
    tasks: ['표지에서 사진과 예식 시간을 확인하고 아래로 내려 직접 쓴 인사말을 찾아보세요.', '다른 디자인도 궁금하다면 고객 화면의 「내 청첩장」 목록에서 「디자인 미리보기」를 눌러 보세요.'],
    action: '안내 닫고 저장 결과 보기',
  },
  preview: {
    id: 'preview', stage: '완성된 청첩장', title: '하객의 눈으로 청첩장을 읽어 보세요',
    description: '저장한 내용이 실제 디자인에 반영된 화면이에요. 체험 청첩장에서는 외부 공유, 방명록, 배경음악을 사용할 수 없어요.',
    tasks: ['표지에서 아래로 내려 초대의 글과 갤러리, 오시는 길을 확인해 보세요.', '다시 편집하려면 상단의 「고객」을, 운영 화면을 보려면 「관리자」를 누르세요.'],
    action: '안내 닫고 청첩장 보기',
  },
  admin: {
    id: 'admin', stage: '추가 체험 · 관리자', title: '행사별로 정보와 디자인을 확인해 보세요',
    description: '이벤트 상세 화면에서는 「기본 정보」와 「디자인」 탭을 체험할 수 있어요.',
    tasks: ['「이벤트」 목록에서 행사 이름을 누르고 기본 정보와 기본 주소에 적용된 디자인을 확인해 보세요.', '예시 행사는 조회만 할 수 있어요. 상단의 「고객」을 누르면 오늘의 체험 청첩장으로 돌아가요.'],
    action: '안내 닫고 관리자 화면 보기',
  },
  setup: {
    id: 'setup', stage: '체험 시작', title: '오늘의 샘플 청첩장으로 시작해요',
    description: '이름과 일정, 사진이 미리 입력돼 있어요. 새 청첩장을 만들 필요가 없어요.',
    tasks: ['상단의 「고객」을 누르고 「금일 체험 청첩장」을 찾아보세요.', '「내용 수정」에서 샘플 인사말을 바꿔 미리보기와 비교해 보세요.'],
    action: '안내 닫기',
  },
};

export function resolveExperienceGuideStep(
  pathname: string,
  state: { wizardStep?: string | null; customerReady?: boolean; resultReady?: boolean; previewReady?: boolean },
): ExperienceGuideStep | null {
  if (pathname.startsWith('/experience/my-invitations')) return state.customerReady ? steps.customer : null;
  if (pathname.startsWith('/experience/preview/')) return state.previewReady ? steps.preview : null;
  if (pathname.startsWith('/experience/admin')) return steps.admin;
  if (!pathname.startsWith('/experience/page-wizard')) return null;
  if (/\/result\/?$/.test(pathname)) return state.resultReady ? steps.result : null;
  const mapping: Record<string, string> = {
    eventType: 'setup', theme: 'setup', slug: 'setup', basic: 'basic', schedule: 'schedule', venue: 'schedule',
    greeting: 'greeting', images: 'media', intro: 'intro', music: 'music', extra: 'accounts', final: 'review',
  };
  return state.wizardStep ? steps[mapping[state.wizardStep]] ?? null : null;
}
