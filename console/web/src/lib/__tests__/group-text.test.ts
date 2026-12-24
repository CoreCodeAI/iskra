/*
Copyright (C) 2026 Iskra API contributors (modifications of New API by QuantumNous)

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/
import i18next from "i18next";
import { describe, expect, test } from "vitest";

import en from "@/i18n/locales/en.json";
import fr from "@/i18n/locales/fr.json";
import ja from "@/i18n/locales/ja.json";
import ru from "@/i18n/locales/ru.json";
import vi from "@/i18n/locales/vi.json";
import zhTW from "@/i18n/locales/zh-TW.json";
import zhCN from "@/i18n/locales/zh.json";

import { groupText } from "../group-text";

// iskraapi.com's groups on 2026-12-21 (GET /api/pricing, usable_group): the
// name comes from CoreCode in Chinese, the description is written in Russian.
const GROUPS: [string, string][] = [
  ["Claude Cursor", "Реверс-прокси аккаунтов Cursor Team"],
  [
    "Claude 满血自建号池（仅限 CC）",
    "Собственный пул полноценных аккаунтов, высокий кэш, объём ограничен. Только для Claude Code (CLI и десктоп)",
  ],
  [
    "Claude(AWS Quick)",
    "Канал AWS Quick. Апстрим добавляет системный префикс Coding Assistant (~150K токенов), попадание в кэш около 80%. Подходит для коротких задач и диалогов",
  ],
  [
    "DeepSeek",
    "DeepSeek: deepseek-v4.1-flash, deepseek-v4-pro и deepseek-flash",
  ],
  ["GLM", "GLM (Zhipu): glm-5.4, glm-5.3, glm-5.3-flash и glm-5.3-flashx"],
  [
    "GPT",
    "GPT-6.2 / GPT-6.1 / GPT-6: Chat Completions и Responses, работает с Codex, CLI и SDK",
  ],
  ["GPT生图1-4K", "Генерация изображений GPT: 1K, 2K и 4K"],
  [
    "GPT（UltraFast）",
    "Полная линейка Codex со встроенным ultrafast без доплаты. Дистилляция запрещена",
  ],
  [
    "Gemini-Ultra",
    "Gemini 4 (neon / carbon / hydrogen) и Gemini 3.8 Flash. Рекомендуется в Claude Code; интерфейсов Codex / Responses лучше избегать — кэш почти не попадает",
  ],
  ["Grok", "Пул Grok: grok-4.5 / 4.6 / 4.7, совместим с интерфейсом OpenAI"],
  [
    "MiniMax",
    "MiniMax: MiniMax-M4, minimax-m3 и MiniMax-M3.1-Flash; у minimax-m3 ввод свыше 512K токенов тарифицируется по длинному контексту",
  ],
  [
    "Seedance视频",
    "Seedance: seedance-2.5-720p-fixed по фиксированной цене за вызов, seedance-2.5-480p и seedance-2.5-720p — посекундно",
  ],
  [
    "WAN3.0",
    "WAN 3.0: до 10 изображений, 5 видео и 5 аудио в референсах, 2–30 секунд, тарификация посекундно",
  ],
  ["auto", "Авто: группа подбирается по модели, доступны все группы"],
  [
    "渠道满血Claude （仅限CC）",
    "Пул полноценных аккаунтов через каналы; кэш и скорость зависят от апстрима. Только для Claude Code",
  ],
  [
    "渠道满血Claude(可外接)",
    "Пул полноценных аккаунтов через каналы; кэш и скорость зависят от апстрима. Подключается из любого клиента",
  ],
];

const LOCALES = { en, fr, ja, ru, vi, zhTW, zhCN };

async function reader(lng: keyof typeof LOCALES) {
  const instance = i18next.createInstance();
  await instance.init({
    lng,
    resources: { [lng]: LOCALES[lng] },
    nsSeparator: false,
    interpolation: { escapeValue: false },
  });
  return instance.t.bind(instance) as Parameters<typeof groupText>[0];
}

const STORED = /\p{Script=Han}/u;

describe("groupText", () => {
  test("a Russian reader sees Chinese group names in Russian", async () => {
    const t = await reader("ru");
    expect(groupText(t, "渠道满血Claude(可外接)")).toBe(
      "Claude Full, канал (любой клиент)",
    );
    expect(
      groupText(
        t,
        "DeepSeek: deepseek-v4.1-flash, deepseek-v4-pro и deepseek-flash",
      ),
    ).toBe("DeepSeek: deepseek-v4.1-flash, deepseek-v4-pro и deepseek-flash");
  });

  test("a Chinese reader sees Russian descriptions in Chinese", async () => {
    const t = await reader("zhCN");
    expect(
      groupText(
        t,
        "DeepSeek: deepseek-v4.1-flash, deepseek-v4-pro и deepseek-flash",
      ),
    ).toBe("DeepSeek：deepseek-v4.1-flash、deepseek-v4-pro 和 deepseek-flash");
    expect(groupText(t, "GPT生图1-4K")).toBe("GPT生图1-4K");
  });

  test("a description with full stops is found as one key", async () => {
    const t = await reader("en");
    expect(
      groupText(
        t,
        "Полная линейка Codex со встроенным ultrafast без доплаты. Дистилляция запрещена",
      ),
    ).toBe(
      "The full Codex range with built-in ultrafast at no extra charge. Distillation is prohibited",
    );
  });

  test("the vendor name and the self-hosted mark are translated", async () => {
    const en = await reader("en");
    expect(groupText(en, "智谱")).toBe("Zhipu");
    expect(en("自建")).toBe("Self-hosted");
    const ru = await reader("ru");
    expect(groupText(ru, "智谱")).toBe("Zhipu");
    expect(ru("自建")).toBe("Свой");
  });

  test("an ASCII group name is an identifier and stays as written", async () => {
    const t = await reader("ru");
    expect(groupText(t, "auto")).toBe("auto");
    expect(groupText(t, "default")).toBe("default");
  });

  // A stored text that comes back unchanged has no entry for that reader.
  test.each(["en", "fr", "ja", "vi", "zhTW"] as const)(
    "every iskraapi.com group is translated in %s",
    async (lng) => {
      const t = await reader(lng);
      for (const [name, description] of GROUPS) {
        if (STORED.test(name)) expect(groupText(t, name)).not.toBe(name);
        expect(groupText(t, description)).not.toBe(description);
      }
    },
  );

  test("every iskraapi.com description is translated in zhCN", async () => {
    const t = await reader("zhCN");
    for (const [, description] of GROUPS) {
      expect(groupText(t, description)).not.toBe(description);
    }
  });

  test("every iskraapi.com group name is translated in ru", async () => {
    const t = await reader("ru");
    for (const [name] of GROUPS) {
      if (STORED.test(name)) expect(groupText(t, name)).not.toBe(name);
    }
  });
});
