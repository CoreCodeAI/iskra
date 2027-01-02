import { defineMessages } from "@/i18n/define";

/**
 * The video API guide at /docs/video. Only that page reads it, so it lives outside the site
 * dictionary that every page ships to the browser.
 *
 * Prices are the console's own in rubles (82 ₽ to a unit of balance), read from /api/pricing
 * on 2026-12-20, Kling on 2026-12-26, Wan on 2026-12-30, the 综合视频 group from
 * deploy/new-api/anchor-prices.json on 2027-01-02; the console's price page is the authority, and the page says so.
 */

type RefKind = "seedance25" | "fixed" | "seedance20" | "klingFrames" | "klingOmni" | "klingFirstFrame" | "kling40" | "kling45" | "wan30" | "textOnly"
  | "veo31" | "omni" | "omniWatermark" | "grokVideo" | "grokLite" | "museVideo";
/** One sellable model: its price in rubles (to `rubMax` when it depends on the request), whether per request, and its duration range. */
type Model = { name: string; rub: number; rubMax?: number; perRequest?: boolean; min: number; max: number; refs: RefKind };

export const videoGroups: { group: string; models: Model[] }[] = [
  {
    group: "Seedance视频",
    models: [
      { name: "seedance-2.5-480p", rub: 11, min: 5, max: 30, refs: "seedance25" },
      { name: "seedance-2.5-720p", rub: 24, min: 5, max: 30, refs: "seedance25" },
      { name: "seedance-2.5-720p-fixed", rub: 240, perRequest: true, min: 5, max: 30, refs: "fixed" },
      { name: "seedance-2.0-mini-480p", rub: 3.84, min: 4, max: 15, refs: "seedance20" },
      { name: "seedance-2.0-mini-720p", rub: 7.68, min: 4, max: 15, refs: "seedance20" },
      { name: "seedance-2.0-fast-480p", rub: 5.76, min: 4, max: 15, refs: "seedance20" },
      { name: "seedance-2.0-fast-720p", rub: 11.52, min: 4, max: 15, refs: "seedance20" },
    ],
  },
  {
    group: "Kling",
    models: [
      { name: "kling-3.0", rub: 8.54, rubMax: 42.68, min: 3, max: 15, refs: "klingFrames" },
      { name: "kling-3.0-omni", rub: 8.54, rubMax: 42.68, min: 3, max: 15, refs: "klingOmni" },
      { name: "kling-3.0-turbo", rub: 11.38, rubMax: 14.23, min: 3, max: 15, refs: "klingFirstFrame" },
      { name: "kling-4.0", rub: 8.54, rubMax: 49.79, min: 3, max: 30, refs: "kling40" },
      { name: "kling-4.5-preview", rub: 5.69, rubMax: 21.34, min: 3, max: 45, refs: "kling45" },
    ],
  },
  {
    group: "WAN",
    models: [
      { name: "wan-3.0-480p", rub: 4.27, min: 2, max: 30, refs: "wan30" },
      { name: "wan-3.0-720p", rub: 8.54, min: 2, max: 30, refs: "wan30" },
      { name: "wan-3.0-1080p", rub: 17.08, min: 2, max: 30, refs: "wan30" },
      { name: "wan-3.0-prime-480p", rub: 8.21, min: 2, max: 30, refs: "wan30" },
      { name: "wan-3.0-prime-720p", rub: 16.42, min: 2, max: 30, refs: "wan30" },
      { name: "wan-3.0-prime-1080p", rub: 32.52, min: 2, max: 30, refs: "wan30" },
      { name: "wan-happy-480p", rub: 4.27, min: 5, max: 15, refs: "textOnly" },
      { name: "wan-happy-720p", rub: 8.54, min: 5, max: 15, refs: "textOnly" },
      { name: "wan-happy-1080p", rub: 17.08, min: 5, max: 15, refs: "textOnly" },
      { name: "wan-happy-prime-480p", rub: 6.41, min: 5, max: 15, refs: "textOnly" },
      { name: "wan-happy-prime-720p", rub: 12.81, min: 5, max: 15, refs: "textOnly" },
      { name: "wan-happy-prime-1080p", rub: 25.61, min: 5, max: 15, refs: "textOnly" },
    ],
  },
  {
    group: "综合视频",
    models: [
      { name: "veo-3.1-lite", rub: 19.2, rubMax: 102.37, perRequest: true, min: 4, max: 8, refs: "veo31" },
      { name: "omni-1.2", rub: 2.23, rubMax: 20.02, min: 3, max: 15, refs: "omni" },
      { name: "omni-1.2-watermark", rub: 2.83, min: 3, max: 15, refs: "omniWatermark" },
      { name: "grok-video-1.0", rub: 4.8, rubMax: 6.72, min: 1, max: 15, refs: "grokVideo" },
      { name: "grok-imagine-video-1.5", rub: 7.68, rubMax: 24, min: 1, max: 15, refs: "grokVideo" },
      { name: "grok-imagine-video-1.5-lite", rub: 1.92, rubMax: 13.44, min: 1, max: 15, refs: "grokLite" },
      { name: "muse-video-2.0", rub: 8, min: 4, max: 30, refs: "museVideo" },
    ],
  },
];

/** The Python example, the same in every language; its comments and messages are English. */
export const pythonExample = (base: string) => `import os, time, requests

BASE = "${base}"
H = {"Authorization": f"Bearer {os.environ['ISKRA_API_KEY']}"}

class UnknownResult(Exception):
    """The submit result is unknown: do not resend; check the console's task log."""

def create_video(body: dict) -> str:
    # Sent once, never resent
    try:
        r = requests.post(f"{BASE}/videos", json=body, headers=H, timeout=180)
    except requests.RequestException as e:
        raise UnknownResult(f"no answer to the submit, result unknown, do not resend: {e}")
    try:
        data = r.json()
    except ValueError:
        raise UnknownResult(f"HTTP {r.status_code} without JSON, result unknown, do not resend")
    if r.status_code == 200 and data.get("id"):
        return data["id"]
    raise RuntimeError(f"not submitted (HTTP {r.status_code}): {data}")

def get_json(path: str) -> dict:
    # A GET is safe to retry
    for _ in range(10):
        try:
            r = requests.get(f"{BASE}{path}", headers=H, timeout=60)
            if r.status_code == 200:
                return r.json()
            if r.status_code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"HTTP {r.status_code}: {r.text}")
        except requests.RequestException:
            pass
        time.sleep(10)
    raise RuntimeError("polling keeps failing; poll the same id again later")

def wait_and_download(video_id: str, out_path: str) -> str:
    while True:
        t = get_json(f"/videos/{video_id}")
        if t["status"] == "completed":
            break
        if t["status"] == "failed":
            raise RuntimeError(f"generation failed (refunded): {t.get('error')}")
        time.sleep(20)
    for _ in range(6):
        try:
            with requests.get(f"{BASE}/videos/{video_id}/content", headers=H, timeout=600, stream=True) as r:
                if r.status_code == 200:
                    with open(out_path, "wb") as f:
                        for chunk in r.iter_content(1 << 20):
                            f.write(chunk)
                    return out_path
        except requests.RequestException:
            pass
        time.sleep(5)
    raise RuntimeError("download failed; download the same id again later")

if __name__ == "__main__":
    vid = create_video({
        "model": "seedance-2.5-480p",
        "prompt": "Northern lights over snowy mountains, slow fly-through",
        "duration": 5,
        "ratio": "16:9",
    })
    print("id:", vid)  # store it first
    print("saved:", wait_and_download(vid, "aurora.mp4"))`;

const ru = {
  title: "Генерация видео через API: Seedance, Kling, Wan и Veo | Искра API",
  description:
    "Видео через /v1/videos в Искра API: модели Seedance, Kling, Wan, Veo, Omni, Grok и Muse и цены в рублях, отправка, опрос и скачивание, как не отправить задачу дважды, коды ошибок и полный пример на Python. Страницу можно целиком отдать ИИ.",
  eyebrow: "Документация · Видео",
  h1: "Генерация видео",
  updated: "Обновлено 2 января 2027",
  lead:
    "Видео создаётся через /v1/videos: в группе Seedance视频 модели Seedance 2.5 и 2.0, в группе Kling — Kling 3.0, 4.0 и 4.5 Preview, в группе WAN — Wan 3.0 и Wan Happy, в группе 综合视频 («Видео, разные модели») — Veo 3.1 Lite, Omni 1.2, Grok и Muse. Это асинхронная задача: отправить, опрашивать статус, скачать mp4.",
  facts: {
    base: "Адрес API",
    endpoints: "Методы",
    endpointsValue: "отправка POST /v1/videos, статус GET /v1/videos/{id}, файл GET /v1/videos/{id}/content",
    key: "Ключ",
    keyValue: "заголовок Authorization: Bearer sk-ваш-ключ; группа ключа — Seedance视频, Kling, WAN, 综合视频 или auto",
    price: "Цена",
    priceValue: "за секунду или за запрос, см. таблицу; действующие цены — на странице",
    priceLink: "«Цены»",
    ai: "Для ИИ",
    aiValue: "Эту страницу можно целиком отдать ИИ, чтобы он написал интеграцию: дайте ему ссылку или скопируйте текст.",
  },
  forAi: {
    title: "Что сказать ИИ вместе со страницей",
    intro: "С этими правилами код не отправит задачу второй раз после таймаута и не спишет деньги дважды:",
    prompt: `Напиши интеграцию по странице «Генерация видео» Искра API и соблюдай правила:
1. Авторизация: Authorization: Bearer <ключ>; ключ читать из переменной окружения ISKRA_API_KEY,
   в код не вписывать.
2. Процесс асинхронный: POST /v1/videos → сохранить id из ответа → каждые 15–30 секунд
   GET /v1/videos/{id}, пока status не станет completed или failed → при completed скачать mp4
   через GET /v1/videos/{id}/content.
3. Никогда не повторять отправку автоматически. Таймаут, обрыв связи или пустой ответ —
   результат неизвестен: сообщи мне и не отправляй снова. Задача точно не отправлена,
   только если пришёл 4xx с JSON-ошибкой.
4. Опрос и скачивание (GET) можно повторять.
5. Длительность, разрешение и референсы у моделей разные — проверяй по таблице моделей до отправки.
6. При ошибке покажи мне HTTP-код и текст ошибки как есть.`,
  },
  models: {
    title: "Модели и цены",
    note: "У Seedance и Wan разрешение входит в имя модели. У Kling его задаёт resolution: 720p, 1080p или 4k (kling-3.0-turbo — без 4k, kling-4.5-preview — 480p или 1080p). В группе 综合视频 его тоже задаёт resolution, по умолчанию 720p: veo-3.1-lite — 720p, 1080p, 4k; omni-1.2 — 360p, 720p, 1080p, 4k; omni-1.2-watermark — 720p, 1080p; grok-video-1.0 — 480p, 720p; grok-imagine-video-1.5 и -lite — 480p, 720p, 1080p; muse-video-2.0 — 720p. На видео omni-1.2-watermark виден водяной знак.",
    head: ["Модель", "Цена", "Длительность", "Референсы"],
    groupSuffix: "или auto",
    perSecond: "₽ / с",
    perRequest: "₽ за запрос",
    seconds: (min: number, max: number) => `${min}–${max} с`,
    refs: {
      seedance25: "изображения, видео и аудио по ссылке",
      fixed: "до 30 изображений, 10 видео, 10 аудио",
      seedance20: "до 4 изображений; без видео, аудио и кадров",
      klingFrames: "первый и последний кадр",
      klingOmni: "до 7 изображений, 1 видео; или кадры",
      klingFirstFrame: "первый кадр",
      kling40: "до 10 изображений, 5 видео; или кадры",
      kling45: "до 9 изображений; или кадры",
      wan30: "до 10 изображений, 5 аудио; или кадры",
      textOnly: "только текст в видео",
      veo31: "до 3 изображений (только 8 с); или первый и последний кадр",
      omni: "до 7 изображений; или кадры (с последним кадром до 10 с)",
      omniWatermark: "до 6 изображений; без кадров",
      grokVideo: "до 7 изображений; или первый кадр",
      grokLite: "первый кадр",
      museVideo: "до 20 изображений, 5 аудио; или кадры",
    } satisfies Record<RefKind, string>,
    after: [
      "Посекундная модель стоит «цена × запрошенные секунды»: 5 секунд seedance-2.5-480p — 11 × 5 = 55 ₽. Модель «за запрос» стоит одинаково при любой длительности. Сумма резервируется при отправке, за неудачную задачу она возвращается. Референсы Seedance и Wan 3.0 ничего не стоят сверху. У Kling цена зависит от разрешения, звука и референсного видео; kling-4.0 с таким видео оплачивается и за его секунды, точная сумма известна после генерации. В группе 综合视频 цена зависит только от разрешения, референсы входят в неё; veo-3.1-lite стоит одинаково за 4, 6 и 8 секунд.",
      "У моделей Grok есть свои ограничения: grok-video-1.0 с референсами — до 10 секунд; grok-imagine-video-1.5 в 1080p — 6, 10, 12 или 15 секунд и без референсов.",
      "Без duration ролик длится 5 секунд (у veo-3.1-lite — 8), без ratio — 16:9. Длительность, формат или число референсов вне таблицы отклоняются при отправке (HTTP 400), деньги не списываются.",
    ],
    keysLink: "Создать ключ",
  },
  flow: {
    title: "Как это работает",
    step1: "1. Отправьте задачу. В ответе id задачи и статус queued:",
    step1After: "Сохраните id, прежде чем начать опрос.",
    step2: "2. Раз в 15–30 секунд запрашивайте статус, пока он не станет completed или failed:",
    step3: "3. Скачайте mp4:",
    timing: "Ролик готовится несколько минут. Не опрашивайте слишком часто и не держите одно соединение открытым всё это время.",
    prompt: "Северное сияние над заснеженными горами, медленный пролёт камеры",
  },
  submit: {
    title: "Отправлена ли задача?",
    intro:
      "Видео начинает генерироваться — и оплачиваться — сразу после приёма. Таймаут не означает ошибку, а повторная отправка может создать два ролика и списать деньги дважды. Ключа идемпотентности нет, дубли не отсекаются, поэтому читайте ответ так:",
    head: ["Что пришло", "Что это значит", "Что делать"],
    rows: [
      ["HTTP 200 с id", "Отправлена", "Сохраните id и опрашивайте"],
      ["HTTP 400, 401, 403, 404, 429 с JSON-ошибкой", "Отклонена: не отправлена, не списано", "Исправьте параметры или ключ либо пополните баланс, см. «Ошибки». После 429 подождите 30 секунд"],
      ["Таймаут, обрыв, пустой ответ, 5xx без понятного текста", "Неизвестно", "Не отправляйте снова. Сначала найдите задачу в консоли: «Журнал использования» → «Задачи»"],
    ] as [string, string, string][],
    logLink: "Журнал задач",
  },
  status: {
    title: "Статус задачи",
    failedNote: "У неудачной задачи причина в error:",
    head: ["status", "Значение", "Что делать"],
    rows: [
      ["queued", "В очереди", "Спросить снова через 15–30 секунд"],
      ["in_progress", "Генерируется; progress — от 0 до 100", "Спросить снова через 15–30 секунд"],
      ["completed", "Готово", "Скачать"],
      ["failed", "Ошибка; резерв возвращён", "Поменять промпт или параметры и отправить заново"],
    ] as [string, string, string][],
    owner: "Задачу можно опрашивать и скачивать любым ключом того же аккаунта; другой аккаунт получит 404.",
  },
  download: {
    title: "Скачивание",
    text:
      "GET /v1/videos/{id}/content отдаёт mp4. Искра не хранит копию: файл берётся у генератора и передаётся вам, поэтому скачать его можно, пока генератор его хранит — у некоторых моделей 24 часа. Скачайте ролик сразу после completed и сохраните у себя.",
    points: [
      "Заголовок Range передаётся генератору, и curl -C - может докачивать, но не каждый генератор отдаёт файл частями.",
      "Скачивание незавершённой задачи вернёт 400.",
      "Неудачное скачивание (502, 503) можно повторять — второй раз ничего не списывается.",
    ],
  },
  params: {
    title: "Параметры запроса",
    intro: "Тело — JSON. Незнакомые поля отбрасываются; поле, которое модель не поддерживает (например, изображение для kling-3.0), отклоняется.",
    head: ["Параметр", "Описание"],
    rows: [
      ["model", "Обязателен, см. таблицу моделей"],
      ["prompt", "Промпт. Обязателен для текста в видео, а у Seedance 2.0, Kling, Wan Happy и моделей группы 综合视频 — всегда"],
      ["duration", "Целые секунды, по умолчанию 5, у veo-3.1-lite — 8; можно и seconds. Диапазон — в таблице, у veo-3.1-lite только 4, 6 или 8"],
      ["ratio", "Формат кадра, по умолчанию 16:9. Все модели принимают 16:9 и 9:16, все, кроме Veo и Omni, — 1:1, большинство ещё 4:3, 3:4 и 21:9. В группе 综合视频 для вертикального первого кадра передайте 9:16; неподдерживаемый формат отклоняется"],
      ["resolution", "Seedance и Wan: можно не передавать, иначе должно совпадать с именем модели. Kling: выбирает разрешение и цену; по умолчанию 720p, у kling-4.0 и kling-4.5-preview — 1080p. Группа 综合视频: выбирает разрешение и цену, по умолчанию 720p"],
      ["generate_audio", "Только kling-3.0 и kling-3.0-omni: true — со звуком и по цене со звуком; по умолчанию false"],
      ["first_frame, last_frame", "Kling, Wan 3.0 и группа 综合视频, если в таблице указаны кадры: URL первого и последнего кадра; не сочетаются с референсами"],
      ["reference_images", "Массив изображений: строки-URL или {\"image_url\": …}"],
      ["reference_videos", "Массив видео: {\"video_url\": …}"],
      ["reference_audios", "Массив аудио: {\"audio_url\": …}"],
    ] as [string, string][],
    after: "Одна отправка — один ролик; для нескольких отправляйте несколько раз.",
  },
  media: {
    title: "Изображения, видео и аудио",
    text:
      "Передавайте референсы ссылками HTTPS, которые можно скачать напрямую из интернета. Подписанная временная ссылка подойдёт, если она действует всё время, пока задача в очереди и генерируется. Файлы и base64 data: URL Искра пока не принимает — разместите файл в своём хранилище и передайте ссылку. Сами параметры можно отправлять как JSON или как форму multipart/form-data без файлов.",
  },
  errors: {
    title: "Ошибки",
    intro: "Ошибка приходит в JSON, причина — в message (или error.message).",
    head: ["HTTP", "Причина", "Что делать"],
    rows: [
      ["400", "Неверный параметр: длительность, формат, разрешение, число или вид референсов вне возможностей модели, нет промпта", "Исправить по тексту ошибки; ничего не отправлено и не списано"],
      ["401", "Ключ неверный или удалён", "Проверить ключ"],
      ["403", "Недостаточно средств, или ключу недоступна модель", "Пополнить баланс или взять ключ группы Seedance视频, Kling, WAN, 综合视频 или auto"],
      ["404", "При отправке: в группе ключа нет модели. При опросе: задачи нет или она чужая", "Проверить имя модели и группу; опрашивать тем же аккаунтом"],
      ["429", "Слишком много запросов", "Подождать 30 секунд и больше"],
      ["5xx", "При отправке: генератор недоступен. При опросе и скачивании: не удалось связаться с генератором", "Отправку — сначала проверить в журнале задач; опрос и скачивание — повторить через несколько секунд"],
    ] as [string, string, string][],
  },
  python: { title: "Полный пример на Python", intro: "Отправляет один раз, повторяет только опрос и скачивание:" },
  resell: {
    title: "Если вы перепродаёте видео своим пользователям",
    items: [
      ["Формат как у видео-API OpenAI.", "Задача — id, статусы queued, in_progress, completed и failed, файл — GET /v1/videos/{id}/content. Поля ваших пользователей переводите в параметры выше."],
      ["Храните соответствие.", "Сохраняйте «ваш id задачи → id в Искре» и опрашивайте по нему."],
      ["Никогда не повторяйте отправку.", "Повтор вашего пользователя после таймаута не превращайте во второй POST /v1/videos."],
      ["Берите оплату после completed.", "За failed Искра возвращает деньги — не берите их и с пользователя."],
      ["Храните ролики сами.", "Для скачивания нужен ваш ключ — не отдавайте пользователям ни ключ, ни адрес скачивания. Скачайте файл и дайте свою ссылку."],
      ["Держите темп.", "Опрашивайте каждую задачу раз в 15–30 секунд, останавливайтесь на completed или failed, после 429 ждите 30 секунд."],
    ] as [string, string][],
  },
  faq: {
    title: "Частые вопросы",
    items: [
      ["Отправка ушла в таймаут. Отправить снова?", "Нет. Сначала найдите задачу в журнале задач консоли: повторная отправка оплачивается как новая задача."],
      ["Списываются ли деньги за неудачную задачу?", "Нет. Резерв, сделанный при отправке, возвращается."],
      ["Референсы стоят дороже?", "У Seedance, Wan 3.0 и группы 综合视频 нет. У kling-3.0-omni и kling-4.0 референсное видео меняет цену."],
      ["«Модель не найдена» или «нет доступного канала»", "В группе ключа нет этой модели. Для Seedance нужен ключ группы Seedance视频 или auto, для Kling — Kling или auto, для Wan — WAN или auto, для Veo, Omni, Grok и Muse — 综合视频 или auto."],
      ["Компьютер отключился после отправки. Что делать?", "Если id уже получен, ролик продолжает генерироваться. Вернитесь и опросите его по id; не отправляйте заново."],
    ] as [string, string][],
  },
};

export default defineMessages(ru, {
  en: {
    title: "Video generation API: Seedance, Kling, Wan and Veo | Iskra API",
    description:
      "Video through /v1/videos on Iskra API: Seedance, Kling, Wan, Veo, Omni, Grok and Muse models with ruble prices, submit, poll and download, how to avoid a duplicate submission, errors, and a complete Python example. Written to hand to an AI.",
    eyebrow: "Docs · Video",
    h1: "Video generation",
    updated: "Updated January 2, 2027",
    lead:
      "Video is made through /v1/videos: the Seedance视频 group has Seedance 2.5 and 2.0, the Kling group has Kling 3.0, 4.0 and 4.5 Preview, the WAN group has Wan 3.0 and Wan Happy, the 综合视频 group (mixed video models) has Veo 3.1 Lite, Omni 1.2, Grok and Muse. It is an asynchronous task: submit it, poll its status, download the mp4.",
    facts: {
      base: "Base URL",
      endpoints: "Endpoints",
      endpointsValue: "submit POST /v1/videos, poll GET /v1/videos/{id}, download GET /v1/videos/{id}/content",
      key: "Key",
      keyValue: "header Authorization: Bearer sk-your-key; the key's group is Seedance视频, Kling, WAN, 综合视频 or auto",
      price: "Price",
      priceValue: "per second or per request, see the table; current prices are on the",
      priceLink: "Pricing page",
      ai: "For an AI",
      aiValue: "Hand this whole page to an AI to write the integration: give it the link or copy the text.",
    },
    forAi: {
      title: "What to tell the AI with the page",
      intro: "With these rules the code never submits a task twice after a timeout and is never billed twice:",
      prompt: `Write the integration from Iskra API's "Video generation" page, and follow these rules:
1. Authenticate with Authorization: Bearer <key>, reading the key from the ISKRA_API_KEY
   environment variable. Never put the key in code.
2. The flow is asynchronous: POST /v1/videos → store the id in the response → GET /v1/videos/{id}
   every 15–30 seconds until status is completed or failed → on completed, download the mp4
   with GET /v1/videos/{id}/content.
3. Never resend a submit request automatically. A timeout, a dropped connection or an empty
   response means the result is unknown: report it to me and do not resend. Only a 4xx with a
   JSON error means the task was not submitted.
4. Polls and downloads (GET) are safe to retry.
5. Duration, resolution and reference limits differ by model: check them against the model
   table before submitting.
6. On an error, show me the HTTP status and the error message as returned.`,
    },
    models: {
      title: "Models and prices",
      note: "Seedance and Wan name the resolution in the model. Kling takes it from resolution: 720p, 1080p or 4k (no 4k on kling-3.0-turbo; 480p or 1080p on kling-4.5-preview). The 综合视频 group takes it from resolution too, 720p by default: veo-3.1-lite has 720p, 1080p and 4k; omni-1.2 has 360p, 720p, 1080p and 4k; omni-1.2-watermark has 720p and 1080p; grok-video-1.0 has 480p and 720p; grok-imagine-video-1.5 and -lite have 480p, 720p and 1080p; muse-video-2.0 has 720p. Videos from omni-1.2-watermark carry a visible watermark.",
      head: ["Model", "Price", "Duration", "References"],
      groupSuffix: "or auto",
      perSecond: "₽ / s",
      perRequest: "₽ per request",
      seconds: (min: number, max: number) => `${min}–${max} s`,
      refs: {
        seedance25: "images, videos and audios by URL",
        fixed: "up to 30 images, 10 videos, 10 audios",
        seedance20: "up to 4 images; no video, audio or frames",
        klingFrames: "first and last frame",
        klingOmni: "up to 7 images, 1 video; or frames",
        klingFirstFrame: "first frame",
        kling40: "up to 10 images, 5 videos; or frames",
        kling45: "up to 9 images; or frames",
        wan30: "up to 10 images, 5 audios; or frames",
        textOnly: "text to video only",
        veo31: "up to 3 images (8 s only); or first and last frame",
        omni: "up to 7 images; or frames (up to 10 s with a last frame)",
        omniWatermark: "up to 6 images; no frames",
        grokVideo: "up to 7 images; or first frame",
        grokLite: "first frame",
        museVideo: "up to 20 images, 5 audios; or frames",
      },
      after: [
        "A per-second model costs the price times the seconds requested: 5 seconds of seedance-2.5-480p is 11 × 5 = 55 ₽. A per-request model costs the same whatever the duration. The cost is reserved on submission and refunded if the task fails. Seedance and Wan 3.0 references cost nothing extra. Kling's price depends on resolution, sound and a reference video; kling-4.0 with one also bills that video's seconds, and the exact sum is known once it finishes. In the 综合视频 group the price depends on resolution alone and references are included; veo-3.1-lite costs the same for 4, 6 and 8 seconds.",
        "The Grok models have limits of their own: grok-video-1.0 with references runs up to 10 seconds; grok-imagine-video-1.5 at 1080p takes 6, 10, 12 or 15 seconds and no references.",
        "Without duration a video is 5 seconds long (8 on veo-3.1-lite), without ratio it is 16:9. A duration, ratio or reference count outside the table is refused at submission (HTTP 400) and nothing is charged.",
      ],
      keysLink: "Create a key",
    },
    flow: {
      title: "The flow",
      step1: "1. Submit the task. The response carries the task id with status queued:",
      step1After: "Store the id before you start polling.",
      step2: "2. Poll every 15 to 30 seconds until status is completed or failed:",
      step3: "3. Download the mp4:",
      timing: "A video takes minutes. Do not poll too often, and do not hold one connection open for those minutes.",
      prompt: "Northern lights over snowy mountains, slow fly-through",
    },
    submit: {
      title: "Was the task submitted?",
      intro:
        "A video starts generating, and is billed, the moment it is accepted. A timeout is not a failure, and resending can make two videos and bill both. There is no idempotency key and no deduplication, so read the response like this:",
      head: ["You got", "Meaning", "What to do"],
      rows: [
        ["HTTP 200 with an id", "Submitted", "Store the id and poll"],
        ["HTTP 400, 401, 403, 404, 429 with a JSON error", "Refused: not submitted, not charged", "Fix the parameters or the key, or top up; see Errors. After a 429 wait 30 seconds"],
        ["A timeout, a dropped connection, an empty response, a 5xx with no clear message", "Unknown", "Do not resend. Look for the task in the console first: Usage logs → Tasks"],
      ],
      logLink: "Task log",
    },
    status: {
      title: "Polling",
      failedNote: "A failed task carries the reason in error:",
      head: ["status", "Meaning", "What to do"],
      rows: [
        ["queued", "Waiting in line", "Poll again in 15 to 30 seconds"],
        ["in_progress", "Generating; progress runs from 0 to 100", "Poll again in 15 to 30 seconds"],
        ["completed", "Done", "Download it"],
        ["failed", "Failed; the reserve is refunded", "Change the prompt or parameters and submit again"],
      ],
      owner: "Any key of the submitting account can poll and download a task; another account gets a 404.",
    },
    download: {
      title: "Downloading",
      text:
        "GET /v1/videos/{id}/content returns the mp4. Iskra keeps no copy: it fetches the file from the generator and passes it on, so a video can be downloaded only while the generator keeps it, for some models 24 hours. Download it once it completes and store it yourself.",
      points: [
        "A Range header is passed on to the generator, so curl -C - can resume, though not every generator serves ranges.",
        "Downloading a task that has not completed returns 400.",
        "Retry a failed download (502, 503); a download is never billed again.",
      ],
    },
    params: {
      title: "Request parameters",
      intro: "The body is JSON. Unknown fields are dropped; a field the model cannot serve, such as an image for kling-3.0, is refused.",
      head: ["Parameter", "Description"],
      rows: [
        ["model", "Required; see the model table"],
        ["prompt", "The prompt. Required for text to video, and always on Seedance 2.0, Kling, Wan Happy and the 综合视频 group"],
        ["duration", "Whole seconds, default 5, or 8 on veo-3.1-lite; seconds also works. The range is in the table; veo-3.1-lite takes only 4, 6 or 8"],
        ["ratio", "Aspect ratio, default 16:9. Every model takes 16:9 and 9:16, all but Veo and Omni take 1:1, and most also 4:3, 3:4 and 21:9. In the 综合视频 group, send 9:16 with a portrait first frame; a ratio the model does not take is refused"],
        ["resolution", "Seedance and Wan: optional; if sent, it must match the model name. Kling: picks the resolution and the price; 720p by default, 1080p on kling-4.0 and kling-4.5-preview. The 综合视频 group: picks the resolution and the price, 720p by default"],
        ["generate_audio", "Only kling-3.0 and kling-3.0-omni: true adds sound at the price with sound; false by default"],
        ["first_frame, last_frame", "Kling, Wan 3.0 and the 综合视频 models whose table row lists frames: URLs of the first and last frame; not combined with references"],
        ["reference_images", "An array of images: URL strings or {\"image_url\": …}"],
        ["reference_videos", "An array of videos: {\"video_url\": …}"],
        ["reference_audios", "An array of audios: {\"audio_url\": …}"],
      ],
      after: "Each submission makes one video; submit again for more.",
    },
    media: {
      title: "Image, video and audio inputs",
      text:
        "Pass references as HTTPS links that anyone can download directly. A signed, expiring link works if it stays valid while the task queues and generates. Iskra does not yet take files or base64 data: URLs: host the file in your own storage and pass its link. The parameters themselves can be sent as JSON or as a multipart/form-data form without files.",
    },
    errors: {
      title: "Errors",
      intro: "An error response is JSON whose message (or error.message) gives the reason.",
      head: ["HTTP", "Cause", "What to do"],
      rows: [
        ["400", "A bad parameter: a duration, ratio, resolution, reference count or kind the model does not take, or a missing prompt", "Fix it from the message; nothing was submitted or charged"],
        ["401", "The key is wrong or deleted", "Check the key"],
        ["403", "Insufficient balance, or the key may not use the model", "Top up, or use a key in Seedance视频, Kling, WAN, 综合视频 or auto"],
        ["404", "On submit: the key's group does not have the model. On poll: no such task, or another account's", "Check the model name and group; poll with the same account"],
        ["429", "Too many requests", "Wait 30 seconds or more"],
        ["5xx", "On submit: the generator is unavailable. On poll or download: the generator could not be reached", "For a submit, check the task log first; retry a poll or download after a few seconds"],
      ],
    },
    python: { title: "A complete Python example", intro: "It submits once and retries only polls and downloads:" },
    resell: {
      title: "If you resell video to your own users",
      items: [
        ["The format follows OpenAI's video API.", "The task is id, the statuses are queued, in_progress, completed and failed, and the file is at GET /v1/videos/{id}/content. Map your users' fields onto the parameters above."],
        ["Keep the mapping.", "Store \"your task id → Iskra's id\" and poll with it."],
        ["Never retry a submit.", "Do not turn your user's retry after a timeout into a second POST /v1/videos."],
        ["Charge on completed.", "Iskra refunds a failed task; do not charge your user for one either."],
        ["Store videos yourself.", "A download needs your key: never hand your users the key or the download URL. Download the file and give them your own link."],
        ["Keep the pace.", "Poll each task every 15 to 30 seconds, stop on completed or failed, and wait 30 seconds after a 429."],
      ],
    },
    faq: {
      title: "FAQ",
      items: [
        ["The submit timed out. Should I send it again?", "No. Look for the task in the console's task log first; submitting again bills a new task."],
        ["Am I charged for a failed task?", "No. The reserve made on submission is refunded."],
        ["Do references cost extra?", "Not on Seedance, Wan 3.0 or the 综合视频 group. On kling-3.0-omni and kling-4.0 a reference video changes the price."],
        ["\"Model not found\" or \"no available channel\"", "The key's group does not have the model. Seedance needs a key in Seedance视频 or auto, Kling a key in Kling or auto, Wan a key in WAN or auto, and Veo, Omni, Grok and Muse a key in 综合视频 or auto."],
        ["My computer went offline after submitting. What now?", "Once you have the id, the video keeps generating. Poll it by id when you are back; do not submit again."],
      ],
    },
  },
  zh: {
    title: "视频生成 API：Seedance、Kling、Wan 和 Veo | Iskra API",
    description:
      "在 Iskra API 用 /v1/videos 生成视频：Seedance、Kling、Wan、Veo、Omni、Grok 和 Muse 的模型与卢布价格，提交、轮询和下载，怎样避免重复提交，错误码，Python 完整示例。可以整篇交给 AI 写对接代码。",
    eyebrow: "文档 · 视频",
    h1: "生成视频",
    updated: "最后更新：2027 年 1 月 2 日",
    lead:
      "视频通过 /v1/videos 生成：Seedance视频 分组有 Seedance 2.5 和 2.0，Kling 分组有 Kling 3.0、4.0 和 4.5 Preview，WAN 分组有 Wan 3.0 和 Wan Happy，综合视频 分组有 Veo 3.1 Lite、Omni 1.2、Grok 和 Muse。视频是异步任务：先提交，再轮询状态，完成后下载 mp4。",
    facts: {
      base: "接口地址",
      endpoints: "接口",
      endpointsValue: "提交 POST /v1/videos，查询 GET /v1/videos/{id}，下载 GET /v1/videos/{id}/content",
      key: "密钥",
      keyValue: "请求头 Authorization: Bearer sk-你的密钥；密钥分组选 Seedance视频、Kling、WAN、综合视频 或 auto",
      price: "价格",
      priceValue: "按秒或按次计费，见下表；以",
      priceLink: "价格页为准",
      ai: "交给 AI",
      aiValue: "这一页可以整篇交给 AI 写对接代码：把链接发给它，或复制全文。",
    },
    forAi: {
      title: "交给 AI 时附上这段话",
      intro: "附上这些规则，AI 写出的代码就不会在超时后重复提交、重复扣费：",
      prompt: `请按 Iskra API 的「生成视频」文档写对接代码，必须遵守：
1. 鉴权用 Authorization: Bearer <密钥>，密钥从环境变量 ISKRA_API_KEY 读取，不要写进代码。
2. 流程是异步的：POST /v1/videos 提交 → 保存响应里的 id → 每 15–30 秒 GET /v1/videos/{id}
   查一次，直到 status 是 completed 或 failed → completed 后 GET /v1/videos/{id}/content 下载 mp4。
3. 提交请求绝不自动重发。超时、断网、空响应一律当作「结果未知」报告给我，不要重发。
   只有带 JSON 错误信息的 4xx 才算没有提交。
4. 查询和下载（GET）可以放心重试。
5. 每个模型的时长、分辨率和参考素材上限不同，按模型表校验后再提交。
6. 出错时把 HTTP 状态码和返回的错误信息原样告诉我。`,
    },
    models: {
      title: "模型和价格",
      note: "Seedance 和 Wan 的模型名里已经带了分辨率。Kling 用 resolution 选：720p、1080p 或 4k（kling-3.0-turbo 没有 4k，kling-4.5-preview 是 480p 或 1080p）。综合视频 分组也用 resolution 选，默认 720p：veo-3.1-lite 有 720p、1080p、4k；omni-1.2 有 360p、720p、1080p、4k；omni-1.2-watermark 有 720p、1080p；grok-video-1.0 有 480p、720p；grok-imagine-video-1.5 和 -lite 有 480p、720p、1080p；muse-video-2.0 是 720p。omni-1.2-watermark 的视频带可见水印。",
      head: ["模型", "价格", "时长", "参考素材"],
      groupSuffix: "或 auto",
      perSecond: "₽ / 秒",
      perRequest: "₽ / 次",
      seconds: (min: number, max: number) => `${min} 到 ${max} 秒`,
      refs: {
        seedance25: "图片、视频、音频链接",
        fixed: "最多 30 张图、10 段视频、10 段音频",
        seedance20: "最多 4 张图；不支持视频、音频和首尾帧",
        klingFrames: "首帧和尾帧",
        klingOmni: "最多 7 张图、1 段视频；或首尾帧",
        klingFirstFrame: "首帧",
        kling40: "最多 10 张图、5 段视频；或首尾帧",
        kling45: "最多 9 张图；或首尾帧",
        wan30: "最多 10 张图、5 段音频；或首尾帧",
        textOnly: "只能文生视频",
        veo31: "最多 3 张图（只限 8 秒）；或首尾帧",
        omni: "最多 7 张图；或首尾帧（带尾帧最多 10 秒）",
        omniWatermark: "最多 6 张图；不支持首尾帧",
        grokVideo: "最多 7 张图；或首帧",
        grokLite: "首帧",
        museVideo: "最多 20 张图、5 段音频；或首尾帧",
      },
      after: [
        "按秒计费的费用是「单价 × 请求的秒数」，例如 seedance-2.5-480p 5 秒是 11 × 5 = 55 ₽；按次计费的模型不论时长都是一个价。提交时先预扣，任务失败会退还。Seedance 和 Wan 3.0 的参考素材不加价。Kling 的单价随分辨率、声音和参考视频变化；kling-4.0 带参考视频时，参考视频的秒数也计费，完成后按实际结算。综合视频 分组的价格只随分辨率变化，参考素材不加价；veo-3.1-lite 出 4、6、8 秒都是一个价。",
        "Grok 有单独的限制：grok-video-1.0 带参考图时最多 10 秒；grok-imagine-video-1.5 的 1080p 只支持 6、10、12、15 秒，且不能带参考图。",
        "不传时长默认 5 秒（veo-3.1-lite 是 8 秒），不传比例默认 16:9。超出上表的时长、比例或素材数量，提交时就会被拒绝（HTTP 400），不会扣费。",
      ],
      keysLink: "创建密钥",
    },
    flow: {
      title: "调用流程",
      step1: "1. 提交任务，响应里是任务 id，状态是 queued：",
      step1After: "先把 id 存下来，再去轮询。",
      step2: "2. 每 15 到 30 秒查询一次，直到 status 变成 completed 或 failed：",
      step3: "3. 下载 mp4：",
      timing: "出片要几分钟。轮询不要太密，也不要在这几分钟里一直占着一个连接。",
      prompt: "雪山之上的北极光，镜头缓缓飞越",
    },
    submit: {
      title: "判断提交成没成功",
      intro: "视频一旦被接收就开始生成并计费。超时不等于失败，重发可能生成两条、扣两次钱。没有幂等键，也不会替你去重，所以按下表处理：",
      head: ["收到的", "结论", "怎么做"],
      rows: [
        ["HTTP 200，有 id", "已提交", "保存 id，开始查询"],
        ["HTTP 400、401、403、404、429，带 JSON 错误", "被拒绝，没提交，没扣费", "按错误信息改参数、换密钥或充值，见「错误码」；429 等 30 秒再试"],
        ["超时、断网、空响应、看不懂的 5xx", "结果未知", "不要重发。先到控制台「使用日志 › 任务」里看有没有这条任务"],
      ],
      logLink: "任务日志",
    },
    status: {
      title: "查询状态",
      failedNote: "失败时 error 里是原因：",
      head: ["status", "含义", "怎么做"],
      rows: [
        ["queued", "排队中", "15 到 30 秒后再查"],
        ["in_progress", "生成中，progress 是 0 到 100 的进度", "15 到 30 秒后再查"],
        ["completed", "完成", "去下载"],
        ["failed", "失败，预扣的费用已退还", "改提示词或参数后重新提交"],
      ],
      owner: "同一个账号下的任何密钥都能查询和下载这个账号的任务；别的账号查不到，会返回 404。",
    },
    download: {
      title: "下载视频",
      text: "GET /v1/videos/{id}/content 返回 mp4。Iskra 不另存视频，而是从生成服务取回来转给你，所以文件只在生成服务保存期间可下载，有的只保留 24 小时。完成后尽快下载，存到你自己的存储里。",
      points: [
        "请求头里的 Range 会转给生成服务，可以用 curl -C - 续传，但不是每个生成服务都支持分段下载。",
        "任务还没完成时下载会返回 400。",
        "下载失败（如 502、503）直接重试，不会重复扣费。",
      ],
    },
    params: {
      title: "请求参数",
      intro: "请求体是 JSON。不认识的字段会被丢弃，超出模型能力的字段（比如给 kling-3.0 传参考图）会被拒绝。",
      head: ["参数", "说明"],
      rows: [
        ["model", "必填，见模型表"],
        ["prompt", "提示词。纯文生视频时必填；Seedance 2.0、Kling、Wan Happy 和 综合视频 分组始终必填"],
        ["duration", "时长，整数秒，默认 5，veo-3.1-lite 默认 8；也可以用 seconds。范围见模型表，veo-3.1-lite 只能是 4、6、8"],
        ["ratio", "画面比例，默认 16:9。各模型都支持 16:9、9:16，除 Veo 和 Omni 外都支持 1:1，多数还支持 4:3、3:4、21:9。综合视频 分组用竖图做首帧时请传 9:16；模型不支持的比例会被拒绝"],
        ["resolution", "Seedance 和 Wan：可以不传，传的话要和模型名一致。Kling：决定分辨率和价格，默认 720p，kling-4.0 和 kling-4.5-preview 默认 1080p。综合视频 分组：决定分辨率和价格，默认 720p"],
        ["generate_audio", "只用于 kling-3.0 和 kling-3.0-omni：true 带声音，按有声价计费；默认 false"],
        ["first_frame, last_frame", "Kling、Wan 3.0，以及 综合视频 分组里表中写了支持首帧或首尾帧的模型：首帧和尾帧的 URL；不能和参考素材同时用"],
        ["reference_images", "参考图数组，元素是 URL 字符串或 {\"image_url\": …}"],
        ["reference_videos", "参考视频数组，元素是 {\"video_url\": …}"],
        ["reference_audios", "参考音频数组，元素是 {\"audio_url\": …}"],
      ],
      after: "每次提交生成一条视频，要多条就多次提交。",
    },
    media: {
      title: "图片、视频和音频素材",
      text: "素材用公网能直接下载的 HTTPS 链接传；带签名的临时链接也可以，但要在排队和生成期间一直有效。Iskra 暂不支持上传文件和 base64 的 data: 链接：把文件放到你自己的存储里，再传链接。参数本身可以用 JSON 提交，也可以用不带文件的 multipart/form-data 表单提交。",
    },
    errors: {
      title: "错误码",
      intro: "错误响应是 JSON，message（或 error.message）里是原因。",
      head: ["HTTP", "原因", "怎么做"],
      rows: [
        ["400", "参数不对：时长、比例、分辨率、素材数量或类型超出模型范围，或缺少提示词", "按错误信息改参数；没提交，没扣费"],
        ["401", "密钥错误或已删除", "检查密钥"],
        ["403", "余额不足，或密钥不能用这个模型", "充值，或换 Seedance视频、Kling、WAN、综合视频、auto 分组的密钥"],
        ["404", "提交时：密钥的分组里没有这个模型。查询时：任务不存在或不属于这个账号", "检查模型名和分组；用同一个账号查询"],
        ["429", "请求太多", "等 30 秒以上再试"],
        ["5xx", "提交时：生成服务暂时不可用。查询或下载时：暂时连不上生成服务", "提交的先到任务日志核对；查询和下载过几秒重试"],
      ],
    },
    python: { title: "Python 完整示例", intro: "提交只发一次，查询和下载失败了重试：" },
    resell: {
      title: "再提供给你自己的用户",
      items: [
        ["格式接近 OpenAI 视频接口。", "任务号是 id，状态是 queued、in_progress、completed、failed，下载是 GET /v1/videos/{id}/content。把你用户的字段按上面的参数转换后再转发。"],
        ["保存对应关系。", "记下「你的任务号 → Iskra 的 id」，用它查询和下载。"],
        ["绝不重试提交。", "你的用户超时重试时，不要转成第二次 POST /v1/videos。"],
        ["completed 后再收费。", "failed 的任务 Iskra 会退还，你也不要向用户收费。"],
        ["自己存视频。", "下载要带你的密钥，不要把密钥或下载地址交给你的用户。自己下载、存好，再给用户你自己的链接。"],
        ["控制频率。", "每个任务 15 到 30 秒查一次，completed 或 failed 后停止，遇到 429 先等 30 秒。"],
      ],
    },
    faq: {
      title: "常见问题",
      items: [
        ["提交超时了，要重新提交吗？", "不要。先到控制台的任务日志看有没有这条任务，重复提交会按新任务计费。"],
        ["任务失败会扣钱吗？", "不会。提交时预扣的费用会退还。"],
        ["参考素材加钱吗？", "Seedance、Wan 3.0 和 综合视频 分组不加。kling-3.0-omni 和 kling-4.0 带参考视频时价格不同。"],
        ["模型不存在或无可用渠道", "密钥的分组里没有这个模型。Seedance 要用 Seedance视频 或 auto 分组的密钥，Kling 要用 Kling 或 auto，Wan 要用 WAN 或 auto，Veo、Omni、Grok 和 Muse 要用 综合视频 或 auto。"],
        ["提交后关电脑、断网了怎么办？", "只要拿到了 id，视频会继续生成。回来后用 id 查询和下载，不要重新提交。"],
      ],
    },
  },
});
