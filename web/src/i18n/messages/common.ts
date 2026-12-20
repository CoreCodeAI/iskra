import { defineMessages } from "../define";

/** Shared UI: navigation, logo, language switcher, skip link, 404. */
const ru = {
  logoWord: "ИСКРА",
  homeAria: "Искра API — на главную",
  // The console's menu, by New API's module names (see lib/nav.ts). New API
  // names the modules; the words are ours, because the site has three languages
  // the console does not.
  nav: {
    home: "Главная",
    console: "Консоль",
    canvas: "Студия",
    pricing: "Цены",
    rankings: "Рейтинг",
    docs: "Документация",
    about: "О сервисе",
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
      home: "Home",
      console: "Console",
      canvas: "Studio",
      pricing: "Pricing",
      rankings: "Rankings",
      docs: "Docs",
      about: "About",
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
      home: "首页",
      console: "控制台",
      canvas: "创作台",
      pricing: "价格",
      rankings: "排行",
      docs: "文档",
      about: "关于",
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
