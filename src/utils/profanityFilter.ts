import { ProfanityCategory, ProfanityFilterMode, SubtitleLine } from '../types';

// Strictly 100% pure Sudanese dialect replacements.
// Zero Fusha, zero food/drink references, zero swearing by other than Allah.
export const SUDANESE_CATEGORY_REPLACEMENTS: Record<ProfanityCategory, string[]> = {
  sexual_explicit: [
    'كلام مراهقين',
    'موضوع مشفّر',
    'شغلة ساي ما بتنحكي',
    'دراما آخر الليل',
    'حركات أفلام قديمة',
    'كلام ما ليهو لازمة',
  ],
  insults_profanity: [
    'يا أبو راس يابس',
    'يا مكنة خربانة',
    'يا أبو المشاكل',
    'يا زول يا خفيف',
    'يا سلك مقطوع',
    'يا ود الناس',
  ],
  drugs_contraband: [
    'بنزين مغشوش',
    'دخان الشكمان',
    'بطاريات مضروبة',
    'زيت فرامل',
    'شحنة لساتك',
  ],
  anger_threats: [
    'المكيف فصل',
    'الشبكة وقعت',
    'العداد ضرب',
    'امشي اقعد في الضل',
    'هسي بنفصل ليك الواي فاي',
    'شغلة جايطة ساي',
  ],
};

export const DEFAULT_FUNNY_REPLACEMENTS: string[] = [
  'يا أبو راس يابس',
  'يا مكنة خربانة',
  'المكيف فصل',
  'الشبكة وقعت',
  'كلام مراهقين',
  'بنزين مغشوش',
  'بطاريات مضروبة',
  'يا أبو المشاكل',
  'امشي اقعد في الضل',
  'هسي بنفصل ليك الواي فاي',
  'العداد ضرب',
  'حركات أفلام قديمة',
];

export const CATEGORY_LABELS_AR: Record<ProfanityCategory, string> = {
  sexual_explicit: 'إيحاءات وألفاظ جنسية',
  insults_profanity: 'شتائم وسب',
  drugs_contraband: 'ممنوعات ومخدرات',
  anger_threats: 'انفعال وتهديد',
};

const CATEGORY_RULES: { category: ProfanityCategory; regex: RegExp }[] = [
  {
    category: 'insults_profanity',
    regex:
      /\b(son\s+of\s+a\s+bitch|motherfucker(?:s)?|piece\s+of\s+shit|what\s+the\s+fuck|holy\s+shit|dumbass(?:es)?|jackass(?:es)?|smartass(?:es)?|badass(?:es)?|fuck(?:ing|ed|er|ers|s|wit)?|mf|stfu|wtf|af|bullshit|bs|shit(?:ty|ting|head|s)?|bastard(?:s)?|cunt(?:s)?|douche(?:bag)?|idiot(?:s)?|moron(?:s)?|loser(?:s)?|scumbag|jerk(?:\s+off)?|prick|retard(?:ed)?|sob)\b|(?:يلعن|ابن الكلب|حمار|غبي|تافه|زفت|حقير|سافل|كلب|نذل|واطي)/gi,
  },
  {
    category: 'anger_threats',
    regex:
      /\b(go\s+to\s+hell|piss(?:ed)?\s*off|shut\s+up|kill\s+you|waste\s+him|screw\s+you|suck\s+it|piece\s+of\s+crap|god\s*damn(?:it)?|damn(?:it)?|hell|crap)\b|(?:تباً|لعنة|انقلع|اخرس)/gi,
  },
  {
    category: 'sexual_explicit',
    regex:
      /\b(one\s+night\s+stand|make\s+out|strip\s+club|sex(?:ual|y)?|porn(?:o|ography)?|nude(?:s)?|naked|strip(?:per)?|hooker(?:s)?|whore(?:s)?|slut(?:s|ty)?|hoe(?:s)?|pimp(?:ing)?|bitch(?:es|ing|y)?|cock(?:sucker)?|dick(?:head|s)?|pussy|tits|boobs|ass(?:hole|es)?|horny|bang(?:ing)?|screw(?:ed|ing)?|blowjob|nsfw|milf|thot|orgasm|erotic|prostitute|brothel)\b|(?:جنس|عاري|سكس|دعارة|عاهرة|مومس)/gi,
  },
  {
    category: 'drugs_contraband',
    regex:
      /\b(high\s+af|weed|cocaine|coke|meth|heroin|crack|joint|blunt|stoned|drunk|wasted|booze|vodka|whiskey|tequila|beer|liquor|dealer|cartel|dope|narcotics|pills|overdose|smuggle|stash)\b|(?:مخدرات|حشيش|خمر|كحول|سكران|كوكايين)/gi,
  },
];

export interface DialogueSlot {
  category: ProfanityCategory;
  rawTerm: string;
}

export interface PresetGameDialogue {
  speaker: string;
  english: string;
  arabicBase: string;
  slots: DialogueSlot[];
}

export const GTA_CHASE_DIALOGUES: PresetGameDialogue[] = [
  {
    speaker: 'السواق',
    english: 'Step on the gas, you idiot! The cops are right behind us, damn it!',
    arabicBase: 'أدّيها بنزين طوالي {{SLOT_0}}! البوليس ورانا بالضبط، {{SLOT_1}}!',
    slots: [
      { category: 'insults_profanity', rawTerm: 'يا idiot' },
      { category: 'anger_threats', rawTerm: 'damn it' },
    ],
  },
  {
    speaker: 'صاحبو في العربية',
    english: 'Forget that strip club deal, that guy is an asshole and the stash is bad!',
    arabicBase: 'فكك من شغلة {{SLOT_0}} دي، الزول داك طلع {{SLOT_1}} والشحنة طلعت {{SLOT_2}}!',
    slots: [
      { category: 'sexual_explicit', rawTerm: 'strip club' },
      { category: 'insults_profanity', rawTerm: 'asshole' },
      { category: 'drugs_contraband', rawTerm: 'bad stash' },
    ],
  },
  {
    speaker: 'السواق',
    english: 'Watch out for that truck! Oh shit, we almost crashed, shut up!',
    arabicBase: 'حاسب اللوري ده! {{SLOT_0}}، كنا حنخش في العمود، {{SLOT_1}}!',
    slots: [
      { category: 'insults_profanity', rawTerm: 'oh shit' },
      { category: 'anger_threats', rawTerm: 'shut up' },
    ],
  },
  {
    speaker: 'راديو البوليس',
    english: 'Pull over the vehicle right now! This is your final warning.',
    arabicBase: 'أقيف بالعربية على اليمين هسي! ده آخر كلام ليكم طوالي.',
    slots: [],
  },
  {
    speaker: 'صاحبو في العربية',
    english: 'This whole plan is bullshit! Drop the weed stash and turn into the alley!',
    arabicBase: 'الحكاية دي كلها {{SLOT_0}}! أجدع كيس {{SLOT_1}} ولف طوالي جوه الزقاق!',
    slots: [
      { category: 'insults_profanity', rawTerm: 'bullshit' },
      { category: 'drugs_contraband', rawTerm: 'weed' },
    ],
  },
  {
    speaker: 'السواق',
    english: 'Relax, man, we lost them. Let us park near the safe house and lay low.',
    arabicBase: 'هدّي اللعب يا زول، زغنا منهم خلاص. خلينا نقيف جنب البيت ونروّق البال.',
    slots: [],
  },
];

function getReplacementWord(
  mode: ProfanityFilterMode,
  category: ProfanityCategory,
  index: number,
  customFunnyWords: string[],
  rawMatch: string
): string {
  if (mode === 'raw') {
    return rawMatch;
  }
  if (mode === 'censored') {
    return '****';
  }

  const catPool = SUDANESE_CATEGORY_REPLACEMENTS[category];
  if (customFunnyWords.length > 0 && index % 3 === 1) {
    return customFunnyWords[index % customFunnyWords.length];
  }
  return catPool[index % catPool.length];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function filterAndTranslateText(
  inputText: string,
  mode: ProfanityFilterMode,
  customFunnyWords: string[],
  customBlockedWords: string[] = []
): {
  filteredText: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
} {
  if (mode === 'raw') {
    return {
      filteredText: inputText,
      replacedCount: 0,
      detectedCategories: [],
    };
  }

  let working = inputText;
  let replacedCount = 0;
  const detectedSet = new Set<ProfanityCategory>();

  for (const rule of CATEGORY_RULES) {
    working = working.replace(rule.regex, (matched) => {
      detectedSet.add(rule.category);
      const replacement = getReplacementWord(
        mode,
        rule.category,
        replacedCount,
        customFunnyWords,
        matched
      );
      replacedCount += 1;
      return replacement;
    });
  }

  const cleanedCustom = customBlockedWords
    .map((w) => w.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (cleanedCustom.length > 0) {
    const customPattern = new RegExp(
      cleanedCustom.map((w) => escapeRegExp(w)).join('|'),
      'gi'
    );
    working = working.replace(customPattern, (matched) => {
      detectedSet.add('insults_profanity');
      const replacement = getReplacementWord(
        mode,
        'insults_profanity',
        replacedCount,
        customFunnyWords,
        matched
      );
      replacedCount += 1;
      return replacement;
    });
  }

  return {
    filteredText: working,
    replacedCount,
    detectedCategories: Array.from(detectedSet),
  };
}

export function renderPresetDialogue(
  item: PresetGameDialogue,
  mode: ProfanityFilterMode,
  customFunnyWords: string[]
): SubtitleLine {
  let replacedCount = 0;
  const detectedCategories = Array.from(new Set(item.slots.map((s) => s.category)));

  const filteredArabic = item.arabicBase.replace(/\{\{SLOT_(\d+)\}\}/g, (_, idxStr: string) => {
    const slot = item.slots[Number(idxStr)];
    if (!slot) return '';
    if (mode === 'raw') {
      return slot.rawTerm;
    }
    const word = getReplacementWord(
      mode,
      slot.category,
      replacedCount,
      customFunnyWords,
      slot.rawTerm
    );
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
    timestamp: new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }),
  };
}
