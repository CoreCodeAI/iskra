import { defineMessages } from "../define";

const ru = {
  eyebrow: "Для бизнеса",
  titleA: "Бухгалтерия скажет ",
  titleAccent: "спасибо.",
  sub: "Работаем как российский поставщик: договор, счёт и закрывающие документы. Никаких зарубежных карт и серых схем.",
  points: [
    { a: "Договор с российским юрлицом", b: "Оферта или договор с вашими реквизитами" },
    { a: "УПД каждый месяц", b: "По фактическому расходу, через ЭДО" },
    { a: "Оплата по счёту", b: "Безнал с НДС, зачисление в течение дня" },
    { a: "Лимиты для сотрудников", b: "Отдельные ключи и бюджеты по отделам" },
    { a: "SLA и выделенные мощности", b: "Для нагрузок от 1 млн запросов в месяц" },
  ],
  invoice: {
    kind: "Счёт на оплату",
    number: "№ 0142 от 06.12.2026",
    supplier: "Поставщик: ООО «Искра АПИ»",
    buyer: "Покупатель: ООО «Ваша компания»",
    rows: [
      { a: "Пополнение баланса API", b: "50 000,00" },
      { a: "в т.ч. НДС", b: "включён" },
      { a: "Документы", b: "УПД · ЭДО" },
    ],
    total: "Итого к оплате",
    totalValue: "50 000 ₽",
    stamp: "Оплачено",
    stampSub: "искра · api",
  },
};

export default defineMessages(ru, {
  en: {
    eyebrow: "For business",
    titleA: "Your accountant will ",
    titleAccent: "thank you.",
    sub: "We work as a Russian supplier: contract, invoice and closing documents. No foreign cards, no grey schemes.",
    points: [
      { a: "Contract with a Russian legal entity", b: "Public offer or a contract with your company details" },
      { a: "UPD every month", b: "Based on actual usage, via EDO e-document exchange" },
      { a: "Pay by invoice", b: "Bank transfer incl. VAT, credited within a day" },
      { a: "Limits for employees", b: "Separate keys and budgets per department" },
      { a: "SLA and dedicated capacity", b: "For workloads from 1M requests per month" },
    ],
    invoice: {
      kind: "Invoice for payment",
      number: "No. 0142 dated 06.12.2026",
      supplier: "Supplier: Iskra API LLC",
      buyer: "Buyer: Your Company LLC",
      rows: [
        { a: "API balance top-up", b: "50,000.00" },
        { a: "incl. VAT", b: "included" },
        { a: "Documents", b: "UPD · EDO" },
      ],
      total: "Total due",
      totalValue: "50,000 ₽",
      stamp: "Paid",
      stampSub: "iskra · api",
    },
  },
  zh: {
    eyebrow: "企业服务",
    titleA: "财务部门会",
    titleAccent: "感谢你。",
    sub: "我们以俄罗斯供应商身份合作：合同、发票与结算单据齐全。无需海外银行卡，没有灰色操作。",
    points: [
      { a: "与俄罗斯法人签约", b: "公开要约或按贵司信息签订合同" },
      { a: "每月提供 UPD", b: "按实际用量，通过 EDO 电子文档交换" },
      { a: "凭发票付款", b: "含增值税对公转账，一日内到账" },
      { a: "员工额度管理", b: "按部门分配独立密钥和预算" },
      { a: "SLA 与专属算力", b: "适用于每月 100 万次以上的请求量" },
    ],
    invoice: {
      kind: "付款发票",
      number: "编号 0142 · 2026.12.06",
      supplier: "供应商：Iskra API 有限责任公司",
      buyer: "购买方：贵公司",
      rows: [
        { a: "API 余额充值", b: "50,000.00" },
        { a: "其中增值税", b: "已含" },
        { a: "单据", b: "UPD · EDO" },
      ],
      total: "应付总额",
      totalValue: "50,000 ₽",
      stamp: "已付款",
      stampSub: "iskra · api",
    },
  },
});
