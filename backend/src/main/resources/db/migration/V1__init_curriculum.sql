-- HanYu AI — V1: curriculum foundation (levels, course, 5-stage roadmap)
-- See docs/DATABASE_DESIGN.md and docs/LEARNING_METHODOLOGY.md

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE learning_levels (
    code           VARCHAR(8)   PRIMARY KEY,
    position       SMALLINT     NOT NULL UNIQUE,
    title_uz       VARCHAR(120) NOT NULL,
    hsk_equivalent VARCHAR(40),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE courses (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(64)  NOT NULL UNIQUE,
    title_uz        VARCHAR(200) NOT NULL,
    target_language VARCHAR(16)  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE learning_stages (
    id             SMALLINT     PRIMARY KEY,
    course_id      UUID         NOT NULL REFERENCES courses (id),
    position       SMALLINT     NOT NULL,
    code           VARCHAR(64)  NOT NULL UNIQUE,
    title_uz       VARCHAR(200) NOT NULL,
    title_zh       VARCHAR(100) NOT NULL,
    title_pinyin   VARCHAR(150) NOT NULL,
    description_uz TEXT         NOT NULL,
    level_code     VARCHAR(8)   NOT NULL REFERENCES learning_levels (code),
    topics_uz      JSONB        NOT NULL DEFAULT '[]'::jsonb,
    milestones_uz  JSONB        NOT NULL DEFAULT '[]'::jsonb,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_learning_stages_course_position UNIQUE (course_id, position),
    CONSTRAINT ck_learning_stages_position CHECK (position > 0),
    CONSTRAINT ck_learning_stages_topics_array CHECK (jsonb_typeof(topics_uz) = 'array'),
    CONSTRAINT ck_learning_stages_milestones_array CHECK (jsonb_typeof(milestones_uz) = 'array')
);

CREATE INDEX ix_learning_stages_level ON learning_stages (level_code);

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------

INSERT INTO learning_levels (code, position, title_uz, hsk_equivalent) VALUES
    ('A0', 1, 'Mutlaq boshlangʻich', 'HSK 1 gacha'),
    ('A1', 2, 'Boshlangʻich',        'HSK 1–2'),
    ('A2', 3, 'Elementar',           'HSK 2–3'),
    ('B1', 4, 'Oʻrta',               'HSK 3–4'),
    ('B2', 5, 'Oʻrtadan yuqori',     'HSK 4–6');

INSERT INTO courses (id, code, title_uz, target_language) VALUES
    ('00000000-0000-0000-0000-000000000001', 'zh-practical',
     'Amaliy xitoy tili: noldan mustaqil muloqotgacha', 'zh-CN');

INSERT INTO learning_stages
    (id, course_id, position, code, title_uz, title_zh, title_pinyin, description_uz, level_code, topics_uz, milestones_uz)
VALUES
(1, '00000000-0000-0000-0000-000000000001', 1, 'absolute-beginner',
 'Mutlaq boshlangʻich', '入门', 'rùmén',
 'Xitoy tili bilan tanishuv: pinyin alifbosi, toʻrt ohang, salomlashish va oʻzingizni tanishtirish.',
 'A0',
 '["Xitoy tili bilan tanishuv","Pinyin alifbosi","Bosh va oxirgi tovushlar","Toʻrt ohang va neytral ohang","Salomlashish","Oʻzingizni tanishtirish","Sonlar","Sana va vaqt","Oddiy savollar","Gapning asosiy tuzilishi"]',
 '["Minimal juftliklarda ohanglarni kamida 80% aniqlik bilan ajratish","Istalgan pinyin boʻgʻinini ovoz chiqarib oʻqish","Oʻzingizni 5 ta gap bilan tanishtirish","Vaqt va narxni aytish"]'),
(2, '00000000-0000-0000-0000-000000000001', 2, 'everyday-communication',
 'Kundalik muloqot', '日常交流', 'rìcháng jiāoliú',
 'Ovqat buyurtma qilish, xarid, yoʻl soʻrash, taksi va jamoat transporti kabi kundalik vaziyatlar.',
 'A1',
 '["Ovqat buyurtma qilish","Xarid qilish","Narx soʻrash","Yoʻl soʻrash","Taksi","Jamoat transporti","Mehmonxona band qilish","Oila haqida","Ish haqida","Uchrashuv belgilash"]',
 '["Restoran, taksi va xarid vaziyatlarini koʻpi bilan 2 ta yordam bilan yakunlash","Sekin dialoglarning kamida 70% ini tushunish"]'),
(3, '00000000-0000-0000-0000-000000000001', 3, 'living-in-china',
 'Xitoyda yashash', '在中国生活', 'zài Zhōngguó shēnghuó',
 'Kvartira ijarasi, shifoxona, bank, mobil toʻlovlar va favqulodda vaziyatlarda muloqot.',
 'A2',
 '["Kvartira ijarasi","Uy egasi bilan muloqot","Supermarket","Yetkazib berish xizmati","Shifoxonaga borish","Shifokor bilan muloqot","Bank hisobi ochish","Mobil toʻlovlar","Xitoy ilovalaridan foydalanish","Favqulodda vaziyatlar"]',
 '["Shifoxona, kvartira va bank vaziyatlarini yakunlash","Kasallik belgilarini tasvirlab berish","Favqulodda qoʻngʻiroq ssenariysini bajarish"]'),
(4, '00000000-0000-0000-0000-000000000001', 4, 'natural-conversation',
 'Tabiiy suhbat', '自然对话', 'zìrán duìhuà',
 'Ona tilida soʻzlashuvchilarni tushunish, fikr bildirish, doʻstlashish va madaniy odob.',
 'B1',
 '["Ona tilida soʻzlashuvchilarni tushunish","Turli tezlikdagi nutqni tinglash","Soʻzlashuv iboralari","Uzun suhbatlar","Fikr bildirish","Muammoni tushuntirish","Doʻstlashish","Ijtimoiy odob va madaniyat"]',
 '["AI bilan oddiy tezlikda 10 daqiqalik erkin suhbat","Tabiiy tezlikdagi dialoglarning kamida 70% ini tushunish"]'),
(5, '00000000-0000-0000-0000-000000000001', 5, 'intermediate-advanced',
 'Oʻrta va yuqori daraja', '中高级', 'zhōng-gāojí',
 'HSK ga mos grammatika va soʻz boyligi, amaliy matnlarni oʻqish va xabar yozish.',
 'B2',
 '["HSK ga mos soʻz boyligi va grammatika","Uzun suhbatlar","Amaliy matnlarni oʻqish","Xabar yozish","Haqiqiy audio materiallarni tushunish","Mustaqil muloqot"]',
 '["Eʼlon, menyu va shartnomalarni lugʻat yordamida oʻqish","WeChat uslubidagi xabarlarni yozish"]');
