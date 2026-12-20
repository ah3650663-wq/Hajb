import {
  CustomGlossaryEntry,
  DialectId,
  GameGlossaryId,
  ProfanityCategory,
  ProfanityFilterMode,
  SubtitleLine,
} from '../types';
import {
  filterAndTranslateText,
  SUDANESE_CATEGORY_REPLACEMENTS,
} from '../utils/profanityFilter';

export interface LanguagePackInfo {
  id: DialectId;
  name: string;
  shortLabel: string;
  region: string;
  sizeLabel: string;
  isCore?: boolean;
  description: string;
  sampleOriginal: string;
  sampleTranslated: string;
}

export const LANGUAGE_PACKS: LanguagePackInfo[] = [
  {
    id: 'msa',
    name: 'العربية الفصحى المبسطة',
    shortLabel: 'فصحى',
    region: 'النواة الأساسية',
    sizeLabel: '18 MB',
    isCore: true,
    description: 'حزمة الأساس لقراءة الحوارات وترجمة المصطلحات بدقة واضحة تناسب كل الألعاب.',
    sampleOriginal: 'Watch out! The cops are right behind us, drive faster!',
    sampleTranslated: 'انتبه! الشرطة خلفنا مباشرة، قد بسرعة أكبر!',
  },
  {
    id: 'sudanese',
    name: 'اللهجة السودانية الخالصة 100%',
    shortLabel: 'سوداني',
    region: 'السودان',
    sizeLabel: '9 MB',
    description: 'لهجة سودانية خالصة بدون فصحى، وبدون أكل أو حلف بغير الله، مع بدائل مضحكة ونظيفة.',
    sampleOriginal: 'Watch out! The cops are right behind us, drive faster!',
    sampleTranslated: 'حاسب طوالي! البوليس ورانا بالضبط، أدّيها بنزين هسي!',
  },
  {
    id: 'egyptian',
    name: 'اللهجة المصرية',
    shortLabel: 'مصري',
    region: 'مصر',
    sizeLabel: '9 MB',
    description: 'تعريب سلس وخفيف الظل بأسلوب الشارع المصري اليومي وحوارات السينما والألعاب.',
    sampleOriginal: 'Watch out! The cops are right behind us, drive faster!',
    sampleTranslated: 'خد بالك! البوليس ورانا على طول، دوس بنزين بسرعة!',
  },
  {
    id: 'qatari',
    name: 'اللهجة القطرية',
    shortLabel: 'قطري',
    region: 'قطر والخليج',
    sizeLabel: '8 MB',
    description: 'مفردات قطرية طبيعية وبدائل محترمة مناسبة للّعب في المجلس ومع الشباب.',
    sampleOriginal: 'Watch out! The cops are right behind us, drive faster!',
    sampleTranslated: 'انتبه يبه! الشرطة ورانا الحين، ادعس أكثر بسرعة!',
  },
  {
    id: 'saudi',
    name: 'اللهجة السعودية',
    shortLabel: 'سعودي',
    region: 'السعودية',
    sizeLabel: '8 MB',
    description: 'أسلوب سعودي عفوي وقريب من اللاعبين مع فلترة ذكية وتبديل فوري للألفاظ.',
    sampleOriginal: 'Watch out! The cops are right behind us, drive faster!',
    sampleTranslated: 'انتبه يا رجال! الشرطة ورانا الحين، ادعس طبلونك!',
  },
];

export const DIALECT_REPLACEMENTS: Record<
  DialectId,
  Record<ProfanityCategory, string[]>
> = {
  sudanese: SUDANESE_CATEGORY_REPLACEMENTS,
  msa: {
    sexual_explicit: ['موضوع غير لائق', 'حوار محجوب', 'مشهد خاص', 'كلام عابر'],
    insults_profanity: ['أيها المتهور', 'يا صاحب المشاكل', 'يا قليل الصبر', 'يا عنيد'],
    drugs_contraband: ['بضاعة محظورة', 'شحنة مشبوهة', 'أدوات ممنوعة', 'وقود مغشوش'],
    anger_threats: ['اهدأ فوراً', 'توقف عن الضجيج', 'الوضع متوتر', 'ابتعد من هنا'],
  },
  egyptian: {
    sexual_explicit: ['كلام عيال', 'حوار مالوش لازمة', 'موضوع مقفول', 'شغلة قديمة'],
    insults_profanity: ['يا دماغك ناشفة', 'يا بتاع المشاكل', 'يا عم الرايق', 'يا أبو لسان طويل'],
    drugs_contraband: ['بنزين مغشوش', 'بطاريات مضروبة', 'حاجة أي كلام', 'زيت موتور'],
    anger_threats: ['التكييف فصل', 'النت وقع', 'اقعد في الضل', 'هفصل لك الراوتر'],
  },
  qatari: {
    sexual_explicit: ['سوالف مالها داعي', 'موضوع مقفول', 'كلام يهال', 'سالفة قديمة'],
    insults_profanity: ['يا راسك يابس', 'يا راعي المشاكل', 'يا خوي هدّ', 'يا بو لسان'],
    drugs_contraband: ['شحنة مضروبة', 'بترول مغشوش', 'أغراض قديمة', 'قطع خربانة'],
    anger_threats: ['المكيف طفى', 'الشبكة طاحت', 'خلّك في حالك', 'بنسكر عنك الواي فاي'],
  },
  saudi: {
    sexual_explicit: ['سوالف مالها داعي', 'كلام مراهقين', 'موضوع مشفّر', 'شغلة قديمة'],
    insults_profanity: ['يا راس يابس', 'يا راعي المشاكل', 'يا خفيف العقل', 'يا عنيد'],
    drugs_contraband: ['بنزين مغشوش', 'شحنة كفرات', 'قطع مضروبة', 'بطاريات تالفة'],
    anger_threats: ['المكيف طفى', 'النت فصل', 'انثبر في الظل', 'بنفصل عليك الواي فاي'],
  },
};

export interface GameGlossaryProfile {
  id: GameGlossaryId;
  title: string;
  genre: string;
  entries: CustomGlossaryEntry[];
}

export const GAME_GLOSSARIES: GameGlossaryProfile[] = [
  {
    id: 'gta',
    title: 'GTA Series',
    genre: 'عالم مفتوح ومطاردات',
    entries: [
      { term: 'cops', translation: 'البوليس' },
      { term: 'safe house', translation: 'البيت الآمن' },
      { term: 'getaway', translation: 'الهربة' },
      { term: 'heist', translation: 'العملية الكبيرة' },
      { term: 'wanted', translation: 'مطلوب' },
    ],
  },
  {
    id: 'rdr2',
    title: 'Red Dead Redemption 2',
    genre: 'مغامرة وقصة',
    entries: [
      { term: 'outlaw', translation: 'خارج عن القانون' },
      { term: 'camp', translation: 'المخيم' },
      { term: 'sheriff', translation: 'العمدة' },
      { term: 'bounty', translation: 'مكافأة القبض' },
      { term: 'horse', translation: 'الحصان' },
    ],
  },
  {
    id: 'tlou',
    title: 'The Last of Us',
    genre: 'بقاء ودراما',
    entries: [
      { term: 'infected', translation: 'المصابين' },
      { term: 'clicker', translation: 'المطقطق' },
      { term: 'supplies', translation: 'الإمدادات' },
      { term: 'watch out', translation: 'انتبه' },
      { term: 'stealth', translation: 'تسلّل' },
    ],
  },
  {
    id: 'cyberpunk',
    title: 'Cyberpunk 2077',
    genre: 'خيال علمي وأكشن',
    entries: [
      { term: 'choom', translation: 'صاحبك' },
      { term: 'eddies', translation: 'القروش' },
      { term: 'netrunner', translation: 'المخترق' },
      { term: 'gig', translation: 'المهمة' },
      { term: 'corp', translation: 'الشركة' },
    ],
  },
  {
    id: 'custom',
    title: 'قاموسك المخصص',
    genre: 'لأي لعبة تختارها',
    entries: [],
  },
];

// Compact offline phrasebook for instant $0 translation without waiting for any API
const PHRASE_TRANSLATIONS: Record<string, Record<DialectId, string>> = {
  'step on the gas': {
    msa: 'اضغط على دواسة الوقود بسرعة',
    sudanese: 'أدّيها بنزين طوالي',
    egyptian: 'دوس بنزين على طول',
    qatari: 'ادعس بترول الحين',
    saudi: 'ادعس بنزين الحين',
  },
  'the cops are right behind us': {
    msa: 'الشرطة خلفنا مباشرة',
    sudanese: 'البوليس ورانا بالضبط',
    egyptian: 'البوليس ورانا بالضبط',
    qatari: 'الشرطة ورانا الحين',
    saudi: 'الشرطة ورانا بالضبط',
  },
  'watch out for that truck': {
    msa: 'انتبه من تلك الشاحنة',
    sudanese: 'حاسب اللوري داك',
    egyptian: 'خد بالك من النقل ده',
    qatari: 'انتبه من الشاحنة ذي',
    saudi: 'انتبه من التريلا ذيك',
  },
  'pull over the vehicle right now': {
    msa: 'أوقف المركبة الآن',
    sudanese: 'أقيف بالعربية على اليمين هسي',
    egyptian: 'اركن العربية دلوقتي',
    qatari: 'وقّف السيارة الحين',
    saudi: 'وقّف السيارة الحين',
  },
  'this is your final warning': {
    msa: 'هذا تحذيرك الأخير',
    sudanese: 'ده آخر كلام ليكم طوالي',
    egyptian: 'ده آخر تحذير ليكم',
    qatari: 'هذا آخر إنذار لكم',
    saudi: 'هذا آخر تحذير لكم',
  },
  'we almost crashed': {
    msa: 'كدنا أن نصطدم',
    sudanese: 'كنا حنخش في العمود',
    egyptian: 'كنا هنلبس في الحيط',
    qatari: 'كنا بندعم الحين',
    saudi: 'كنا بنصدم والله ستر',
  },
  'we lost them': {
    msa: 'لقد أضعناهم',
    sudanese: 'زغنا منهم خلاص',
    egyptian: 'خلّعنا منهم خلاص',
    qatari: 'فلتنا منهم خلاص',
    saudi: 'ضيعناهم خلاص',
  },
  'relax man': {
    msa: 'اهدأ يا صاح',
    sudanese: 'هدّي اللعب يا زول',
    egyptian: 'هدّي أعصابك يا عم',
    qatari: 'هدّ أعصابك يبه',
    saudi: 'روّق يا رجال',
  },
  'turn into the alley': {
    msa: 'انعطف نحو الزقاق',
    sudanese: 'لف طوالي جوه الزقاق',
    egyptian: 'ادخل في الحارة دي',
    qatari: 'لف في السكة ذي',
    saudi: 'لف مع الزاوية ذي',
  },
  'cover me': {
    msa: 'غطّني أثناء التحرك',
    sudanese: 'أمسك لي الضهر هسي',
    egyptian: 'غطّيني بسرعة',
    qatari: 'احمني الحين',
    saudi: 'غطّني الحين',
  },
  'follow me': {
    msa: 'اتبعني',
    sudanese: 'الحقني طوالي',
    egyptian: 'تعالى ورايا',
    qatari: 'امش وراي',
    saudi: 'الحقني بسرعة',
  },
  'get down': {
    msa: 'انبطح أرضاً',
    sudanese: 'أنزل واطي سريع',
    egyptian: 'انزل لتحت بسرعة',
    qatari: 'انزل تحت بسرعة',
    saudi: 'انزل تحت بسرعة',
  },
  'run': {
    msa: 'اهرب الآن',
    sudanese: 'أجري طوالي',
    egyptian: 'اجري بسرعة',
    qatari: 'اركض بسرعة',
    saudi: 'اهرب بسرعة',
  },
};

const WORD_GLOSSARY_MAP: Record<string, string> = {
  cops: 'البوليس',
  police: 'الشرطة',
  truck: 'اللوري',
  car: 'العربية',
  vehicle: 'العربية',
  drive: 'سوق',
  fast: 'سريع',
  faster: 'أسرع',
  stop: 'أقيف',
  wait: 'أصبر',
  hurry: 'أستعجل',
  now: 'هسي',
  right: 'يمين',
  left: 'يسار',
  behind: 'ورانا',
  ahead: 'قدامنا',
  watch: 'حاسب',
  out: 'بره',
  enemy: 'العدو',
  target: 'الهدف',
  mission: 'المهمة',
  safe: 'أمان',
  house: 'البيت',
  money: 'القروش',
  cash: 'القروش',
  plan: 'الخطة',
  alley: 'الزقاق',
  move: 'أتحرك',
  go: 'أمش',
  look: 'شوف',
  danger: 'خطر',
  help: 'الحقني',
  reload: 'عبّي السلاح',
  shoot: 'اضرب',
  hide: 'اختبي',
  leave: 'سيب المكان',
};

const CACHE_STORAGE_KEY = 'yalla_arabi_translation_cache_v1';
const memoryCache = new Map<string, string>();

function loadCache(): void {
  if (memoryCache.size > 0) return;
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') memoryCache.set(k, v);
    }
  } catch {
    // Ignore storage issues
  }
}

function saveCacheEntry(key: string, value: string): void {
  memoryCache.set(key, value);
  try {
    const entries = Array.from(memoryCache.entries()).slice(-180);
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore quota errors
  }
}

export function getTranslationCacheCount(): number {
  loadCache();
  return memoryCache.size;
}

export function clearTranslationCache(): void {
  memoryCache.clear();
  try {
    localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

const DIALECT_ADAPTER_RULES: Record<DialectId, [RegExp, string][]> = {
  msa: [],
  // Pure 100% Sudanese: zero Fusha leftovers, zero food/drink words, zero non-Allah swearing
  sudanese: [
    [/احترسوا|احترس|انتبهوا|انتبه/g, 'حاسب'],
    [/الشرطة/g, 'البوليس'],
    [/الآن/g, 'هسي'],
    [/بسرعة كبيرة|بسرعة أكبر|بسرعة|سريعاً|سريعا/g, 'طوالي'],
    [/مباشرةً|مباشرة/g, 'بالضبط'],
    [/المركبة|السيارة/g, 'العربية'],
    [/مركبة|سيارة/g, 'عربية'],
    [/الشاحنة/g, 'اللوري'],
    [/شاحنة/g, 'لوري'],
    [/النقود|المال|الأموال/g, 'القروش'],
    [/قادمة/g, 'جاية'],
    [/قادم/g, 'جاي'],
    [/توقفوا|توقف/g, 'أقيف'],
    [/اتبعني/g, 'الحقني'],
    [/اهربوا|اهرب/g, 'أجري'],
    [/انظروا|انظر/g, 'شوف'],
    [/انتظروا|انتظر/g, 'أصبر'],
    [/لا تقلقوا|لا تقلق/g, 'ما تشيل هم'],
    [/أعطني/g, 'أديني'],
    [/ماذا/g, 'شنو'],
    [/لماذا/g, 'ليه'],
    [/أين/g, 'وين'],
    [/كيف حالك/g, 'كيفنك'],
    [/جداً|جدا|كثيراً|كثيرا/g, 'شديد'],
    [/تلك|ذلك/g, 'داك'],
    [/هذا/g, 'ده'],
    [/هذه/g, 'دي'],
    [/الرجل/g, 'الزول'],
    [/الشخص/g, 'الزول'],
    [/الأمر|الموضوع/g, 'الشغلة'],
    [/اترك/g, 'فكك من'],
    [/هيا/g, 'يلا'],
    [/نعم/g, 'أي'],
    [/تحدث/g, 'اتكلم'],
  ],
  egyptian: [
    [/احترسوا|انتبهوا/g, 'خدوا بالكم'],
    [/احترس|انتبه/g, 'خد بالك'],
    [/الشرطة/g, 'البوليس'],
    [/الآن/g, 'دلوقتي'],
    [/المركبة|السيارة/g, 'العربية'],
    [/مركبة|سيارة/g, 'عربية'],
    [/الشاحنة/g, 'النقل'],
    [/النقود|المال/g, 'الفلوس'],
    [/ماذا/g, 'إيه'],
    [/لماذا/g, 'ليه'],
    [/أين/g, 'فين'],
    [/هذا/g, 'ده'],
    [/هذه/g, 'دي'],
    [/جداً|جدا/g, 'أوي'],
    [/توقف/g, 'اركن'],
    [/لا تقلق/g, 'ما تقلقش'],
    [/أعطني/g, 'إديني'],
    [/اتبعني/g, 'تعالى ورايا'],
    [/هيا/g, 'يلا'],
  ],
  qatari: [
    [/الآن/g, 'الحين'],
    [/ماذا/g, 'شنهو'],
    [/لماذا/g, 'ليش'],
    [/أين/g, 'وين'],
    [/جداً|جدا|كثيراً|كثيرا/g, 'وايد'],
    [/الرجل/g, 'الريال'],
    [/توقف/g, 'وقّف'],
    [/بسرعة أكبر|بسرعة/g, 'بسرعة'],
    [/اترك/g, 'خلّ عنك'],
    [/لا تقلق/g, 'لا تحاتي'],
  ],
  saudi: [
    [/الآن/g, 'الحين'],
    [/ماذا/g, 'وش'],
    [/لماذا/g, 'ليش'],
    [/أين/g, 'وين'],
    [/جداً|جدا|كثيراً|كثيرا/g, 'مرة'],
    [/السيارة/g, 'الموتر'],
    [/توقف/g, 'وقّف'],
    [/صديقي/g, 'خويي'],
    [/لا تقلق/g, 'لا تشيل هم'],
    [/انظر/g, 'شف'],
  ],
};

export function adaptArabicToDialect(arabicMsa: string, dialect: DialectId): string {
  if (dialect === 'msa') return arabicMsa;
  let result = arabicMsa;
  for (const [pattern, replacement] of DIALECT_ADAPTER_RULES[dialect]) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function translateLocallyByDialect(params: {
  text: string;
  dialect: DialectId;
  mode: ProfanityFilterMode;
  customFunnyWords: string[];
  customBlockedWords: string[];
  glossary?: CustomGlossaryEntry[];
}): {
  translatedArabic: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
  fromCache: boolean;
} {
  loadCache();
  const { text, dialect, mode, customFunnyWords, customBlockedWords, glossary = [] } = params;
  const cacheKey = `${dialect}|${mode}|${text.trim().toLowerCase()}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && glossary.length === 0) {
    return {
      translatedArabic: cached,
      replacedCount: 0,
      detectedCategories: [],
      fromCache: true,
    };
  }

  // Step 1: Profanity filtering first (keeps replacements clean in active dialect)
  const pool =
    dialect === 'sudanese' && customFunnyWords.length > 0
      ? customFunnyWords
      : Object.values(DIALECT_REPLACEMENTS[dialect]).flat();

  const filtered = filterAndTranslateText(text, mode, pool, customBlockedWords);
  let working = filtered.filteredText;

  // Step 2: Apply matching local phrasebook snippets (100% free & instant)
  const lower = working.toLowerCase();
  for (const [phrase, translations] of Object.entries(PHRASE_TRANSLATIONS)) {
    if (lower.includes(phrase)) {
      working = working.replace(
        new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
        translations[dialect]
      );
    }
  }

  // Step 3: Apply active game glossary
  for (const entry of glossary) {
    const term = entry.term.trim();
    const translation = entry.translation.trim();
    if (!term || !translation) continue;
    working = working.replace(
      new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
      translation
    );
  }

  // Step 4: Replace remaining common game tokens if sentence is still mostly English
  const englishCount = (working.match(/[a-zA-Z]{2,}/g) ?? []).length;
  if (englishCount > 0) {
    working = working.replace(/\b([a-zA-Z]+)\b/g, (word) => {
      const mapped = WORD_GLOSSARY_MAP[word.toLowerCase()];
      return mapped ?? word;
    });
  }

  if (glossary.length === 0) {
    saveCacheEntry(cacheKey, working);
  }

  return {
    translatedArabic: working,
    replacedCount: filtered.replacedCount,
    detectedCategories: filtered.detectedCategories,
    fromCache: false,
  };
}

export interface DialectPresetDialogue {
  speaker: string;
  english: string;
  base: Record<DialectId, string>;
  slots: { category: ProfanityCategory; rawTerm: string }[];
}

export const DIALECT_GAME_DIALOGUES: DialectPresetDialogue[] = [
  {
    speaker: 'السواق',
    english: 'Step on the gas, you idiot! The cops are right behind us, damn it!',
    base: {
      msa: 'اضغط على الوقود بسرعة {{SLOT_0}}! الشرطة خلفنا مباشرة، {{SLOT_1}}!',
      sudanese: 'أدّيها بنزين طوالي {{SLOT_0}}! البوليس ورانا بالضبط، {{SLOT_1}}!',
      egyptian: 'دوس بنزين على طول {{SLOT_0}}! البوليس ورانا بالضبط، {{SLOT_1}}!',
      qatari: 'ادعس بترول الحين {{SLOT_0}}! الشرطة ورانا الحين، {{SLOT_1}}!',
      saudi: 'ادعس بنزين الحين {{SLOT_0}}! الشرطة ورانا بالضبط، {{SLOT_1}}!',
    },
    slots: [
      { category: 'insults_profanity', rawTerm: 'idiot' },
      { category: 'anger_threats', rawTerm: 'damn it' },
    ],
  },
  {
    speaker: 'صاحبو في العربية',
    english: 'Forget that strip club deal, that guy is an asshole and the stash is bad!',
    base: {
      msa: 'انسَ صفقة {{SLOT_0}}، ذلك الرجل {{SLOT_1}} والبضاعة {{SLOT_2}}!',
      sudanese: 'فكك من شغلة {{SLOT_0}} دي، الزول داك طلع {{SLOT_1}} والشحنة طلعت {{SLOT_2}}!',
      egyptian: 'سيبك من حوار {{SLOT_0}} ده، الراجل ده طلع {{SLOT_1}} والشحنة طلعت {{SLOT_2}}!',
      qatari: 'خلّ عنك سالفة {{SLOT_0}}، الريال طلع {{SLOT_1}} والشحنة طلعت {{SLOT_2}}!',
      saudi: 'اترك عنك سالفة {{SLOT_0}}، الرجال طلع {{SLOT_1}} والشحنة طلعت {{SLOT_2}}!',
    },
    slots: [
      { category: 'sexual_explicit', rawTerm: 'strip club' },
      { category: 'insults_profanity', rawTerm: 'asshole' },
      { category: 'drugs_contraband', rawTerm: 'bad stash' },
    ],
  },
  {
    speaker: 'السواق',
    english: 'Watch out for that truck! Oh shit, we almost crashed, shut up!',
    base: {
      msa: 'انتبه من تلك الشاحنة! {{SLOT_0}}، كدنا نصطدم، {{SLOT_1}}!',
      sudanese: 'حاسب اللوري ده! {{SLOT_0}}، كنا حنخش في العمود، {{SLOT_1}}!',
      egyptian: 'خد بالك من النقل ده! {{SLOT_0}}، كنا هنلبس في الحيط، {{SLOT_1}}!',
      qatari: 'انتبه من الشاحنة ذي! {{SLOT_0}}، كنا بندعم الحين، {{SLOT_1}}!',
      saudi: 'انتبه من التريلا ذي! {{SLOT_0}}، كنا بنصدم، {{SLOT_1}}!',
    },
    slots: [
      { category: 'insults_profanity', rawTerm: 'oh shit' },
      { category: 'anger_threats', rawTerm: 'shut up' },
    ],
  },
  {
    speaker: 'راديو البوليس',
    english: 'Pull over the vehicle right now! This is your final warning.',
    base: {
      msa: 'أوقف المركبة على اليمين الآن! هذا تحذيرك الأخير.',
      sudanese: 'أقيف بالعربية على اليمين هسي! ده آخر كلام ليكم طوالي.',
      egyptian: 'اركن العربية على اليمين دلوقتي! ده آخر تحذير ليكم.',
      qatari: 'وقّف السيارة على اليمين الحين! هذا آخر إنذار لكم.',
      saudi: 'وقّف السيارة على اليمين الحين! هذا آخر تحذير لكم.',
    },
    slots: [],
  },
];

export function renderDialectPresetLine(
  item: DialectPresetDialogue,
  dialect: DialectId,
  mode: ProfanityFilterMode,
  customFunnyWords: string[]
): SubtitleLine {
  let replacedCount = 0;
  const detectedCategories = Array.from(new Set(item.slots.map((s) => s.category)));
  const template = item.base[dialect] ?? item.base.sudanese;

  const filteredArabic = template.replace(/\{\{SLOT_(\d+)\}\}/g, (_, idxStr: string) => {
    const slot = item.slots[Number(idxStr)];
    if (!slot) return '';
    if (mode === 'raw') return slot.rawTerm;
    if (mode === 'censored') {
      replacedCount += 1;
      return '****';
    }
    const pool = DIALECT_REPLACEMENTS[dialect][slot.category];
    const word =
      dialect === 'sudanese' && customFunnyWords.length > 0 && replacedCount % 3 === 1
        ? customFunnyWords[replacedCount % customFunnyWords.length]
        : pool[replacedCount % pool.length];
    replacedCount += 1;
    return word;
  });

  return {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    speaker: item.speaker,
    rawText: item.english,
    filteredArabic,
    replacedCount: mode === 'raw' ? 0 : replacedCount,
    detectedCategories: mode === 'raw' ? [] : detectedCategories,
    dialect,
    timestamp: new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }),
    translationSource: 'local',
  };
}
