import desertNightImg from '../assets/images/shield_desert_night_1797473729241.jpg';
import geometricDarkImg from '../assets/images/shield_geometric_dark_1797473729163.jpg';
import mountainMistImg from '../assets/images/shield_mountain_mist_1797473729658.jpg';

export interface ShieldCoverPreset {
  id: string;
  title: string;
  subtitle: string;
  src: string;
  dimensions: string;
}

export const SHIELD_PRESETS: ShieldCoverPreset[] = [
  {
    id: 'preset-desert',
    title: 'صحراء ليلية هادئة',
    subtitle: 'خلفية داكنة مريحة للعين في الصالة',
    src: desertNightImg,
    dimensions: '16:9 HD',
  },
  {
    id: 'preset-geometric',
    title: 'زخرفة هندسية داكنة',
    subtitle: 'نمط معماري هادئ بإضاءة خافتة',
    src: geometricDarkImg,
    dimensions: '16:9 HD',
  },
  {
    id: 'preset-mountain',
    title: 'قمم ضبابية عند الغسق',
    subtitle: 'منظر طبيعي هادئ بدون إبهار',
    src: mountainMistImg,
    dimensions: '16:9 HD',
  },
];
