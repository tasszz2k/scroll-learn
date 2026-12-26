// Curated phoneme -> mouth-shape video lookup for the PhonemeLab "Watch" tab.
//
// IMPORTANT: Curate by hand. Do NOT regenerate this from a model -- a wrong
// video id silently embeds the wrong (or worse: an unrelated) clip. American
// English only: the lab's IPA and audio are American. Every id comes from the
// Sounds American channel, except /ʊə/ (screen label /ʊr/), which that channel
// does not cover. Each id was checked with yt-dlp for channel, title and
// embed permission. To re-verify:
//
//   yt-dlp --skip-download \
//     --print "%(id)s|%(playable_in_embed)s|%(channel)s|%(title)s" <video url>
//
// Keys are the lab symbol ids. Video titles use the American spelling, so
// "/e/" is listed there as /ɛ/ and "/ɑː/" as /ɑ/.

export interface PhonemeVideo {
  provider: 'youtube';
  videoId: string;       // 11-char YouTube id
  start?: number;        // Seconds offset, optional
  credit: string;        // Channel name shown under the embed
}

const SA = 'Sounds American';
const SDVA = 'San Diego Voice and Accent';

export const PHONEME_VIDEOS: Record<string, PhonemeVideo> = {
  // ===== Vowels =====
  'iː': { provider: 'youtube', videoId: 'PIu5WDIco0I', credit: SA },
  'ɪ':  { provider: 'youtube', videoId: 'Ok_HG-0lNCA', credit: SA },
  'e':  { provider: 'youtube', videoId: 'OLG3cCLcNiI', credit: SA },
  'æ':  { provider: 'youtube', videoId: 'mynucZiy-Ug', credit: SA },
  'ʌ':  { provider: 'youtube', videoId: 'X1utTZqC3AI', credit: SA },
  'ə':  { provider: 'youtube', videoId: 'm1mDSUSwNls', credit: SA },
  'ɜː': { provider: 'youtube', videoId: '6ppOrwjvslc', credit: SA },
  'ɚ':  { provider: 'youtube', videoId: 'AzNRoSGBh44', credit: SA },
  'ɑːr': { provider: 'youtube', videoId: 'x6E2L2vLH78', credit: SA },
  'ɔːr': { provider: 'youtube', videoId: 'ZbDrxmP4_S4', credit: SA },
  't̬': { provider: 'youtube', videoId: '9b-UIkuwOdU', credit: SA },
  'ʔ':  { provider: 'youtube', videoId: 'Vabg-EUHOQk', credit: SA },
  'uː': { provider: 'youtube', videoId: 'lkM6CKBM2ns', credit: SA },
  'ʊ':  { provider: 'youtube', videoId: 'moLTR-dLQQY', credit: SA },
  'ɔː': { provider: 'youtube', videoId: 'pr_KAu-_Hmo', credit: SA },
  'ɑː': { provider: 'youtube', videoId: 'R5CY1UniS68', credit: SA },

  // ===== Diphthongs =====
  'eɪ': { provider: 'youtube', videoId: '0RXzfRcjk-s', credit: SA },
  'aɪ': { provider: 'youtube', videoId: '8uD-GuuSgyk', credit: SA },
  'ɔɪ': { provider: 'youtube', videoId: 'ZfjPBN22mK8', credit: SA },
  'aʊ': { provider: 'youtube', videoId: '-V690OA75bA', credit: SA },
  'oʊ': { provider: 'youtube', videoId: '4kPJLHiiGdU', credit: SA },
  'ɪə': { provider: 'youtube', videoId: 'X0bkG5ZfzH4', credit: SA },
  'eə': { provider: 'youtube', videoId: 'ZjurI7xtCjE', credit: SA },
  'ʊə': { provider: 'youtube', videoId: 'JEKYr4WRY88', credit: SDVA },

  // ===== Consonants - stops =====
  'p': { provider: 'youtube', videoId: 'V_n_rUKQSew', credit: SA },
  'b': { provider: 'youtube', videoId: 'LbCOXRz7Uf8', credit: SA },
  't': { provider: 'youtube', videoId: 'mLlotV_0dRI', credit: SA },
  'd': { provider: 'youtube', videoId: 'N73xPe0x79g', credit: SA },
  'k': { provider: 'youtube', videoId: 'zxrveu6yu6E', credit: SA },
  // Video titles use ASCII /g/; phonemes.ts uses script /ɡ/ (U+0261).
  'ɡ': { provider: 'youtube', videoId: 'vP5XKYvxe0Q', credit: SA },

  // ===== Consonants - fricatives =====
  'f': { provider: 'youtube', videoId: '05f62-73nrY', credit: SA },
  'v': { provider: 'youtube', videoId: 'U5Oro6v0klg', credit: SA },
  'θ': { provider: 'youtube', videoId: 'qC0l6GQZtM4', credit: SA },
  'ð': { provider: 'youtube', videoId: 'EZb_EWVCUoE', credit: SA },
  's': { provider: 'youtube', videoId: '6hWPXaPXrnQ', credit: SA },
  'z': { provider: 'youtube', videoId: 'ky7Jh9Bbjts', credit: SA },
  'ʃ': { provider: 'youtube', videoId: 'wINb4HFguck', credit: SA },
  'ʒ': { provider: 'youtube', videoId: 'k8ImSmVOSVA', credit: SA },
  'h': { provider: 'youtube', videoId: 'dV6At0g4n78', credit: SA },

  // ===== Consonants - affricates =====
  'tʃ': { provider: 'youtube', videoId: 'WoyI_omRpcw', credit: SA },
  'dʒ': { provider: 'youtube', videoId: 'zJJ3hhHtjtI', credit: SA },

  // ===== Consonants - nasals =====
  'm': { provider: 'youtube', videoId: 'tkiN8BsBEfA', credit: SA },
  'n': { provider: 'youtube', videoId: '1eyr7O4TFmI', credit: SA },
  'ŋ': { provider: 'youtube', videoId: '5xVq8T88oJw', credit: SA },

  // ===== Consonants - approximants =====
  'l': { provider: 'youtube', videoId: 'JamM8TgB_AA', credit: SA },
  'r': { provider: 'youtube', videoId: 'q5a2-KuHkBU', credit: SA },
  'j': { provider: 'youtube', videoId: '1G8SCotE2yg', credit: SA },
  'w': { provider: 'youtube', videoId: 'nMB5mX_PGHQ', credit: SA },
};

export function getPhonemeVideo(symbol: string): PhonemeVideo | undefined {
  return PHONEME_VIDEOS[symbol];
}
