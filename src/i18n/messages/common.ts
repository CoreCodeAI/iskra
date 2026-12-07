import { defineMessages } from "../define";

/** Shared UI: navigation, logo, language switcher, skip link, 404. */
const ru = {
  logoWord: "ИСКРА",
  homeAria: "Искра API — на главную",
  nav: {
    models: "Модели",
    video: "Видео",
    pricing: "Цены",
    features: "Возможности",
    business: "Бизнесу",
    faq: "Вопросы",
  },
  login: "Войти",
  getKey: "Получить ключ",
  menu: "Меню",
  language: "Язык",
  skip: "К содержанию",
  notFound: {
    title: "Страница не найдена",
    text: "Похоже, эта искра погасла. Вернитесь на главную — там все нейросети на месте.",
    back: "На главную",
  },
};

export default defineMessages(ru, {
  en: {
    logoWord: "ISKRA",
    homeAria: "Iskra API — home",
    nav: {
      models: "Models",
      video: "Video",
      pricing: "Pricing",
      features: "Features",
      business: "Business",
      faq: "FAQ",
    },
    login: "Log in",
    getKey: "Get a key",
    menu: "Menu",
    language: "Language",
    skip: "Skip to content",
    notFound: {
      title: "Page not found",
      text: "Looks like this spark went out. Head back home — all the models are still there.",
      back: "Back to home",
    },
  },
  zh: {
    logoWord: "ISKRA",
    homeAria: "Iskra API — 返回首页",
    nav: {
      models: "模型",
      video: "视频",
      pricing: "价格",
      features: "功能",
      business: "企业",
      faq: "常见问题",
    },
    login: "登录",
    getKey: "获取密钥",
    menu: "菜单",
    language: "语言",
    skip: "跳到正文",
    notFound: {
      title: "页面不存在",
      text: "这点火花好像熄灭了。回到首页，所有模型都在那里。",
      back: "返回首页",
    },
  },
});
