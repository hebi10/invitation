import vowPreview from '../../assets/theme-previews/vow.jpg';
import simplePreview from '../../assets/theme-previews/simple.jpg';
import classicRPreview from '../../assets/theme-previews/classic-r.jpg';
import romanticPreview from '../../assets/theme-previews/romantic.jpg';
import gyeolPreview from '../../assets/theme-previews/gyeol.jpg';
import emotionalPreview from '../../assets/theme-previews/emotional.jpg';

// 한글 서약장은 예시 데이터로 실제 VowCover를 렌더링한 글 중심 표지입니다.
export const themePreviewImages: Record<string, number> = {
  simple: simplePreview,
  'classic-r': classicRPreview,
  romantic: romanticPreview,
  gyeol: gyeolPreview,
  emotional: emotionalPreview,
  vow: vowPreview,
};
