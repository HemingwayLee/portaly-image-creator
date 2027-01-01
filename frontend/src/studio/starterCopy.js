/** Text a new donation image starts with, replaced when you or Claude write something better. */
const STARTER_COPY = {
  zh_TW: { headline: "謝謝你支持我的創作", body: "你的每一份支持，都讓我能繼續做喜歡的事。", cta: "請我喝杯咖啡" },
  zh_CN: { headline: "谢谢你支持我的创作", body: "你的每一份支持，都让我能继续做喜欢的事。", cta: "请我喝杯咖啡" },
  en: { headline: "Thank you for supporting my work", body: "Every bit of support helps me keep making what I love.", cta: "Buy me a coffee" },
  ja_JP: { headline: "活動を応援してください", body: "みなさんの応援が、創作を続ける力になります。", cta: "コーヒーをおごる" },
};

export const starterSettings = (language) => ({ language, ...STARTER_COPY[language] });

/** Settings for switching language: text still at its starting point switches too, anything you wrote stays. */
export function switchLanguage(settings, language) {
  const from = STARTER_COPY[settings.language];
  const unchanged = Object.keys(from).filter((key) => settings[key] === from[key]);
  return { language, ...Object.fromEntries(unchanged.map((key) => [key, STARTER_COPY[language][key]])) };
}
