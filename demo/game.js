/* =====================================================================
   VR-модуль «виртуальный комбайн» — демо-сцена v0.1
   ТЗ: работа/диплом/стартап/ночь-19-11/сценарий-упражнения-детальный.md
   Гайд: демо-сцена-гайд.md (A-Frame 1.8.0, Quest 3/3S, сидячий режим)

   Структура файла:
     1. SCENE_CONFIG  — все параметры ТЗ (раздел 10) в одном объекте
     2. state         — состояние упражнения (раздел 3 ТЗ)
     3. Core          — чистая логика: физика, 14 подшагов, 7 ошибок,
                        чекпоинты, рестарты, зачёт. Без A-Frame и DOM:
                        гоняется тестом test-core.js в node.
     4. A-Frame слой  — поле из примитивов, поле «едет» (#field в tick),
                        кабина, HUD (11 элементов), клавиатура + XR.

   Честные пометки (расхождения с ТЗ — см. README-демо.md):
     - Волна В: корпус комбайна — переключаемая GLB-модель
       (COMBINE_MODEL: 'john-deere' | 'niva' | 'grab3d'), дефолт
       John Deere CTS (CC-BY 4.0), обоснование выбора и кредиты —
       README-демо.md, раздел «Волна В». Интерактивная кабина —
       примитивы, как требует гайд (раздел 3.3), едет целиком (#cab)
       под кабину выбранной модели, логика Core не менялась.
     - Камень на полосе 2 стоит со смещением +2,1 м от оси полосы: жатка
       реальной модели 5,9 м шириной, боковой сдвиг поля по ТЗ всего 2,5 м,
       соосный камень объехать нельзя. В ТЗ координата камня не задана.
     - Полностью зажатый триггер даёт до speedHardCap (зона «гонки»
       2,5-3,5 м/с должна быть достижима по разделу 6 ТЗ); умеренный
       курок (~0,57) держит рабочие 2,0 м/с. На десктопе: W = 2,0 м/с,
       Shift+W = перегаз для демонстрации ошибки 2.
   ===================================================================== */

(function (global) {
'use strict';

/* ================= 1. SCENE_CONFIG (ТЗ, раздел 10) ==================== */
/* Первые 15 ключей — база (движение, жатва, выгрузка), последние 3 —
   пороги новых правил (ошибки 5 и 7 и потери). Все значения стартовые,
   [подкрутить при сборке] по живой сцене и OVR Metrics Tool. */
const SCENE_CONFIG = {
  /* --- база --- */
  workSpeedTarget:    2.0,   /* 1. целевая скорость зажатого триггера, м/с */
  speedHardCap:       3.5,   /* 2. жёсткий потолок скорости сцены, м/с */
  accelMs2:           0.8,   /* 3. ускорение разгона, м/с за 1 с */
  decelMs2:           1.0,   /* 4. замедление при отпущенном триггере, м/с за 1 с */
  headerAnimSec:      1.5,   /* 5. время опускания/подъёма жатки, с */
  err1SpeedMin:       0.3,   /* 6. порог скорости для «жатва поднята в хлебе», м/с */
  err2SpeedMin:       2.5,   /* 7. порог скорости для «превышение скорости», м/с */
  err2HoldSec:        3,     /* 8. сколько секунд удержания включает ошибку 2, с */
  tankFillPerMeter:   0.24,  /* 9. наполнение бункера при жатве, % за метр. ТЗ: 0,3 - но при 0,3 бункер полнеет на ~67 м раньше конца второй полосы и чистый заезд несёт ~100 % потерь перелива, профиль зачёта недостижим (см. README-демо, расхождение №1). 0,24 проверено тестом: база потерь ~2 % к концу идеального прохода. */
  unloadZoneRadius:   5,     /* 10. радиус зоны выгрузки у прицепа, м */
  unloadSpeedMax:     0.2,   /* 11. максимальная скорость для активной выгрузки, м/с */
  unloadDurationSec:  8,     /* 12. время выгрузки полного бункера, с */
  stripLengthM:       200,   /* 13. длина хлебной полосы, м */
  stripsTotal:        2,     /* 14. число полос в заезде (урезанная версия: 1) */
  baseLossPercent:    2,     /* 15. потери к концу идеального прохода, % */
  /* --- пороги новых правил --- */
  lossPerHalfMs:      2,     /* 16. прибавка потерь за каждые 0,5 м/с сверх 2,0, % */
  jerkLimit10s:       5,     /* 17. переключений газа за 10 с для «рваной подачи» */
  hintGraceSec:       5,     /* 18. окно игнорирования подсказки для ошибки 7, с */
  /* --- дополнительные числа, вшитые в логику подшагов (ТЗ, раздел 10,
         последний абзац: «тоже менять в одном месте») --- */
  contourM:           15,    /* свободный контур до хлеба, м */
  approachSpeed:      1.0,   /* разгон на контуре (А4), м/с [подкрутить] */
  warmupSec:          3,     /* прогрев двигателя после «ПУСК», с */
  rockWarnDist:       30,    /* дистанция предупреждения о камне, м */
  rockBrakeMs2:       1.5,   /* служебное торможение у камня, м/с за 1 с */
  rockPushSec:        2,     /* удержание триггера против принудительного стопа, с */
  lateralMaxM:        2.5,   /* боковой сдвиг поля, м */
  lateralSpeedMs:     1.0,   /* скорость бокового сдвига, м/с */
  lateralMinSpeed:    0.3,   /* сдвиг работает только на ходу (скорость >), м/с */
  turnBlackoutSec:    0.5,   /* затемнение при развороте: 0,5 с + 0,5 с */
  err4HoldSec:        1,     /* время реакции для ошибки 4 (триггер до осмотра), с */
  err7CooldownSec:    15,    /* кулдаун повторов ошибки 7, с */
  lossOkPercent:      6,     /* порог потерь для действия «скорость без потерь», % */
  tankResiduePercent: 10,    /* порог остатка бункера для ошибки 3, % */
  fullTankLossPerSec: 3,     /* потери при 100 % бункера и продолжении жатвы, %/с */
  err1LossPerSec:     5      /* потери при поднятой жатке в хлебе, %/с */
};

/* ================= 1а. COMBINE_MODEL (волна В) ====================== */
/* Корпус комбайна — переключаемая GLB-модель. 'john-deere' | 'niva' |
   'grab3d'. Значения посадки выведены из точных bbox файлов GLB
   (расчёт в README-демо.md, раздел «Волна В»): все три стоят в
   мировой системе сцены — колёса на y=0, лицом к -Z, фронт жатки на
   z=frontZ, центр жатки на оси полосы (x=0). cabOffset — сдвиг всей
   интерактивной кабины #cab (ванильная поза камеры: 0, 3.3, -1.5),
   чтобы камера села внутрь кабины выбранной модели. streamFrom —
   начало дуги выгрузного шнека, trailerX — сторона прицепа. */
const COMBINE_MODEL = 'john-deere';

const COMBINE_MODELS = {
  /* ДЕФОЛТ. John Deere CTS, 33,8 тыс. трис, 9 текстур, CC-BY 4.0,
     автор OwenNielsen. Исходные единицы FBX ~см: масштаб 0,448 даёт
     реальный комбайн (высота 4,3 м, длина с жаткой 11,7 м, жатка
     5,5 м). rotY 180 разворачивает лицом к -Z. Камера: пол кабины
     1,9 м, глаза 3,04 м — жатка с делителями видна из кабины. */
  'john-deere': {
    src: 'assets/combine-john-deere.glb',
    pos: [6.77, -1.449, -8.301], rot: '0 180 0', scale: '0.448 0.448 0.448',
    frontZ: -5.0, backZ: 6.7, cutZ: -4.45, headerHalf: 2.73,
    cabOffset: [0, -0.26, 0.21],
    /* блок 15: в GLB нет узла мотовила (жатка слита в один меш,
       зонд блока 06) - простое мотовило строится примитивами
       (buildReel), мировая ось вымерена парсером по вершинам GLB */
    reel: true,
    /* блок 21: механика машины - сплит колёс/жатки, прокси-шнек */
    mech: true,
    /* блок 04: интерьер кабины строит buildCabInterior (примитивы
       merged-мешем), старые примитивы #cabFurniture скрыты */
    hideFurniture: true, hideWheel: true,   /* свой руль в GLB */
    interior: true,
    streamFrom: [1.5, 4.0, 0.5], trailerX: 4.2, trailerRotY: 0,
    credit: 'Модель комбайна: John Deere CTS — OwenNielsen, CC-BY 4.0'
  },
  /* СК-5 «Нива», 14,6 тыс. трис, 2 текстуры, CC-BY 4.0, автор
     Vebis_V_stolb_GT. Уже в метрах и лицом к -Z, масштаб не нужен.
     Выгрузной шнек слева (узел Final_pipe до x=-4,99) — прицеп
     ставим слева. НЕ ДЕФОЛТ: капот модели закрывает жатку из кабины
     (см. README-демо.md, раздел «Волна В»), для вида от первого лица
     выбран John Deere, а «Нива» остаётся тематичной опцией. */
  'niva': {
    src: 'assets/combine-niva.glb',
    pos: [0, 1.915, -1.095], rot: null, scale: null,
    frontZ: -5.0, backZ: 5.94, cutZ: -4.44, headerHalf: 2.25,
    cabOffset: [-0.615, 0.2, 0.855],
    hideFurniture: true, hideWheel: true,    /* свой полный интерьер */
    streamFrom: [-4.6, 3.9, -0.3], trailerX: -4.2, trailerRotY: 180,
    credit: 'Модель комбайна: СК-5 «Нива» — Vebis_V_stolb_GT, CC-BY 4.0'
  },
  /* Grab3D CC0 — корпус волны А/Б, эталон для сравнения. */
  'grab3d': {
    src: '#combine-asset',
    pos: [-1.09, 0, 0], rot: '0 180 0', scale: null,
    frontZ: -4.7, backZ: 4.7, cutZ: -4.4, headerHalf: 2.94,
    cabOffset: [0, 0, 0],
    hideFurniture: false, hideWheel: false,
    streamFrom: [1.1, 2.9, -1.4], trailerX: 4.2, trailerRotY: 0,
    credit: 'Модель комбайна: Combine Harvester — Grab3D, CC0'
  }
};

/* ================= блок 20 (ночь 21-11): мировая раскладка ============= */
/* Полоса 2 в мировых координатах (ТЗ-настоящее-движение, разделы 2.1-2.2):
   курс +Z, ось x = -6, старт O2 = (-6; -236,45) - конец номинальной дуги
   разворота (попытка 2). Знаки выведены тождествами ТЗ 3.1-3.4:
   машина x = courseX - lateral, камень courseX + rockLocalX,
   зона выгрузки на оси (courseX; o2z + 226). GEO/BOUNDS/Core не тронуты -
   это константы только визуального слоя. */
const WORLD2 = { courseX: -6, o2z: -236.45, zoneU: 226 };

/* ============== блок 15 (ночь 21-11): пропсы CC0 в мировых ============== */
/* Раскладка ночь-21-11/пропсы-раскладка.json пересчитана из старого
   ЛОКАЛЬНОГО кадра #field (мир «ехал» под машиной) в МИРОВЫЕ координаты
   после блока 20: мир статичен, пропсы ставятся один раз, зеркальности
   при развороте нет. Сверено с якорями кода (buildField/WORLD2):
   кольцо выгрузки (-6; -10,45) r5, прицеп (-10,2; -4,95), камень
   (-3,9; -121,45), панель «РАЗВОРОТ» (0; -228), линия конца (-6; +3,55),
   хлеб полосы 1 x -3..3 / запас x 3..15 (z -15..-215), полоса 2
   жатва x -9..-3 / запас x -15..-9 (z -221,45..-21,45), дуга B22
   x -6..0 у z -219..-236. Ни один край не заходит в коридоры жатвы
   (x -11,5..5,5 на длине полос) и в кольцо: декор в обочинах
   x <= -16,3 и x >= 15,7, у въезда (z -4..-14, левая пара вынесена
   за кольцо на x -14..-16) и за кольцом выгрузки. Камни/трава из
   старой «стерни» x -7..-9 уехали в левую обочину: там теперь хлеб
   запаса полосы 2. y НЕ задано: низ каждого вида посажен на землю
   по общему bbox (правило раскладки y = -bbox.min.y * scale запечено
   переносом геометрии, верно и для столб-дерев с origin в земле).
   inst = [x, z, rotY(град), scale]. Файлы: assets/props/*.glb
   (текстуры >512px ужаты prep15.py, Draco нет). Птицы - билборды
   bird-sprite-64 (план блока: спрайт, не GLB), лёгкий дрейф в тике.
   Лицензии: 14 CC0 + Haystack CC-BY 3.0 (кредиты в README-демо.md). */
const PROPS_LAYOUT = [
  { file: 'assets/props/bush-01.glb', inst: [
    [-16.5, -24, 40, 1.05], [-19.0, -67, 175, 0.95], [-16.8, -103, 85, 1.2],
    [-21.0, -149, 300, 1.0], [-17.2, -187, 140, 1.15], [17.2, -31, 200, 1.0],
    [20.5, -77, 20, 1.1], [16.0, -121, 250, 0.9], [18.7, -166, 110, 1.25],
    [21.3, -204, 330, 1.0] ] },
  { file: 'assets/props/bush-02-grass.glb', inst: [
    [-16.2, -38, 15, 0.7], [-17.0, -71, 200, 0.75], [-16.4, -112, 90, 0.65],
    [-17.3, -158, 45, 0.8], [-16.6, -196, 160, 0.7], [-17.1, -209, 300, 0.75],
    [8.3, -6, 80, 0.65], [-14.5, -9, 250, 0.7], [9.1, -12, 120, 0.75],
    [7.4, -4, 190, 0.6] ] },
  { file: 'assets/props/bush-03-fern.glb', inst: [
    [21.5, -26, 70, 0.6], [22.3, -58, 290, 0.55], [21.8, -92, 150, 0.65],
    [22.6, -128, 10, 0.6], [21.4, -161, 230, 0.7], [22.0, -197, 100, 0.55],
    [21.9, -224, 320, 0.6], [22.4, -246, 180, 0.65] ] },
  { file: 'assets/props/flower-01.glb', inst: [
    [8.2, -5, 30, 1.0], [-13.2, -7, 120, 1.0], [10.4, -11, 250, 0.9],
    [-14.2, -12, 60, 1.1], [16.3, -22, 200, 1.0], [16.3, -66, 20, 1.1],
    [16.1, -104, 300, 0.95], [16.4, -143, 90, 1.0], [16.2, -181, 170, 1.05],
    [16.2, -209, 350, 0.9] ] },
  { file: 'assets/props/flower-02.glb', inst: [
    [-21.6, -19, 10, 1.0], [-22.2, -49, 140, 1.1], [-21.3, -84, 260, 0.95],
    [-22.5, -118, 40, 1.05], [-21.8, -152, 190, 1.0], [-22.0, -189, 310, 1.1],
    [-21.5, -217, 80, 1.0], [-22.3, -243, 220, 0.95] ] },
  { file: 'assets/props/rock-01-group.glb', inst: [
    [-17.5, -33, 25, 1.3], [-16.5, -95, 200, 1.0], [-16.9, -171, 80, 1.15],
    [17.0, -139, 330, 1.2] ] },
  { file: 'assets/props/rock-02-medium.glb', inst: [
    [-19.8, -61, 45, 0.8], [20.8, -88, 210, 0.85], [-20.5, -176, 130, 0.8] ] },
  { file: 'assets/props/rock-04-large.glb', inst: [
    [21.0, -251, 15, 0.55], [-20.7, -255, 190, 0.5], [19.5, -283, 75, 0.6] ] },
  /* Haystack, CC-BY 3.0 (Poly by Google) - дальний стог у правой
     лесополосы в дымке. Блок 31 (день 21-11): ДВА БЛИЖНИХ стога
     у въезда ([8.5, 0] справа за комбайном и [-17.5, -2] слева у
     линии конца) УБРАНЫ по зрительной ревизии блока - «детали очень
     странные» (слова Даниила): стог у дороги в полуметровом масштабе
     читался плоским жёлтым «строением» у борта машины; раскладка
     для возврата - git-история и пропсы-раскладка.json */
  { file: 'assets/props/hay-02-stack.glb', inst: [
    [18.0, -255, 255, 0.65] ] },
  /* ЛЭП: одна линия x=26 за правой лесополосой, шаг 36 м, scale 2.0 */
  { file: 'assets/props/pole-power-01.glb', inst: [
    [26, -80, 2, 2.0], [26, -116, -3, 2.0], [26, -152, 5, 2.0],
    [26, -188, -1, 2.0], [26, -224, 4, 2.0], [26, -260, -4, 2.0] ] },
  /* столбики-въезд pole-wood-01 УБРАНЫ блоком 31 (день 21-11) - слово
     Даниила «столбы деревянные вначале... очень странные»; все 6 стояли
     у старта парами (x 7,5..8 / -15,8..-16,2, z -4,5..-13,5) и читались
     чужеродными пеньками у кольца выгрузки. Файл assets/props/pole-wood-01.glb
     остаётся в assets, раскладка для возврата - в git-истории (коммит до
     блока 31) и в ночь-21-11/пропсы-раскладка.json. */
  /* дворик за прицепом (прицеп в мире (-10,2; -4,95)): секции слева
     от кольца + замыкающая за прицепом до линии конца */
  { file: 'assets/props/fence-01.glb', inst: [
    [-13.5, -14.9, 90, 1.0], [-13.5, -9.0, 90, 1.0], [-13.5, -3.2, 90, 1.0],
    [-12.2, 1.2, 0, 1.0] ] },
  /* знак у въезда и «стрелка разворота» у конца полосы 1 (панель
     «РАЗВОРОТ» (0; -228) - стрелка правее, остриё в сторону дуги) */
  { file: 'assets/props/sign-01.glb', inst: [[9.6, -8.6, 0, 1.3]] },
  { file: 'assets/props/sign-02-arrow.glb', inst: [[6.8, -224.5, 90, 1.0]] },
  /* амбар-силуэт у левой лесополосы в дымке, дальний край поля */
  { file: 'assets/props/barn-01.glb', inst: [[-22.0, -268, 15, 2.5]] }
];
const PROPS_BIRDS = [[-19, 14, -60], [20, 18, -130], [-18, 12, -195]];

/* геометрия сцены под выбранную модель: фронт/тыл/линия среза и
   половина жатки (для коллизии камня) питают GEO/BOUNDS, Core не
   трогаем — все его пороги выведены из BOUNDS динамически */
function applyCombineGeometry(M) {
  GEO.combineFrontZ = M.frontZ;
  GEO.combineBackZ = M.backZ;
  GEO.cutLineZ = M.cutZ;
  GEO.rockClearX = M.headerHalf + 0.51;   /* половина жатки + радиус камня */
  computeBounds();
}


/* ================= 2. state (ТЗ, раздел 3) ============================ */
/* База из гайда (раздел 4) + расширения ТЗ. Поля substep/флаги окна —
   служебные для 14 подшагов, поведение по ТЗ не меняют. */
function freshState() {
  return {
    /* базовый объект из демо-сцена-гайда.md, раздел 4 */
    header: false,     /* жатва опущена */
    speed: 0,          /* м/с, цель по триггеру */
    tank: 0,           /* % бункера */
    errors: 0,         /* счётчик ошибок */
    dist: 0,          /* пройдено метров (суммарно за заезд) */
    time: 0,           /* секунд с начала заезда (с трогания) */
    /* расширения этого ТЗ */
    phase: 'inspect',  /* inspect | ready | run | turn | unload | done */
    strip: 1,          /* полоса 1 или 2 */
    lateral: 0,        /* боковой сдвиг поля, м */
    losses: 0,         /* накопленные потери зерна, % */
    checklist: 0,      /* 0-3, осмотр органов */
    errorLog: [],      /* [{type, word, t, ...}], формат в разделе 5 ТЗ */
    attempt: 1,        /* 1 или 2 после полного рестарта «Сначала» */
    training: false,   /* true после рестарта с контрольной точки */
    /* служебные поля подшагов и окон */
    substep: 'A1',
    stripStartDist: 0, /* dist на входе в текущую полосу */
    engineOn: false,
    engineStarting: false,
    warmT: 0,
    started: false,            /* трогание состоялось (пошли метры и таймер) */
    done: false, doneFail: false, doneReason: '',
    unloadActive: false, unloadInsideZone: false,
    err4Logged: false,         /* «одна запись на попытку» для типа 4 */
    err4HoldT: 0,
    err1Active: false, err1FrameT: 0,
    err2Active: false, err2HoldT: 0,
    err6Active: false,
    rockStop: false, rockPushT: 0, rockPassed: false,
    redHintStart: null, err7LastT: null,
    jerkTimes: [],              /* моменты переключений триггера, для типа 5 */
    headerAnim: 0,              /* анимация жатки: <0 подъём, >0 опускание */
    turnStage: null, turnT: 0,  /* 'black1' | 'black2' при развороте/рестарте */
    paused: false,
    marks: { m1: false, m2: false, m3: false, m4: false, m2Checked: false },
    checkpoints: {}             /* K1 | K2 | K3 */
  };
}
const state = freshState();

/* Слова протокола фиксированные, один в один из методички (ТЗ, раздел 5) */
const ERR_WORDS = {
  1: 'жатва поднята в хлебе',
  2: 'превышение скорости',
  3: 'не выгрузился, бункер полон',
  4: 'без осмотра в кабину',
  5: 'рваная подача',
  6: 'остановился вне зоны выгрузки',
  7: 'проигнорировал подсказку'
};

/* Геометрия сцены (выведена из GLB Grab3D: комбайн 9,4 м, жатка 5,9 м,
   колёса на y=0; камера в кабине). Комбайн стоит в (0,0,0), лицом к -Z,
   поле «едет» ему навстречу по +Z. */
const GEO = {
  combineFrontZ: -4.7,   /* передний край жатки */
  combineBackZ: 4.7,    /* задний край корпуса */
  cutLineZ: -4.4,        /* линия среза: хлеб прячется в 4 м перед курсантом */
  grainFrontLocal: -15,  /* хлеб начинается: локальный z = -(contourM) */
  rockLocalX: 2.1,      /* камень: смещение от оси полосы (см. пометку выше) */
  rockLocalZ: -115,    /* камень: середина полосы по длине */
  rockClearX: 3.45,     /* половина жатки (2,94) + радиус камня (0,51) */
  zoneLocalZ: -231,     /* центр зоны выгрузки (прицеп в 20 м за хлебом) */
  endLineLocalZ: -240,  /* линия конца поля за прицепом */
  turnPanelLocalZ: -228,/* мировая кнопка «РАЗВОРОТ» у конца полосы 1 */
  stripGuardF: 258      /* страховочный стоп в конце мира на полосе 1 */
};
/* Производные границы по метражу полосы (F = dist - stripStartDist) */
const BOUNDS = {};
function computeBounds() {
  const C = SCENE_CONFIG, g = GEO;
  BOUNDS.grainEnterF = C.contourM + g.combineFrontZ;              /* 10.3 */
  BOUNDS.grainExitF  = C.contourM + C.stripLengthM + g.combineBackZ; /* 219.7 */
  BOUNDS.cutStartF   = C.contourM - g.cutLineZ;                   /* 10.6 */
  BOUNDS.cutEndF     = C.contourM + C.stripLengthM - g.cutLineZ;  /* 210.6 */
  BOUNDS.zoneCenterF = -g.zoneLocalZ + g.combineFrontZ;           /* 226.3 */
  BOUNDS.inZoneLoF   = BOUNDS.zoneCenterF - C.unloadZoneRadius;    /* 221.3 */
  BOUNDS.inZoneHiF   = BOUNDS.zoneCenterF + C.unloadZoneRadius;    /* 231.3 */
  BOUNDS.endLineF    = -g.endLineLocalZ + g.combineBackZ;         /* 244.7 */
  BOUNDS.rockAhead0  = -g.rockLocalZ + g.combineFrontZ;            /* 110.3 */
}
computeBounds();
/* волна В: применяем геометрию выбранной модели (работает и в node,
   поэтому test-core.js гоняет ядро на геометрии дефолтной модели) */
applyCombineGeometry(COMBINE_MODELS[COMBINE_MODEL] || COMBINE_MODELS.grab3d);

/* ================= 3. Core: чистая логика ============================ */
const Core = {
  input: { throttleFrac: 0, stickX: 0 },  /* 0..1 газ, -1..1 стик X */
  onRelayout: null,   /* hook вида fn(strip, F) — ставит A-Frame слой */
  onBlackout: null,   /* hook вида fn(bool) */
  demo: false,        /* ?demo=1: пустой прогон преподавателя, лог не пишется */
  hint: { color: 'grey', line1: '', line2: '' },
  lastErrWord: '',
  startedAt: 0,

  /* --- публичное --- */
  state: state,
  config: SCENE_CONFIG,

  reset() {
    const keep = state.attempt + 1;   /* «Сначала» = новая попытка */
    const s = freshState();
    s.attempt = keep;
    Object.keys(s).forEach(function (k) { state[k] = s[k]; });
    this.lastErrWord = '';
    Core.hint = { color: 'grey', line1: '', line2: '' };
    computeBounds();
  },

  /* --- входные события --- */
  /* Триггер (курок): газ. Доля 0..1; на десктопе W даёт workSpeedTarget,
     Shift+W — потолок; на XR — аналоговое значение курка. */
  triggerDown(frac) {
    this.input.throttleFrac = (frac === undefined) ? 1 : frac;
    if (state.engineOn && state.phase !== 'inspect' && !state.done) {
      state.jerkTimes.push(this.tNow);
    }
  },
  triggerUp() {
    this.input.throttleFrac = 0;
    if (state.engineOn && state.phase !== 'inspect' && !state.done) {
      state.jerkTimes.push(this.tNow);
    }
  },

  /* Клик по органу осмотра: панель (0), рычаг подачи (1), рычаг жатки (2) */
  clickInspect(idx) {
    if (state.phase !== 'inspect' || state.checklist >= 3) return false;
    if (idx !== state.checklist) return false;  /* кликается подсвеченный */
    state.checklist++;
    if (state.checklist === 3) {
      state.substep = 'A2';
    }
    return true;
  },

  /* «ПУСК»: активна только после осмотра */
  clickStart() {
    if (state.phase !== 'inspect' || state.checklist < 3 || state.engineOn) return false;
    state.engineStarting = true;
    state.warmT = 0;
    return true;
  },

  /* Рычаг жатки: клик переключает вниз (рабочая) / вверх (транспорт) */
  clickHeaderLever() {
    if (state.phase === 'inspect' && state.checklist < 3) return false;
    if (state.done || state.turnStage) return false;
    state.header = !state.header;
    state.headerAnim = state.header ? SCENE_CONFIG.headerAnimSec : -SCENE_CONFIG.headerAnimSec;
    if (state.header) { /* Б1: контрольное действие «жатка опущена до входа в хлеб» */ }
    return true;
  },

  /* «ВЫГРУЗКА»: активна только при скорости < 0,2 м/с внутри зоны */
  clickUnload() {
    if (state.done || state.turnStage) return false;
    const F = this.stripF();
    const inZone = this.inZone();
    if (!inZone) {
      if (state.tank > SCENE_CONFIG.tankResiduePercent) {
        /* ошибка 6: выгрузка не стартует, стрелка на зону */
        this.logError(6, { distToZone: Math.round(this.distToZone()) });
        state.err6Active = true;
      }
      return false;
    }
    if (state.speed >= SCENE_CONFIG.unloadSpeedMax) return false; /* кнопка неактивна */
    if (state.tank <= 0) return false;
    if (!state.unloadActive) {
      state.unloadActive = true;
      state.unloadInsideZone = true;  /* автоотметка «выгрузка в прицеп» */
      if (state.phase === 'run' || state.phase === 'unload') state.phase = 'unload';
      state.substep = 'V2';
    }
    return true;
  },

  /* «РАЗВОРОТ»: появляется у конца полосы, активна при скорости < 0,3 м/с */
  turnAvailable() {
    return state.strip === 1 && state.phase === 'run' &&
           this.stripF() >= BOUNDS.cutEndF && !state.done && !state.turnStage;
  },
  clickTurn() {
    if (!this.turnAvailable()) return false;
    if (state.speed >= 0.3) return false;  /* клик не срабатывает на ходу */
    state.phase = 'turn';
    this.beginBlackout(function () {
      /* поле переустанавливается под затемнением: курсант на полосе 2 */
      if (Core.onRelayout) Core.onRelayout(2, 0);
    });
    return true;
  },

  /* «Выход»: конец заезда (для ошибки 3 или итога) */
  clickExit() {
    if (state.done || state.turnStage) return false;
    this.endRide('exit');
    return true;
  },

  /* Рестарты (раздел 8 ТЗ) */
  restartFull() {
    if (state.turnStage) return false;
    this.reset();
    this.beginBlackout(function () {
      if (Core.onRelayout) Core.onRelayout(1, 0);
    });
    return true;
  },
  restartCheckpoint() {
    if (state.turnStage) return false;
    const order = ['K3', 'K2', 'K1'];
    let cp = null, id = null;
    for (let i = 0; i < order.length; i++) {
      if (state.checkpoints[order[i]]) { cp = state.checkpoints[order[i]]; id = order[i]; break; }
    }
    if (!cp) return false;
    /* восстановление: скорость 0, поле в позиции чекпоинта, бункер по
       чекпоинту; ошибки, счётчик и время НЕ обнуляются; training = true */
    state.training = true;
    state.strip = cp.strip;
    state.stripStartDist = state.dist - cp.F;
    state.tank = cp.tank;
    state.header = cp.header;
    state.speed = 0;
    this.input.throttleFrac = 0;
    state.phase = cp.phase;
    state.engineOn = true; state.engineStarting = false;
    state.unloadActive = false;
    state.err1Active = false; state.err2Active = false; state.err2HoldT = 0;
    state.err6Active = false; state.rockStop = false; state.rockPushT = 0;
    state.redHintStart = null; state.err7LastT = null;
    state.jerkTimes = [];
    state.turnStage = null; state.paused = false;
    state.done = false; state.doneFail = false; state.doneReason = '';
    /* камень снова впереди, если чекпоинт до него */
    state.rockPassed = (BOUNDS.rockAhead0 - cp.F) < -1;
    state.substep = cp.substep || 'run';
    this.beginBlackout(function () {
      if (Core.onRelayout) Core.onRelayout(state.strip, cp.F);
    });
    return true;
  },
  togglePause() {
    if (state.done || state.turnStage) return false;
    state.paused = !state.paused;
    return true;
  },

  /* --- утилиты --- */
  stripF() { return state.dist - state.stripStartDist; },
  distToGrain() { return BOUNDS.grainEnterF - this.stripF(); },
  distToZone() { return BOUNDS.zoneCenterF - this.stripF(); },
  inZone() {
    const dz = this.distToZone();
    return dz <= SCENE_CONFIG.unloadZoneRadius && dz >= -SCENE_CONFIG.unloadZoneRadius;
  },
  inGrainBody() {
    const F = this.stripF();
    return F >= BOUNDS.grainEnterF && F <= BOUNDS.grainExitF;
  },
  cutting() {
    const F = this.stripF();
    return state.header && state.speed > SCENE_CONFIG.err1SpeedMin &&
           F >= BOUNDS.cutStartF && F <= BOUNDS.cutEndF;
  },
  rockAhead() {
    if (state.strip !== 2) return Infinity;
    return BOUNDS.rockAhead0 - this.stripF();
  },
  rockInCourse() {
    return Math.abs(state.lateral + GEO.rockLocalX) < GEO.rockClearX;
  },

  logError(type, extra) {
    const line = { run: state.attempt, t: Math.round(state.time), type: type, word: ERR_WORDS[type] };
    if (extra) Object.keys(extra).forEach(function (k) { line[k] = extra[k]; });
    state.errorLog.push(line);
    state.errors = state.errorLog.length;   /* счётчик = длина лога */
    this.lastErrWord = ERR_WORDS[type];
    if (!this.demo) console.log(JSON.stringify(line));
  },

  beginBlackout(fn) {
    state.turnStage = 'black1';
    state.turnT = 0;
    state.speed = 0;
    state.jerkTimes = [];
    state._pendingLayout = fn;
    if (this.onBlackout) this.onBlackout(true);
  },

  /* --- главнаяtick-функция: физика + окна ошибок + подшаги --- */
  tick(dt) {
    const C = SCENE_CONFIG;
    this.tNow = (this.tNow || 0) + dt;
    if (state.done) { this.computeHint(); return; }
    if (state.paused) { this.computeHint(); return; }

    /* затемнение разворота/рестарта: 0,5 с + переустановка + 0,5 с */
    if (state.turnStage) {
      state.turnT += dt;
      if (state.turnStage === 'black1' && state.turnT >= C.turnBlackoutSec) {
        if (state._pendingLayout) { state._pendingLayout(); state._pendingLayout = null; }
        state.turnStage = 'black2'; state.turnT = 0;
      } else if (state.turnStage === 'black2' && state.turnT >= C.turnBlackoutSec) {
        state.turnStage = null;
        if (this.onBlackout) this.onBlackout(false);
        if (state.phase === 'turn') {   /* это был разворот на полосу 2 (Б5) */
          state.phase = 'run';
          state.strip = 2;               /* ТЗ: state.strip = 2 */
          state.header = false;         /* ТЗ: state.header = false */
          state.lateral = 0;             /* ТЗ: боковой сдвиг обнулён */
          state.stripStartDist = state.dist;  /* F = 0 на новой полосе */
          state.substep = 'B6';
          this.capture('K2', { phase: 'run', substep: 'B6' });
        }
      }
      this.computeHint();
      return;
    }

    /* прогрев двигателя (А2) */
    if (state.engineStarting) {
      state.warmT += dt;
      if (state.warmT >= C.warmupSec) {
        state.engineStarting = false;
        state.engineOn = true;
        state.phase = 'ready';
        state.substep = 'A3';
      }
      this.computeHint();
      return;
    }

    const F = this.stripF();

    /* --- газ и скорость --- */
    const held = this.input.throttleFrac > 0;
    /* ошибка 4: триггер зажат до окончания осмотра — движение заблокировано */
    if (held && state.checklist < 3 && !state.engineOn) {
      state.err4HoldT = (state.err4HoldT || 0) + dt;
      if (state.err4HoldT >= C.err4HoldSec && !state.err4Logged) {
        state.err4Logged = true;
        this.logError(4, {});
      }
    } else { state.err4HoldT = 0; }

    let target = 0;
    if (held && state.checklist >= 3 && state.engineOn && !state.done) {
      /* на контуре до хлеба — разгон к approachSpeed (А4 [подкрутить]);
         в хлебе и после — полный диапазон до потолка (ошибка 2 «действует
         до полной остановки») */
      const zoneCap = (F < BOUNDS.grainEnterF) ? C.approachSpeed : C.speedHardCap;
      target = Math.min(this.input.throttleFrac * C.speedHardCap, zoneCap);
      if (state.strip === 1 && F >= GEO.stripGuardF) target = 0; /* край мира */
    }
    /* принудительный стоп у камня: плавное торможение 1,5 м/с², без газа */
    if (state.rockStop) {
      state.speed = Math.max(0, state.speed - C.rockBrakeMs2 * dt);
    } else if (target > state.speed) {
      state.speed = Math.min(target, state.speed + C.accelMs2 * dt);
    } else {
      state.speed = Math.max(target, state.speed - C.decelMs2 * dt);
    }
    state.speed = Math.min(state.speed, C.speedHardCap);

    /* --- боковой сдвиг поля стиком (только на ходу) --- */
    /* Исключение [документировано в README]: при принудительном стопе у
       камня стик работает и на нулевой скорости, иначе заезд виснет:
       скорость заперта стопом, а сдвиг требовал скорости > 0,3 м/с. */
    const stickWorks = state.speed > C.lateralMinSpeed || state.rockStop;
    if (Math.abs(this.input.stickX) > 0.15 && stickWorks && state.strip === 2) {
      state.lateral -= this.input.stickX * C.lateralSpeedMs * dt;
      state.lateral = Math.max(-C.lateralMaxM, Math.min(C.lateralMaxM, state.lateral));
    }

    /* --- метры и таймер --- */
    if (state.speed > 0.001) {
      state.dist += state.speed * dt;
      if (!state.started && state.phase === 'ready') {
        state.started = true;          /* «пошли метры и таймер» (А4) */
        state.phase = 'run';
        state.substep = 'B1';
        state.marks.m1 = true;        /* осмотр и пуск до трогания */
        this.capture('K1', { phase: 'ready', substep: 'A4', header: false, tank: 0 });
        /* К1 по ТЗ: скорость 0 — снимаем чуть заранее */
      }
    }
    if (state.started) state.time += dt;

    /* --- жатва: бункер и потери --- */
    const F2 = this.stripF();
    const cut = this.cutting();
    if (cut) {
      const meters = state.speed * dt;
      state.tank = Math.min(100, state.tank + meters * C.tankFillPerMeter);
      /* база ~2 % к концу идеального прохода (обе полосы) */
      state.losses += meters * C.baseLossPercent / (C.stripLengthM * C.stripsTotal);
      /* +2 % к итогу за каждые 0,5 м/с сверх 2,0 (перегрузка молотилки) */
      if (state.speed > C.workSpeedTarget) {
        state.losses += meters * (C.lossPerHalfMs / 0.5) * (state.speed - C.workSpeedTarget) /
                        (C.stripLengthM * C.stripsTotal);
      }
      /* при 100 % и продолжении жатвы: жёлтая подсказка и потери +3 %/с */
      if (state.tank >= 100) state.losses += C.fullTankLossPerSec * dt;
      if (state.substep === 'B1' || state.substep === 'A4') state.substep = 'B2';
    }

    /* --- контрольное действие 2: жатка опущена до входа в хлеб (полоса 1) --- */
    if (!state.marks.m2Checked && state.strip === 1 && F2 >= BOUNDS.grainEnterF) {
      state.marks.m2Checked = true;
      state.marks.m2 = state.header;
      if (state.substep === 'B1' || state.substep === 'A4') state.substep = 'B3';
    }

    /* --- ошибка 1: жатва поднята в хлебе --- */
    const err1Cond = !state.header && state.speed > C.err1SpeedMin && this.inGrainBody();
    if (err1Cond && !state.err1Active) {
      state.err1Active = true;
      this.logError(1, { speed: +state.speed.toFixed(1), header: false, tank: Math.round(state.tank) });
    } else if (!err1Cond && state.err1Active) {
      state.err1Active = false;
      state.err1FrameT = 2;   /* рамка гаснет через 2 с после устранения */
    }
    if (state.err1Active) state.losses += C.err1LossPerSec * dt;
    if (state.err1FrameT > 0) state.err1FrameT -= dt;

    /* --- ошибка 2: превышение скорости (таймер сбрасывается под порогом) --- */
    if (state.speed > C.err2SpeedMin) {
      state.err2HoldT += dt;
      if (state.err2HoldT >= C.err2HoldSec && !state.err2Active) {
        state.err2Active = true;
        this.logError(2, { maxSpeed: +state.speed.toFixed(1), holdSec: C.err2HoldSec });
      }
    } else {
      state.err2HoldT = 0;
      state.err2Active = false;
    }

    /* --- ошибка 5: рваная подача — 5+ переключений за скользящие 10 с --- */
    if (state.engineOn && !state.done) {
      while (state.jerkTimes.length && this.tNow - state.jerkTimes[0] > 10) {
        state.jerkTimes.shift();
      }
      if (state.jerkTimes.length >= C.jerkLimit10s) {
        this.logError(5, { clicks: state.jerkTimes.length });
        state.jerkTimes = [];   /* новое окно после записи */
      }
    }

    /* --- камень на полосе 2 (Б6) --- */
    if (state.strip === 2) {
      const ahead = this.rockAhead();
      const inCourse = this.rockInCourse();
      const brakeDist = (state.speed * state.speed) / (2 * C.rockBrakeMs2) + 1.2;
      if (inCourse && ahead > 0 && ahead <= brakeDist && !state.rockPassed) {
        state.rockStop = true;
      }
      if (!inCourse) {
        state.rockStop = false;
        state.rockPushT = 0;
        if (ahead < -3 && !state.rockPassed) state.rockPassed = true; /* объехал */
      }
      if (state.rockStop) {
        /* давит триггер против принудительного стопа 2 с — ошибка 7 */
        if (state.speed < 0.05 && this.input.throttleFrac > 0) {
          state.rockPushT += dt;
          if (state.rockPushT >= C.rockPushSec) {
            state.rockPushT = 0;
            this.logError(7, { wordIgnored: 'объедь по стрелке' });
            state.err7LastT = state.time;
          }
        } else if (state.speed >= 0.05) {
          state.rockPushT = 0;
        }
      }
    }

    /* --- выгрузка (В2): темп 12,5 %/с, пауза при движении --- */
    if (state.unloadActive) {
      if (state.speed > C.unloadSpeedMax) {
        /* тронулся во время выгрузки: выгрузка на паузе, строки не пишем */
      } else {
        state.tank = Math.max(0, state.tank - (100 / C.unloadDurationSec) * dt);
        if (state.tank <= 0) { this.endRide('unloaded'); }
      }
    }

    /* --- конец полосы 2: зона выгрузки и линия конца поля --- */
    if (state.strip === C.stripsTotal && F2 >= BOUNDS.inZoneLoF && !state.checkpoints.K3 && state.phase === 'run') {
      this.capture('K3', { phase: 'unload', substep: 'V1' });
      state.phase = 'unload';
      state.substep = 'V1';
    }
    if (state.strip === 2 && F2 >= BOUNDS.endLineF && !state.done) {
      this.endRide('line');
    }

    /* --- ошибка 7: активная красная подсказка не устранена 5 с --- */
    this.computeHint();
    if (this.activeRedCause && !state.rockStop) {
      if (state.redHintStart === null) state.redHintStart = state.time;
      const overdue = state.time - state.redHintStart;
      if (overdue >= C.hintGraceSec &&
          (state.err7LastT === null || state.time - state.err7LastT >= C.err7CooldownSec)) {
        this.logError(7, { wordIgnored: ERR_WORDS[this.activeRedCause] });
        state.err7LastT = state.time;
      }
    } else if (state.rockStop) {
      if (state.redHintStart === null) state.redHintStart = state.time;
    } else {
      state.redHintStart = null;
      state.err7LastT = null;
    }
  },

  get activeRedCause() {
    if (state.err1Active) return 1;
    if (state.err2Active) return 2;
    if (state.err6Active && !this.inZone()) return 6;
    if (state.rockStop) return 'rock';
    return null;
  },

  capture(id, extra) {
    state.checkpoints[id] = Object.assign({
      strip: state.strip, F: this.stripF(), tank: state.tank,
      header: state.header, phase: state.phase
    }, extra || {});
    if (!this.demo) console.log(JSON.stringify({ checkpoint: id, t: Math.round(state.time), tank: Math.round(state.tank) }));
  },

  /* --- конец заезда и итог (В3, ошибка 3) --- */
  endRide(reason) {
    if (state.done) return;
    state.unloadActive = false;
    state.done = true;
    state.phase = 'done';
    state.speed = 0;
    this.input.throttleFrac = 0;
    /* ошибка 3: конец заезда при tank > 10 % */
    if (state.tank > SCENE_CONFIG.tankResiduePercent) {
      this.logError(3, { tank: Math.round(state.tank) });
      state.doneFail = true;
      state.doneReason = 'grain';
    } else if (reason === 'unloaded') {
      state.doneReason = 'unloaded';
    } else {
      state.doneReason = 'exit';
    }
    /* автоотметки (раздел 5 ТЗ) */
    state.marks.m3 = !state.errorLog.some(function (e) { return e.type === 2; }) &&
                     state.losses <= SCENE_CONFIG.lossOkPercent;
    state.marks.m4 = state.tank < SCENE_CONFIG.tankResiduePercent && state.unloadInsideZone;
    const c12 = state.errorLog.filter(function (e) { return e.type === 1 || e.type === 2; }).length;
    const c37 = state.errorLog.filter(function (e) { return e.type >= 3 && e.type <= 7; }).length;
    const okTime = state.time <= 420;         /* норма 3-5 мин, стоп 7 мин [подкрутить] */
    state.profile = (state.marks.m1 && state.marks.m2 && state.marks.m3 && state.marks.m4 &&
                     c12 === 0 && c37 <= 1 && okTime &&
                     state.attempt <= 2 && !state.training) ? 'да' : 'нет';
    state.summary = {
      time: Math.round(state.time), dist: Math.round(state.dist),
      tank: Math.round(state.tank), losses: Math.round(state.losses),
      errorsByType: [1, 2, 3, 4, 5, 6, 7].map(function (t) {
        return state.errorLog.filter(function (e) { return e.type === t; }).length;
      }),
      marks: [state.marks.m1, state.marks.m2, state.marks.m3, state.marks.m4],
      profile: state.profile, attempt: state.attempt, training: state.training
    };
    if (!this.demo) console.log(JSON.stringify({ summary: state.summary }));
  },

  /* --- подсказки HUD: приоритет красная > жёлтая > серая (раздел 7 ТЗ) --- */
  computeHint() {
    const C = SCENE_CONFIG;
    const F = this.stripF();
    let color = 'grey', l1 = '', l2 = '';
    if (state.done) {
      if (state.doneFail) { color = 'red'; l1 = 'заезд не засчитан: зерно в бункере'; l2 = 'рестарт «Сначала» (F) или с контрольной точки (K)'; }
      else if (state.doneReason === 'unloaded') { color = 'grey'; l1 = 'заезд выполнен'; l2 = 'итог на экране'; }
      else { color = 'grey'; l1 = 'заезд прерван'; l2 = 'итог на экране'; }
      this.setHint(color, l1, l2); return;
    }
    if (state.paused) { this.setHint('grey', 'ПАУЗА', 'поле и таймер заморожены (Space)'); return; }
    if (state.turnStage) {
      if (state.phase === 'turn') { this.setHint('grey', 'разворот на полосу 2', ''); return; }
      this.setHint('grey', 'переустановка поля', ''); return;
    }
    /* красные: ошибки 1, 2, стоп у камня */
    if (state.err1Active) {
      this.setHint('red', 'опусти жатку', 'жатва поднята в хлебе: непрокос, потери растут'); return;
    }
    if (state.err2Active) {
      this.setHint('red', 'сбрось скорость', 'превышение скорости: отпусти газ'); return;
    }
    if (state.rockStop) {
      const dir = state.lateral === 0 ? 'вправо (D)' : (state.lateral > 0 ? 'влево (A)' : 'вправо (D)');
      this.setHint('red', 'объедь по стрелке: стик ' + dir, 'камень в курсе: смести поле вбок'); return;
    }
    /* ошибка 6: стрелка на зону, пока не доехал */
    if (state.err6Active && !this.inZone() && state.tank > C.tankResiduePercent) {
      const dz = Math.max(0, Math.round(this.distToZone()));
      this.setHint('red', 'остановился вне зоны выгрузки', 'доехать до кольца: ' + dz + ' м'); return;
    }
    /* жёлтые: препятствие, бункер полон */
    const ahead = this.rockAhead();
    if (state.strip === 2 && ahead <= C.rockWarnDist && ahead > -1 && this.rockInCourse() && !state.rockPassed) {
      this.setHint('yellow', 'впереди препятствие: снизь скорость и объедь', 'стик вбок до 2,5 м (A/D), потом в центр'); return;
    }
    if (state.tank >= 100 && cutZone(F) === 'grain') {
      this.setHint('yellow', 'бункер полон: подъезжай к прицепу', 'потери растут +3 %/с'); return;
    }
    if (state.unloadActive) {
      if (state.speed > C.unloadSpeedMax) { this.setHint('grey', 'остановись: выгрузка на паузе', 'скорость < 0,2 м/с'); return; }
      this.setHint('grey', 'идёт выгрузка: стой на месте', 'бункер ' + Math.round(state.tank) + ' %'); return;
    }
    /* серые справки по подшагам */
    if (state.phase === 'inspect') {
      if (state.checklist < 3) {
        const names = ['панель приборов', 'рычаг подачи', 'рычаг жатки'];
        this.setHint('grey', 'осмотр: кликни подсвеченный орган — ' + names[state.checklist], 'клавиши 1 / 2 / 3 или луч контроллера');
      } else if (!state.engineStarting && !state.engineOn) {
        this.setHint('grey', 'зажигание: нажми «ПУСК»', 'клавиша P или луч на кнопку');
      }
      return;
    }
    if (state.engineStarting) { this.setHint('grey', 'двигатель запускается, прогрев ' + Math.ceil(SCENE_CONFIG.warmupSec - state.warmT) + ' с', ''); return; }
    if (state.phase === 'ready') { this.setHint('grey', 'двигатель работает', 'газ: правый триггер (клавиша W)'); return; }
    if (state.phase === 'unload') {
      if (this.inZone()) {
        if (state.speed >= C.unloadSpeedMax) this.setHint('grey', 'в зоне выгрузки: остановись', 'скорость < 0,2 м/с, затем «ВЫГРУЗКА» (U)');
        else if (state.tank > 0) this.setHint('grey', 'выгрузка готова: нажми «ВЫГРУЗКА» (U)', '');
        else this.setHint('grey', 'выгрузка готова: нажми «ВЫГРУЗКА» (U)', '');
      } else if (F > BOUNDS.inZoneHiF && F < BOUNDS.endLineF) {
        this.setHint('grey', 'зона проехана: конец поля впереди', 'двигайся к линии, заезд закончится');
      }
      return;
    }
    /* фаза run */
    if (state.strip === 1) {
      if (F >= BOUNDS.cutEndF) {
        if (state.speed >= 0.3) this.setHint('grey', 'подними жатку и снизь скорость', 'клик по рычагу жатки (H), отпустить газ');
        else this.setHint('grey', 'нажми «РАЗВОРОТ» (R)', 'кнопка у конца полосы');
      } else if (!state.header && this.distToGrain() <= 10 && this.distToGrain() > 0) {
        this.setHint('grey', 'до хлеба ' + Math.round(this.distToGrain()) + ' м: опусти жатку', 'клик по рычагу жатки (H)');
      } else if (F >= GEO.stripGuardF) {
        this.setHint('grey', 'конец поля: нажми «РАЗВОРОТ» (R)', '');
      } else {
        /* волна Б, фикс отображения: раньше здесь стоял «пустой» return и
           подсказка «до хлеба N м» зависала на весь проход полосы 1;
           очистка подсказки, состояние машины не затрагивается */
        this.setHint('grey', '', '');
      }
      return;
    }
    /* полоса 2 */
    if (F >= BOUNDS.cutEndF) {
      const dz = Math.max(0, Math.round(this.distToZone()));
      if (dz > 0) this.setHint('grey', 'до зоны выгрузки ' + dz + ' м', 'кольцо и столбики впереди');
      else this.setHint('grey', 'в зоне выгрузки', 'остановись: скорость < 0,2 м/с');
      return;
    }
    if (!state.header && this.distToGrain() <= 10 && this.distToGrain() > 0) {
      this.setHint('grey', 'до хлеба ' + Math.round(this.distToGrain()) + ' м: опусти жатку', 'клик по рычагу жатки (H)');
      return;
    }
    if (state.rockPassed && Math.abs(state.lateral) > 0.5) {
      this.setHint('grey', 'верни поле в центр полосы', 'стик в центр'); return;
    }
    this.setHint('grey', '', '');
  },
  setHint(color, l1, l2) {
    this.hint.color = color; this.hint.line1 = l1; this.hint.line2 = l2;
  }
};

function cutZone(F) {
  if (F >= BOUNDS.cutStartF && F <= BOUNDS.cutEndF) return 'grain';
  return 'clean';
}

/* ============ 3.5. Мини-зачёт: 5 вопросов (блок 09, ночь 20-11) ======
   ТЗ ночь-20-11-план.md, блок 09: экран зачёта после итога заезда -
   DOM-оверлей вне сцены (не 3D), порог 4/5, результат вписывается
   строкой #finalExam в итоговую панель. Вопросы - один в один из
   методички-занятия-v01.md, раздел 6 (один набор для теста «до» и
   зачёта «после»), дистракторы построены по карте ошибок той же
   методички (раздел 3) и порядку подшагов заезда - ничего
   постороннего. Эталон методички = индекс correct. Ядро Core эти
   данные не читает: Node-тест не трогает, использует их только
   визуальный DOM-слой (setupExam ниже). */
/* Блок 18 (ночь 21-11): мини-зачёт временно выключен - слово Даниила
   «пока закомменть тест внутри игры, он не нужен». Один флаг гейтит
   ВСЕ точки открытия: автопоказ оверлея после итога, клавишу Q,
   таб-кнопку #examTab и строку #finalExam на панели итога. Код
   зачёта и DOM-оверлей index.html НЕ удалены - true возвращает
   зачёт целиком без других правок. */
const EXAM_ENABLED = false;
/* Блок 31 (день 21-11): звук ходьбы ВЫКЛЮЧЕН - слово Даниила «лагает,
   можно его совсем убрать». Один флаг глушит шину foot на входе
   oneShot: шаги прогулки (steps/soil) и ботинки лестницы посадки
   больше НЕ создаются вовсе (нет ни звука, ни нагрузки на аудио-
   поток - лаг уходил именно отсюда). Код walkStep/boots и шина foot
   НЕ удалены - true возвращает звук целиком без других правок.
   Побочно: маркер sndFoot в diagnostics перестаёт расти (шагов
   нет), чеки drv06 «шаги >= 3» устарели вместе с флагом. */
const FOOT_SOUND_ENABLED = false;
const EXAM_QUESTIONS = [
  { /* методичка №1, эталон: осмотреть рабочее место, проверить органы
       управления и панель, затем пуск (дистракторы: ошибка 4 «без
       осмотра в кабину» и перепутанный порядок подшагов А1-А2) */
    q: 'Перечисли первые действия комбайнера после посадки в кабину перед выездом на поле.',
    opts: [
      'Сразу пуск двигателя и выезд: осмотр рабочего места сделает наблюдатель.',
      'Осмотреть рабочее место: панель и органы управления, затем пуск.',
      'Первым делом опустить жатку, затем пустить двигатель.'],
    correct: 1 },
  { /* методичка №2, эталон: до входа (дистракторы: «внутри массива» -
       прямой неверный полюс вопроса, и ход с поднятой жаткой -
       ошибка 1 «жатва поднята в хлебе») */
    q: 'Жатку опускают до входа в хлебной массив или уже внутри него?',
    opts: [
      'До входа в хлебной массив.',
      'Уже внутри массива, на первых метрах полосы.',
      'В любой момент: жатку держат поднятой, хлеб сам ложится под неё.'],
    correct: 0 },
  { /* методичка №3, эталон: пропускная способность молотилки и
       состояние хлеба (дистракторы: гонка на максимуме и правило
       «быстрее - больше намолот», которое методичка отвергает) */
    q: 'Чем определяется рабочая скорость комбайна в заезде?',
    opts: [
      'Максимальной скоростью машины: молотилка справится на любом ходу.',
      'Правилом «быстрее едешь - больше намолот».',
      'Пропускной способностью молотилки и состоянием хлеба.'],
    correct: 2 },
  { /* методичка №4, эталон: подъехать к прицепу, полностью
       остановиться, скорость около нуля, включить выгрузку
       (дистракторы: выгрузка на ходу и «вне зоны» - ошибка 6) */
    q: 'Бункер заполнился, впереди прицеп. Как выполняется выгрузка?',
    opts: [
      'Выгружать на ходу рядом с прицепом, чтобы не тратить время полосы.',
      'Подъехать к прицепу, полностью остановиться (скорость около нуля) и включить выгрузку.',
      'Остановиться в поле сразу за полосой и выгрузить зерно на землю.'],
    correct: 1 },
  { /* методичка №5, эталон: устраняет причину и продолжает работу,
       игнорировать нельзя (дистракторы: ошибка 7 «проигнорировал
       подсказку» в двух видах) */
    q: 'На панели мигает предупреждение об ошибке. Что делает комбайнер?',
    opts: [
      'Устраняет причину и продолжает работу; игнорировать нельзя.',
      'Продолжает в том же режиме и ждёт, пока предупреждение погаснет само.',
      'Ничего не делает: предупреждение - только индикация, на работу не влияет.'],
    correct: 0 }
];

/* ================= 4. A-Frame слой =================================== */
if (typeof AFRAME !== 'undefined') {
  /* ---- hud-text: текст на canvas-текстуре из локального TTF DejaVu ----
     Встроенные шрифты A-Frame (в т.ч. dejavu-sdf) не содержат кириллицы
     (проверено: 96 глифов ASCII), поэтому HUD рисуется на canvas сам. */
  AFRAME.registerComponent('hud-text', {
    schema: {
      value: { type: 'string', default: '' },
      color: { type: 'string', default: '#cfd6e4' },
      align: { type: 'string', default: 'center' },
      width: { type: 'number', default: 1 },
      bold: { type: 'boolean', default: true },
      slot: { type: 'int', default: 192 }
    },
    init: function () {
      const self = this;
      this.canvas = null;
      this.redraw();
      if (document.fonts && document.fonts.load) {
        document.fonts.load('bold 140px HUDFont').then(function () { self.redraw(); });
        document.fonts.ready.then(function () { self.redraw(); });
      }
    },
    redraw: function () {
      const d = this.data;
      const lines = (d.value || '').split('\n');
      const W = 2048, H = d.slot * lines.length;
      if (!this.canvas || this.canvas.height !== H) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = W; this.canvas.height = H;
        this.tex = new THREE.CanvasTexture(this.canvas);
        this.tex.colorSpace = THREE.SRGBColorSpace;
        this.tex.anisotropy = 4;
        if (!this.mesh) {
          const hMat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false });
          hMat.toneMapped = false;   /* блок 09: HUD-текст вне ACES-тонмапа - hex ровно как в разметке */
          this.mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(d.width, d.width * H / W),
            hMat
          );
          this.mesh.renderOrder = 5;
          this.el.setObject3D('mesh', this.mesh);
        } else {
          this.mesh.geometry.dispose();
          this.mesh.geometry = new THREE.PlaneGeometry(d.width, d.width * H / W);
          this.mesh.material.map = this.tex;
        }
      }
      const ctx = this.canvas.getContext('2d');
      ctx.clearRect(0, 0, W, H);
      /* авто-подгонка размера: самая длинная строка влезает в холст */
      let fs = Math.floor(d.slot * 0.73);
      ctx.font = (d.bold ? 'bold ' : '') + fs + 'px HUDFont, DejaVu Sans, sans-serif';
      let maxLine = 0;
      for (let i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, ctx.measureText(lines[i]).width);
      if (maxLine > W * 0.97) fs = Math.max(24, Math.floor(fs * W * 0.97 / maxLine));
      ctx.font = (d.bold ? 'bold ' : '') + fs + 'px HUDFont, DejaVu Sans, sans-serif';
      ctx.fillStyle = d.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = d.align;
      /* волна Б: тень текста — читаемость HUD над фото-небом без пост-эффектов */
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = Math.max(3, fs * 0.045);
      ctx.shadowOffsetY = Math.max(2, fs * 0.02);
      const x = d.align === 'left' ? 10 : (d.align === 'right' ? W - 10 : W / 2);
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], x, (i + 0.5) * d.slot);
      }
      this.tex.needsUpdate = true;
    },
    update: function () { this.redraw(); },
    remove: function () {
      if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    }
  });

  /* ---- блок 03: фейк-горизонт (небо без фото-панорамы) ----
     Фото-небо волны А (hdri-sky) заменено «нарисованным»: купол-сфера
     с canvas-текстурой (градиент зенит->тёплый светлый горизонт,
     солнце с мягким свечением, статичные облака) = 1 draw call и
     ноль файлов. Дальняя земля - вторая плоскость farm_soil (~1472 м)
     с той же текстурой и выровненной фазой (шва с #ground нет),
     холмы/лесополосы - один merged-меш, дымка запечена в цвет вершин.
     Env-свет для PBR - PMREM из того же купола (как было из фото).
     Блок 13 (зрительный контроль 00:55): стык без тёмной полосы -
     база гряд в цвет тумана, верх бледный; градиент мягче (мостик
     синева->дымка), облака с тенью и вариацией форм, читаемые. */

  const HORIZON = {
    fog: '#d5c7a7',      /* цвет тумана = полоса горизонта купола: стык
                            «дальняя земля / небо» и туман сцены совпадают */
    zenith: '#4b7ecd',
    warm: '#e2d4b2',
    low: '#b9a982'
  };

  /* общая текстура farm_soil: один экземпляр на #ground и дальнюю
     землю (repeat 24x180 у обеих, различие только в UV геометрии) */
  let SOIL_TEX = null;
  let ANISO_CAP = 8;   /* блок 24: мобильные/шлем - 4 (сетап теней) */
  function soilTexture(cb) {
    if (SOIL_TEX) { cb(SOIL_TEX); return; }
    new THREE.TextureLoader().load('assets/farm_soil_diff_2k.jpg', function (tex) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(24, 180);
      tex.colorSpace = THREE.SRGBColorSpace;
      try {
        tex.anisotropy = Math.min(ANISO_CAP,
          AFRAME.scenes[0].renderer.capabilities.getMaxAnisotropy());
      } catch (e) {}
      SOIL_TEX = tex;
      cb(tex);
    });
  }

  /* купол: equirect-canvas 2048x1024. Верх холста = зенит (CanvasTexture
     flipY), u=0.75 смотрит вперёд по курсу (-Z), солнце на u=0.889 ~50°
     влево от курса на высоте ~17° (из кабины видно в левом окне, диск
     не за HUD-панелью). Лёгкий шум - против бандинга. */
  function horizonCanvas() {
    const W = 2048, H = 1024;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.00, HORIZON.zenith);
    g.addColorStop(0.18, '#78a0d4');
    g.addColorStop(0.30, '#9cb8da');
    g.addColorStop(0.40, '#bccadb');   /* синева мягко уходит в серо-голубую к ~18° */
    g.addColorStop(0.44, '#d1d2c4');   /* мостик в тёплое - без резкого жёлтого скачка (блок 13) */
    g.addColorStop(0.47, HORIZON.warm);    /* тёплая светлая дымка у самого горизонта */
    g.addColorStop(0.50, HORIZON.fog);    /* линия горизонта = цвет тумана */
    g.addColorStop(0.56, HORIZON.fog);
    g.addColorStop(0.80, '#c8b894');
    g.addColorStop(1.00, HORIZON.low);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    /* блок 30 (солнце реалистичное, слова Даниила: «солнце
       нереалистичное»): белое пятно-«диск» с купола УБРАНО - диск
       теперь отдельный спрайт sunDisk с лимбом и тонким гало
       (fake-horizon, ниже). На canvas остаётся только широкая
       тёплая закатная дымка вокруг места солнца: атмосферное
       свечение неба + хотспот для PMREM env-света (блики стекла
       кабины блока 29 читаются от него же). Диск чист от
       HUD-панели (та закрывает азимут ±38°, высоту до ~32°) -
       виден в левом окне над полем */
    const sx = Math.round(0.8889 * W), sy = Math.round((0.5 - 17 / 180) * H);
    let rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 190);
    rg.addColorStop(0.00, 'rgba(255,224,170,0.34)');
    rg.addColorStop(0.35, 'rgba(255,216,158,0.16)');
    rg.addColorStop(1.00, 'rgba(255,214,155,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(sx - 190, sy - 190, 380, 380);
    /* облака (блок 13): 11 сгустков, пять форм; каждый пух - два
       прохода: тёпло-серая подложка (ниже и шире) + плотная белая
       масса сверху, перекрывающая верх подложки - серая кромка
       остаётся только вдоль низа = объём. Первые две правки дали
       3-6/10 контраста: тень-оверлей сверху и мягкие ядра. */
    const SHAPES = [
      [[0, 0, 1.0, 1.0], [-0.95, 0.1, 0.6, 0.75], [0.9, 0.12, 0.66, 0.7],
       [-0.45, -0.24, 0.5, 0.8], [0.5, -0.2, 0.46, 0.7]],
      [[0, 0.02, 0.8, 1.0], [-0.55, -0.14, 0.55, 0.8], [0.6, -0.1, 0.5, 0.85],
       [0.05, 0.26, 0.5, 0.6]],
      [[-0.8, 0.04, 0.55, 0.7], [-0.2, 0, 0.8, 0.95],
       [0.55, -0.02, 0.62, 0.8], [1.15, -0.08, 0.45, 0.55]],
      [[0, 0.02, 0.7, 1.0], [0.65, 0.06, 0.5, 0.75], [0.3, -0.12, 0.42, 0.6]],
      [[-1.3, 0.02, 0.35, 0.9], [-0.45, 0.05, 0.42, 0.95],
       [0.35, 0, 0.38, 0.9], [1.1, -0.03, 0.3, 0.75]]
    ];
    const cloud = function (x, y, s, a, sh) {
      SHAPES[sh % 5].forEach(function (p) {
        const r = s * p[2] * 0.5;
        const gx = x + p[0] * s;
        const gy = y + p[1] * s * 0.42;
        /* подложка-тень: холодная серо-голубая (контраст к тёплому
           небу), чуть ниже и шире массы - хвост QC: с земли облака
           читались «блинами» при тёплой тени в тон небу */
        let gg = ctx.createRadialGradient(gx, gy + r * 0.1, 0, gx, gy + r * 0.1, r);
        gg.addColorStop(0, 'rgba(166,176,192,' + (a * p[3] * 0.95).toFixed(3) + ')');
        gg.addColorStop(0.5, 'rgba(172,181,196,' + (a * p[3] * 0.6).toFixed(3) + ')');
        gg.addColorStop(1, 'rgba(178,186,200,0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(gx, gy + r * 0.1, r * 1.2, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        /* масса: плотная белая сверху, перекрывает верх подложки;
           края плотнее - силуэт чётче (хвост QC) */
        const cy = gy - r * 0.07;
        gg = ctx.createRadialGradient(gx, cy, 0, gx, cy, r * 0.92);
        gg.addColorStop(0, 'rgba(255,255,252,' + Math.min(1, a * p[3] + 0.05).toFixed(3) + ')');
        gg.addColorStop(0.5, 'rgba(255,253,246,' + (a * p[3] * 0.97).toFixed(3) + ')');
        gg.addColorStop(0.85, 'rgba(253,249,238,' + (a * p[3] * 0.66).toFixed(3) + ')');
        gg.addColorStop(1, 'rgba(253,249,238,0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(gx, cy, r * 1.02, r * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    /* облака по бортам, назад и вверх (высоты 22-50°): из сидячей
       позы переднее небо перекрыто HUD-панелью (до ~32°) и крышей,
       видимое небо - боковые/задние окна и верх при наклоне головы;
       у солнца (u=0.94) компактное облако ПРАВЕЕ диска - диск не
       тронут, хвост на кромке свечения; две перистых полосы
       (форма 4) высоко - variety форм вместо одинаковых «булок» */
    cloud(1126, 358, 210, 0.92, 0);
    cloud(840, 313, 170, 0.88, 2);
    cloud(240, 331, 210, 0.9, 2);
    cloud(1930, 380, 130, 0.85, 3);
    cloud(553, 335, 190, 0.88, 0);
    cloud(360, 301, 150, 0.82, 1);
    cloud(140, 262, 140, 0.8, 1);
    cloud(330, 245, 210, 0.78, 4);
    cloud(650, 250, 150, 0.8, 2);
    cloud(1050, 300, 160, 0.85, 0);
    cloud(430, 225, 180, 0.75, 4);
    /* лёгкий шум против бандинга широких градиентов */
    const im = ctx.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 10;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(im, 0, 0);
    return cv;
  }

  /* лесополосы/холмы: низкополигональные «зубцы» одним merged-мешем
     (5 гряд, ~1,4 тыс. вершин), MeshBasicMaterial fog:false: реальный
     туман их бы смыл (дальше 220 м), дымка запечена в цвет вершин.
     Блок 13: база гряд = ТОЧНЫЙ цвет тумана (выход из земли без
     тёмной кромки - стык «дальняя земля / небо» совпадает в цвет),
     верх - бледный, чуть темнее тумана: дальние силуэты в дымке,
     а не тёмный забор на линии горизонта */
  function horizonRidges() {
    const FOGC = new THREE.Color(HORIZON.fog);
    /* фронтальная гряда разорвана на 3 сегмента с прогалами:
       сплошная стена на зрительном контроле читалась «тёмной
       полосой» на стыке (блок 13) */
    const ridges = [
      { ax: 'x', at: -680, from: -900, to: -380, h: 15, col: '#bfb59d', seed: 1.7 },
      { ax: 'x', at: -680, from: -260, to: 300, h: 13, col: '#bfb59d', seed: 4.9 },
      { ax: 'x', at: -680, from: 420, to: 900, h: 14, col: '#bfb59d', seed: 8.3 },
      { ax: 'x', at: -520, from: -520, to: 520, h: 9, col: '#c2b8a0', seed: 4.2 },
      { ax: 'x', at: 830, from: -700, to: 700, h: 14, col: '#c9c0aa', seed: 7.9 },
      { ax: 'z', at: 560, from: -400, to: 650, h: 11, col: '#c4bba3', seed: 2.6 },
      { ax: 'z', at: -560, from: -400, to: 650, h: 11, col: '#c4bba3', seed: 5.1 }
    ];
    const pos = [], col = [], idx = [];
    ridges.forEach(function (r) {
      const n = Math.max(8, Math.round((r.to - r.from) / 22));
      /* три яруса цвета (блок 13): база = ТОЧНЫЙ цвет тумана
         (выход из земли без кромки), середина почти в туман,
         гребень чуть темнее - мягкий силуэт в дымке, не «забор» */
      const cTop = new THREE.Color(r.col).lerp(FOGC, 0.45);
      const cMid = new THREE.Color(r.col).lerp(FOGC, 0.72);
      for (let i = 0; i <= n; i++) {
        const a = r.from + (r.to - r.from) * (i / n);
        const w = Math.sin(i * 0.9 + r.seed) * 0.5 +
                  Math.sin(i * 0.37 + r.seed * 2.1) * 0.35;
        const h = r.h * (0.55 + 0.5 * Math.abs(w)) + (i % 3) * 0.4;
        const x = r.ax === 'x' ? a : r.at;
        const z = r.ax === 'x' ? r.at : a;
        pos.push(x, -0.8, z, x, h * 0.55, z, x, h, z);
        col.push(FOGC.r, FOGC.g, FOGC.b,
                 cMid.r, cMid.g, cMid.b, cTop.r, cTop.g, cTop.b);
        if (i < n) {
          const v = pos.length / 3 - 3;
          idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3,
                   v + 1, v + 2, v + 4, v + 2, v + 5, v + 4);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, fog: false, side: THREE.DoubleSide
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  AFRAME.registerComponent('fake-horizon', {
    init: function () {
      const el = this.el;
      const start = function () {
        if (!el.renderer) { setTimeout(start, 250); return; }
        const scene = el.object3D;
        /* запасной фон и цвет тумана из одной палитры (купол перекроет фон) */
        scene.background = new THREE.Color(HORIZON.fog);
        if (scene.fog) scene.fog.color.set(HORIZON.fog);
        const tex = new THREE.CanvasTexture(horizonCanvas());
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(800, 48, 32),
          new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
        );
        dome.name = 'skyDome';   /* блок 20: тик привязывает купол к камере */
        dome.position.set(0, 0, -1.5);   /* старт; дальше едет за камерой */
        scene.add(dome);
        /* блок 09 (графика-пасс): спрайт-гало + аддитивный конус god rays
           у нарисованного солнца - ДЕТИ КУПОЛА (купол едет за камерой,
           солнце не отстаёт от диска на куполе); fog:false обязателен -
           туман far 220 съел бы их на 800 м; toneMapped=false - гало
           читается ярким пятном над ACES-диском; +2 draw calls */
        /* блок 30 прогон 2: гало - КОЛЬЦО с прозрачной серединой
           (прогон 1: горячий центр 0.5 на 11 град ширине сам читался
           «белым пятном», зрение). Дыра 0.26 радиуса = ~3 град - под
           диск (2,5 град) и его тонкое гало; glare-кольцо вокруг,
           широкая атмосфера к краю */
        const mkHalo = function (sz) {
          const cv = document.createElement('canvas');
          cv.width = cv.height = sz;
          const c2 = cv.getContext('2d');
          const gr = c2.createRadialGradient(sz / 2, sz / 2, 1, sz / 2, sz / 2, sz / 2 - 1);
          gr.addColorStop(0.00, 'rgba(255,238,198,0)');
          gr.addColorStop(0.26, 'rgba(255,238,198,0)');
          gr.addColorStop(0.40, 'rgba(255,230,175,0.30)');
          gr.addColorStop(0.72, 'rgba(255,226,168,0.11)');
          gr.addColorStop(1.00, 'rgba(252,232,190,0)');
          c2.fillStyle = gr;
          c2.fillRect(0, 0, sz, sz);
          const t = new THREE.CanvasTexture(cv);
          t.colorSpace = THREE.SRGBColorSpace;
          return t;
        };
        const sunLocal = new THREE.Vector3(-586, 234, -491.5);
        const sunDir = sunLocal.clone().normalize();
        /* блок 30: якорь солнца ЧУТЬ ВНУТРИ купола. Центр купола
           стоит на ~3 м НИЖЕ глаз камеры (dome.position следует за
           машиной по XZ, y=0), поэтому вдоль луча на солнце opaque-
           оболочка купола (R 800) находится на ~799 м - а спрайты
           на «радиусе» sunLocal (799,8 м от центра) оказывались ЗА
           ней: купол перекрывал диск и гало (A/B-дифф давал ноль
           пикселей, виден был только старый конус, пересекавший
           оболочку). Якорь 0.98 = ~784 м, на ~15 м внутри оболочки;
           направление то же - экранно всё ложится на нарисованный
           диск купола, свет B24 не меняется (направление идентично). */
        const sunAnchor = sunLocal.clone().multiplyScalar(0.98);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: mkHalo(128), transparent: true, opacity: 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
          toneMapped: false
        }));
        halo.position.copy(sunAnchor);
        halo.scale.set(160, 160, 1);   /* ~11 град в кадре на 800 м */
        dome.add(halo);
        /* блок 30: конус god rays ПЕРЕСОБРАН. Прежний (B09) 70x600
           стоял устьем К камере между солнцем и глазом - DoubleSide
           аддитивно складывался сам с собой и размывал сидячий кадр
           белым пятном ~25 тыс. пикселей центральной зоны (iso-пробы
           блока 30: выключение конуса гасило пятно, диск/гало вклада
           не давали). Новый вал: устье 60 м (= ~4,4 град) ПРИ солнце,
           лучи сходятся К камере (260 м, весь внутри купола) - лучи
           читаются от диска «на зрителя», сидячий кадр не задевают;
           opacity 0.12 (DoubleSide: из кабины видна внутренняя
           стенка вала). */
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(60, 260, 24, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xfff2cf, transparent: true, opacity: 0.12,
            blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
            side: THREE.DoubleSide, toneMapped: false })
        );
        cone.position.copy(sunAnchor.clone().sub(sunDir.clone().multiplyScalar(130)));
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir.clone().negate());
        cone.frustumCulled = false;
        dome.add(cone);
        /* блок 30 (солнце реалистичное): диск с мягким лимбом вместо
           белого пятна купола. Спрайт-текстура assets/sun-disk-256.png -
           процедурная PIL (генератор ночь-21-11/gen-sun.py): золотисто-
           тёплое ядро -> оранжевый лимб с затемнением -> тонкое гало
           (до 114 px из 128). НОРМАЛЬНОЕ смешивание: диск ЗАМЕНЯЕТ
           небо под собой, тёмный лимб читается (аддитив на ярком
           небе сатурировал всё в белое - грабля прогона 1). Якорь ТОТ
           ЖЕ sunLocal - конус god rays B09 и directional свет B24 не
           тронуты, тень на земле по-прежнему совпадает с солнцем.
           Масштаб 48 м на ~800 м = диск ~2,5 град + гало до ~3,3 град
           (было пятно ~10 град). toneMapped=false - диск не тускнеет
           под ACES. +1 draw call. Асинхронная загрузка: до прихода
           текстуры диск невидим, атмосферное гало уже стоит. */
        /* солнце-свечение (v0.46, слова Даниила: «солнце не очень
           выглядит»): диск с лимбом выглядел жёлтым шаром-«желтком»
           (телефонный кадр). Новая текстура assets/sun-glow-256.png
           (генератор ночь-21-11/gen-sun-glow.py): белое маленькое
           ядро -> ГАУССОВО тёплое свечение -> alpha 0, НИКАКОЙ
           видимой кромки - нормальное смешивание плавно уходит в
           дымку купола (B30). Якорь/конус B09/directional B24 не
           тронуты, тень совпадает с солнцем. Масштаб 70 м: ядро
           ~0,7 град + гало ~5 град. toneMapped=false. +1 dc. */
        const sunDisk = new THREE.Sprite(new THREE.SpriteMaterial({
          transparent: true, opacity: 1.0,
          depthWrite: false, fog: false, toneMapped: false
        }));
        sunDisk.name = 'sunDisk';
        sunDisk.position.copy(sunAnchor);
        sunDisk.scale.set(70, 70, 1);
        sunDisk.visible = false;
        dome.add(sunDisk);
        new THREE.TextureLoader().load('assets/sun-glow-256.png', function (t) {
          t.colorSpace = THREE.SRGBColorSpace;
          sunDisk.material.map = t;
          sunDisk.material.needsUpdate = true;
          sunDisk.visible = true;
        }, undefined, function () {
          console.warn('sun-glow-256.png не загрузился - солнце осталось атмосферным гало B09');
        });
        try {
          const pmrem = new THREE.PMREMGenerator(el.renderer);
          scene.environment = pmrem.fromEquirectangular(tex).texture;
          pmrem.dispose();
        } catch (e) { /* без env-света сцена работает и с одним hemisphere */
          console.warn('PMREM env не собрался (блок 09, крючок 3): ', e);
        }
        /* блок 20: дальняя земля и лесополосы - дети СЦЕНЫ (мир статичен,
           параллакс честный без прокрутки), центр z -120 над игровой
           зоной (старт 0 -> конец полосы 2 +3,5 м); фаза farm_soil
           совпадает с #ground: края плоскости лежат на линиях его
           тайловой сетки (1472 = 32 ширины #ground, 1844 м = 922 тайла
           по 2 м), оба центра на чётных z - стык фазы сохранён */
        soilTexture(function (soil) {
          const geo = new THREE.PlaneGeometry(1472, 1844);
          const uv = geo.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, uv.getX(i) * 32, uv.getY(i) * (922 / 180));
          }
          const far = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            map: soil, roughness: 1, metalness: 0
          }));
          far.rotation.x = -Math.PI / 2;
          far.position.set(0, -0.05, -120);
          far.name = 'farGround';
          far.receiveShadow = true;   /* блок 24: земля принимает (инертно при ?noshadow=1) */
          scene.add(far);
        });
        scene.add(horizonRidges());
      };
      start();
    }
  });

  /* ---- блок 04: помощники интерьера кабины ---- */

  /* слияние набора BufferGeometry в один меш с цветами вершин
     (THREE.BufferGeometryUtils в бандле A-Frame недоступен - merge
     вручную: позиции/нормали/цвета + индексы со сдвигом) */
  function mergeParts(parts) {
    let off = 0;
    const vp = [], vn = [], vc = [], vi = [];
    parts.forEach(function (p) {
      const g = p.geo.clone().applyMatrix4(p.matrix);
      const pos = g.attributes.position, nor = g.attributes.normal;
      const c = new THREE.Color(p.color);
      for (let i = 0; i < pos.count; i++) {
        vp.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        vn.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        vc.push(c.r, c.g, c.b);
      }
      const idx = g.index;
      for (let i = 0; i < idx.count; i++) vi.push(idx.getX(i) + off);
      off += pos.count;
      g.dispose(); p.geo.dispose();
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(vn, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
    geo.setIndex(vi);
    return geo;
  }

  /* приборка-биннакль у правой стойки (ТЗ блока 04): циферблаты
     оборотов/скорости/бункера + ряд ламп, локальный DejaVu.
     Блок 06: перерисовка по состоянию (st = {rpm, kmh, tank, stop,
     beacon, header, sep, road, neut}) - стрелки живут, лампы
     зеркалят тумблеры консоли; без st - статика блока 04 */
  /* блок 08 (ночь 21-11): тахометр 2.0 - переразметка канваса биннакля
     в JD-стиле по официальной иллюстрации мануала ZX018667 (зона A
     CornerPost): язык оформления референса - сегментные дуговые
     окантовки шкал, фирменный жёлтый #FFDE00, зелёная полоса-логотип
     сверху - при живых стрелках от state (clusterTick не меняется,
     перерисовка по ключу значений, максимум 2 Гц). От буквольной
     компоновки ZX018667 (два дуговых окна + три цифровых) берём стиль,
     а не раскладку: задание требует три круглых циферблата */
  function cabClusterDraw(cv, st) {
    st = st || {};
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#0b0d10';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#39424b'; ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
    /* фирменная зелёная полоса-логотип JD сверху (вместо текста) */
    ctx.fillStyle = '#367C2B';
    ctx.fillRect(10, 8, W - 20, 6);
    const dials = [
      { cx: 130, label: 'ОБОРОТЫ n/min', max: 30,
        val: st.rpm !== undefined ? st.rpm : 19,
        zones: [[18, 24, '#367C2B'], [24, 26, '#FFDE00'], [26, 30, '#C0392B']],
        step: 5 },
      { cx: 360, label: 'СКОРОСТЬ км/ч', max: 25, val: st.kmh || 0,
        zones: [[0, 7.2, '#367C2B'], [7.2, 9, '#FFDE00'], [9, 12.6, '#C0392B']],
        step: 5 },
      { cx: 590, label: 'БУНКЕР %', max: 100, val: st.tank || 0,
        zones: [[0, 85, '#367C2B'], [85, 95, '#FFDE00'], [95, 100, '#C0392B']],
        step: 25 }
    ];
    dials.forEach(function (d) {
      const cy = 100, r = 86;
      ctx.beginPath(); ctx.arc(d.cx, cy, r + 3, 0, Math.PI * 2);
      ctx.fillStyle = '#101418'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#2c343c'; ctx.stroke();
      /* сегментная окантовка шкалы - штрихи R+3 через 4 град (дуги A/B
         референса ZX018667) */
      ctx.strokeStyle = '#8d99a6'; ctx.lineWidth = 1.5;
      for (let dg = 0; dg < 360; dg += 4) {
        const sa = dg * Math.PI / 180;
        ctx.beginPath();
        ctx.moveTo(d.cx + Math.cos(sa) * (r + 2), cy + Math.sin(sa) * (r + 2));
        ctx.lineTo(d.cx + Math.cos(sa) * (r + 6), cy + Math.sin(sa) * (r + 6));
        ctx.stroke();
      }
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      const ang = function (v) { return a0 + (a1 - a0) * (v / d.max); };
      d.zones.forEach(function (z) {
        ctx.beginPath();
        ctx.arc(d.cx, cy, r - 8, ang(z[0]), ang(z[1]));
        ctx.strokeStyle = z[2]; ctx.lineWidth = 7; ctx.stroke();
      });
      ctx.strokeStyle = '#8d99a6';
      ctx.font = 'bold 19px HUDFont, DejaVu Sans, sans-serif';
      ctx.fillStyle = '#aeb9c4';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let v = 0; v <= d.max; v += 1) {
        const a = ang(v), big = (v % d.step === 0);
        const r1 = r - (big ? 14 : 7), r2 = r - 2;
        ctx.beginPath();
        ctx.lineWidth = big ? 3 : 1.5;
        ctx.moveTo(d.cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(d.cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
        if (big) {
          const rt = r - 27;
          ctx.fillText(String(v), d.cx + Math.cos(a) * rt, cy + Math.sin(a) * rt);
        }
      }
      const a = ang(d.val);
      /* стрелка: белый корпус + красный кончик 18 px (была целиком
         красная; белый корпус на тёмном фоне читается лучше) */
      const ax = d.cx + Math.cos(a) * (r - 17);
      const ay = cy + Math.sin(a) * (r - 17);
      const tipLen = Math.min(18, r - 17);
      const tx = ax - Math.cos(a) * tipLen, ty = ay - Math.sin(a) * tipLen;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.cx - Math.cos(a) * 10, cy - Math.sin(a) * 10);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = '#e8edf4'; ctx.lineWidth = 5; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx, ty); ctx.lineTo(ax, ay);
      ctx.strokeStyle = '#e05c4b'; ctx.lineWidth = 5; ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.arc(d.cx, cy, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#39424b'; ctx.fill();
      ctx.font = 'bold 26px HUDFont, DejaVu Sans, sans-serif';
      ctx.fillStyle = '#c3ccd6';
      ctx.fillText(d.label, d.cx, 200);
    });
    /* ряд индикаторных ламп с подписями (блок 06: зеркало тумблеров:
       СТОП - Quick-Stop, МАЯК/СЕП/ДОРОЖН - консоль, ЖАТКА - state.header,
       НЕЙТР - двигатель не запущен; блок 05: лампа 4WD - тумблер привода;
       блок 08: ряд 7 ламп равномерно 90 px, фирменные #FFDE00/#367C2B
       вместо тусклых #c9a227/#3f8f3f) */
    const lamps = [
      ['СТОП', '#C0392B', !!st.stop], ['МАЯК', '#FFDE00', !!st.beacon],
      ['ЖАТКА', '#367C2B', !!st.header], ['СЕП', '#367C2B', !!st.sep],
      ['ДОРОЖН', '#FFDE00', !!st.road], ['4WD', '#FFDE00', !!st.fourwd],
      ['НЕЙТР', '#367C2B', st.neut !== false]
    ];
    lamps.forEach(function (l, i) {
      const x = 90 + i * 90, y = 340;
      ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2);
      ctx.fillStyle = l[2] ? l[1] : '#1a2027'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#39424b'; ctx.stroke();
      /* QC ит. 5 (попытка 5): подписи 17 -> 20 px и светлее #aeb9c4
         (зрение трижды «читаются с трудом»; 20 px - потолок без
         слипания: «ДОРОЖН» 108 px при шаге ряда 90, зазоры до соседей
         9-13 px, замер PIL DejaVuSans-Bold) */
      ctx.font = 'bold 20px HUDFont, DejaVu Sans, sans-serif';
      ctx.fillStyle = '#aeb9c4';
      ctx.fillText(l[0], x, 380);
    });
  }

  /* блок 08 (ночь 21-11, ТЗ-HUD 4.1/4.2): хвосты органов ввода в
     подсказках заезда по платформе. Словари точных строк Core.hint
     (Node-ядро не тронуто). Блок 10 пересобрал строки под кнопки
     Quest: A - жатка, B - выгрузка, X - пауза (Y - выход/посадка
     с блока 07); ПУСК и таблички остаются за лучом */
  const XR_HINT_L1 = {
    'объедь по стрелке: стик влево (A)': 'объедь по стрелке: стик влево',
    'объедь по стрелке: стик вправо (D)': 'объедь по стрелке: стик вправо',
    'нажми «РАЗВОРОТ» (R)': 'нажми «РАЗВОРОТ»',
    'конец поля: нажми «РАЗВОРОТ» (R)': 'конец поля: «РАЗВОРОТ» лучом',
    'выгрузка готова: нажми «ВЫГРУЗКА» (U)': 'выгрузка готова: кнопка B'
  };
  const XR_HINT_L2 = {
    'клавиши 1 / 2 / 3 или луч контроллера': 'нажми курок',
    'клавиша P или луч на кнопку': 'наведи луч на кнопку, нажми курок',
    'газ: правый триггер (клавиша W)': 'газ: правый курок',
    'клик по рычагу жатки (H), отпустить газ': 'кнопка A (жатка), отпустить курок',
    'клик по рычагу жатки (H)': 'кнопка A: жатка вниз / вверх',
    'стик вбок до 2,5 м (A/D), потом в центр': 'правый стик вбок до 2,5 м, потом в центр',
    'камень в курсе: смести поле вбок': 'правый стик вбок',
    'стик в центр': 'правый стик в центр',
    'кнопка у конца полосы': 'табличка «РАЗВОРОТ»: луч и курок',
    'скорость < 0,2 м/с, затем «ВЫГРУЗКА» (U)': 'скорость < 0,2 м/с, затем кнопка B',
    'поле и таймер заморожены (Space)': 'поле и таймер заморожены · кнопка X (пауза)'
  };
  const PC_HINT_SUB = [
    ['стик вбок до 2,5 м (A/D), потом в центр',
     'стрелками ←/→ вбок до 2,5 м, потом в центр'],
    ['объедь по стрелке: стик влево (A)', 'объедь по стрелке: влево (стрелка ←)'],
    ['объедь по стрелке: стик вправо (D)', 'объедь по стрелке: вправо (стрелка →)'],
    ['камень в курсе: смести поле вбок', 'стрелками ←/→ смести поле вбок'],
    ['стик в центр', 'стрелки в центр'],
    ['газ: правый триггер (клавиша W)', 'газ: W (Shift+W транспортный)']
  ];

  AFRAME.registerComponent('harvest-game', {
    init: function () {
      const self = this;
      const scene = this.el;
      this.field = scene.querySelector('#field');
      /* блок 20: #machine - обёртка мира (корпус + #cab с камерой);
         placeMachine пишет ей позицию/heading одним write за тик */
      this.machine = scene.querySelector('#machine');
      this.machineObj = this.machine && this.machine.object3D;
      this.machinePos = { x: 0, z: 0, heading: 0 };
      this._v3 = new THREE.Vector3();
      /* блок 14: переиспользуемые объекты горячего тика (выгрузка, лучи):
         ноль аллокаций на кадр, см. ветку grainStream и handRay */
      this._gsFrom = new THREE.Vector3();
      this._gsTo = new THREE.Vector3();
      this._gsDir = new THREE.Vector3();
      this._gsUp = new THREE.Vector3(0, 1, 0);
      /* блок 20: экспорт обёртки для стенда (ТЗ-настоящее-движение 5.1):
         machine - живой объект (placeMachine мутирует поля на месте),
         near/cutIdx - геттеры, stripF - функция; W.trailer - мировая
         позиция прицепа (ставит buildField) */
      HarvestDemo.W = {
        machine: this.machinePos,
        get near() { return self.near; },
        get cutIdx() { return self.cutIdx || 0; },
        get trailer() { return self.trailerWorld; },
        get grainFill() { return self._gitFill || 0; },   /* блок 23: зерно в прицепе, % */
        get sndMix() { return self.sndMixState || null; },  /* блок 06: микшер приёмки drv06 */
        get sndEv() { return self.sndEv || []; },          /* блок 06: one-shot-события */
        get free() { return self.free || null; },          /* блок 25: поза свободной езды */
        get freeCut() { return self.freeCut || null; },    /* блок 25: срезанные сегменты */
        stripF: function () { return Core.stripF(); },
        mech: null   /* блок 21: заполнит buildMechNow (колёса/жатка/шнек) */
      };
      this.keys = {};
      this.hudT = 0;
      this.frameT = 0;
      this.audioReady = false;
      /* ?autodrive=1: сценарный прогон для headless-скриншота и быстрой
         проверки сцены без шлема; обычный запуск не затрагивает.
         ?speedup=N: ускорение симуляции для тестов (по умолчанию 1). */
      this.autodrive = /[?&]autodrive/.test(window.location.search);
      /* блок 28 (день 21-11): свободная езда - режим ПО УМОЛЧАНИЮ
         (слова Даниила: «поворачивать и куда угодно ехать нельзя
         только в конце»). bshap.ru/demo - свободная езда; учебное
         упражнение - ?ex=1 (ссылка для директоров); ?free=1 остаётся
         синонимом (ссылки ночи не ломаем). ?autodrive=1 и ?demo=1 -
         сценарные прогоны УПРАЖНЕНИЯ: их запускаем в ex-режиме,
         иначе скрипт-показ молча ломается о спящий Core */
      this.freeMode = !(/[?&]ex/.test(window.location.search) ||
                       this.autodrive ||
                       window.location.search.indexOf('demo=1') >= 0);
      this.speedup = 1;
      const mSp = window.location.search.match(/[?&]speedup=(\d+)/);
      if (mSp) this.speedup = Math.max(1, Math.min(60, parseInt(mSp[1], 10)));
      Core.onRelayout = function (strip, F) { self.layoutField(strip, F); };
      /* блок 06 (ночь 21-11): шторка blackout = duck мастера 0.30,
         НЕ mute - мотор за шторкой слышно (ТЗ-звук-микшер 3.3/Г5) */
      Core.onBlackout = function (on) { self.setBlackout(on); self.duckMaster(on); };

      /* волна В: модель корпуса по COMBINE_MODEL — до buildField,
         чтобы прицеп и зерно встали на сторону выгрузного шнека */
      this.M = COMBINE_MODELS[COMBINE_MODEL] || COMBINE_MODELS.grab3d;
      this.applyCombineVisual();
      if (this.M.interior) this.buildCabInterior();  /* блок 04: салон JD */
      if (this.M.reel) this.buildReel();   /* блок 15: мотовило на жатку */
      if (this.M.mech) this.buildMachineMech();   /* блок 21: колёса/шнек/наклон жатки */
      /* блок 03 (ночь 21-11): живой руль + управляемый разворот. Руль
         строится у JD (свой узел руля в GLB отсутствует); у grab3d
         крутится старый примитив #cabWheel, у niva руль в GLB без
         узла (расхождение - README, раздел блока 03) */
      if (this.M.interior) this.buildSteeringWheel();
      this.steerIn = 0; this.steerS = 0; this.wheelA = 0;
      this.yawVis = 0; this.turnArc = null;
      this.lastLateral = state.lateral;
      this.buildField();
      /* блок 25/28: свободная езда (с блока 28 - режим по умолчанию) -
         визуальный слой поверх спящего Core. Упражнение не живёт:
         газ до Core не доходит (pollXR держит входы нулевыми),
         F/lateral/полосы/ошибки не растут; позиция/heading
         интегрирует freeTick. Мягкое отключение гейтов пуска -
         штатный старт через API Core (осмотр -> ПУСК): двигатель
         греется и звучит как в заезде, рычаг жатки (гейт phase)
         работает сразу после посадки */
      if (this.freeMode) {
        this.free = { x: 0, z: 0, h: 0, speed: 0, seedX: 1e9, seedZ: 1e9 };
        this.freeCut = { 1: new Uint8Array(this.rows1.length),
                         2: new Uint8Array(this.rows2.length) };
        this.freeCutN = 0;
        Core.clickInspect(0); Core.clickInspect(1); Core.clickInspect(2);
        Core.clickStart();
      }
      this.buildWheat();   /* волна Б: клампы-карточки, срез синхронен Core */
      this.buildNearWheat();   /* блок 02: ближняя зона - GLB-инстансы Quaternius (CC0) */
      this.buildProps();       /* блок 15: CC0-пропсы в мировых (обочины/ЛЭП/амбар/двор) */
      this.setupBoarding();    /* блок 05: старт снаружи у комбайна, посадка - фаза */
      this.setupStartCards();  /* блок 08: карточка управления при старте (ПК/шлем) */
      this.setupToggles();     /* блок 06: интерактивные тумблеры/ручки консоли */
      this.setupExam();        /* блок 09: мини-зачёт - DOM-оверлей вне сцены */
      this.wireKeyboard();
      this.wireXR();
      this.wireClickables();
      this.makeCabGlassSeeThrough();
      this.setupShadows();     /* блок 24: тени/свет на всех платформах (?noshadow=1 - выключатель) */
      this.setupGroundDetail(); /* блок 24: детальная земля на игровой коридор */
      this.setupGround();
      this.setupParticles();
      /* сэмплы (волна А) грузим ПОСЛЕ старта сцены — не блокируют загрузку;
         разблокировка аудио остаётся на жесте «ПУСК» */
      const loadSnd = function () { setTimeout(function () { self.loadSounds(); }, 500); };
      if (this.el.hasLoaded) loadSnd();
      else this.el.addEventListener('loaded', loadSnd);
      this.syncButtons();
      this.errorTrap();
      setTimeout(function () { self.layoutField(1, 0); }, 50);
      const dg = document.getElementById('diagnostics');
      if (dg) dg.setAttribute('value', 'scene init ok');
    },

    /* стекло кабины GLB: делаем прозрачным, иначе курсант смотрит в него
       изнутри и не видит поля (проверено на скриншоте headless-chrome) */
    makeCabGlassSeeThrough: function () {
      const body = document.getElementById('combine-body');
      if (!body) return;
      const fix = function () {
        if (!body.object3D) return;
        body.object3D.traverse(function (o) {
          if (!o.material) return;
          const nm = ((o.name || '') + ' ' + (o.material.name || '')).toLowerCase();
          if (nm.indexOf('glass') >= 0) {
            o.material.transparent = true;
            o.material.opacity = 0.15;
            o.material.depthWrite = false;
            o.material.needsUpdate = true;
          }
        });
      };
      body.addEventListener('model-loaded', fix);
      setTimeout(fix, 1500);
    },

    /* ================= блок 05: посадка в кабину ==================== */
    /* ТЗ ночь-20-11-план.md, блок 05: сцена стартует «стоишь рядом с
       комбайном» - сбоку-спереди слева, на земле, лицом к кабине,
       комбайн виден целиком. Посадка - предстартовая визуальная
       фаза: Core не тронут, его входы дергаются как раньше, просто
       до посадки визуальный слой их не пропускает. Ввод посадки:
       жёлтая метка у двери (клик мышью/XR-лучом, дальность 8 м),
       клавиша E или подход к лестнице (<1,5 м). Анимация: подход к
       лестнице по прямой + перенос через дверной проём в сиденье
       (1 с, easeInOut), камера доезжает до штатной позы rig из
       index.html, взгляд разворачивается к полю. Десктоп до
       посадки: WASD/стрелки = шаг 1,7 м/с с коллизией жатки и
       корпуса. ?autodrive и ?boarded=1 пропускают фазу (камера
       сразу в сиденье, как в v0.8) - сценарные прогоны и QC. */
    setupBoarding: function () {
      const M = this.M, off = M.cabOffset;
      this.rig = document.getElementById('rig');
      this.camEl = document.getElementById('cam');
      const sp = this.rig.getAttribute('position');
      this.seatLocal = { x: sp.x, y: sp.y, z: sp.z };
      /* быстрый-фикс XR 21.11 (Даниил: «в шлеме обзор за крышей»):
         local-floor ставит реальную голову НАД rig-ПОЛОМ, поэтому в XR
         rig обязан жить на полу контекста (пол кабины 1,9 / земля 0),
         «глаза» 3,3 - только для ПК-камеры; все rig-записи ниже гейтит xrActive */
      this.seatFloorLocal = { x: sp.x, y: 1.9, z: sp.z };
      this.seatWorld = { x: sp.x + off[0], y: sp.y + off[1], z: sp.z + off[2] };
      /* дверь на левом борту (блок 04: панель x -0.775, y 2.2..3.22,
         z -2.33..-1.33 local) - точка зоны посадки/выхода. С блока 07
         координаты «World» - это МАШИННЫЕ (группа #machine едет в
         мире, блок 20): все точки прогулки едут с машиной */
      this.doorWorld = { x: off[0] - 0.8, y: off[1] + 2.45, z: off[2] - 1.83 };
      /* блок 07: финиш выхода - площадка у лестницы, глаза СТОЯ 1,7 м
         (было 1,88-0,26 = 1,62); посадка лерпит высоту сама */
      this.approachWorld = { x: off[0] - 2.0, y: off[1] + 1.96, z: off[2] - 1.83 };
      this.boarded = false;
      this.boarding = false;
      /* блок 07: выход из кабины + режим прогулки (ТЗ-выход-прогулка) */
      this.exiting = false;
      this.walkMode = false;      /* true после выхода (подсказки/шаги) */
      this.reboardArmed = true;   /* автопосадка: до выхода armed по умолчанию */
      this.reboardLock = 0;       /* лок 1,2 с после финиша выхода (риск 1) */
      this.snapArmed = true;      /* XR snap-turn: размыкатель стика */
      this.snapCd = 0;
      this.pulseT = 0;
      const skip = this.autodrive || /[?&]boarded/.test(window.location.search);
      if (skip) { this.boarded = true; }
      else {
        /* старт: сбоку-спереди слева, дверь в ~6,8 м - в досягаемости
           XR-луча (far 8), комбайн целиком в кадре; блок 07: глаза 1,7 */
        const sw = { x: off[0] - (M.headerHalf + 3.3), y: off[1] + 1.96,
                     z: off[2] + M.frontZ - 1.2 };
        this.rig.setAttribute('position',
          { x: sw.x - off[0], y: sw.y - off[1], z: sw.z - off[2] });
        const lc = this.camEl && this.camEl.components['look-controls'];
        if (lc) {
          lc.yawObject.rotation.y = Math.atan2(-(this.doorWorld.x - sw.x),
                                               -(this.doorWorld.z - sw.z));
          lc.pitchObject.rotation.x = 0.13;   /* дверь выше глаз: взгляд чуть вверх */
        }
      }
      /* жёлтая метка-зона у двери: клик мышью (far 20) или XR-лучом
         (far 8); пульсирует в тик, прячется при посадке */
      const mkEl = document.createElement('a-plane');
      mkEl.setAttribute('id', 'boardZone');
      mkEl.setAttribute('class', 'clickable');
      mkEl.setAttribute('data-action', 'board');
      mkEl.setAttribute('position', { x: -1.02, y: 2.62, z: -1.80 });
      mkEl.setAttribute('rotation', '0 -90 45');
      mkEl.setAttribute('width', 0.34);
      mkEl.setAttribute('height', 0.34);
      mkEl.setAttribute('material',
        'color: #FFDE00; opacity: 0.4; transparent: true; side: double');
      mkEl.setAttribute('visible', !skip);
      document.getElementById('cab').appendChild(mkEl);
      this.boardMarker = mkEl;
      /* подсказка посадки/прогулки - «прибита» к низу обзора (дитя #cam,
         как blackout): текст в кабине снаружи не видно, а курсант стоит
         на земле. Блок 07: создаётся ВСЕГДА (и при ?boarded=1 - после
         выхода из кабины она нужна), строки с id - тексты гасятся по
         режиму в updateHUD с кэшем; видимость гейтится там же */
      const bh = document.createElement('a-entity');
      bh.setAttribute('id', 'boardHint');
      bh.setAttribute('position', '0 -0.52 -1.45');
      const plate = document.createElement('a-plane');
      plate.setAttribute('position', '0 0 0.012');
      plate.setAttribute('width', 1.3);
      plate.setAttribute('height', 0.32);
      plate.setAttribute('material',
        'color: #0d131c; opacity: 0.55; transparent: true; side: double');
      const l1 = document.createElement('a-entity');
      l1.setAttribute('id', 'boardHintL1');
      l1.setAttribute('hud-text',
        { value: 'Подойди и заберись в кабину', color: '#ffe34d',
          align: 'center', width: 1.15 });
      l1.setAttribute('position', '0 0.065 0');
      const l2 = document.createElement('a-entity');
      l2.setAttribute('id', 'boardHintL2');
      l2.setAttribute('hud-text',
        { value: 'жёлтая метка у двери: клик/E или подход', color: '#c8cfd8',
          align: 'center', width: 1.15, slot: 96 });
      l2.setAttribute('position', '0 -0.075 0');
      bh.appendChild(plate); bh.appendChild(l1); bh.appendChild(l2);
      document.getElementById('cam').appendChild(bh);
      if (skip) bh.setAttribute('visible', false);
      this.boardHint = bh;
      this.boardHintL1 = l1;
      this.boardHintL2 = l2;
      this._bhKey = 'pre';
      /* A-Frame сам ловит смену DOM, но список целей луча прогоняем
         явно - метка кликабельна с первого кадра */
      document.querySelectorAll('[raycaster]').forEach(function (r) {
        if (r.components && r.components.raycaster && r.components.raycaster.refreshObjects)
          r.components.raycaster.refreshObjects();
      });
    },

    /* блок 08 (ночь 21-11, ТЗ-HUD 5): карточка управления при старте.
       ПК - DOM #controlsCard (index.html, прецедент examOverlay);
       шлем - 3D #vrCard, дитя #cam (как blackout/boardHint: DOM в шлеме
       невидим, 3D-карточка видна только в XR-сессии). Гашение: клик по
       карточке, любая клавиша (курсант сразу едет), посадка; рестарты
       F/K карточку НЕ возвращают (cardClosed + boarded вне Core-state,
       прецедент ТЗ-управление 3.5). При показе 3D-карточки плашка
       посадки boardHint уезжает вниз (-0,52 -> -0,92) - карточка
       0,55 высотой у -0,30 иначе наезжала на неё на 0,2 м */
    setupStartCards: function () {
      const self = this;
      this.cardClosed = false;
      /* ПК: карточка уже в DOM (index.html) - только слушатели;
         видимость гейтится в updateHUD по платформе (display-диф) */
      const card = document.getElementById('controlsCard');
      this.cardEl = card;
      if (card) {
        card.addEventListener('click', function () { self.cardClosed = true; });
        /* блок 28: карточка ПК по режиму - свободная езда (дефолт)
           показывает живые клавиши песочницы + ссылку упражнения
           для директоров; в упражнении (?ex=1) - полная карта
           заезда из index.html как была */
        if (this.freeMode) {
          const tb = card.querySelector('table');
          if (tb) tb.innerHTML =
            '<tr><td class="k">W / S</td><td>газ / отпустить (Shift+W - быстрее)</td></tr>' +
            '<tr><td class="k">A / D</td><td>руль свободный (куда угодно)</td></tr>' +
            '<tr><td class="k">E</td><td>в кабину / выйти из кабины</td></tr>' +
            '<tr><td class="k">H</td><td>жатка вниз / вверх</td></tr>' +
            '<tr><td class="k">F</td><td>поле заново (восстановить хлеб)</td></tr>' +
            '<tr><td class="k">мышь</td><td>тумблеры консоли (наведи и клик)</td></tr>';
          const nt = card.querySelector('.note');
          if (nt) nt.textContent =
            'это свободная езда · учебное упражнение для директоров: bshap.ru/demo?ex=1 · карточка закроется по клику, клавише или посадке';
        }
      }
      /* любая клавиша гасит карточку ПК: карта клавиш начинается с
         W/A/S/D - курсант нажимает газ и карточка не висит над заездом */
      window.addEventListener('keydown', function () {
        if (!self.cardClosed) self.cardClosed = true;
      }, true);
      /* шлем: 3D-карточка. Блок 10 пересобрал строки под кнопки
         Quest (A - жатка, B - выгрузка, X - пауза, Y - выход/посадка,
         блок 07). Слот 96, не 56 из ТЗ: 7 строк слота 56 дают
         текст 0,19 м на плашке 0,55 (почти пусто); слот 96 - 0,32 м,
         плашка заполнена (отступы как у examBox) */
      const vr = document.createElement('a-entity');
      vr.setAttribute('id', 'vrCard');
      vr.setAttribute('position', '0 -0.30 -1.30');
      vr.setAttribute('visible', false);
      const plate = document.createElement('a-plane');
      plate.setAttribute('position', '0 0 0.012');
      plate.setAttribute('width', 1.05);
      plate.setAttribute('height', 0.55);
      plate.setAttribute('material',
        'color: #0d131c; opacity: 0.85; transparent: true; side: double');
      const txt = document.createElement('a-entity');
      txt.setAttribute('id', 'vrCardText');
      /* блок 28: карточка по режиму - в свободной езде (дефолт)
         показываем живые входы (B/X - органы упражнения - молчат
         в песочнице); в упражнении (?ex=1) - полную раскладку */
      const vrFree = this.freeMode;
      txt.setAttribute('hud-text', {
        value: vrFree ?
          'УПРАВЛЕНИЕ (шлем)\n' +
          'газ: правый курок\n' +
          'руль: левый стик\n' +
          'A: жатка · Y: выход/посадка\n' +
          'тумблеры консоли: луч и курок\n' +
          'прогулка: стик ход · правый: поворот' :
          'УПРАВЛЕНИЕ (шлем)\n' +
          'газ: правый курок\n' +
          'руль: левый стик · сдвиг: правый\n' +
          'A: жатка · B: выгрузка\n' +
          'X: пауза · Y: выход/посадка\n' +
          'тумблели консоли: луч и курок\n' +
          'прогулка: стик ход · правый: поворот',
        color: '#cfd6e4', align: 'center', width: 0.98, slot: 96, bold: false });
      vr.appendChild(plate); vr.appendChild(txt);
      document.getElementById('cam').appendChild(vr);
      this.vrCard = vr;
    },

    /* посадка: не дальше 8 м (дальность луча), анимация - в тик.
       Блок 07: гейт !exiting - E/луч/Y во время анимации выхода не
       сажают обратно мгновенно (риск 2 ТЗ-выход-прогулка) */
    tryBoard: function () {
      if (this.boarded || this.boarding || this.exiting || !this.rig) return;
      const off = this.M.cabOffset;
      /* блок 14: живой object3D (walkPreBoard пишет напрямую) */
      const p = this.rig.object3D.position;
      const cur = { x: p.x + off[0], y: p.y + off[1], z: p.z + off[2] };
      const d = Math.hypot(cur.x - this.doorWorld.x, cur.z - this.doorWorld.z);
      if (d > 8) return;   /* вне досягаемости: сначала подойди (W/A/S/D) */
      const lc = this.camEl && this.camEl.components['look-controls'];
      let yaw0 = lc ? lc.yawObject.rotation.y : 0;
      yaw0 = Math.atan2(Math.sin(yaw0), Math.cos(yaw0));   /* кратчайший путь к 0 */
      this.boarding = true;
      this.bAnim = {
        t: 0, from: cur,
        d1: Math.min(1.2, Math.max(0.2, d / 3.2)),
        yaw0: yaw0, pitch0: lc ? lc.pitchObject.rotation.x : 0,
        rigYaw0: this.rig.object3D.rotation.y || 0   /* блок 07: накопленный snap (риск 8) */
      };
      /* блок 07: метка больше НЕ прячется (видна из кабины, вход/выход
         одной точкой) - в кабине стоит статичной 0.4 */
      if (this.boardMarker) this.boardMarker.setAttribute('material', { opacity: 0.4 });
    },

    /* перенос камеры: фаза 1 - подход к лестнице, фаза 2 - через
       дверной проём в сиденье (луч входа выше кромки борта) */
    boardingTick: function (dt) {
      const a = this.bAnim, off = this.M.cabOffset;
      if (!a) { this.boarding = false; return; }
      a.t += dt;
      const ease = function (u) {
        u = Math.min(1, Math.max(0, u));
        return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      };
      const ap = this.approachWorld, sw = this.seatWorld;
      let wx, wy, wz, yaw = a.yaw0, pitch = a.pitch0;
      if (a.t < a.d1) {
        const u = ease(a.t / a.d1);
        wx = a.from.x + (ap.x - a.from.x) * u;
        wy = a.from.y + ((this.xrFloor ? off[1] : ap.y) - a.from.y) * u;
        wz = a.from.z + (ap.z - a.from.z) * u;
        /* блок 06 (ночь 21-11): ступеньки ботинок по лестнице на
           подходе (2-3 шага, файл очень тихой серии - LUFS -22) */
        if (this.snd && this.snd.boots && a.d1 > 0.6) {
          a._bootN = a._bootN || 0;
          if (a._bootN < 3 && (a._bootT === undefined || a.t - a._bootT >= 0.45)) {
            a._bootT = a.t; a._bootN++;
            this.oneShot('boots', 'foot', {
              pos: [-0.8, 2.45, -1.83], ref: 2, roll: 1.6, vol: 0.5, ms: 700, rate: 0.9 });
            this.sndEvLog('boots', 'ladder');
          }
        }
      } else {
        const u = ease((a.t - a.d1) / 1.0);
        wx = ap.x + (sw.x - ap.x) * u;
        wy = ap.y + ((this.xrFloor ? off[1] + 1.9 : sw.y) - ap.y) * u;
        wz = ap.z + (sw.z - ap.z) * u;
        yaw = a.yaw0 * (1 - u);    /* разворот взгляда к полю */
        pitch = a.pitch0 * (1 - u);
        /* блок 07: rig-поворот (накопленный XR-snap в прогулке) лерпится
           к 0 вместе со взглядом (риск 8) */
        this.rig.object3D.rotation.y = (a.rigYaw0 || 0) * (1 - u);
        if (a.t - a.d1 >= 1.0) {
          /* финиш: точная штатная поза из index.html */
          this.boarding = false;
          this.boarded = true;
          this.bAnim = null;
          this.walkMode = false;             /* блок 07: прогулка кончилась */
          this.reboardArmed = true;          /* следующая прогулка начнётся с лока */
          this.rig.setAttribute('position', this.xrFloor ? this.seatFloorLocal : this.seatLocal);
          this.rig.object3D.rotation.y = 0;   /* блок 07: snap-yaw сброшен */
          const lc = this.camEl && this.camEl.components['look-controls'];
          if (lc) { lc.yawObject.rotation.y = 0; lc.pitchObject.rotation.x = 0; }
          this.playDoorClose();   /* блок 08: дверь закрылась - курсант на месте */
          return;
        }
      }
      /* блок 14: кадры анимации - прямой object3D (парс A-Frame из
         покадрового пути убран); финиш посадки ниже ставит
         setAttribute - компонент position синхронен в покое */
      this.rig.object3D.position.set(wx - off[0], wy - off[1], wz - off[2]);
      const lc = this.camEl && this.camEl.components['look-controls'];
      if (lc) { lc.yawObject.rotation.y = yaw; lc.pitchObject.rotation.x = pitch; }
    },

    /* ============ блок 07: выход из кабины + прогулка ============== */
    /* ТЗ ночь-21-11/ТЗ-выход-прогулка.md. Выход = ОДИН флаг наоборот:
       boarded -> false в НАЧАЛЕ выхода - все четыре готовых гейта
       (клавиатура L5250, pollXR L5293, клики L5366, тумблеры) замолкают
       мгновенно, Core-входы заморожены, пока ноги в проёме. Анимация -
       зеркальная фаза 2 boardingTick тем же ease, финиш на площадке
       у лестницы. Гейты: скорость < 0,3 (не прыжок с едущего поля),
       не в шторке/дуге, не в итоге, не в выгрузке, не автодрайв.
       Входы: E (ПК), клик по жёлтой метке (мышь/луч), Y левого
       контроллера (XR) - двойная роль как у E */
    tryExit: function () {
      if (!this.boarded || this.boarding || this.exiting || !this.rig) return false;
      if (this.autodrive) return false;
      const s = state;
      if (s.done || s.turnStage || this.turnArc) return false;
      if (s.unloadActive || s.speed >= 0.3) return false;
      /* блок 25: с ходу свободной езды не выпрыгиваем - как в заезде */
      if (this.freeMode && this.free && this.free.speed >= 0.3) return false;
      const off = this.M.cabOffset;
      const p = this.rig.object3D.position;
      const lc = this.camEl && this.camEl.components['look-controls'];
      this.boarded = false;   /* Core-гейты «до посадки» открылись */
      this.exiting = true;
      this.walkMode = true;   /* подсказки прогулки уже в кадре */
      this.eAnim = {
        t: 0,
        from: { x: p.x + off[0], y: p.y + off[1], z: p.z + off[2] },
        yaw0: lc ? lc.yawObject.rotation.y : 0,
        pitch0: lc ? lc.pitchObject.rotation.x : 0
      };
      if (this.boardMarker) this.boardMarker.setAttribute('visible', true);
      return true;
    },

    /* обратный перенос: сиденье -> площадка у лестницы за 1,0 с тем же
       ease, что фаза 2 посадки; взгляд НЕ гасим к полю - курсант выходит
       и смотрит куда хочет (посадка потом сама приведёт взгляд).
       Финиш: глаза 1,7 м, дверь за спиной, лок автопосадки 1,2 с +
       «сначала отойди» (риск 1: площадка в 1,2 м от двери, без лока
       первый же кадр прогулки сажал бы обратно) */
    exitTick: function (dt) {
      const a = this.eAnim, off = this.M.cabOffset;
      if (!a) { this.exiting = false; return; }
      a.t += dt;
      /* ступеньки лестницы - зеркально посадке (ботинки, 2 шага) */
      if (this.snd && this.snd.boots && !a._bootN && a.t >= 0.3) {
        a._bootN = 1;
        this.oneShot('boots', 'foot', {
          pos: [-0.8, 2.45, -1.83], ref: 2, roll: 1.6, vol: 0.5, ms: 700, rate: 0.9
        });
        this.sndEvLog('boots', 'ladder-exit');
      }
      const u = Math.min(1, a.t / 1.0);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const ap = this.approachWorld;
      const wx = a.from.x + (ap.x - a.from.x) * e;
      const wy = a.from.y + ((this.xrFloor ? off[1] : ap.y) - a.from.y) * e;
      const wz = a.from.z + (ap.z - a.from.z) * e;
      /* блок 14-дисциплина: прямой object3D, без покадрового setAttribute */
      this.rig.object3D.position.set(wx - off[0], wy - off[1], wz - off[2]);
      if (a.t >= 1.0) {
        this.exiting = false;
        this.eAnim = null;
        this.rig.object3D.position.set(ap.x - off[0],
          (this.xrFloor ? off[1] : ap.y) - off[1], ap.z - off[2]);
        this.reboardArmed = false;   /* риск 1: автопосадка выключена */
        this.reboardLock = 1.2;      /* и ещё лок 1,2 с от финиша */
        this.stepAcc = 0;
        this.playDoorClose();        /* дверь закрылась за спиной */
      }
    },

    /* блок 07: коллизии прогулки в МАШИННЫХ координатах. Жатка/корпус -
       постоянные AABB (были в walkPreBoard); прицеп и камень - мировые
       объекты (мир статичен с блока 20), пересчитываются в машинные
       каждый кадр через позу машины: гулять можно только у стоячей, но
       пересчёт дешёвый (2 бокса). Выталкивание - то же push по
       ближайшей грани */
    walkCollide: function (wx, wz) {
      const M = this.M;
      const push = function (minx, maxx, minz, maxz) {
        if (wx > minx && wx < maxx && wz > minz && wz < maxz) {
          const dl = wx - minx, dr = maxx - wx, df = wz - minz, db = maxz - wz;
          const m = Math.min(dl, dr, df, db);
          if (m === dl) wx = minx; else if (m === dr) wx = maxx;
          else if (m === df) wz = minz; else wz = maxz;
        }
      };
      push(-(M.headerHalf + 0.55), M.headerHalf + 0.55, M.frontZ - 0.4, M.frontZ + 2.6);
      push(-1.35, 1.35, M.frontZ + 2.6, M.backZ + 0.55);
      const mp = this.machinePos;
      if (mp) {
        const c = Math.cos(mp.heading || 0), s = Math.sin(mp.heading || 0);
        /* мир -> машинные: матрица, обратная к machineToWorld */
        const box = function (w, hx, hz) {
          const dx = w.x - mp.x, dz = w.z - mp.z;
          const lx = c * dx - s * dz, lz = s * dx + c * dz;
          push(lx - hx, lx + hx, lz - hz, lz + hz);
        };
        if (this.trailerWorld) box(this.trailerWorld, 1.45, 2.65);
        box({ x: WORLD2.courseX + GEO.rockLocalX,
              z: WORLD2.o2z - GEO.rockLocalZ }, 0.6, 0.6);
      }
      /* пятачок: не дальше поля и не в хлеб (свободный контур) */
      wx = Math.max(-16, Math.min(16, wx));
      wz = Math.max(M.frontZ - 9, Math.min(M.backZ + 12, wz));
      return { x: wx, z: wz };
    },

    /* блок 07: шаги прогулки - общий аккумулятор для десктопа и XR
       (крючок блока 06); у площадки (радиус 7 м от машины) - гравий,
       дальше - сухое поле (файл второй волны, честная смена покрытия) */
    walkStep: function (moved, wx, wz) {
      this.stepAcc = (this.stepAcc || 0) + moved;
      if (this.stepAcc < 0.78 || !this.snd) return;
      this.stepAcc -= 0.78;
      const near = Math.hypot(wx, wz) < 7;
      const key = near ? 'steps' : 'soil';
      const buf = this.snd[key];
      if (!buf) return;
      /* Г3: шаги - не больше 1 голоса, новый стопит предыдущий */
      if (this._footSrc) { try { this._footSrc.stop(); } catch (e) {} this._footSrc = null; }
      this._footSrc = this.oneShot(key, 'foot', {
        vol: 0.35, rate: 0.92 + Math.random() * 0.16,
        offset: Math.random() * Math.max(0.1, buf.duration - 0.6), len: 0.45
      });
      if (this._footSrc) this.sndFoot = (this.sndFoot || 0) + 1;
    },

    /* блок 07: XR-прогулка - левый стик перемещение (направление из
       живой камеры: в шлеме головой рулит трекинг, look-controls ни
       при чём), правый стик - snap-turn по 30 град: порог 0,7,
       размыкатель 0,4 (edge-триггер), кулдаун 0,25 с. В кабине не
       живёт (pollXR при !boarded туда не доходит, разделение само по
       гейту boarded); rig-поворот копит yaw - посадка лерпит к 0
       (риск 8). Гейты те же, что у walkPreBoard, плюс xrActive */
    walkXR: function (dt) {
      if (!this.xrActive || this.boarded || this.boarding || this.exiting) return;
      const off = this.M.cabOffset;
      const tcL = this.leftHand && this.leftHand.components &&
                  this.leftHand.components['tracked-controls'];
      const gpL = tcL && tcL.controller && tcL.controller.gamepad;
      let fx = 0, fz = 0;
      if (gpL && gpL.axes && gpL.axes.length) {
        const ax = gpL.axes.length >= 3 ? gpL.axes[2] : gpL.axes[0];
        const ay = gpL.axes.length >= 4 ? gpL.axes[3] : gpL.axes[1];
        if (typeof ax === 'number' && Math.abs(ax) > 0.15) fx = ax;
        if (typeof ay === 'number' && Math.abs(ay) > 0.15) fz = -ay;  /* вверх = вперёд */
      }
      const p = this.rig.object3D.position;
      let wx = p.x + off[0], wz = p.z + off[2];
      if (fx || fz) {
        const cam = this.el.sceneEl && this.el.sceneEl.camera;
        let fwd;
        if (cam && cam.getWorldDirection) {
          cam.getWorldDirection(this._v3);
          const fl = Math.max(1e-4, Math.hypot(this._v3.x, this._v3.z));
          fwd = { x: this._v3.x / fl, z: this._v3.z / fl };
        } else {
          fwd = { x: 0, z: -1 };
        }
        const rgt = { x: -fwd.z, z: fwd.x };
        const len = Math.hypot(fx, fz);
        wx += ((fwd.x * fz + rgt.x * fx) / len) * 1.7 * dt;
        wz += ((fwd.z * fz + rgt.z * fx) / len) * 1.7 * dt;
      }
      const c2 = this.walkCollide(wx, wz);
      const moved = Math.hypot(c2.x - (p.x + off[0]), c2.z - (p.z + off[2]));
      this.rig.object3D.position.set(c2.x - off[0], p.y, c2.z - off[2]);
      this.walkStep(moved, c2.x, c2.z);
      /* snap-turn правым стиком (только прогулка - здесь и живём) */
      const rightEl = document.getElementById('hand-right');
      const tcR = rightEl && rightEl.components && rightEl.components['tracked-controls'];
      const gpR = tcR && tcR.controller && tcR.controller.gamepad;
      let sx = 0;
      if (gpR && gpR.axes && gpR.axes.length) {
        const ax = gpR.axes.length >= 3 ? gpR.axes[2] : gpR.axes[0];
        if (typeof ax === 'number' && Math.abs(ax) > 0.15) sx = ax;
      }
      if (this.snapCd > 0) this.snapCd -= dt;
      if (Math.abs(sx) > 0.7 && this.snapArmed && this.snapCd <= 0) {
        this.rig.object3D.rotation.y -= Math.sign(sx) * (Math.PI / 6);  /* вправо = минус */
        this.snapArmed = false;
        this.snapCd = 0.25;
      }
      if (Math.abs(sx) < 0.4) this.snapArmed = true;
    },

    /* десктоп-шаг до посадки: WASD/стрелки, коллизия жатки и корпуса,
       пятачок перед полем; у самой лестницы - посадка («при подходе») */
    walkPreBoard: function (dt) {
      const k = this.keys, M = this.M, off = M.cabOffset;
      let fz = 0, fx = 0;
      if (k['KeyW'] || k['ArrowUp']) fz += 1;
      if (k['KeyS'] || k['ArrowDown']) fz -= 1;
      if (k['KeyA'] || k['ArrowLeft']) fx -= 1;
      if (k['KeyD'] || k['ArrowRight']) fx += 1;
      /* блок 14: позиция рига - живой object3D (без клона getAttribute);
         запись тоже прямая, финальная посадка - setAttribute */
      const p = this.rig.object3D.position;
      let wx = p.x + off[0], wz = p.z + off[2];
      if (fx || fz) {
        const lc = this.camEl && this.camEl.components['look-controls'];
        const yaw = lc ? lc.yawObject.rotation.y : 0;
        const fwd = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
        const rgt = { x: Math.cos(yaw), z: -Math.sin(yaw) };
        const len = Math.hypot(fx, fz);
        wx += ((fwd.x * fz + rgt.x * fx) / len) * 1.7 * dt;
        wz += ((fwd.z * fz + rgt.z * fx) / len) * 1.7 * dt;
      }
      /* блок 07: коллизии/клампы - общие с XR-прогулкой (прицеп и
         камень - мировые боксы, пересчёт в машинные внутри) */
      const c2 = this.walkCollide(wx, wz);
      wx = c2.x; wz = c2.z;
      /* блок 06 (ночь 21-11) -> блок 07: шаги - общий крючок (гравий у
         площадки / сухое поле дальше). Замер ДО записи позиции: p -
         живая ссылка, после set() старое затёрто */
      const moved = Math.hypot(wx - (p.x + off[0]), wz - (p.z + off[2]));
      this.rig.object3D.position.set(wx - off[0], p.y, wz - off[2]);
      this.walkStep(moved, wx, wz);
      /* блок 07: автопосадка «при подходе» - только ДО заезда или после
         прогулки с отходом >1,8 м от двери (+лок 1,2 с): после выхода
         курсант стоит в 1,2 м от двери, без гейта первый же кадр
         сажал бы обратно (риск 1). E/метка/Y работают всегда */
      if (this.reboardLock > 0) this.reboardLock -= dt;
      const dDoor = Math.hypot(wx - this.doorWorld.x, wz - this.doorWorld.z);
      if (this.reboardArmed === false && dDoor > 1.8) this.reboardArmed = true;
      if (this.reboardArmed !== false && this.reboardLock <= 0 && dDoor < 1.5) {
        this.tryBoard();
      }
    },

    /* ================= блок 04: интерьер кабины John Deere ========== */
    /* По ресерчу блок 01 (ночь-20-11/салон-jd-референсы.md): рассадка
       зон по мануалу CTS, формы консоли - по S700/S7. Пол, борта с
       подоконниками, задняя стенка (окно в борт оставлено - за ним
       бункер модели; потолок не строим - у GLB своя обшивка крыши),
       сиденье с жёлтым кантом, кожух колонки руля (сам руль -
       собственный в GLB), CommandArm с тумблерами-заглушками
       (интерактив - блок 06, карта в this.interiorToggles), потолочная
       консоль на обшивке GLB, гидроручка отдельным мешом (анимация
       блока 06), приборка-биннакль у правой стойки (CornerPost) -
       canvas-текстура, статичные циферблаты по ТЗ блока. Бюджет: весь
       салон - ОДИН merged меш с цветами вершин (+1 draw call),
       рычажки тумблеров - InstancedMesh (+1), гидроручка (+1),
       приборка (+1) = +4.
       Цвета JD официальные (блок 01, раздел 5): зелёный #367C2B,
       жёлтый #FFDE00; оранжевые колпачки - оценка по фото (брендбук
       JD оранжевый не нормирует). Обзор жатки не перекрыт: линия
       среза кормового стола ниже луча «глаза -> кромка щитка»
       (урок «Нивы» из README). Стекло не добавлялось - окна открыты,
       стекло GLB уже прозрачно (makeCabGlassSeeThrough). */
    buildCabInterior: function () {
      const C = {
        green: '#367C2B', plastic: '#2a2d31',
        mat: '#17181a', seat: '#25272b', yellow: '#FFDE00',
        orange: '#E87A1E', red: '#c63828', black: '#1d1f22',
        dark: '#14161a', rubber: '#1a1a1a', grey: '#C9CCCE',
        steel: '#2c3036', mirror: '#9FB2BD'
      };
      /* Блок 04 (ночь 21-11): переборка салона по ТЗ-кабина-размеры.md
         (там координаты сцены; локальные #cab: y +0,26, z -0,21) и
         16 иллюстрациям мануала: пол/педали, колонка, CommandArm
         9+Quick-Stop, CornerPost V3 (ТЗ-HUD 3.1), потолочная панель
         с лампами-табло, дверь с рамой, зеркала на кронштейнах,
         сиденье с подвеской, задняя стенка. Цилиндры 14-20 сегментов
         (геометрия не мыльная), всё статичное - один merged-меш. */
      const parts = [];
      const trs = function (x, y, z, rx, ry, rz) {
        return new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(rx || 0, ry || 0, rz || 0)),
          new THREE.Vector3(1, 1, 1));
      };
      const part = function (geo, m, color) {
        parts.push({ geo: geo, matrix: m, color: color });
      };
      const box = function (w, h, d, x, y, z, rx, ry, rz, color) {
        part(new THREE.BoxGeometry(w, h, d), trs(x, y, z, rx, ry, rz), color);
      };
      const cyl = function (r, h, x, y, z, color, seg) {
        part(new THREE.CylinderGeometry(r, r, h, seg || 16), trs(x, y, z), color);
      };
      const rX = function (a) { return new THREE.Matrix4().makeRotationX(a); };
      const tL = function (x, y, z) {
        return new THREE.Matrix4().makeTranslation(x, y, z);
      };

      /* == 1. пол: коврик + 10 продольных рёбер + педали (ТЗ 1.1..1.7):
         пара тормозов правее колонки, парковая группа слева у
         колонки, реверс подающего у левого борта; передние кромки
         утапливаются в тумбу (грань z -2.15), как на фото == */
      box(1.56, 0.025, 1.68, 0, 2.205, -1.48, 0, 0, 0, C.rubber);
      for (let k = 0; k < 10; k++)
        box(0.06, 0.018, 1.40, -0.63 + k * 0.14, 2.226, -1.48, 0, 0, 0, C.rubber);
      /* блок 05: педали - отдельный InstancedMesh (5 инстансов, +1
         draw call вместо частей shell): клик утапливает педаль
         (реестр C1..C4), парковая E фиксируется до педали D */
      const pedalGeo = mergeParts([
        { geo: new THREE.BoxGeometry(0.10, 0.025, 0.26),
          matrix: new THREE.Matrix4(), color: '#ffffff' },
        { geo: new THREE.BoxGeometry(0.10, 0.012, 0.035),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.0185, -0.08),
          color: '#ffffff' },
        { geo: new THREE.BoxGeometry(0.10, 0.012, 0.035),
          matrix: new THREE.Matrix4(), color: '#ffffff' },
        { geo: new THREE.BoxGeometry(0.10, 0.012, 0.035),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.0185, 0.08),
          color: '#ffffff' }
      ]);
      const PEDALS = [
        { role: 'brakeL', x: 0.07, y: 2.30, z: -2.09, rx: -0.60, s: [1, 1, 1] },
        { role: 'brakeR', x: 0.22, y: 2.30, z: -2.09, rx: -0.60, s: [1, 1, 1] },
        { role: 'parkE', x: -0.14, y: 2.29, z: -2.07, rx: -0.60, s: [0.8, 1, 0.77] },
        { role: 'parkD', x: -0.28, y: 2.28, z: -2.05, rx: -0.60, s: [0.7, 1, 0.69] },
        { role: 'reverse', x: -0.55, y: 2.28, z: -1.93, rx: -0.50, s: [1.6, 1, 0.92] }
      ];
      const pedals = new THREE.InstancedMesh(pedalGeo,
        new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff',
          roughness: 0.55, metalness: 0.4 }),
        PEDALS.length);
      pedals.name = 'cabPedals';
      pedals.frustumCulled = false;
      this.pedals = PEDALS.map(function (p, i) {
        pedals.setColorAt(i, new THREE.Color(C.rubber));
        return { i: i, role: p.role, pivot: [p.x, p.y, p.z],
          base: p.rx, a: p.rx, a0: p.rx, target: p.rx, t0: 0,
          relAt: 0, s: p.s };
      });
      this.pedalMesh = pedals;
      for (let pi = 0; pi < this.pedals.length; pi++) this.setPedalMatrix(pi);

      /* == 2. рулевая колонка: кожух от тумбы к ободу + рычаг
         регулировки наклона (ТЗ 2.1/2.3; ступица с жёлтым лого -
         в меше руля блока 03, крутится вместе с ним) == */
      box(0.14, 0.30, 0.24, 0, 2.50, -2.07, 0.25, 0, 0, C.green);
      part(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 12),
        trs(0.10, 2.60, -2.07, -0.90, 0, 0), C.dark);

      /* == 9. сохраняемое без изменений: тумба + лобовая полоса +
         подоконники + правый борт + стойки/гильзы органов 2/3 == */
      box(1.52, 0.36, 0.26, 0, 2.365, -2.28, 0, 0, 0, C.plastic);
      box(1.52, 0.06, 0.14, 0, 2.575, -2.34, 0, 0, 0, C.plastic);
      box(0.07, 0.03, 1.70, -0.78, 3.24, -1.48, 0, 0, 0, C.dark);
      box(0.07, 0.03, 1.70, 0.78, 3.24, -1.48, 0, 0, 0, C.dark);
      box(0.05, 1.02, 1.70, 0.775, 2.71, -1.48, 0, 0, 0, C.plastic);
      box(0.09, 0.50, 0.11, -0.68, 2.79, -2.28, 0, 0, 0, C.plastic);
      box(0.15, 0.06, 0.15, -0.68, 3.02, -2.28, 0, 0, 0, C.plastic);
      part(new THREE.CylinderGeometry(0.045, 0.062, 0.17, 14),
        trs(-0.68, 3.13, -2.32, -0.524, 0, 0), C.black);
      box(0.09, 0.50, 0.11, 0.68, 2.79, -2.28, 0, 0, 0, C.plastic);
      box(0.15, 0.06, 0.15, 0.68, 3.02, -2.28, 0, 0, 0, C.plastic);
      part(new THREE.CylinderGeometry(0.045, 0.062, 0.17, 14),
        trs(0.68, 3.13, -2.32, -0.524, 0, 0), C.black);

      /* == 3. правая консоль CommandArm: пост + наклонная планшайба
         (0.32 x 0.95, ТЗ 3.2) + подушка-подлокотник на задней
         половине (3.3) + пьедестал гидроручки на переднем конце
         (3.7); тумблеры/ручки/гидроручка - ниже == */
      box(0.10, 0.60, 0.12, 0.72, 2.50, -1.95, 0, 0, 0, C.green);
      box(0.32, 0.10, 0.95, 0.60, 2.92, -1.55, 0.12, 0, 0, C.plastic);
      box(0.28, 0.03, 0.40, 0.60, 2.945, -1.21, 0.12, 0, 0, C.mat);
      box(0.14, 0.18, 0.12, 0.62, 2.98, -2.05, 0.12, 0, 0, C.plastic);
      /* QC-блок 12 (попытка 1, хвост v0.35 «микродетали»): шов литья
         по кромке столешницы - 4 тёмные риски поверх периметра
         (та же rx 0,12, y по плоскости грани: центр 2,9696 +
         0,006 полувысота, концы +-0,465*0,1197), читается формованная
         деталь, а не голый бокс; merged-меш салона, +0 draw calls,
         ~96 трис. Подушка/пьедестал лежат выше - риски уходят под
         них, как у настоящей отливки. */
      box(0.018, 0.012, 0.93, 0.449, 2.976, -1.55, 0.12, 0, 0, C.dark);
      box(0.018, 0.012, 0.93, 0.751, 2.976, -1.55, 0.12, 0, 0, C.dark);
      box(0.32, 0.012, 0.018, 0.60, 2.920, -1.085, 0.12, 0, 0, C.dark);
      box(0.32, 0.012, 0.018, 0.60, 3.032, -2.015, 0.12, 0, 0, C.dark);

      /* == 4. CornerPost у правой стойки: корпус + шея + стойка
         вверх к обшивке; экран - plane ниже. Позиция V3 из свипа
         ТЗ-HUD 3.1: подписи и лампы в кадре, обшивка не режет
         (Д1 закрыта), орган 3 ниже и глубже не задет, конус Quest
         с запасом ~5 град; кронштейн укорочен вслед экрану.
         QC-блок 12 (хвост зрительной проверки v0.31 «экран
         торчит из корпуса»): рамка-фаска вокруг кластера - 4 бара
         в ЛОКАЛЬНОМ кадре экрана (та же T·R, что у plane), поэтому
         внутренняя кромка рамки совпадает с краем канваса точно -
         подписи/лампы не перекрываются (Д1 жива), экран утоплен
         на ~2 см внутрь рамки, читается «щиток в корпусе»; задние
         концы баров уходят В корпус-бокс, стык сплошной. Корпус
         выровнен по оси экрана (x 0.56 -> 0.55) == */
      box(0.28, 0.20, 0.06, 0.55, 3.44, -2.34, -0.08, -0.45, 0, C.plastic);
      box(0.16, 0.05, 0.06, 0.64, 3.56, -2.34, 0, 0, 0, C.plastic);
      box(0.05, 0.26, 0.05, 0.68, 3.64, -2.31, 0, 0, 0, C.plastic);
      const bezO = new THREE.Object3D();
      bezO.position.set(0.55, 3.44, -2.305);
      bezO.rotation.set(-0.08, -0.45, 0);
      bezO.updateMatrix();
      const bezBar = function (ox, oy, w, h) {
        /* фаска в цвете пластика корпуса: тёмная рамка сливалась бы с
           тёмным канвасом (зрение QC-12), светлый обод читается «экран
           в раме», корпус+рамка сливаются в одно тело */
        part(new THREE.BoxGeometry(w, h, 0.06), bezO.matrix.clone()
          .multiply(new THREE.Matrix4().makeTranslation(ox, oy, 0)),
          C.plastic);
      };
      bezBar(0, 0.09, 0.28, 0.02);
      bezBar(0, -0.09, 0.28, 0.02);
      bezBar(-0.13, 0, 0.02, 0.16);
      bezBar(0.13, 0, 0.02, 0.16);

      /* == 5. потолочная ПАНЕЛЬ-ПОЛОСА (блок 26, иллюстрация мануала
         ZX018662): зрительная проверка v0.22 читала лампы-табло
         «глаза-лицо» (3 диска в воздухе + ряд свисающих рычажков).
         Теперь: одна полоса от над головой (z -2.08) до лобового
         (z -1.45), лампы-табло ВСТРОЕНЫ в лицевую тёмную планку с
         воротниками и рисками-пиктограммами (как ряд ламп с
         символами на ZX018662), плафон - в корпусе полосы с линзой,
         зуммер на той же планке. Потолочные тумблеры и их подписи
         (блоки 04/05/23) ниже и глубже - контракт кликов не тронут;
         глоу-диски табло B6 опускаются к лампам (ниже планки) == */
      box(0.56, 0.10, 0.30, 0, 3.82, -1.93, 0, 0, 0, C.plastic);
      box(0.56, 0.055, 0.42, 0, 3.845, -1.66, 0, 0, 0, C.plastic);
      box(0.20, 0.045, 0.14, 0, 3.80, -1.51, 0, 0, 0, C.plastic);
      box(0.15, 0.016, 0.09, 0, 3.775, -1.51, 0, 0, 0, C.grey);
      box(0.50, 0.022, 0.075, 0, 3.781, -1.81, 0, 0, 0, C.dark);
      cyl(0.023, 0.008, -0.10, 3.769, -1.81, C.black, 14);
      cyl(0.017, 0.02, -0.10, 3.766, -1.81, C.red, 14);
      cyl(0.023, 0.008, 0.00, 3.769, -1.81, C.black, 14);
      cyl(0.017, 0.02, 0.00, 3.766, -1.81, C.yellow, 14);
      cyl(0.023, 0.008, 0.10, 3.769, -1.81, C.black, 14);
      cyl(0.017, 0.02, 0.10, 3.766, -1.81, '#57D95F', 14);
      box(0.016, 0.006, 0.007, -0.066, 3.7685, -1.81, 0, 0, 0, C.grey);
      box(0.016, 0.006, 0.007, 0.034, 3.7685, -1.81, 0, 0, 0, C.grey);
      box(0.016, 0.006, 0.007, 0.134, 3.7685, -1.81, 0, 0, 0, C.grey);
      box(0.06, 0.012, 0.04, 0.20, 3.767, -1.81, 0, 0, 0, C.dark);

      /* == 6. дверь слева: глухая нижняя панель (включая заднюю
         четверть, ТЗ 6.1) + зелёная рама: передняя стойка и
         верхняя направляющая (6.2) + чёрная ручка (6.3) + жёлтая
         наклейка (6.4); окно открыто (стекло GLB прозрачно),
         посадка блока 05 проходит над панелью (верх 2.755) == */
      box(0.05, 0.55, 1.70, -0.775, 2.48, -1.48, 0, 0, 0, C.plastic);
      box(0.05, 1.02, 0.10, -0.775, 2.97, -2.38, 0, 0, 0, C.green);
      box(0.05, 0.08, 1.70, -0.775, 3.20, -1.48, 0, 0, 0, C.green);
      box(0.05, 0.04, 0.16, -0.71, 2.86, -1.76, 0, 0, 0, C.dark);
      box(0.004, 0.07, 0.10, -0.748, 2.56, -1.26, 0, 0, 0, C.yellow);
      /* зеркала на настоящих кронштейнах (ТЗ 6.5/6.6): цилиндр от
         угла кабины наружу-вниз + головка с отражающей
         плоскостью; НЕ отражают - серая плоскость, честно в README */
      const mirror = function (sx) {
        const p1 = new THREE.Vector3(sx * 0.84, 3.58, -2.16);
        const p2 = new THREE.Vector3(sx * 1.02, 3.42, -2.19);
        const d = p2.clone().sub(p1);
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0), d.clone().normalize());
        part(new THREE.CylinderGeometry(0.015, 0.015, d.length(), 10),
          new THREE.Matrix4().compose(
            p1.clone().add(p2).multiplyScalar(0.5), q,
            new THREE.Vector3(1, 1, 1)), C.dark);
        const hm = new THREE.Matrix4().compose(p2,
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(-0.10, sx * 0.98, 0)),
          new THREE.Vector3(1, 1, 1));
        part(new THREE.BoxGeometry(0.16, 0.10, 0.02), hm, C.dark);
        part(new THREE.BoxGeometry(0.14, 0.08, 0.026), hm, C.mirror);
      };
      mirror(-1); mirror(1);

      /* == 7. сиденье с подвеской (ТЗ 7.1..7.10): тумба + каретка-
         пневмоцилиндр + зелёные ручки-регуляторы + подушка с
         валиком и жёлтым кантом + высокая спинка + подголовник +
         левый подлокотник; правый подлокотник - консоль, как
         в реальной кабине (зона C мануала) == */
      box(0.40, 0.30, 0.44, 0, 2.38, -1.13, 0, 0, 0, C.mat);
      cyl(0.06, 0.16, 0, 2.52, -1.16, C.steel, 16);
      part(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12),
        trs(-0.24, 2.50, -1.33, 0, 0, Math.PI / 2), C.green);
      part(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12),
        trs(0.24, 2.50, -1.29, 0, 0, Math.PI / 2), C.green);
      box(0.56, 0.12, 0.50, 0, 2.62, -1.13, 0, 0, 0, C.seat);
      box(0.56, 0.06, 0.10, 0, 2.66, -1.35, 0, 0, 0, C.seat);
      box(0.56, 0.026, 0.03, 0, 2.685, -1.37, 0, 0, 0, C.yellow);
      box(0.03, 0.026, 0.50, -0.287, 2.685, -1.13, 0, 0, 0, C.yellow);
      box(0.03, 0.026, 0.50, 0.287, 2.685, -1.13, 0, 0, 0, C.yellow);
      box(0.56, 0.78, 0.14, 0, 3.06, -0.89, -0.10, 0, 0, C.seat);
      box(0.03, 0.72, 0.16, -0.295, 3.06, -0.89, -0.10, 0, 0, C.yellow);
      box(0.03, 0.72, 0.16, 0.295, 3.06, -0.89, -0.10, 0, 0, C.yellow);
      box(0.30, 0.18, 0.12, 0, 3.52, -0.91, -0.10, 0, 0, C.seat);
      box(0.30, 0.026, 0.13, 0, 3.615, -0.91, -0.10, 0, 0, C.yellow);
      box(0.08, 0.05, 0.38, -0.34, 2.94, -1.20, 0, 0, 0, C.mat);

      /* == 8. задняя стенка: нижняя панель + зелёная рама окна
         (верхняя планка + стойки) + лампа «бункер полон» (дубль,
         декоративно до B05) + крючок одежды (ТЗ 8.1..8.4) == */
      box(1.50, 0.95, 0.05, 0, 2.68, -0.655, 0, 0, 0, C.plastic);
      box(1.50, 0.16, 0.05, 0, 3.88, -0.655, 0, 0, 0, C.green);
      box(0.05, 0.95, 0.05, -0.74, 2.68, -0.655, 0, 0, 0, C.green);
      box(0.05, 0.95, 0.05, 0.74, 2.68, -0.655, 0, 0, 0, C.green);
      part(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 14),
        trs(0.45, 3.86, -0.675, Math.PI / 2, 0, 0), C.yellow);
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10),
        trs(-0.60, 3.36, -0.68, 0, 0, Math.PI / 2), C.dark);

      /* == 8а. блок 29 (план Б ТЗ: «стекло с бликом» + «толщины
         стоек»): заднее окно получает стеклянную панель с бликом
         env-неба (Standard + metalness, PMREM-купол уже на сцене);
         рама двери дополняется задней стойкой и нижней
         направляющей окна - проём читается рамой, а не краями
         панелей. Стекло в ДВЕРЬ не ставим: окно двери открыто, через
         него идёт анимация посадки (блок 05). Панель - отдельный
         меш, +1 draw call; стойки/направляющая в merged-оболочке == */
      box(0.05, 0.50, 0.08, -0.775, 2.955, -0.70, 0, 0, 0, C.green);
      box(0.05, 0.05, 1.64, -0.775, 2.78, -1.48, 0, 0, 0, C.green);
      const glassPane = new THREE.Mesh(mergeParts([
        { geo: new THREE.BoxGeometry(1.42, 0.60, 0.012),
          matrix: new THREE.Matrix4().makeTranslation(0, 3.47, -0.655),
          color: '#ffffff' }
      ]), new THREE.MeshStandardMaterial({ color: '#a9c6da',
        transparent: true, opacity: 0.22, roughness: 0.06,
        metalness: 0.62, depthWrite: false, side: THREE.DoubleSide }));
      glassPane.name = 'cabGlassPanes';

      /* блок 05: лестница под левой дверью (4 ступени + 2 стойки),
         merged в общий меш - 0 новых draw calls. Блок 24 (повтор):
         + нижняя ступень у самой земли (локальный y 0,31 = мир 0,05)
         - зрение сбоку читало низ «висящим», ТЗ «приделать вплотную» */
      box(0.62, 0.045, 0.38, -1.10, 0.31, -1.91, 0, 0, 0, C.black);
      box(0.62, 0.045, 0.38, -1.10, 0.56, -1.91, 0, 0, 0, C.black);
      box(0.62, 0.045, 0.38, -1.10, 1.01, -1.91, 0, 0, 0, C.black);
      box(0.62, 0.045, 0.38, -1.10, 1.46, -1.91, 0, 0, 0, C.black);
      box(0.62, 0.045, 0.38, -1.10, 1.91, -1.91, 0, 0, 0, C.black);
      box(0.05, 1.80, 0.05, -0.83, 1.10, -1.91, 0, 0, 0, C.plastic);
      box(0.05, 1.80, 0.05, -1.37, 1.10, -1.91, 0, 0, 0, C.plastic);

      /* == тумблеры (ТЗ 3.4..3.6 + 5.2): 9 на подлокотнике +
         Quick-Stop на пьедестале + 5 потолочных = 14. Контракт
         блока 05 (реестр ТЗ-органы, раздел 4): case-ы перевязаны
         по РОЛИ, не по индексу; нумерация: 0 жатка, 1 сепаратор,
         2 об+, 3 об-, 4 шнек, 5 дорожный, 6 крышка бункера, 7 4WD,
         8 Quick-Stop, 9..13 потолок (Field, Road, Rear, Beacon,
         диммер) == */
      const TOGGLES = [
        { role: 'header', name: 'Тумблер жатки (Header Engage)', cap: C.yellow, x: 0.58, y: 3.037, z: -1.99 },
        { role: 'sep', name: 'Тумблер сепаратора', cap: C.yellow, x: 0.58, y: 3.027, z: -1.91 },
        { role: 'rpmup', name: 'Обороты двигателя +', cap: C.orange, x: 0.58, y: 3.018, z: -1.83 },
        { role: 'rpmdown', name: 'Обороты двигателя -', cap: C.orange, x: 0.58, y: 3.008, z: -1.75 },
        { role: 'unload', name: 'Привод выгрузного шнека', cap: C.yellow, x: 0.58, y: 2.999, z: -1.67 },
        { role: 'road', name: 'Дорожный режим (Road Safety)', cap: C.dark, x: 0.50, y: 2.989, z: -1.59 },
        { role: 'tankcover', name: 'Крышка бункера', cap: C.dark, x: 0.50, y: 2.980, z: -1.51 },
        { role: 'fourwd', name: 'Привод 4WD', cap: C.orange, x: 0.50, y: 2.970, z: -1.43 },
        { role: 'quickstop', name: 'Quick-Stop (аварийный стоп)', cap: C.red, x: 0.60, y: 3.05, z: -2.09, big: true },
        { role: 'field', name: 'Рабочий свет (Field)', cap: C.dark, x: -0.18, y: 3.76, z: -1.93, down: true },
        { role: 'roadlight', name: 'Свет Road (кабина и приборы)', cap: C.dark, x: -0.09, y: 3.76, z: -1.93, down: true },
        { role: 'rear', name: 'Задний свет (Rear)', cap: C.dark, x: 0.00, y: 3.76, z: -1.93, down: true },
        { role: 'beacon', name: 'Маяк (Beacon)', cap: C.orange, x: 0.09, y: 3.76, z: -1.93, down: true },
        { role: 'dimmer', name: 'Диммер света кабины', cap: C.dark, x: 0.18, y: 3.76, z: -1.93, down: true }
      ];
      TOGGLES.forEach(function (t) {
        if (t.down) {   /* потолочные: колпачки смотрят вниз из консоли */
          cyl(0.02, 0.05, t.x, t.y, t.z, t.cap, 16);
          t.pivot = [t.x, t.y - 0.025, t.z];
          return;
        }
        if (t.big) {    /* Quick-Stop: увеличенная красная шляпка */
          cyl(0.028, 0.035, t.x, t.y, t.z, t.cap, 20);
          t.pivot = [t.x, t.y + 0.0175, t.z];
          return;
        }
        cyl(0.021, 0.03, t.x, t.y, t.z, t.cap, 18);
        t.pivot = [t.x, t.y + 0.015, t.z];
      });
      /* поворотные ручки: Dial-A-Speed мотовила + высота жатки
         (ТЗ 3.8/3.9); шляпки-инстансы крутятся блоком 06 */
      cyl(0.032, 0.028, 0.68, 3.013, -1.60, C.steel, 20);
      cyl(0.032, 0.028, 0.68, 2.974, -1.48, C.steel, 20);
      /* гнездо гидроручки на пьедестале (ТЗ 3.10, меш ниже) */
      cyl(0.04, 0.06, 0.62, 3.04, -2.01, C.dark, 20);

      /* сборка: оболочка одним мешем. Блок 26 (PBR): пластик салона
         на MeshStandardMaterial (roughness 0.78, metalness 0.06) -
         блики солнца/env читаются на объёмах, салон согласован с
         GLB-корпусом (Standard у модели); Lambert был без спекуляра */
      const shell = new THREE.Mesh(mergeParts(parts),
        new THREE.MeshStandardMaterial({ vertexColors: true,
          roughness: 0.78, metalness: 0.06 }));
      shell.name = 'cabInteriorShell';

      /* рычажки тумблеров (блок 06): плечо ~6 см с шариком,
         InstancedMesh строится по TOGGLES.length (= 14),
         клик/анимация по instanceId, карта - в userData */
      const leverGeo = mergeParts([
        { geo: new THREE.BoxGeometry(0.017, 0.062, 0.017),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.031, 0),
          color: '#ffffff' },
        { geo: new THREE.SphereGeometry(0.021, 12, 9),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.079, 0),
          color: '#ffffff' }
      ]);
      const levers = new THREE.InstancedMesh(leverGeo,
        new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff',
          roughness: 0.45, metalness: 0.65 }),
        TOGGLES.length);
      const m4 = new THREE.Matrix4();
      const qt = new THREE.Quaternion();
      TOGGLES.forEach(function (t, i) {
        qt.setFromEuler(new THREE.Euler(t.down ? Math.PI + 0.42 : 0.42, 0, 0));
        m4.compose(new THREE.Vector3(t.pivot[0], t.pivot[1], t.pivot[2]), qt,
          new THREE.Vector3(1, 1, 1));
        levers.setMatrixAt(i, m4);
        t.capCol = new THREE.Color(t.cap);
        levers.setColorAt(i, t.capCol.clone());
      });
      levers.name = 'cabInteriorLevers';
      levers.frustumCulled = false;   /* bbox инстансов у группы -
         без этого три.js кульит рычажки из frustum */
      levers.userData.toggles = TOGGLES;
      this.interiorToggles = TOGGLES;

      /* гидроручка Multi-Function Lever (ТЗ 3.10): переезд с
         заднего конца консоли на передний пьедестал (как на фото
         вид-с-места-поле: оранжевый наболдашник справа от руля),
         стержень 0.32, сфера r 0.036, наклон верхом к оператору
         rx +0.55; газ отклоняет её к вертикали (animTick - зеркало
         Core.input.throttleFrac, декоративно) */
      const hydro = new THREE.Mesh(mergeParts([
        { geo: new THREE.CylinderGeometry(0.015, 0.015, 0.32, 14),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.16, 0), color: C.dark },
        { geo: new THREE.SphereGeometry(0.036, 16, 12),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.308, 0), color: C.orange }
      ]), new THREE.MeshStandardMaterial({ vertexColors: true,
        roughness: 0.5, metalness: 0.5 }));
      hydro.position.set(0.62, 3.04, -2.01);
      hydro.rotation.set(0.55, 0, 0.15);
      hydro.name = 'cabInteriorHydro';

      /* блок 06 -> блок 05: «грибы»-шляпки заменены рычажками с
         плечом и шариком (план B05, прецедент рычажков тумблеров):
         вращение вокруг Y шагами 45 град с фиксацией читается по
         направлению плеча; ручка 0 (Dial-A-Speed) теперь меняет
         множитель оборотов мотовила (реестр A11) */
      const knobGeo = mergeParts([
        { geo: new THREE.CylinderGeometry(0.03, 0.034, 0.02, 16),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.01, 0),
          color: '#ffffff' },
        { geo: new THREE.BoxGeometry(0.011, 0.008, 0.062),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.028, 0.041),
          color: '#ffffff' },
        { geo: new THREE.SphereGeometry(0.014, 10, 8),
          matrix: new THREE.Matrix4().makeTranslation(0, 0.028, 0.076),
          color: '#ffffff' }
      ]);
      const knobs = new THREE.InstancedMesh(knobGeo,
        new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff',
          roughness: 0.4, metalness: 0.6 }), 2);
      knobs.name = 'cabInteriorKnobs';
      knobs.frustumCulled = false;
      this.interiorKnobs = [
        { name: 'Ручка мотовила (Dial-A-Speed)',
          pivot: [0.68, 3.027, -1.60], step: 1,
          a: 0, a0: 0, target: 0, t0: 0 },
        { name: 'Ручка высоты жатки (HydraFlex)',
          pivot: [0.68, 2.988, -1.48], step: 4,
          a: 0, a0: 0, target: 0, t0: 0 }
      ];
      for (let ki = 0; ki < 2; ki++) {
        qt.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        m4.compose(new THREE.Vector3(this.interiorKnobs[ki].pivot[0],
          this.interiorKnobs[ki].pivot[1],
          this.interiorKnobs[ki].pivot[2]),
          qt, new THREE.Vector3(1, 1, 1));
        knobs.setMatrixAt(ki, m4);
        knobs.setColorAt(ki, new THREE.Color('#2c3036'));
      }

      /* блок 06: свет - глоу-полосы (Basic + additive, видны только
         включёнными - в обычном кадре 0 draw calls) + маяк на
         крыше; блок 04: диммер крутит opacity cab-полосы
         (0.62 * [0.5, 0.75, 1]), cab-глоу - у потолочной консоли */
      const mkGlow = function (w, h, x, y, z, rx, ry, col) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: col, transparent: true,
            opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false,
            side: THREE.DoubleSide, fog: false }));
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, 0);
        mesh.visible = false;
        return mesh;
      };
      this.cabGlows = {
        field: mkGlow(0.36, 0.12, 0, 3.70, -2.26, Math.PI / 2 - 0.55, 0, '#fff3c4'),
        /* блок 26: глоу «Свет кабины» у ПЛАФОНА полосы (был под
           основной панелью) - тумблер Road светит из линзы */
        cab: mkGlow(0.16, 0.10, 0, 3.765, -1.51, Math.PI / 2, 0, '#ffd9a0'),
        rear: mkGlow(0.36, 0.12, 0, 3.80, -0.69, Math.PI / 2, Math.PI, '#ffe6b8')
      };
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 9),
        new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true,
          opacity: 0.9, fog: false }));
      beacon.position.set(0, 4.02, -1.85);
      beacon.visible = false;
      this.cabBeacon = beacon;

      /* блок 09: проблесковый МАЯК ВЫГРУЗКИ (план B09, ориентир JD
         BUC11708): янтарная линза-полусфера на крыше + глоу-спрайт
         beacon-glow-256.png; мигает только при активной выгрузке
         (Core.unloadActive + шнек развёрнут), в покое выключен -
         тумблер Beacon (B05) продолжает управлять статичным маяком
         выше; спрайт процедурный CC0 (ночь-21-11/текстуры-карта.md) */
      const ubGrp = new THREE.Group();
      const ubCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 12, 9, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true,
          opacity: 0.9, fog: false, toneMapped: false }));
      ubCore.position.set(0, 4.06, -1.85);
      ubGrp.add(ubCore);
      const ubSpr = new THREE.Sprite(new THREE.SpriteMaterial({
        color: '#ffcf6e', transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        toneMapped: false
      }));
      ubSpr.position.set(0, 4.14, -1.85);
      ubSpr.scale.set(0.8, 0.8, 1);
      ubGrp.add(ubSpr);
      ubGrp.visible = false;
      this.unloadBeacon = { grp: ubGrp, core: ubCore, spr: ubSpr };
      new THREE.TextureLoader().load('assets/beacon-glow-256.png', function (t) {
        t.colorSpace = THREE.SRGBColorSpace;
        ubSpr.material.map = t;
      });

      /* блок 05: табло предупреждений B6 (реестр 5.3) - глоу-диски
         над лампами потолка: красная мигает при стопе у камня,
         жёлтая при полном бункере (+ дубль B7 на задней раме),
         зелёная при опущенной жатке; вспышка всех трёх при ПУСК */
      const mkTablo = function (x, y, z, col, vertical) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14),
          new THREE.MeshBasicMaterial({ color: col, transparent: true,
            opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
            side: THREE.DoubleSide, fog: false }));
        m.position.set(x, y, z);
        if (!vertical) m.rotation.x = -Math.PI / 2;
        else m.rotation.y = Math.PI;   /* B7: вертикальный диск, смотрит на водителя */
        m.visible = false;
        return m;
      };
      this.tablo = {
        /* блок 26: диски к НИЖНЕМУ срезу встроенных ламп (планка
           панели теперь до y 3.770, старая высота 3.775 ушла бы
           внутрь планки) */
        r: mkTablo(-0.10, 3.763, -1.81, '#ff5340', false),
        y: mkTablo(0.00, 3.763, -1.81, '#ffd23f', false),
        g: mkTablo(0.10, 3.763, -1.81, '#57D95F', false),
        y7: mkTablo(0.45, 3.885, -0.69, '#ffd23f', true)
      };

      /* блок 29 (слово Даниила 21.11: «не надо крупнее - видимость по
         наведению»): постоянные плашки-подписи тумблеров (блок 23)
         УБРАНЫ - чистый вид кабины; названия органов живёт только в
         hover-тултипе setHoverHint (тёмная плашка, белый текст, у
         курсора на ПК / внизу обзора в шлеме). Код атласа плашек - в
         git-истории блока 23, возврат по образцу оттуда. */

      /* блок 05: хитбоксы некликабельных ранее органов (колонка,
         ручки сиденья, дверь) - невидимые боксы, материал
         visible:false (рендер пропускает, рейкаст видит) */
      const ORGANS = [
        { role: 'tilt', pos: [0.10, 2.62, -2.02], s: [0.09, 0.10, 0.10] },
        { role: 'seatL', pos: [-0.24, 2.52, -1.33], s: [0.08, 0.08, 0.08] },
        { role: 'seatR', pos: [0.24, 2.52, -1.29], s: [0.08, 0.08, 0.08] },
        { role: 'door', pos: [-0.72, 2.87, -1.76], s: [0.09, 0.10, 0.22] }
      ];
      const organMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ visible: false }), ORGANS.length);
      organMesh.name = 'cabOrganBoxes';
      organMesh.frustumCulled = false;
      this.organRoles = ORGANS.map(function (o, i) {
        const mm = new THREE.Matrix4().compose(
          new THREE.Vector3(o.pos[0], o.pos[1], o.pos[2]),
          new THREE.Quaternion(),
          new THREE.Vector3(o.s[0], o.s[1], o.s[2]));
        organMesh.setMatrixAt(i, mm);
        return o.role;
      });
      this.organMesh = organMesh;

      /* блок 05: крышка бункера (реестр A7) - меш на корпусе
         (machine-local), шарнир у задней кромки бункера, наклон
         ~41 град за 0,3 с; при активной выгрузке закрывается сама */
      const covGrp = new THREE.Group();
      covGrp.position.set(0, 4.27, 2.30);
      const covMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.03, 1.9),
        new THREE.MeshLambertMaterial({ color: '#367C2B' }));
      covMesh.position.set(0, 0, -0.95);
      covGrp.add(covMesh);
      this.tankCover = { grp: covGrp, a: 0 };
      if (this.machineObj) this.machineObj.add(covGrp);

      /* приборка-биннакль CornerPost (позиция V3): canvas 720x480
         (аспект 1.5 = plane 0.24x0.16, закрывает Д7 из ТЗ-HUD),
         три циферблата + лампы рисует cabClusterDraw; корпус,
         шея и стойка - в shell выше */
      const clMat = new THREE.MeshBasicMaterial({ map: this.cabClusterTexture() });
      clMat.toneMapped = false;   /* блок 09: приборка-биннакль вне ACES - стрелки/лампы теми же hex */
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.16), clMat);
      cl.position.set(0.55, 3.44, -2.305);
      cl.rotation.set(-0.08, -0.45, 0);
      cl.name = 'cabCluster';

      const g = new THREE.Group();
      g.name = 'cabInterior';
      g.add(shell); g.add(levers); g.add(hydro); g.add(cl);
      g.add(knobs);
      g.add(pedals); g.add(organMesh); g.add(glassPane);
      g.add(this.tablo.r); g.add(this.tablo.y); g.add(this.tablo.g);
      g.add(this.tablo.y7);
      g.add(this.cabGlows.field); g.add(this.cabGlows.cab);
      g.add(this.cabGlows.rear); g.add(this.cabBeacon);
      if (this.unloadBeacon) g.add(this.unloadBeacon.grp);
      document.getElementById('cab').object3D.add(g);
      this.cabInterior = g;
      this.cabHydro = hydro;    /* блок 06: анимация от газа (декоративно) */
      this.togMesh = levers;    /* блок 06: цели рейкаста тумблеров/ручек */
      this.knobMesh = knobs;
    },

    /* ================= блок 15: мотовило жатки ====================== */
    /* ТЗ ночь-20-11-план.md, блок 15: в GLB JD нет узла мотовила (жатка
       слита в Header_and_Ladder1, зонд блока 06) - при жатке она
       выглядела мёртвой, а курсант смотрит именно на неё. Простое
       мотовило ПОВЕРХ чужих мешей GLB (сами меши не тронуты): вал +
       2 диска + 5 рейк с кронштейнами, всё - один merged-меш с
       цветами вершин. Ось (0; 2,29; -4,44): база 2,14 вымерена
       парсером по вершинам GLB, блок 04 поднял её на 0,15 м -
       открытый вопрос ночи 20-11 «мотовило из кабины»: верх
       круга теперь 2,85, из глаз видно над HUD-полосой.
       Проверка зазоров: стол жатки y~1,1, делители до ~1,62,
       шнек до ~1,71 (z≈-4,0) - нижняя точка рейки 1,73 идёт
       над ними (запас 2 см у шнека), фронт круга ровно у
       кромки жатки (z=-5,0). ДЕКОРАТИВНО: Core только
       читается, вращение - визуальный слой, как пыль и луп. */
    buildReel: function () {
      const parts = [];
      const RX = function (a) { return new THREE.Matrix4().makeRotationX(a); };
      const TR = function (x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); };
      const RZ = new THREE.Matrix4().makeRotationZ(Math.PI / 2);   /* Y-цилиндр -> вдоль X */
      const GREEN = '#367C2B', DARK = '#2a2d31';   /* цвета JD официальные (блок 01) */
      const R = 0.56, HALF = 2.60, BATS = 5, TILT = 0.42;
      /* вал вдоль оси мотовила */
      parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, HALF * 2 + 0.1, 10),
        matrix: RZ, color: GREEN });
      /* диски на концах вала (спицы-«пауки» упрощены до дисков) */
      for (let sx = -1; sx <= 1; sx += 2) {
        parts.push({ geo: new THREE.CylinderGeometry(0.22, 0.22, 0.035, 12),
          matrix: TR(sx * (HALF - 0.05), 0, 0).multiply(RZ), color: GREEN });
      }
      /* 5 рейк-лопастей с наклоном жалюзи + кронштейны к валу */
      for (let k = 0; k < BATS; k++) {
        const orbit = RX(k * Math.PI * 2 / BATS);
        parts.push({ geo: new THREE.BoxGeometry(HALF * 2, 0.05, 0.22),
          matrix: orbit.clone().multiply(TR(0, R, 0)).multiply(RX(TILT)),
          color: DARK });
        for (let sx = -1; sx <= 1; sx += 2) {
          parts.push({ geo: new THREE.BoxGeometry(0.045, R - 0.06, 0.07),
            matrix: orbit.clone().multiply(TR(sx * (HALF - 0.25), (R + 0.06) / 2, 0)),
            color: GREEN });
        }
      }
      const mesh = new THREE.Mesh(mergeParts(parts),
        new THREE.MeshLambertMaterial({ vertexColors: true }));
      mesh.name = 'headerReel';
      mesh.position.set(0, 2.29, -4.44);
      mesh.frustumCulled = false;   /* общий bbox кульил бы меш - как у других детей */
      /* блок 20: мотовило - ребёнок #machine (локальные координаты машины),
         едет и поворачивается вместе с ней; applyBodyYaw удалён */
      if (this.machineObj) this.machineObj.add(mesh); else this.el.object3D.add(mesh);
      this.reel = mesh;
      this.reelAngle = 0;
      this.reelW = 0;
      /* несущая рама: две наклонные стойки от боковин жатки к концам
         вала (в реале - кронштейны мотовила). Отдельный СТАТИЧНЫЙ меш:
         в барабан не вливать - он вращается, стойки обязаны стоять */
      const fparts = [];
      for (let sx = -1; sx <= 1; sx += 2) {
        /* низ стойки упирается в боковину жатки (x ±2,72, y~1,0 world),
           верх - в конец вала (±2,55; 2,29) - локально от оси (0) вниз -1,29 */
        const tilt = 0.148 * sx;   /* развал: низ чуть шире верха */
        fparts.push({ geo: new THREE.BoxGeometry(0.07, 1.37, 0.11),
          matrix: new THREE.Matrix4().makeRotationZ(tilt)
            .premultiply(TR(sx * 2.635, -0.645, 0)),
          color: GREEN });
      }
      const frame = new THREE.Mesh(mergeParts(fparts),
        new THREE.MeshLambertMaterial({ vertexColors: true }));
      frame.name = 'headerReelFrame';
      frame.position.set(0, 2.29, -4.44);
      frame.frustumCulled = false;
      if (this.machineObj) this.machineObj.add(frame); else this.el.object3D.add(frame);
      this.reelFrame = frame;
    },

    /* блок 15: вращение от state - гейт тот же, что у лупа среза
       (cutTick): жатка внизу + в хлебе, без паузы/разворота/итога.
       Скорость от хода комбайна (рад/с), вне резки - выбег < 0,5 с,
       на паузе - полный стоп по ТЗ («в транспортном положении и на
       паузе стоит»). Знак: фронт круга идёт вниз, низ тянет к шнеку -
       как подача реального мотовила. */
    reelTick: function (dt) {
      if (!this.reel) return;
      const s = state;
      /* блок 05 (реестр A11): ручка мотовила - множитель оборотов:
         шаги 45 град -> 0,75 / 1,0 / 1,25 / 1,5 / 1,75 (потолок),
         база 1,0 на шаге 1; вращение - только при резке, гейт тот же */
      const kReel = this.interiorKnobs && this.interiorKnobs[0] ?
        0.75 + 0.25 * Math.min(4, this.interiorKnobs[0].step) : 1;
      /* супер-фикс 21.11 (Даниил: «в свободной езде мотовило не крутится»):
         в free-режиме Core не считает резку - мотовило вращается от
         движения (газ едет - вал крутится), в упражнении как было */
      const cut = this.freeMode
        ? (!s.paused && s.speed > 0.1)
        : (!s.paused && !s.done && !s.turnStage && Core.cutting());
      if (cut) this.reelW = (1.6 + 1.6 * s.speed) * kReel;
      else if (!s.paused) this.reelW = Math.max(0, this.reelW - dt * 14);
      if (!s.paused && this.reelW > 0) {
        this.reelAngle += this.reelW * dt;
        this.reel.rotation.x = -this.reelAngle;
      }
    },

    /* ================= блок 21 (ночь 21-11): механика машины ====== */
    /* ТЗ-детали-жизни.md (M01) + план-блок 21. Core не тронут: state
       только читается (как у мотовила блока 15). GLB фасетный (индексы
       вершин не шарятся) - связные компоненты ищем weld'ом по
       квантованным позициям (0.001 локальных единиц, оффлайн-замер
       ночь-21-11/tools/mech-scan.py): колёса = ровно 4 компонента
       ~3.2 тыс. вершин (передние R 0.845, задние R 0.655, крылья и
       мелочь остаются в исходном меше), жатка = компоненты ЦЕЛИКОМ
       впереди плоскости пивота (z < -3.8; пивот - верх горловины
       (0; 1.91; -4.0), наклон 7.2 град, кромка поднимается ~13 см);
       сплит переписывает index исходного меша (лестница/кронштейны
       остаются на месте). Мотовило с рамой переезжают в группу жатки
       (ТЗ: иначе повиснут в воздухе). Шнек: вертикальный стояк сквозь
       верх бункера + колено + рукав одним мешем поверх GLB (труба
       модели сложена вдоль борта), разворот вокруг оси стояка за
       1.5 с (easing), спираль - UV-скролл полосатой текстуры рукава
       (~10 рад/с по ТЗ), зерно стартует из среза рукава (sleeveEnd),
       не из воздуха у бункера. Бюджет: +4 dc колёса, +1 риска-диск
       (InstancedMesh, читаемость вращения), +1 жатка, +1 шнек. */
    mechWeldComponents: function (geo) {
      const pos = geo.attributes.position, idx = geo.index;
      const keyOf = {}, vid = new Int32Array(pos.count);
      let nv = 0;
      for (let i = 0; i < pos.count; i++) {
        const k = Math.round(pos.getX(i) * 1000) + ',' +
                  Math.round(pos.getY(i) * 1000) + ',' +
                  Math.round(pos.getZ(i) * 1000);
        if (!(k in keyOf)) keyOf[k] = nv++;
        vid[i] = keyOf[k];
      }
      const parent = new Int32Array(nv);
      for (let i = 0; i < nv; i++) parent[i] = i;
      const find = function (a) {
        while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
        return a;
      };
      const nt = idx.count / 3;
      for (let t = 0; t < nt; t++) {
        const a = find(vid[idx.getX(t * 3)]),
              b = find(vid[idx.getX(t * 3 + 1)]),
              c = find(vid[idx.getX(t * 3 + 2)]);
        if (a !== b) parent[b] = a;
        if (a !== c) parent[c] = a;
      }
      const byRoot = {}, comps = [];
      for (let t = 0; t < nt; t++) {
        const r = find(vid[idx.getX(t * 3)]);
        if (!(r in byRoot)) {
          byRoot[r] = comps.length;
          comps.push({ tris: [], nv: 0,
            mn: [Infinity, Infinity, Infinity],
            mx: [-Infinity, -Infinity, -Infinity],
            cen: new THREE.Vector3() });
        }
        const cc = comps[byRoot[r]];
        cc.tris.push(t);
        for (let k = 0; k < 3; k++) {
          const v = idx.getX(t * 3 + k);
          const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
          if (x < cc.mn[0]) cc.mn[0] = x;
          if (y < cc.mn[1]) cc.mn[1] = y;
          if (z < cc.mn[2]) cc.mn[2] = z;
          if (x > cc.mx[0]) cc.mx[0] = x;
          if (y > cc.mx[1]) cc.mx[1] = y;
          if (z > cc.mx[2]) cc.mx[2] = z;
          cc.cen.x += x; cc.cen.y += y; cc.cen.z += z;
          cc.nv++;
        }
      }
      comps.forEach(function (cc) {
        cc.cen.multiplyScalar(1 / Math.max(1, cc.nv));
      });
      return comps;
    },

    /* деление геометрии по keep-флагам треугольников: extract -
       компактная новая геометрия (только keep), restIdx - index для
       исходного меша без них; атрибуты копируются поштучно (все
       атрибуты GLB - float) */
    mechSplitGeometry: function (geo, keepFlags) {
      const idx = geo.index, nt = idx.count / 3;
      const map = new Int32Array(geo.attributes.position.count).fill(-1);
      const exIdx = [];
      let nv = 0;
      for (let t = 0; t < nt; t++) {
        if (!keepFlags[t]) continue;
        for (let k = 0; k < 3; k++) {
          const v = idx.getX(t * 3 + k);
          if (map[v] < 0) map[v] = nv++;
          exIdx.push(map[v]);
        }
      }
      const exGeo = new THREE.BufferGeometry();
      for (const name in geo.attributes) {
        const a = geo.attributes[name], it = a.itemSize;
        const arr = new Float32Array(nv * it);
        for (let v = 0; v < map.length; v++) {
          const nn = map[v];
          if (nn < 0) continue;
          for (let c = 0; c < it; c++) arr[nn * it + c] = a.array[v * it + c];
        }
        exGeo.setAttribute(name, new THREE.BufferAttribute(arr, it));
      }
      exGeo.setIndex(exIdx);
      const rest = [];
      for (let t = 0; t < nt; t++) {
        if (keepFlags[t]) continue;
        rest.push(idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2));
      }
      return { exGeo: exGeo,
        restIdx: new THREE.BufferAttribute(new Uint32Array(rest), 1) };
    },

    buildMachineMech: function () {
      /* модель грузится асинхронно - ждём model-loaded с ретраем
         (прецедент makeCabGlassSeeThrough); меши не нашлись -
         сцена живёт как была (честная пометка в README) */
      const self = this;
      const body = document.getElementById('combine-body');
      if (!body || this.mechWire) return;
      this.mechWire = true;
      let tries = 0;
      const go = function () {
        if (self.mechBuilt) return;
        if (!self.buildMechNow() && tries++ < 40) { setTimeout(go, 500); return; }
        self.applyShadowFlags();   /* блок 24: тени на свежий сплит меши */
      };
      body.addEventListener('model-loaded', go);
      go();
    },

    buildMechNow: function () {
      if (this.mechBuilt) return true;
      const body = document.getElementById('combine-body');
      if (!body || !body.object3D) return false;
      let wheelsMesh = null, headerMesh = null;
      body.object3D.traverse(function (o) {
        if (!o.isMesh || (o.material && o.material.isArray)) return;
        const nm = (o.name || '').toLowerCase();
        if (nm.indexOf('wheels2') >= 0 && !wheelsMesh) wheelsMesh = o;
        if (nm.indexOf('header_and_ladder') >= 0 && !headerMesh) headerMesh = o;
      });
      if (!wheelsMesh || !headerMesh) return false;
      const mach = this.machineObj;
      if (!mach) return false;
      this.el.object3D.updateMatrixWorld(true);
      const invMach = new THREE.Matrix4().copy(mach.matrixWorld).invert();
      const self = this;
      const mLocalOf = function (mesh) {
        return new THREE.Matrix4().copy(mesh.matrixWorld).multiply(invMach);
      };
      const boxToMachine = function (cc, mL) {
        const v = new THREE.Vector3();
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? cc.mx[0] : cc.mn[0], i & 2 ? cc.mx[1] : cc.mn[1],
               i & 4 ? cc.mx[2] : cc.mn[2]).applyMatrix4(mL);
          for (let k = 0; k < 3; k++) {
            if (v.getComponent(k) < mn[k]) mn[k] = v.getComponent(k);
            if (v.getComponent(k) > mx[k]) mx[k] = v.getComponent(k);
          }
        }
        return { mn: mn, mx: mx };
      };

      /* --- колёса --- */
      const nt = wheelsMesh.geometry.index.count / 3;
      const wl = this.mechWeldComponents(wheelsMesh.geometry);
      const wheelComps = wl.filter(function (c) { return c.nv > 2500; });
      if (wheelComps.length === 4) {
        const totalKeep = new Uint8Array(nt);
        const mLw = mLocalOf(wheelsMesh);
        this.wheels = [];
        wheelComps.forEach(function (c) {
          const keepC = new Uint8Array(nt);
          for (let i = 0; i < c.tris.length; i++) {
            keepC[c.tris[i]] = 1; totalKeep[c.tris[i]] = 1;
          }
          const spc = self.mechSplitGeometry(wheelsMesh.geometry, keepC);
          const cen = c.cen.clone().applyMatrix4(mLw);
          const front = cen.z < 1.5;
          const R = front ? 0.845 : 0.655;   /* замер mech-scan */
          const grp = new THREE.Group();
          grp.position.set(cen.x, cen.y, cen.z);
          mach.add(grp);
          const wrap = new THREE.Group();
          wrap.matrixAutoUpdate = false;
          wrap.matrix.multiplyMatrices(
            new THREE.Matrix4().makeTranslation(-cen.x, -cen.y, -cen.z), mLw);
          grp.add(wrap);
          const wm = new THREE.Mesh(spc.exGeo, wheelsMesh.material);
          wm.frustumCulled = false;
          wrap.add(wm);
          self.wheels.push({ group: grp, R: R, angle: 0,
            x: cen.x, y: cen.y, z: cen.z,
            rx: (cen.x > 0 ? 1 : -1) * (front ? 0.34 : 0.26) });
        });
        const spAll = this.mechSplitGeometry(wheelsMesh.geometry, totalKeep);
        wheelsMesh.geometry.setIndex(spAll.restIdx);
        /* риски читаемости вращения: жёлтые метки JD #FFDE00 на
           внешних торцах (прецедент жёлтой риски руля), InstancedMesh
           = +1 dc на все четыре */
        const rkGeo = new THREE.BoxGeometry(0.035, 0.34, 0.09);
        const rkMesh = new THREE.InstancedMesh(rkGeo,
          new THREE.MeshBasicMaterial({ color: '#FFDE00' }), 4);
        rkMesh.frustumCulled = false;
        mach.add(rkMesh);
        this.risks = rkMesh;
        this._risksDirty = true;
        this._m4a = new THREE.Matrix4(); this._m4b = new THREE.Matrix4();
        this._m4c = new THREE.Matrix4();
      }

      /* --- жатка: пивот у верха горловины, наклон 7.2 град --- */
      /* блок 27: посадка жатки на землю. Замер probe27b: при
         rotation 0 низ жатки (башмаки x +-2.6, z -4.63) висит на
         y 0.575 при колёсах на 0.019 - «колёса жатки висят» на
         живом кадре. HDR_DROP опускает группу целиком (геометрия,
         мотовило, рама): башмаки на y ~0.02, как колёса. Стык с
         горловиной держит перехлёст: кончик горловины z -3.998
         утоплен в задний лист жатки на 0.196 м и после сдвига
         остаётся внутри (лист жатки в этом z-срезе y 0.37..2.36
         против кончика 0.545..1.909). Транспортный наклон 7.2 град
         поднимает кромку от посаженного положения только на 0.13 м
         - осознанно: рабочая посадка жатки у настоящего комбайна
         и есть «почти на земле», транспортный подъём носа
         читается по наклону */
      const HDR_DROP = 0.556;
      const P = { x: 0, y: 1.91, z: -4.0 };
      const keepH = new Uint8Array(headerMesh.geometry.index.count / 3);
      const mLh = mLocalOf(headerMesh);
      let hdrTris = 0;
      const hl = this.mechWeldComponents(headerMesh.geometry);
      hl.forEach(function (c) {
        const b = boxToMachine(c, mLh);
        if (b.mx[2] <= -3.8) {   /* целиком впереди пивота */
          for (let i = 0; i < c.tris.length; i++) keepH[c.tris[i]] = 1;
          hdrTris += c.tris.length;
        }
      });
      if (hdrTris > 500) {
        const sph = this.mechSplitGeometry(headerMesh.geometry, keepH);
        headerMesh.geometry.setIndex(sph.restIdx);
        const grp = new THREE.Group();
        /* блок 27: пивот опущен на HDR_DROP (wrap НЕ трогаем - он
           ссылается на исходный P): при rotation 0 вся группа
           рендерится на HDR_DROP ниже GLB-дизайна, вращение - вокруг
           опущенного пивота (0; 1.354; -4.0) */
        grp.position.set(P.x, P.y - HDR_DROP, P.z);
        mach.add(grp);
        const wrap = new THREE.Group();
        wrap.matrixAutoUpdate = false;
        wrap.matrix.multiplyMatrices(
          new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z), mLh);
        grp.add(wrap);
        const hm = new THREE.Mesh(sph.exGeo, headerMesh.material);
        hm.frustumCulled = false;
        wrap.add(hm);
        this.headerGroup = grp;
        this.HEADER_TILT = 7.2 * Math.PI / 180;
        grp.rotation.x = state.header ? 0 : this.HEADER_TILT;
        this._hdrFlip = state.header;
        this._hdrT = 1e9;
        /* мотовило + рама - в группу жатки (ТЗ-детали-жизни, якорь
           reelFrame): позиция была (0; 2.29; -4.44) в координатах
           машины, пересаживаем с компенсацией пивота */
        if (this.reel) {
          mach.remove(this.reel); grp.add(this.reel);
          this.reel.position.set(0, 2.29 - P.y, -4.44 - P.z);
        }
        if (this.reelFrame) {
          mach.remove(this.reelFrame); grp.add(this.reelFrame);
          this.reelFrame.position.set(0, 2.29 - P.y, -4.44 - P.z);
        }
      }

      /* --- блок 23: скрыть GLB-руль («два руля» на живом ПК-кадре:
         собственный руль модели стоит выше/глубже нашего детального
         (кольцо в машинных (0,07; 2,73; -1,52), наш - (0; 2,49; -1,62)
         из-за cabOffset) и читается в лобовом окне вторым колесом.
         Вершинный анализ по прецеденту колёс: связные компоненты
         pCube187_Cab (weld по квантованным позициям), руль = кластер
         у локального (1496; ~930; -1511): кольцо 162 трис +
         ступица 24 + колонка 18 (оффлайн-замер scan23.py). Треугольники
         выбрасываются из index - новый меш не строится, наш руль
         (обод/спицы/эмблема/вращение, блоки 03/05) остаётся один */
      let cabGlb = null;
      body.object3D.traverse(function (o) {
        if (!o.isMesh || (o.material && o.material.isArray)) return;
        if ((o.name || '').toLowerCase().indexOf('pcube187_cab') >= 0 && !cabGlb)
          cabGlb = o;
      });
      if (cabGlb && cabGlb.geometry && cabGlb.geometry.index) {
        const ntC = cabGlb.geometry.index.count / 3;
        const hide = new Uint8Array(ntC);
        let hidTris = 0;
        self.mechWeldComponents(cabGlb.geometry).forEach(function (c) {
          /* окно строго по кластеру руля (живой замер probe23b: центры
             кольцо 1495.5/933.6/-1513.2, ступица y 914.8, колонка
             1495.8/830.2/-1508.4; шире +-60 зацепили полку y 772 и
             решётки y 790 -> 414 трис, страховка честно отклонила) */
          if (Math.abs(c.cen.x - 1496) < 8 && Math.abs(c.cen.z + 1511) < 8 &&
              c.cen.y > 820 && c.cen.y < 950) {
            for (let i = 0; i < c.tris.length; i++) hide[c.tris[i]] = 1;
            hidTris += c.tris.length;
          }
        });
        /* страховка: кластер руля ~204 трис; сильно мимо - не трогаем
           (сцена живёт как была, честная пометка в README) */
        if (hidTris >= 100 && hidTris <= 400) {
          cabGlb.geometry.setIndex(
            self.mechSplitGeometry(cabGlb.geometry, hide).restIdx);
          self.glbWheelHidden = hidTris;
        }
      }

      /* --- блок 27: скрыть СТАТИЧНУЮ трубу шнека GLB («двойной
         шнек»): у бункера в модели стоит своя вертикальная труба
         выгрузки (weld-компоненты pCube190_Hopper, офлайн-замер
         mech-scan.py: x 0.11..1.03, y 3.32..4.30, z 0.38..0.67,
         256 трис) - при развороте прокси-шнека машина «держит»
         вторую трубу на месте, разворот читается нечестно.
         Прецедент GLB-руль: выброс кластеров из index, окно по
         машинному bbox + страховка по счёту трис; бункерная кромка
         (520 трис, x до 1.59) в окно НЕ попадает - остаётся */
      let hopperMesh = null;
      body.object3D.traverse(function (o) {
        if (!o.isMesh || (o.material && o.material.isArray)) return;
        if ((o.name || '').toLowerCase().indexOf('pcube190_hopper') >= 0 && !hopperMesh)
          hopperMesh = o;
      });
      if (hopperMesh && hopperMesh.geometry && hopperMesh.geometry.index) {
        const mLt = mLocalOf(hopperMesh);
        const hideT = new Uint8Array(hopperMesh.geometry.index.count / 3);
        let hidT = 0;
        self.mechWeldComponents(hopperMesh.geometry).forEach(function (c) {
          const b = boxToMachine(c, mLt);
          /* окно статичной трубы: колонна у бункера ниже нашего
             стояка (x 1.2), по z - у его основания */
          if (b.mx[0] <= 1.05 && b.mn[1] >= 3.2 &&
              b.mn[2] >= 0.2 && b.mx[2] <= 0.9) {
            for (let i = 0; i < c.tris.length; i++) hideT[c.tris[i]] = 1;
            hidT += c.tris.length;
          }
        });
        /* страховка: кластеры трубы ~256 трис; сильно мимо - не
           трогаем (сцена живёт как была, честная пометка в README) */
        if (hidT >= 150 && hidT <= 400) {
          hopperMesh.geometry.setIndex(
            self.mechSplitGeometry(hopperMesh.geometry, hideT).restIdx);
          self.glbTubeHidden = hidT;
        }
      }

      /* --- выгрузной шнек: стояк + колено + рукав одним мешем --- */
      /* canvas: нижняя половина (v < 0.5) сплошная - при UV-скролле
        _OFF constant; полоса спирали v 0.55..0.95 - диагональные
         светлые рёбра на тёмном рукаве, скролл u читается как
         вращение спирали */
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const c2 = cv.getContext('2d');
      c2.fillStyle = '#6f7377'; c2.fillRect(0, 0, 128, 128);
      c2.fillStyle = '#454a4e'; c2.fillRect(0, 6, 128, 52);
      c2.strokeStyle = '#aab0b6'; c2.lineWidth = 4;
      for (let i = -128; i < 256; i += 16) {
        c2.beginPath(); c2.moveTo(i, 58); c2.lineTo(i + 52, 6); c2.stroke();
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      /* мини-merge с UV-ремапом (mergeParts UV не несёт): solid-детали
         в сплошную зону, рукав - в полосу спирали */
      const augerMerge = function (parts) {
        let off = 0;
        const vp = [], vn = [], vu = [], vc = [], vi = [];
        parts.forEach(function (p) {
          const g = p.geo.clone().applyMatrix4(p.matrix);
          const ps = g.attributes.position, nr = g.attributes.normal,
                uv = g.attributes.uv;
          const col = new THREE.Color(p.color);
          const A = p.uvA || [0.02, 0.02], B = p.uvB || [0.05, 0.05];
          for (let i = 0; i < ps.count; i++) {
            vp.push(ps.getX(i), ps.getY(i), ps.getZ(i));
            vn.push(nr.getX(i), nr.getY(i), nr.getZ(i));
            vu.push(A[0] + uv.getX(i) * (B[0] - A[0]),
                     A[1] + uv.getY(i) * (B[1] - A[1]));
            vc.push(col.r, col.g, col.b);
          }
          for (let i = 0; i < g.index.count; i++) vi.push(g.index.getX(i) + off);
          off += ps.count;
          g.dispose(); p.geo.dispose();
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(vn, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(vu, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
        geo.setIndex(vi);
        return geo;
      };
      /* локально к пивоту (1,2; 4,45; 0,5): рукав вдоль +Z со спадом
         -0.5 м (замер: верх бункера 3.77..4.25, панель борта до
         3.76 - рукав идёт над ними, у среза опускается к прицепу);
         RX(97 град) ставит ось +Y в (0; -0.122; 0.992) */
      const RXs = new THREE.Matrix4().makeRotationX(97 * Math.PI / 180);
      const parts = [
        { geo: new THREE.CylinderGeometry(0.09, 0.09, 1.2, 10),
          matrix: new THREE.Matrix4().makeTranslation(0, -0.6, 0),
          color: '#ffffff' },
        { geo: new THREE.SphereGeometry(0.13, 12, 10),
          matrix: new THREE.Matrix4().makeTranslation(0, 0, 0),
          color: '#ffffff' },
        { geo: new THREE.CylinderGeometry(0.105, 0.105, 4.05, 12),
          matrix: new THREE.Matrix4().makeTranslation(0, -0.247, 2.009)
            .multiply(RXs),
          color: '#ffffff', uvA: [0, 0.56], uvB: [1, 0.94] },
        { geo: new THREE.CylinderGeometry(0.115, 0.115, 0.3, 10),
          matrix: new THREE.Matrix4().makeTranslation(0, -0.494, 4.018)
            .multiply(RXs),
          color: '#ffffff' }
      ];
      const armGroup = new THREE.Group();
      armGroup.position.set(1.2, 4.45, 0.5);
      mach.add(armGroup);
      /* блок 27: стояк+колено и рукав - РАЗДЕЛЬНЫМИ мешами: рукав
         телескопируется (scale y,z 0.55..1 - ось рукава (0;-0.122;
         0.992), масштаб вдоль неё держит пропорции и каппу на оси)
         поверх разворота вокруг стояка - «труба честно выезжает».
         В развёрнутом положении (k=1) геометрия байт-в-байт та же,
         что была одним мешем: sleeveEnd не меняется, зерно из
         среза. +1 dc к сидячему кадру */
      const augMat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
      const armBase = new THREE.Mesh(augerMerge(parts.slice(0, 2)), augMat);
      armBase.frustumCulled = false;
      armGroup.add(armBase);
      const armSleeve = new THREE.Mesh(augerMerge(parts.slice(2)), augMat);
      armSleeve.frustumCulled = false;
      armGroup.add(armSleeve);
      /* развёрнут: конец рукава над ближним краем кузова прицепа
         (замер по trailerWorld блока 20: борт x 3.25 локально),
         поток зерна идёт из среза вниз в кузов */
      this.auger = {
        group: armGroup, sleeve: armSleeve, tex: tex, t: 0,
        A: Math.PI - Math.asin(2.2 / 4.05),
        sleeveEnd: [3.38, 3.96, -2.87],
        SLEEVE_MIN: 0.55
      };
      armSleeve.scale.y = this.auger.SLEEVE_MIN;
      armSleeve.scale.z = this.auger.SLEEVE_MIN;
      armGroup.rotation.y = 0;

      /* блок 24 (повтор, ТЗ «ПЕРЕД ТЕНЯМИ»): GLB-лестница кабины висит
         низом на 0,78 м (рельсы pCube193, связные компоненты mech-scan)
         - «приделать вплотную», иначе тень честно выдаст вис */
      this.buildLadderFoot();
      /* блок 26: контактная blob-тень под колёсами (план B26 по
         зрительной проверке v0.29: directional на закатном ракурсе
         слаб - тень «прилипания» держит машину независимо) */
      this.buildBlobShadow();
      this.mechBuilt = true;
      this._mPrev = undefined;
      /* экспорт стенду (ТЗ-настоящее-движение 5.1 - прецедент W) */
      HarvestDemo.W.mech = {
        wheels: this.wheels || [],
        get headerA() { return self.headerGroup ? self.headerGroup.rotation.x : 0; },
        hdrDrop: HDR_DROP,   /* блок 27: посадка жатки */
        get augerT() { return self.auger ? self.auger.t : 0; },
        get augerA() { return self.auger ? self.auger.group.rotation.y : 0; },
        get sleeveK() { return self.auger && self.auger.sleeve ?
          self.auger.sleeve.scale.z : 1; },   /* блок 27: выезд рукава */
        augerEnd: this.auger.sleeveEnd,
        glbWheelHidden: this.glbWheelHidden || 0,   /* блок 23 */
        glbTubeHidden: this.glbTubeHidden || 0      /* блок 27 */
      };
      return true;
    },

    /* блок 24 (повтор): нижняя секция GLB-лестницы кабины. Рельсы
       лестницы в модели OwenNielsen начинаются с y 0,78 (машина-
       локальные координаты, замер mech-scan.py: передняя пластина
       z -1,31..-1,20, задняя z -0,77..-0,66, x -2,47..-1,86) и висят
       над землёй - зрение v0.28: «лестница оторвана». Прокси-секция по
       прецеденту buildReel: 2 рельса-продолжения до земли + 2 ступени
       между ними, JD-зелёный #367C2B + тёмные ступени, один merged-меш
       (~44 трис, +1 dc) ребёнком #machine - едет и поворачивается с
       машиной, applyShadowFlags подхватывает как непрозрачный Lambert */
    buildLadderFoot: function () {
      if (this.ladderFoot) return;
      const TR = function (x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); };
      const GREEN = new THREE.Color(0x367C2B), DARK = new THREE.Color(0x2a2d31);
      const parts = [];
      /* рельса-продолжения: вплотную под существующими пластинами,
         до земли (перехлёст 0,02 у стыка y 0,78 - без щели) */
      parts.push({ geo: new THREE.BoxGeometry(0.61, 0.80, 0.11),
        matrix: TR(-2.165, 0.40, -1.255), color: GREEN });
      parts.push({ geo: new THREE.BoxGeometry(0.61, 0.80, 0.11),
        matrix: TR(-2.165, 0.40, -0.715), color: GREEN });
      /* ступени между рельсами: нижняя у земли и средняя */
      parts.push({ geo: new THREE.BoxGeometry(0.50, 0.04, 0.62),
        matrix: TR(-2.17, 0.20, -0.985), color: DARK });
      parts.push({ geo: new THREE.BoxGeometry(0.50, 0.04, 0.62),
        matrix: TR(-2.17, 0.55, -0.985), color: DARK });
      const mesh = new THREE.Mesh(mergeParts(parts),
        new THREE.MeshStandardMaterial({ vertexColors: true,
          roughness: 0.8, metalness: 0.05 }));
      mesh.name = 'ladderFoot';
      mesh.frustumCulled = false;   /* дети #machine, как у мотовила */
      if (this.machineObj) this.machineObj.add(mesh);
      this.ladderFoot = mesh;
    },

    /* блок 26: контактная blob-тень под колёсами (план: круг-спрайт
       с radius по базе, opacity 0.35). Один merged-меш из 4 квад
       (передние 1.94 м, задние 1.51 - по радиусам шин 0.845/0.655
       из buildMechNow), радиальный градиент canvas, y 0.02 -
       дитя #machine: едет/поворачивается с машиной, НЕ зависит от
       ?noshadow=1 (это страховка «прилипания», не shadow-map);
       Basic+transparent - тени не принимает и не кастует,
       applyShadowFlags её не видит (прозрачный Basic). +1 dc */
    buildBlobShadow: function () {
      if (this.blobShadow) return;
      const W = (this.wheels && this.wheels.length === 4) ? this.wheels : [
        { x: -1.79, z: -0.53, R: 0.845 }, { x: 1.79, z: -0.53, R: 0.845 },
        { x: -1.38, z: 3.25, R: 0.655 }, { x: 1.38, z: 3.25, R: 0.655 }
      ];
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 64;
      const ctx = cv.getContext('2d');
      const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
      grad.addColorStop(0, 'rgba(8,7,5,0.78)');
      grad.addColorStop(0.55, 'rgba(8,7,5,0.42)');
      grad.addColorStop(1, 'rgba(8,7,5,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const parts = [];
      const FLO = function (x, y, z) {
        return new THREE.Matrix4().makeTranslation(x, y, z)
          .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
      };
      for (let i = 0; i < W.length; i++) {
        const s = 2.3 * W[i].R;
        parts.push({ geo: new THREE.PlaneGeometry(s, s),
          matrix: FLO(W[i].x, 0.02, W[i].z), color: '#ffffff' });
      }
      const mesh = new THREE.Mesh(mergeParts(parts),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true,
          opacity: 0.35, depthWrite: false }));
      mesh.name = 'wheelBlobShadow';
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      if (this.machineObj) this.machineObj.add(mesh);
      this.blobShadow = mesh;
    },

    /* тик механики: колёса от фактического хода машины (проекция
       смещения на курс - боковой сдвиг колёса не крутит; телепорты
       релейаутов отсечены порогом 0.6 м за тик), жатка - переход
       по flip state.header (скорость SCENE_CONFIG.headerAnimSec;
       знак state.headerAnim Core ставит только на клике рычага, на
       рестарте чекпоинта header меняется без него - верим факту),
       шнек - разворот/складывание 1.5 с + UV-скролл спирали */
    mechTick: function (dt) {
      if (!this.mechBuilt) return;
      const s = state;
      if (this.wheels && this.wheels.length) {
        const mp = this.machinePos;
        if (this._mPrev === undefined) {
          this._mPrev = { x: mp.x, z: mp.z, h: mp.heading };
        }
        const dx = mp.x - this._mPrev.x, dz = mp.z - this._mPrev.z;
        const h = this._mPrev.h;
        const fwd = dx * -Math.sin(h) + dz * -Math.cos(h);
        this._mPrev.x = mp.x; this._mPrev.z = mp.z;
        this._mPrev.h = mp.heading;
        if (Math.abs(fwd) < 0.6 && !s.paused && fwd !== 0) {
          for (let i = 0; i < this.wheels.length; i++) {
            const w = this.wheels[i];
            w.angle -= fwd / w.R;
            w.group.rotation.x = w.angle;
          }
          this._risksDirty = true;
        }
        if (this._risksDirty && this.risks) {
          for (let i = 0; i < this.wheels.length; i++) {
            const w = this.wheels[i];
            this._m4c.makeTranslation(w.rx, w.R * 0.55, 0);
            this._m4b.makeRotationX(w.angle);
            this._m4a.makeTranslation(w.x, w.y, w.z)
              .multiply(this._m4b).multiply(this._m4c);
            this.risks.setMatrixAt(i, this._m4a);
          }
          this.risks.instanceMatrix.needsUpdate = true;
          this._risksDirty = false;
        }
      }
      if (this.headerGroup) {
        if (this._hdrFlip !== s.header) {
          this._hdrFlip = s.header;
          this._hdrFrom = this.headerGroup.rotation.x;
          this._hdrT = 0;
        }
        const tgt = s.header ? 0 : this.HEADER_TILT;
        const dur = SCENE_CONFIG.headerAnimSec;
        if (this._hdrT < dur) {
          this._hdrT += dt;
          let k = Math.min(1, this._hdrT / dur);
          k = k * k * (3 - 2 * k);
          this.headerGroup.rotation.x =
            this._hdrFrom + (tgt - this._hdrFrom) * k;
        } else {
          this.headerGroup.rotation.x = tgt;
        }
      }
      if (this.auger) {
        const want = (s.unloadActive &&
          s.speed <= SCENE_CONFIG.unloadSpeedMax) ? 1 : 0;
        if (want > this.auger.t) this.auger.t = Math.min(1, this.auger.t + dt / 1.5);
        else if (want < this.auger.t) this.auger.t = Math.max(0, this.auger.t - dt / 1.5);
        let k = this.auger.t;
        k = k * k * (3 - 2 * k);
        this.auger.group.rotation.y = this.auger.A * k;
        /* блок 27: рукав телескопируется вместе с разворотом
           (в транспортном 0.55, в развёрнутом 1 - та же геометрия) */
        if (this.auger.sleeve) {
          const sk = this.auger.SLEEVE_MIN + (1 - this.auger.SLEEVE_MIN) * k;
          this.auger.sleeve.scale.y = sk;
          this.auger.sleeve.scale.z = sk;
        }
        if (s.unloadActive && this.auger.t > 0.02) {
          this.auger.tex.offset.x -= dt * 1.6;
        }
      }
      /* блок 09: проблесковый маяк выгрузки - мигает, пока идёт слив
         (шнек развёрнут > 0.6), в покое выключен; пульс ~1.4 Гц */
      if (this.unloadBeacon) {
        const ubOn = !!(s.unloadActive && this.auger && this.auger.t > 0.6);
        this.unloadBeacon.grp.visible = ubOn;
        if (ubOn) {
          this._ubT = (this._ubT || 0) + dt;
          const ubP = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this._ubT * 9));
          this.unloadBeacon.spr.material.opacity = ubP;
          this.unloadBeacon.core.material.opacity = 0.4 + 0.6 * ubP;
        }
      }
    },

    /* ================= блок 03 (ночь 21-11): руль и разворот ====== */
    /* ТЗ ночь-21-11-план.md, блок 03. Core не тронут (тесты 67/67
       обязательны), всё ниже - обёртки визуального слоя:
       1) живой руль: колесо-меш крутится от ввода - десктоп A/D,
          XR левый стик X; боковой сдвиг поля переехал на СТРЕЛКИ
          (десктоп) и правый стик X (XR); Q занята мини-зачётом,
          E посадкой - их не трогаем (план блока, ТЗ ч. 3.4);
       2) микрокоррекция курса в полосе: видимый поворот носа/жатки
          (лёгкий yaw корпуса GLB и мотовила, до ~3 град, пивот у
          водителя) без изменения 1D-логики Core - state.lateral
          +-2,5 м живёт как раньше;
       3) управляемый разворот: в конце полосы 1 «РАЗВОРОТ» (R или
          луч по табличке) начинает живую дугу - поле вращается
          вокруг пивота R=8,5 м ПЕРЕД комбайном (план: из кабины
          читается езда дугой, а не разворот на месте), скорость
          дуги от газа, руль A/D ведёт дугу (D отматывает назад -
          перелёт можно исправить); по достижении курса полосы 2
          визуальный слой дёргает штатный Core.clickTurn() строго
          по его гейту (phase='run', скорость <0,3). Шторку
          blackout при phase='turn' визуально СКРЫВАЕМ (план
          блока): кадр с конца дуги держится (turnHold) до
          релейаута Core, layoutField одним кадром обнуляет
          вращение и ставит свежую полосу 2; продольный прыжок
          релейаута (~212 м, конвенция «комбайн стоит, едет поле»)
          остаётся видимым один кадр - осознанное решение плана,
          стык проверен на стенде. Рестарты (phase='run') шторку
          сохраняют как было. */

    buildSteeringWheel: function () {
      /* JD: своего узла руля в GLB нет (кабина одним мешом, парсер
         блока 03 ночи) - колесо из примитивов ПОВЕРХ чужого обода
         (замер блока 04: центр ~y 2,72, z -1,9..-2,0 локально #cab):
         чуть крупнее и ближе водителю, чтобы закрыть чужой обод.
         Блок 05 (по зрительной проверке v0.22 «голая чёрная дуга»):
         обод потолще (трубка 0,032, сечение читается), колонка
         придвинута к камере на 7 см - жёлтая эмблема ступицы видна
         из глаз при питч 0 (лог B04: раньше перекрывал pCube187).
         Геометрия не мыльная: тор 36 сегментов, спицы полные,
         жёлтая отметка на верхней спице (официальный JD #FFDE00).
         Один merged меш = +1 draw call, крутится вокруг локальной
         оси Z (плоскость XY, наклон колонки - группа rx, как GLB). */
      const C = { rim: '#1c1f24', hub: '#26292e', yellow: '#FFDE00' };
      const parts = [];
      const TR = function (x, y, z) {
        return new THREE.Matrix4().makeTranslation(x, y, z);
      };
      const RZ = function (a) { return new THREE.Matrix4().makeRotationZ(a); };
      const RX = function (a) { return new THREE.Matrix4().makeRotationX(a); };
      parts.push({ geo: new THREE.TorusGeometry(0.205, 0.032, 16, 36),
        matrix: new THREE.Matrix4(), color: C.rim });
      for (let k = 0; k < 3; k++) {   /* три спицы: верх + два низа */
        const phi = Math.PI / 2 + k * (Math.PI * 2 / 3);
        parts.push({ geo: new THREE.BoxGeometry(0.034, 0.21, 0.03),
          matrix: TR(Math.cos(phi) * 0.105, Math.sin(phi) * 0.105, 0)
            .multiply(RZ(phi - Math.PI / 2)), color: C.rim });
      }
      /* жёлтая отметка на верхней спице: вращение видно из глаз */
      parts.push({ geo: new THREE.BoxGeometry(0.042, 0.05, 0.036),
        matrix: TR(0, 0.185, 0.006), color: C.yellow });
      parts.push({ geo: new THREE.CylinderGeometry(0.055, 0.055, 0.055, 16),
        matrix: RX(Math.PI / 2), color: C.hub });
      /* блок 04 (ночь 21-11): жёлтый диск-логотип JD на ступице
         (ТЗ 2.2) - крутится вместе с рулём, официальное #FFDE00 */
      parts.push({ geo: new THREE.CylinderGeometry(0.028, 0.028, 0.005, 20),
        matrix: new THREE.Matrix4().makeTranslation(0, 0, 0.0285)
          .multiply(RX(Math.PI / 2)), color: C.yellow });
      /* QC-блок 12 (попытка 1, хвост v0.35 «микродетали»): фаска и
         шов на ободе - тёмное кольцо-фаска у лицевой кромки ступицы
         (z 0,0245, корона на 3 мм над торцом) и светлый рельефный шов
         по лицевой стороне обода (z 0,0305, корона до 0,0355 над
         полюсом трубки 0,032 - как строчка кожаного руля). Оба в том
         же merged-меше: +0 draw calls, ~0,96 тыс. трис. */
      parts.push({ geo: new THREE.TorusGeometry(0.0525, 0.007, 8, 24),
        matrix: new THREE.Matrix4().makeTranslation(0, 0, 0.0245), color: '#101318' });
      parts.push({ geo: new THREE.TorusGeometry(0.205, 0.005, 8, 36),
        matrix: new THREE.Matrix4().makeTranslation(0, 0, 0.0305), color: '#454b55' });
      const mesh = new THREE.Mesh(mergeParts(parts),
        new THREE.MeshStandardMaterial({ vertexColors: true,
          roughness: 0.42, metalness: 0.6 }));
      mesh.name = 'steeringWheel';
      const grp = new THREE.Group();
      /* блок 05: z -1.90 -> -1.83 (на 7 см к камере, лог B04) */
      grp.position.set(0, 2.75, -1.83);
      grp.rotation.x = 0.42;              /* наклон колонки, как у GLB */
      grp.add(mesh);
      const cabEl = document.getElementById('cab');
      if (cabEl) cabEl.object3D.add(grp);
      this.steerWheel = mesh;
    },

    /* вход «РАЗВОРОТ» (клавиша R, табличка у конца полосы): условия
       штатные. Блок 22 (попытка 2 по ТЗ-настоящее-движение 3.3): живая
       дуга НА МАШИНЕ - рулём и газом курсант проезжает разворот в
       мировых, конец - штатный Core.clickTurn() по его же гейту со
       слепом на O2 <= 0,5 м (номинал). Прямой Core.clickTurn без дуги
       (консоль/автодрайв/QC-драйверы) остаётся телепортом под шторкой
       как в попытке 1 - шторка гейтится по turnHold, не по phase. */
    tryTurn: function () {
      if (this.turnArc || this.turnHold) return;
      if (!Core.turnAvailable() || state.speed >= 0.3) return;
      const mp = this.machinePos;
      /* радиус дуги: половина поперечного хода до оси полосы 2. Держишь
         A+W от курсовой отметки (z = O2z) - полукруг выводит ровно на
         x = -6 (интеграл курса при постоянном руле даёт 2R вбок и 0
         вперёд, независимо от профиля газа). Скольжение боком, которое
         давала бы формула ТЗ «пивот вперёд-слева + RotY» (до 70 град
         расхождения курса и пути в середине дуги), исключено: позиция
         интегрируется строго вдоль heading */
      const Rs = Math.abs(WORLD2.courseX - mp.x) / 2;
      this.turnArc = {
        a: 0, t: 0, R: Math.max(1.2, Rs),
        x0: mp.x, z0: mp.z,          /* стартовая поза: откат/диагностика */
        resid: 0, stallT: 0
      };
      this.syncButtons();
    },

    /* ДУГА РАЗВОРОТА НА МАШИНЕ (блок 22, попытка 2 по ТЗ 3.3). Дуга -
       честное движение: позиция интегрируется ВДОЛЬ heading (нулевое
       скольжение), heading крутит руль (A ведёт, D отматывает - как
       блок 03), скорость от газа (курок/W, Core-газ в дуге заморожен
       pollXR - скорость Core только падает). Хвост до O2: если O2
       впереди по курсу - доехать газом (слеп 0); проскочил отметку -
       D отматывает дугу назад; застревание 6 с без хода - слеп с
       шторкой, чтобы курсант не запирался. Инварианты внизу - как у
       блока 03: внешний рестарт/итог из-под дуги отменяют её чисто */
    arcTick: function (dt) {
      const A = this.turnArc;
      if (!A) return;
      /* инварианты: рестарт/итог/переустановка из-под дуги (консоль,
         автодрайв, внешний Core-ввод) - тихо откатить дугу; если полоса
         уже сменилась (внешний релейаут успел отработать), машина уже
         стоит по Core - только снять дугу */
      if (state.turnStage || state.done || !Core.turnAvailable()) {
        if (state.strip !== 1) { this.turnArc = null; return; }
        this.abortArc(); return;
      }
      A.t += dt;
      const v = (this.rawThrottle || 0) * SCENE_CONFIG.speedHardCap;
      const w = v / A.R;
      A.a = A.a + w * dt * (-(this.steerIn || 0));
      if (A.a < 0) A.a = 0;
      if (A.a > Math.PI) A.a = Math.PI;
      /* движение строго по курсу: heading = a, fwd = (-sin a, -cos a)
         (та же конвенция, что у placeMachine: heading 0 = курс -Z) */
      const mp = this.machinePos;
      if (v > 0) {
        mp.x += -Math.sin(A.a) * v * dt;
        mp.z += -Math.cos(A.a) * v * dt;
      }
      mp.heading = A.a;
      const o = this.machineObj;
      if (o) { o.position.set(mp.x, 0, mp.z); o.rotation.y = A.a; }
      /* конец дуги: ждём штатное условие Core (скорость < 0,3) и
         посадку на O2 с допуском (номинальная дуга от отметки даёт
         resid ~0 - слеп незаметен, шторка не нужна) */
      A.resid = Math.hypot(WORLD2.courseX - mp.x, WORLD2.o2z - mp.z);
      if (A.a >= Math.PI - 1e-4 && state.speed < 0.3) {
        if (A.resid <= 0.75) { this.completeArc(); return; }
        /* хвост: при heading pi курс +Z - O2 впереди, если его z больше
         позы машины; позади (проскочили отметку заворота) - отмотать D */
        if ((WORLD2.o2z - mp.z) > 0.01) A.stallT = 0;
        else A.stallT = (A.stallT || 0) + dt;
        if (A.stallT >= 6) { this.completeArc(); return; }
      } else {
        A.stallT = 0;
      }
    },

    /* конец дуги: посадка на O2 (слеп, в номинале <= 0,5 м и незаметен;
     при застревании больше - релейаут всё равно закроет позу, большой
     слеп прикроет шторка: setBlackout гейтится по turnHold), затем
     штатный Core.clickTurn() строго по его же гейту (phase='run',
     скорость < 0,3 - оба соблюдены). turnHold держит кадр конца дуги:
     placeMachine замолкает до конца phase='turn' (иначе штатная формула
     полосы 1 откатила бы машину назад на кадр релейаута). Отказ
     clickTurn (внешнее состояние) - машина встаёт по (strip, F), дугу
     можно пробовать снова */
    completeArc: function () {
      const A = this.turnArc;
      this.turnArc = null;
      const mp = this.machinePos;
      mp.x = WORLD2.courseX; mp.z = WORLD2.o2z; mp.heading = Math.PI;
      const o = this.machineObj;
      if (o) { o.position.set(mp.x, 0, mp.z); o.rotation.y = Math.PI; }
      this.turnHold = true;              /* до вызова: гейт шторки видит его */
      const ok = Core.clickTurn();
      if (!ok) this.turnHold = false;
      this.syncButtons();
      if (ok) return;
      this.placeMachine();
    },

    /* дуга прервана извне: машина возвращается на позу полосы 1 по Core
       (рестарт из-под дуги всё равно ставит её релейаутом под шторкой);
       мир один, видимость обеих полос всегда включена (блок 20) */
    abortArc: function () {
      this.turnArc = null;
      this.placeMachine();
    },

    /* каждый тик: сглаженный руль, вращение колеса-меша, микроповорот
       носа/жатки (до ~3 град, пивот у водителя); в state только
       читаем - как пыль и луп среза */
    steerTick: function (dt) {
      const s = state;
      this.steerS = (this.steerS || 0) +
        ((this.steerIn || 0) - (this.steerS || 0)) * Math.min(1, dt * 8);
      /* колесо: ~1,5 оборота между упорами - поворот читается из глаз.
         Знак: A (влево) = против часовой от водителя (+Z колеса к нему),
         D = по часовой */
      const wTgt = -this.steerS * 4.7;
      this.wheelA = (this.wheelA || 0) + (wTgt - (this.wheelA || 0)) * Math.min(1, dt * 6);
      if (this.steerWheel) this.steerWheel.rotation.z = this.wheelA;
      if (this.wheelGrab) this.wheelGrab.object3D.rotation.set(0.44, 0, this.wheelA);
      /* микрокоррекция курса: в фазе run (в полосе, на ходу или в
         объезде); связь с боковым сдвигом: нос смотрит в сторону
         смещения - объезд камня Q/E читается как перестроение */
      let yaw = 0;
      if (this.boarded && !this.turnArc && !s.turnStage && !s.done &&
          s.phase === 'run') {
        let lv = 0;
        if (dt > 0 && this.lastLateral !== undefined) {
          lv = (s.lateral - this.lastLateral) / dt;
        }
        this.lastLateral = s.lateral;
        const latDir = Math.max(-1, Math.min(1, lv / SCENE_CONFIG.lateralSpeedMs));
        yaw = -this.steerS * 0.044 + latDir * 0.021;   /* A = нос влево */
        yaw = Math.max(-0.052, Math.min(0.052, yaw));  /* потолок ~3 град */
      } else {
        this.lastLateral = s.lateral;
      }
      this.yawVis = (this.yawVis || 0) + (yaw - (this.yawVis || 0)) * Math.min(1, dt * 4);
      /* блок 20: applyBodyYaw удалён - микро-доворот носа интегрирован
         в heading машины (placeMachine ниже по тику) */
    },

    /* блок 20: машина - объект мира. Позиция/курс из (strip, F, lateral)
       по формулам ТЗ 2.1 (тождества 3.1-3.4): полоса 1 - курс -Z,
       x = -lateral, z = -F, heading 0; полоса 2 - курс +Z, ось x -6,
       x = -6 - lateral, z = O2z + F, heading pi (реальный разворот
       машины, мир не вращается). visYaw - микро-доворот руля +-3 град.
       Один write за тик - паритет со старой дорожкой (был один write на
       #field). Релейауты Core (разворот/рестарты/чекпоинты) зовут
       layoutField -> placeMachine, машина всегда стоит по (strip, F). */
    placeMachine: function () {
      /* блок 22: после конца живой дуги (turnHold, phase='turn') кадр
         с O2 держим до релейаута Core - штатная формула полосы 1 ещё
         жива внутри turnStage и откатила бы машину на конец полосы;
         turnStage кончится (strip=2, F=0) - эта же формула даст ровно
         O2, слеп 0. layoutField зовёт placeMachine из релейаута тоже -
         гейт общий */
      if (this.turnHold) return;
      /* блок 25 (?free=1): позу пишут freeTick/свободное состояние,
         формула упражнения спит (Core F/lateral не растут) */
      if (this.freeMode && this.free) {
        const fr = this.free, o = this.machineObj, mp = this.machinePos;
        if (o) { o.position.set(fr.x, 0, fr.z); o.rotation.y = fr.h; }
        mp.x = fr.x; mp.z = fr.z; mp.heading = fr.h;
        return;
      }
      const F = Core.stripF();
      let x, z, h;
      if (state.strip === 1) {
        x = -state.lateral; z = -F; h = 0;
      } else {
        x = WORLD2.courseX - state.lateral;
        z = WORLD2.o2z + F; h = Math.PI;
      }
      h += (this.yawVis || 0);
      const o = this.machineObj;
      if (o) { o.position.set(x, 0, z); o.rotation.y = h; }
      const mp = this.machinePos;
      mp.x = x; mp.z = z; mp.heading = h;
    },

    /* хук под блок 07 (ТЗ-настоящее-движение, раздел 4): мировая точка
       двери на движущейся машине - machinePos + R(heading)*doorLocal,
       doorLocal = cabOffset + (-0,8; 2,45; -1,83). Пока зовётся только
       при heading 0/в фазе осмотра (машина стоит), полный выход - B07 */
    machineToWorld: function (lx, lz) {
      const h = (state.strip === 1) ? 0 : Math.PI;
      const c = Math.cos(h + (this.yawVis || 0)), s = Math.sin(h + (this.yawVis || 0));
      const mp = this.machinePos;
      return { x: mp.x + lx * c + lz * s, z: mp.z - lx * s + lz * c };
    },

    /* ================ блок 25 (?free=1): свободная езда ============= */
    /* Слова Даниила: «не может уехать в другое место поля». Режим -
       чистый визуальный слой поверх спящего Core (Core не тронут,
       тесты 67/67): руль и газ свободны, кламп lateral снят - машина
       едет куда угодно в границах сцены; срез работает везде тем же
       мировым событием B20/B22 (rowHide + hideWheatRow - сегмент
       оседает стернёй), окно ближних пучков ходит за машиной.
       Интеграция - конвенция arcTick блока 22: позиция строго вдоль
       heading, нулевое скольжение боком. */
    freeTick: function (dt) {
      const C = SCENE_CONFIG, fr = this.free;
      if (!fr) return;
      /* газ: профиль скоростей как у Core (разгон 0,8 / спад 1,0,
         потолок 3,5); источник - rawThrottle опроса pollXR
         (курок XR аналоговый, W = 2,0, Shift+W = потолок) */
      const held = this.boarded && (this.rawThrottle || 0) > 0;
      const target = held ?
        Math.min((this.rawThrottle || 0) * C.speedHardCap, C.speedHardCap) : 0;
      if (target > fr.speed) fr.speed = Math.min(target, fr.speed + C.accelMs2 * dt);
      else fr.speed = Math.max(target, fr.speed - C.decelMs2 * dt);
      /* руль: heading-рейт v/R, R 3 м - радиус дуги разворота B22
         (A влево = h растёт, курс -Z при h=0); на месте не вертится */
      const sIn = this.boarded ? (this.steerS || 0) : 0;
      if (fr.speed > 0.01 && Math.abs(sIn) > 0.05) {
        fr.h -= sIn * (fr.speed / 3) * dt;
      }
      /* интеграция вдоль курса + границы сцены: тайловая земля
         46x360 (x +-23, z +60..-300) - держим с запасом внутрь,
         дальняя земля в дымке остаётся декорацией горизонта */
      if (fr.speed > 0.001) {
        fr.x += -Math.sin(fr.h) * fr.speed * dt;
        fr.z += -Math.cos(fr.h) * fr.speed * dt;
        if (fr.x < -22) fr.x = -22; else if (fr.x > 22) fr.x = 22;
        if (fr.z < -245) fr.z = -245; else if (fr.z > 30) fr.z = 30;
      }
      /* фронт-линия жатки в мире - для свипа среза и гейта резки */
      this.freeFrontX = fr.x + GEO.cutLineZ * Math.sin(fr.h);
      this.freeFrontZ = fr.z + GEO.cutLineZ * Math.cos(fr.h);
      if (state.header && fr.speed > C.err1SpeedMin) this.freeCutSweep();
      this._fPrevX = this.freeFrontX; this._fPrevZ = this.freeFrontZ;
      /* поза машины - одним write за тик (паритет placeMachine:
       свободный тик владеет позой вместо формулы упражнения) */
      const o = this.machineObj, mp = this.machinePos;
      if (o) { o.position.set(fr.x, 0, fr.z); o.rotation.y = fr.h; }
      mp.x = fr.x; mp.z = fr.z; mp.heading = fr.h;
      /* окно ближних GLB-пучков - вокруг машины, пересев раз в 2,5 м
         хода (как в заезде), срезанные сегменты исключены */
      const ddx = fr.x - fr.seedX, ddz = fr.z - fr.seedZ;
      if (this.near && this.near.built && (ddx * ddx + ddz * ddz) >= 6.25) {
        this.freeReseed();
      }
    },

    /* срез везде: линия жатки (полуширина headerHalf модели) прошла
       над прямоугольником сегмента хлеба - сегмент срезан тем же
       событием, что в заезде. Обе полосы, вход с любого ракурса;
       AABB-свип по кадру щедр на косых проходах (сегмент 5 м цельный,
       частичного среза в системе нет - как hideF в заезде) */
    freeCutSweep: function () {
      const fr = this.free, HH = this.M.headerHalf || 2.7;
      const fx = this.freeFrontX, fz = this.freeFrontZ;
      const pfx = (this._fPrevX === undefined) ? fx : this._fPrevX;
      const pfz = (this._fPrevZ === undefined) ? fz : this._fPrevZ;
      const xLo = Math.min(pfx, fx) - HH, xHi = Math.max(pfx, fx) + HH;
      const zLo = Math.min(pfz, fz), zHi = Math.max(pfz, fz);
      const self = this;
      const strips = [{ rows: this.rows1, s: 1 }, { rows: this.rows2, s: 2 }];
      for (let si = 0; si < strips.length; si++) {
        const rows = strips[si].rows, strip = strips[si].s;
        const cut = self.freeCut[strip];
        for (let i = 0; i < rows.length; i++) {
          if (cut[i]) continue;
          const r = rows[i];
          if (xLo > r.x + 3 || xHi < r.x - 3 ||
              zLo > r.z + 2.5 || zHi < r.z - 2.5) continue;
          cut[i] = 1;
          self.freeCutN++;
          self.rowHide(strip, i);       /* блок 22: стерня в мировых */
          self.hideWheatRow(strip, i);  /* волна Б: пучки гаснут вместе */
        }
      }
    },

    /* гейт «режем сейчас» для пыли/мотовила/звука: в заезде -
       Core.cutting(), в свободной езде фронт-линия над полосой
       хлеба (мировые прямоугольники обеих полос с запасом на
       полуширину жатки; над стернёй и голым краем - тишина, как
       вне окна F в заезде) */
    cutGate: function () {
      if (!this.freeMode) return Core.cutting();
      const fr = this.free;
      if (!fr || !state.header || fr.speed <= SCENE_CONFIG.err1SpeedMin) return false;
      const fx = this.freeFrontX, fz = this.freeFrontZ;
      if (fx === undefined) return false;
      return (fx >= -5.8 && fx <= 5.8 && fz <= -12 && fz >= -218) ||
             (fx >= -11.8 && fx <= -0.2 && fz <= -21 && fz >= -222);
    },

    /* пересев окна ближних пучков вокруг свободной машины (прецедент
       nearReseed): квадрат +-12 м (любой ракурс), срезанные сегменты
       (freeCut) исключаются как hideF <= F в заезде */
    freeReseed: function () {
      const nw = this.near, fr = this.free;
      if (!nw || !nw.built || !fr) return;
      fr.seedX = fr.x; fr.seedZ = fr.z;
      const R = 12;
      for (const strip in nw.data) {
        const d = nw.data[strip];
        const cut = this.freeCut[strip];
        if (!cut) continue;
        const mesh = d.mesh, bases = d.bases, CAP = d.slotSeg.length;
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
              qt = new THREE.Quaternion(), p = new THREE.Vector3(),
              sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0),
              txa = new THREE.Vector3(), col = new THREE.Color();
        let cnt = 0;
        for (let i = 0; i < bases.length && cnt < CAP; i++) {
          const b = bases[i];
          if (Math.abs(b.x - fr.x) > R || Math.abs(b.z - fr.z) > R) continue;
          if (b.seg >= 0 && cut[b.seg]) continue;
          p.set(b.x, 0, b.z);
          q.setFromAxisAngle(up, b.rot);
          if (b.tiltA > 0) {
            txa.set(b.tiltX, 0, b.tiltZ).normalize();
            qt.setFromAxisAngle(txa, b.tiltA);
            q.multiply(qt);
          }
          sc.set(b.s, b.sy, b.s);
          m4.compose(p, q, sc);
          mesh.setMatrixAt(cnt, m4);
          col.setRGB(1 + b.d, 1 + b.d * 0.6, 1 - b.d * 0.8);
          mesh.setColorAt(cnt, col);
          d.slotSeg[cnt] = b.seg;
          cnt++;
        }
        mesh.count = cnt;
        mesh.visible = cnt > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },

    /* «поле заново» (F в свободной езде): восстановить весь хлеб
       обеих полос (rowCompose/wheatCompose c F=null - полный рост)
       и обнулить срез; Core не трогаем - двигатель и поза живут */
    freeResetField: function () {
      if (!this.freeMode || !this.freeCut) return;
      this.freeCut[1].fill(0); this.freeCut[2].fill(0);
      this.freeCutN = 0;
      this.rowCompose(1, null); this.rowCompose(2, null);
      this.wheatCompose(1, null); this.wheatCompose(2, null);
      if (this.near && this.near.built) this.freeReseed();
      this.sndEvLog('free', 'field-reset');
    },

    /* ================= блок 06: физические тумблеры ============== */
    /* ТЗ ночь-20-11-план.md, блок 06: переключение как в реальной
       кабине. Рейкаст прямо по InstancedMesh рычажков (XR-луч и
       мышь; три.js отдаёт instanceId), hover - подсветка наконечника
       + подсказка «Тумблер жатки...», клик - поворот рычажка
       ~0,14 с + щелчок (freesound CC0, синтез WebAudio - запас).
       Привязки по разделу 3 салон-jd-референсы.md: жатка -
       Core.clickHeaderLever, шнек - Core.clickUnload, Quick-Stop -
       Core.togglePause; эти три ЗЕРКАЛЯТ state (переключение с
       клавиатуры/HUD тоже двигает рычажок). Остальные тумблеры -
       визуальный слой (лампы приборки, глоу света, тон дизеля у
       «оборотов») - помечено «декоративно» в README. Ручки - шаги
       45°, декоративно. До посадки (!boarded) и на итоговом экране
       (state.done) тумблеры молчат - как органы в блоке 05. */
    setupToggles: function () {
      const self = this;
      if (!this.interiorToggles) return;   /* интерьер только у john-deere */
      this.togState = { sep: false, road: false, field: false, beacon: false,
                        cablight: false, rear: false, rpm: 0,
                        tankcover: false, fourwd: false, dimmerLvl: 2 };
      this.togRole = {};   /* блок 04: клики/зеркала - по РОЛИ, не индексу */
      this.togs = this.interiorToggles.map(function (t, i) {
        const rest = t.down ? Math.PI + 0.42 : 0.42;
        self.togRole[t.role] = i;
        return { i: i, name: t.name, role: t.role, pivot: t.pivot,
                 down: !!t.down,
                 neutral: (t.role === 'rpmup' || t.role === 'rpmdown'),
                 on: false,
                 a: rest, a0: rest, target: rest, t0: 0, pulseT: 0,
                 cap: t.capCol ? t.capCol.clone() : new THREE.Color(t.cap) };
      });
      this.hover = null;
      this.hintLockT = 0;
      this.togClock = 0;
      this.lastCluster = '';
      this.mousePx = null;
      this.hydroA = 0.55;   /* блок 04: новая база гидроручки (ТЗ 3.10) */
      this._rc = new THREE.Raycaster();
      this._rc.far = 3.4;
      /* подсказка наведения - «прибита» к обзору (дитя #cam, как
         посадочная в блоке 05): видна только при наведённом луче;
         блок 07: опущена к нижнему краю обзора (y -0.40 -> -0.52),
         чтобы не ложиться на новую полосу данных HUD */
      /* блок 29 (слово Даниила: «видимость по наведению»): подпись
         органа - контрастная плашка у курсора (ПК) / внизу обзора
         (шлем): тёмный фон 0.85 + белый текст, ближе к камере
         (-1.45 -> -1.1) = кегль ЭКРАНА +45 % против прежней. */
      const bh = document.createElement('a-entity');
      bh.setAttribute('position', '0 -0.5 -1.1');
      bh.setAttribute('visible', false);
      const plate = document.createElement('a-plane');
      plate.setAttribute('position', '0 0 0.012');
      plate.setAttribute('width', 1.58);
      plate.setAttribute('height', 0.15);
      plate.setAttribute('material',
        'color: #0d131c; opacity: 0.85; transparent: true; side: double');
      const txt = document.createElement('a-entity');
      txt.setAttribute('id', 'hoverHintTxt');
      txt.setAttribute('hud-text',
        { value: '', color: '#ffffff', align: 'center', width: 1.48 });
      txt.setAttribute('position', '0 0 0.005');
      bh.appendChild(plate); bh.appendChild(txt);
      document.getElementById('cam').appendChild(bh);
      this.hoverHintEl = bh;
      /* десктоп: движение мыши - hover, ЛКМ - переключить,
         ПКМ по поворотной ручке - шаг назад */
      window.addEventListener('mousemove', function (e) {
        self.mousePx = { x: e.clientX, y: e.clientY };
      }, true);
      window.addEventListener('mousedown', function (e) {
        if (!self.boarded || e.button !== 0) return;
        self.mousePx = { x: e.clientX, y: e.clientY };
        const h = self.pickToggles(self.mouseRay());
        if (!h) return;
        e.stopPropagation();   /* луч не должен кликнуть орган за тумблером */
        self.activateTog(h);
      }, true);
      window.addEventListener('contextmenu', function (e) {
        if (!self.boarded) return;
        self.mousePx = { x: e.clientX, y: e.clientY };
        const h = self.pickToggles(self.mouseRay());
        if (h && h.kind === 'knob') {
          e.preventDefault();
          self.stepKnob(h.id, -1);
        }
      }, true);
      /* XR: курок контроллера - клик по наведённому тумблеру
         (луч контроллера - как у laser-controls; курок одновременно
         остаётся газом - это свойство сцены с v0.1, так же кликались
         органы осмотра) */
      ['hand-right', 'hand-left'].forEach(function (id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('triggerdown', function () {
          if (!self.boarded) return;
          const h = self.pickToggles(self.handRay(el));
          if (h) self.activateTog(h);
        });
      });
      /* стартовые углы ручек - по шагам из карты */
      this.interiorKnobs.forEach(function (k, i) {
        k.a = k.a0 = k.target = k.step * Math.PI / 4;
        self.setKnobMatrix(i);
      });
    },

    /* луч мыши: из камеры через последнюю позицию курсора */
    mouseRay: function () {
      const cam = this.camEl && this.camEl.getObject3D('camera');
      if (!cam || !this.mousePx) return null;
      try {
        /* блок 14: переиспользуемый NDC-вектор */
        const ndc = this._ndc || (this._ndc = new THREE.Vector2());
        ndc.x = (this.mousePx.x / window.innerWidth) * 2 - 1;
        ndc.y = -(this.mousePx.y / window.innerHeight) * 2 + 1;
        this._rc.setFromCamera(ndc, cam);
        return this._rc.ray;
      } catch (e) { return null; }
    },

    /* луч контроллера: у laser-controls готовый ray, запасной путь -
     * -Z руки (поза tracked-controls) */
    handRay: function (el) {
      if (!el || !el.object3D) return null;
      try {
        /* блок 14: переиспользуемый луч (клоны исключены); пик
           копирует из него сразу, удержания нет */
        const ray = this._hr || (this._hr = new THREE.Ray(
          this._hrO = new THREE.Vector3(), this._hrD = new THREE.Vector3()));
        const rc = el.components && el.components.raycaster;
        if (rc && rc.raycaster && rc.raycaster.ray &&
            rc.raycaster.ray.direction.lengthSq() > 0.001) {
          ray.origin.copy(rc.raycaster.ray.origin);
          ray.direction.copy(rc.raycaster.ray.direction);
          return ray;
        }
        const obj = el.object3D;
        obj.updateMatrixWorld(true);
        obj.getWorldPosition(ray.origin);
        obj.getWorldDirection(ray.direction);
        ray.direction.negate().normalize();
        return ray;
      } catch (e) { return null; }
    },

    /* ближайший тумблер/ручка/педаль/орган на луче (дальше 3,2 м
       не тянемся); блок 05: педали - свой InstancedMesh (клик по
       самой педали), колонка/сиденье/дверь - невидимые хитбоксы */
    pickToggles: function (ray) {
      if (!ray || !this.togMesh || !this.knobMesh) return null;
      try {
        const targets = [this.togMesh, this.knobMesh];
        if (this.pedalMesh) targets.push(this.pedalMesh);
        if (this.organMesh) targets.push(this.organMesh);
        this._rc.ray.origin.copy(ray.origin);
        this._rc.ray.direction.copy(ray.direction);
        const hits = this._rc.intersectObjects(targets, false);
        if (!hits.length || hits[0].distance > 3.2) return null;
        const h = hits[0];
        if (h.object === this.togMesh) return { kind: 'tog', id: h.instanceId };
        if (h.object === this.knobMesh) return { kind: 'knob', id: h.instanceId };
        if (h.object === this.pedalMesh) return { kind: 'pedal', id: h.instanceId };
        return { kind: 'organ', id: h.instanceId };
      } catch (e) { return null; }
    },

    /* hover-опрос (10 Гц из тика): мышь + оба контроллера */
    pollHover: function () {
      let h = null;
      if (this.boarded && !state.done) {
        const mr = this.mouseRay();
        if (mr) h = this.pickToggles(mr);
        if (!h) {
          const self = this;
          ['hand-right', 'hand-left'].forEach(function (id) {
            if (h) return;
            const r = self.handRay(document.getElementById(id));
            if (r) h = self.pickToggles(r);
          });
        }
      }
      this.setHover(h);
      /* блок 05 (реестр C2): газ с поставленным парковочным
         тормозом - красная плашка, пока не снял педалью D */
      if (!h && this.boarded && !state.done && this.parkFlag &&
          (Core.input.throttleFrac || 0) > 0 && !state.turnStage) {
        this.setText('hoverHintTxt', 'сними стояночный тормоз (педаль D)', '#f85149');
        this.setHintVis(true);
      }
    },

    /* блок 14: видимость hover-плашки - единая запись с кэшем
       (раньше park-предупреждение писало visible каждый опрос) */
    setHintVis: function (v) {
      if (!this.hoverHintEl || this._hintVis === v) return;
      this._hintVis = v;
      if (v) this.placeHoverPlate();
      this.hoverHintEl.setAttribute('visible', v);
    },

    /* блок 29 (ТЗ: «контрастная плашка под курсором/лучом»): на ПК
       плашка наведения стоит у курсора - позиция из NDC мыши с
       клампами в кадр; в шлеме курсора нет - низ обзора, как было */
    placeHoverPlate: function () {
      if (!this.hoverHintEl) return;
      let x = 0, y = -0.5;
      if (!this.xrActive && this.mousePx) {
        const ndc = this._ndc || (this._ndc = new THREE.Vector2());
        ndc.x = (this.mousePx.x / window.innerWidth) * 2 - 1;
        ndc.y = -(this.mousePx.y / window.innerHeight) * 2 + 1;
        const cam = this.camEl && this.camEl.getObject3D('camera');
        const fov = (cam && cam.fov) || 80;
        const dist = 1.1;   /* z плашки от камеры */
        const halfH = Math.tan(fov * Math.PI / 360) * dist;
        const halfW = halfH * (window.innerWidth / window.innerHeight);
        /* клампы: плашка 1.58 x 0.15 не липнет к краям кадра и не
           наезжает на точку прицела по центру */
        x = Math.max(-(halfW - 0.82), Math.min(halfW - 0.82, ndc.x * (halfW - 0.85)));
        y = Math.max(-(halfH - 0.10), Math.min(halfH - 0.26, ndc.y * (halfH - 0.40)));
        if (y > -0.14) y = -0.14;
      }
      this.hoverHintEl.object3D.position.set(x, y, -1.1);
    },

    setHover: function (h) {
      const same = h && this.hover && h.kind === this.hover.kind && h.id === this.hover.id;
      if (same) {
        if (this.togClock < this.hintLockT) return;
        this.setHoverHint();   /* вернуть подпись после «недоступно» */
        return;
      }
      if (this.hover) this.restoreHoverColor();
      this.hover = h;
      if (!h) {
        this.setHintVis(false);
        return;
      }
      const col = new THREE.Color();
      if (h.kind === 'tog') {
        col.copy(this.togs[h.id].cap).lerp(new THREE.Color('#ffffff'), 0.5);
        this.togMesh.setColorAt(h.id, col);
        if (this.togMesh.instanceColor) this.togMesh.instanceColor.needsUpdate = true;
      } else if (h.kind === 'knob') {
        this.knobMesh.setColorAt(h.id, col.set('#77828e'));
        if (this.knobMesh.instanceColor) this.knobMesh.instanceColor.needsUpdate = true;
      }
      /* блок 05: педали/органы - без перекраски (подпись ниже) */
      this.setHoverHint();
    },

    restoreHoverColor: function () {
      const h = this.hover;
      if (!h) return;
      if (h.kind === 'tog') {
        this.togMesh.setColorAt(h.id, this.togs[h.id].cap);
        if (this.togMesh.instanceColor) this.togMesh.instanceColor.needsUpdate = true;
      } else if (h.kind === 'knob') {
        this.knobMesh.setColorAt(h.id, new THREE.Color('#2c3036'));
        if (this.knobMesh.instanceColor) this.knobMesh.instanceColor.needsUpdate = true;
      }
    },

    /* подпись наведённого органа: имя + что сделает клик */
    setHoverHint: function () {
      const h = this.hover;
      if (!h || !this.hoverHintEl || !this.togs) return;
      let s = '';
      if (h.kind === 'knob') {
        /* блок 05: ручка 0 - множитель мотовила (не декоративно),
           ручка 1 - высота жатки честно отправляет к тумблеру */
        const k = this.interiorKnobs[h.id];
        if (h.id === 0) {
          const mult = 0.75 + 0.25 * Math.min(4, k.step);
          s = 'Ручка мотовила: обороты x' + mult.toFixed(2) +
            ' (шаг ' + (k.step + 1) + '/8)';
        } else {
          s = 'Ручка высоты жатки: высоту дергает тумблер жатки (декоративно)';
        }
      } else if (h.kind === 'pedal') {
        const pr = this.pedals[h.id].role;
        if (pr === 'brakeL' || pr === 'brakeR')
          s = 'Тормоз: в демо торможение - отпустить газ';
        else if (pr === 'parkE')
          s = 'Парковка: ' + (this.parkFlag ? 'уже поставлен (снять - педаль D)' : 'поставить тормоз');
        else if (pr === 'parkD')
          s = 'Парковка: снять тормоз';
        else if (pr === 'reverse')
          s = 'Реверс подающего' + (state.header ? ' (сначала выключи жатку)' : ' - подающий идёт назад');
      } else if (h.kind === 'organ') {
        const or = this.organRoles[h.id];
        if (or === 'tilt') s = 'Регулировка колонки: в демо зафиксирована (декоративно)';
        else if (or === 'seatL' || or === 'seatR') s = 'Подвеска сиденья: регулировка (декоративно)';
        else if (or === 'door')
          s = 'Ручка двери: выйти из кабины' +
              (state.done ? ' (заезд завершён)' :
                (state.speed >= 0.3 ? ' (сначала остановись)' : ''));
      } else {
        /* блок 04: подписи по РОЛИ органа (нумерация TOGGLES
           сместилась 11 -> 14, контракт блока 05 - реестр ТЗ-органы).
           Блок 29: термины сверены с анатомией комбайна от Даниила
           (схема 21 узла): режущий аппарат, молотильный барабан,
           выгрузной шнек, бункер, двигатель, мотовило */
        const st = this.togState;
        const role = this.togs[h.id].role;
        if (role === 'header') s = 'Тумблер жатки (режущий аппарат): ' + (state.header ? 'поднять' : 'опустить');
        else if (role === 'sep') s = 'Сепаратор (молотильный барабан): ' + (st.sep ? 'выключить' : 'включить') + ' (порядок пуска: сначала сепаратор, потом жатка)';
        else if (role === 'rpmup') s = 'Обороты двигателя: выше';
        else if (role === 'rpmdown') s = 'Обороты двигателя: ниже';
        else if (role === 'unload') s = 'Выгрузной шнек: ' + (Core.inZone() ? 'выгрузить зерно' : 'вне зоны прицепа');
        else if (role === 'road') s = 'Дорожный режим: ' + (st.road ? 'выключить' : 'включить');
        else if (role === 'tankcover') s = 'Крышка бункера для зерна: ' + (st.tankcover ? 'закрыть' : 'открыть');
        else if (role === 'fourwd') s = 'Привод 4WD: ' + (st.fourwd ? 'выключить' : 'включить');
        else if (role === 'quickstop') s = 'Quick-Stop: ' + (state.paused ? 'снять паузу' : 'пауза');
        else if (role === 'field') s = 'Рабочий свет (Field): ' + (st.field ? 'выключить' : 'включить');
        else if (role === 'roadlight') s = 'Свет Road (кабина): ' + (st.cablight ? 'выключить' : 'включить');
        else if (role === 'rear') s = 'Задний свет (Rear): ' + (st.rear ? 'выключить' : 'включить');
        else if (role === 'beacon') s = 'Маяк (Beacon): ' + (st.beacon ? 'выключить' : 'включить');
        else if (role === 'dimmer') s = 'Диммер света кабины: ' + [50, 75, 100][st.dimmerLvl] + ' %';
      }
      this.setText('hoverHintTxt', s, '#ffffff');
      this.placeHoverPlate();
      this.setHintVis(true);
    },

    /* клик: где у Core есть штатный вход - дергаем его; где нет -
       визуальный слой (список «декоративно» в README). Блок 04:
       ветвление по РОЛИ органа (блок 05 ждёт консистентность,
       крышка бункера/4WD/диммер - новые слоты, эффекты по реестру
       дорисует B05: крышка-анимация, лампа 4WD на приборке) */
    activateTog: function (h) {
      if (!h || state.done) return;
      if (h.kind === 'knob') { this.stepKnob(h.id, 1); return; }
      /* блок 05: педали и органы кабины - свои обработчики */
      if (h.kind === 'pedal') { this.activatePedal(h.id); return; }
      if (h.kind === 'organ') { this.activateOrgan(h.id); return; }
      const i = h.id, st = this.togState, role = this.togs[i].role;
      let done = false;
      if (role === 'header') done = Core.clickHeaderLever();
      else if (role === 'sep') { st.sep = !st.sep; this.togs[i].on = st.sep; done = true; }
      else if (role === 'rpmup') { st.rpm = Math.min(2, st.rpm + 1); this.pulseLever(i, -0.5); done = true; }
      else if (role === 'rpmdown') { st.rpm = Math.max(-2, st.rpm - 1); this.pulseLever(i, 0.5); done = true; }
      else if (role === 'unload') done = Core.clickUnload();
      else if (role === 'road') { st.road = !st.road; this.togs[i].on = st.road; done = true; }
      else if (role === 'tankcover') { st.tankcover = !st.tankcover; this.togs[i].on = st.tankcover; done = true; }
      else if (role === 'fourwd') { st.fourwd = !st.fourwd; this.togs[i].on = st.fourwd; done = true; }
      else if (role === 'quickstop') done = Core.togglePause();
      else if (role === 'field') { st.field = !st.field; this.togs[i].on = st.field; done = true; }
      else if (role === 'roadlight') { st.cablight = !st.cablight; this.togs[i].on = st.cablight; done = true; }
      else if (role === 'rear') { st.rear = !st.rear; this.togs[i].on = st.rear; done = true; }
      else if (role === 'beacon') { st.beacon = !st.beacon; this.togs[i].on = st.beacon; done = true; }
      else if (role === 'dimmer') { st.dimmerLvl = (st.dimmerLvl + 1) % 3; this.togs[i].on = st.dimmerLvl !== 0; done = true; }
      if (!done) {
        /* Core отказал (осмотр не пройден, не в зоне и т.п.) - как
           серая кнопка HUD: рычажок стоит, короткая подпись */
        this.hintLockT = this.togClock + 0.6;
        this.setText('hoverHintTxt', 'сейчас недоступно', '#f85149');
        this.setHintVis(true);
        return;
      }
      if (role === 'header') this.setLeverOn(i, state.header);
      else if (role === 'unload') this.setLeverOn(i, state.unloadActive);
      else if (role === 'quickstop') this.setLeverOn(i, state.paused);
      else if (role !== 'rpmup' && role !== 'rpmdown') this.setLeverOn(i);
      /* свет: глоу-полосы и маяк включаются сразу; диммер крутит
         яркость cab-полосы (реестр B5: цикл 50/75/100 %) */
      if (this.cabGlows) {
        this.cabGlows.field.visible = st.field;
        this.cabGlows.cab.visible = st.cablight;
        this.cabGlows.cab.material.opacity = 0.62 * [0.5, 0.75, 1][st.dimmerLvl];
        this.cabGlows.rear.visible = st.rear;
      }
      if (this.cabBeacon) this.cabBeacon.visible = st.beacon;
      this.playToggleClick(1);
      this.setHoverHint();
    },

    /* ================= блок 05: педали, органы, табло, крышка ==== */

    /* короткая подсказка-плашка (прецедент «сейчас недоступно»):
       держится hintLockT, pollHover вернёт подпись органа после */
    organHint: function (text, col, lock) {
      this.hintLockT = this.togClock + (lock || 0.9);
      this.setText('hoverHintTxt', text, col || '#ffffff');
      this.setHintVis(true);
    },

    setPedalMatrix: function (i) {
      const p = this.pedals[i];
      if (!this._pm) {
        this._pm = new THREE.Matrix4(); this._pq = new THREE.Quaternion();
        this._pe = new THREE.Euler(); this._pp = new THREE.Vector3();
        this._ps = new THREE.Vector3();
      }
      this._pe.set(p.a, 0, 0);
      this._pq.setFromEuler(this._pe);
      this._pp.set(p.pivot[0], p.pivot[1], p.pivot[2]);
      this._ps.set(p.s[0], p.s[1], p.s[2]);
      this._pm.compose(this._pp, this._pq, this._ps);
      this.pedalMesh.setMatrixAt(i, this._pm);
      this.pedalMesh.instanceMatrix.needsUpdate = true;
    },

    /* утапливание педали: наклон rx за 0,14 с; hold - остаётся
       (парковка E), иначе relSec - авто-возврат */
    pressPedal: function (i, hold, relSec) {
      const p = this.pedals[i];
      p.a0 = p.a; p.t0 = this.togClock;
      p.target = p.base - 0.55;
      p.relAt = hold ? 0 : this.togClock + (relSec || 0.5);
    },
    releasePedal: function (i) {
      const p = this.pedals[i];
      p.a0 = p.a; p.t0 = this.togClock;
      p.target = p.base; p.relAt = 0;
    },

    activatePedal: function (i) {
      const role = this.pedals[i].role;
      if (role === 'brakeL' || role === 'brakeR') {
        this.pressPedal(i, false, 0.5);
        this.playToggleClick(0.25);
        this.organHint('тормоз: в демо торможение - отпустить газ');
      } else if (role === 'parkE') {
        if (!this.parkFlag) {
          this.parkFlag = true;
          this.pressPedal(i, true);
          this.playToggleClick(0.25);
          this.organHint('стояночный тормоз: поставлен (снять - педаль D)');
        } else this.organHint('стояночный тормоз уже поставлен', '#c8cfd8');
      } else if (role === 'parkD') {
        this.pressPedal(i, false, 0.35);
        this.playToggleClick(0.25);
        if (this.parkFlag) {
          this.parkFlag = false;
          this.releasePedal(2);
          this.organHint('стояночный тормоз: снят');
        } else this.organHint('стояночный тормоз не поставлен', '#c8cfd8');
      } else if (role === 'reverse') {
        if (state.header) {
          this.organHint('сначала выключи жатку (тумблер жатки)', '#f85149');
          return;
        }
        this.pressPedal(i, false, 1.6);
        this.playToggleClick(0.25);
        this.audio('beep');
        const self = this;
        setTimeout(function () { if (!state.done) self.audio('beep'); }, 450);
        this.organHint('подающий идёт назад (декоративно)');
      }
    },

    activateOrgan: function (i) {
      const role = this.organRoles[i];
      if (role === 'tilt') {
        this.playToggleClick(0.3);
        this.organHint('наклон колонки: в демо зафиксирована (декоративно)', '#c8cfd8');
      } else if (role === 'seatL' || role === 'seatR') {
        this.playToggleClick(0.3);
        this.organHint('подвеска сиденья: регулировка веса (декоративно)', '#c8cfd8');
      } else if (role === 'door') {
        /* блок 07: ручка двери - ФИЗИЧЕСКИЙ выход из кабины (было:
           конец заезда через Core.clickExit, связка B05). Конец заезда
           остаётся за кнопкой «Выход» панели/клавишей X */
        if (state.done) {
          this.organHint('заезд завершён: F - сначала, K - чекпоинт', '#c8cfd8');
          return;
        }
        if (this.tryExit()) {
          this.organHint('дверь: выходим из кабины', '#c8cfd8', 2.5);
        } else {
          this.organHint(state.speed >= 0.3 ? 'сначала остановись' : 'сейчас недоступно',
            '#f85149', 0.6);
        }
      }
    },

    /* табло предупреждений B6 + дубль B7 (реестр 5.3): красная
       мигает при стопе у камня, жёлтая при полном бункере, зелёная
       при опущенной жатке в заезде; вспышка всех трёх при пуске;
       переходы озвучены бипом (рок/полный бункер) */
    tabloTick: function () {
      if (!this.tablo) return;
      const s = state, tc = this.togClock;
      if (s.engineOn && !this._engFlash) this._engFlash = tc + 1.2;
      if (!s.engineOn) this._engFlash = 0;
      const flash = this._engFlash && tc < this._engFlash;
      const rock = s.rockStop && !s.done;
      const full = s.tank >= 100 && s.engineOn && !s.done;
      const head = s.header && s.phase === 'run' && !s.done;
      this.tablo.r.visible = flash || (rock && (tc % 0.8) < 0.4);
      this.tablo.y.visible = flash || full;
      this.tablo.g.visible = flash || head;
      this.tablo.y7.visible = this.tablo.y.visible;
      if (full && !this._fullBeep) { this._fullBeep = true; this.audio('beep'); }
      if (!full) this._fullBeep = false;
      if (rock && !this._rockBeep) { this._rockBeep = true; this.audio('beep'); }
      if (!rock) this._rockBeep = false;
    },

    /* крышка бункера (реестр A7): тумблер -> открытие ~41 град за
       ~0,3 с; при активной выгрузке закрывается сама, рычажок
       зеркалит фактическое состояние (без щелчка - авто) */
    coverTick: function (dt) {
      const c = this.tankCover;
      if (!c) return;
      const st = this.togState;
      const open = !!(st.tankcover && !state.unloadActive && !state.done);
      const want = open ? 0.72 : 0;
      c.a += (want - c.a) * Math.min(1, dt * 7);
      if (Math.abs(want - c.a) < 0.001) c.a = want;
      c.grp.rotation.x = c.a;
      const i = this.togRole && this.togRole.tankcover;
      if (i !== undefined && this.togs && this.togs[i].on !== open)
        this.setLeverOn(i, open);
    },

    /* рычажок i в положение on (кроме качелек оборотов 2/3) */
    setLeverOn: function (i, on) {
      const t = this.togs[i];
      if (on !== undefined) t.on = !!on;
      t.target = this.leverAngle(i, t.on);
      t.a0 = t.a; t.t0 = this.togClock;
    },
    leverAngle: function (i, on) {
      const t = this.togs[i];
      if (t.neutral) return 0;               /* качелька возвращается в центр */
      const base = t.down ? Math.PI : 0;
      return base + (on ? -0.42 : 0.42);
    },
    /* качелька оборотов: короткое нажатие и возврат в центр */
    pulseLever: function (i, ang) {
      const t = this.togs[i];
      t.target = (t.down ? Math.PI : 0) + ang;
      t.pulseT = this.togClock + 0.13;
      t.a0 = t.a; t.t0 = this.togClock;
    },

    /* поворотная ручка: шаг 45° (8 положений), клик - вперёд,
       ПКМ - назад; анимация 0,16 с с фиксацией */
    stepKnob: function (id, dir) {
      if (state.done) return;
      const k = this.interiorKnobs[id];
      k.step = (k.step + dir + 8) % 8;
      k.target = k.step * Math.PI / 4;
      k.a0 = k.a; k.t0 = this.togClock;
      this.playToggleClick(0.7);
      this.setHoverHint();
    },

    setLeverMatrix: function (i, angle) {
      const t = this.togs[i];
      if (!this._lm) {
        this._lm = new THREE.Matrix4(); this._lq = new THREE.Quaternion();
        this._le = new THREE.Euler(); this._lp = new THREE.Vector3();
        this._ls = new THREE.Vector3(1, 1, 1);
      }
      this._le.set(angle, 0, 0);
      this._lq.setFromEuler(this._le);
      this._lp.set(t.pivot[0], t.pivot[1], t.pivot[2]);
      this._lm.compose(this._lp, this._lq, this._ls);
      this.togMesh.setMatrixAt(i, this._lm);
      this.togMesh.instanceMatrix.needsUpdate = true;
    },
    setKnobMatrix: function (i) {
      const k = this.interiorKnobs[i];
      if (!this._km) {
        this._km = new THREE.Matrix4(); this._kq = new THREE.Quaternion();
        this._kp = new THREE.Vector3(); this._ks = new THREE.Vector3(1, 1, 1);
        this._kax = new THREE.Vector3(0, 1, 0);
      }
      this._kq.setFromAxisAngle(this._kax, k.a);
      this._kp.set(k.pivot[0], k.pivot[1], k.pivot[2]);
      this._km.compose(this._kp, this._kq, this._ks);
      this.knobMesh.setMatrixAt(i, this._km);
      this.knobMesh.instanceMatrix.needsUpdate = true;
    },

    /* анимации каждого кадра: рычажки 0,14 с, ручки 0,16 с,
       гидроручка - зеркало газа, маяк пульсирует */
    animTick: function (dt) {
      const self = this;
      this.togClock += dt;
      this.togs.forEach(function (t) {
        if (t.pulseT && self.togClock >= t.pulseT) {
          t.pulseT = 0;
          t.target = self.leverAngle(t.i, t.on);   /* качелька - в центр */
          t.a0 = t.a; t.t0 = self.togClock;
        }
        if (t.a !== t.target) {
          const p0 = Math.min(1, (self.togClock - t.t0) / 0.14);
          const e = p0 * p0 * (3 - 2 * p0);
          t.a = t.a0 + (t.target - t.a0) * e;
          if (p0 >= 1) t.a = t.target;
          self.setLeverMatrix(t.i, t.a);
        }
      });
      this.interiorKnobs.forEach(function (k, i) {
        if (k.a !== k.target) {
          const p0 = Math.min(1, (self.togClock - k.t0) / 0.16);
          const e = p0 * p0 * (3 - 2 * p0);
          k.a = k.a0 + (k.target - k.a0) * e;
          if (p0 >= 1) k.a = k.target;
          self.setKnobMatrix(i);
        }
      });
      /* блок 05: педали (утапливание 0,14 с + авто-возврат) */
      if (this.pedals) {
        const self2 = this;
        this.pedals.forEach(function (p) {
          if (p.relAt && self2.togClock >= p.relAt) {
            p.relAt = 0; p.target = p.base; p.a0 = p.a; p.t0 = self2.togClock;
          }
          if (p.a !== p.target) {
            const p0 = Math.min(1, (self2.togClock - p.t0) / 0.14);
            const e = p0 * p0 * (3 - 2 * p0);
            p.a = p.a0 + (p.target - p.a0) * e;
            if (p0 >= 1) p.a = p.target;
            self2.setPedalMatrix(p.i);
          }
        });
      }
      this.tabloTick();
      this.coverTick(dt);
      if (this.cabHydro) {
        const thr = Core.input.throttleFrac || 0;
        /* блок 04: гидроручка на пьедестале, наклонена верхом к
           оператору (0.55); газ отклоняет её к вертикали */
        const tgt = 0.55 - Math.min(1, thr) * 0.55;
        this.hydroA += (tgt - this.hydroA) * Math.min(1, dt * 9);
        this.cabHydro.rotation.set(this.hydroA, 0, 0.15);
      }
      if (this.cabBeacon && this.cabBeacon.visible) {
        this.cabBeacon.material.opacity =
          0.45 + 0.45 * (0.5 + 0.5 * Math.sin(this.togClock * 5.2));
      }
    },

    /* зеркало Core-состояний на рычажки: переключение с клавиатуры
       или HUD-кнопки тоже двигает физический тумблер; блок 04:
       соответствие по РОЛИ (togRole), не по индексу */
    mirrorTick: function () {
      const self = this, s = state;
      /* блок 14: пары - переиспользуемый массив, без литерала на вызов */
      const pairs = this._mPairs || (this._mPairs = [
        ['header', 0], ['unload', 0], ['quickstop', 0]]);
      pairs[0][1] = s.header; pairs[1][1] = s.unloadActive; pairs[2][1] = s.paused;
      pairs.forEach(function (p) {
        const i = self.togRole && self.togRole[p[0]];
        if (i === undefined) return;
        const t = self.togs[i];
        if (t.on !== !!p[1]) {
          self.setLeverOn(i, !!p[1]);
          self.playToggleClick(0.5);
        }
      });
    },

    /* приборка живёт: стрелки скорости/бункера/оборотов + лампы;
       перерисовка только при смене значений (2 Гц максимум) */
    clusterTick: function () {
      if (!this.clusterTex || !this.clusterCv) return;
      const s = state, st = this.togState;
      const rpm = s.engineOn ? 19 + st.rpm * 2.2 : 0;
      const kmh = Math.round(s.speed * 3.6);
      const tank = Math.round(s.tank);
      const key = rpm.toFixed(1) + '|' + kmh + '|' + tank +
        (s.paused ? 1 : 0) + (st.beacon ? 1 : 0) + (s.header ? 1 : 0) +
        (st.sep ? 1 : 0) + (st.road ? 1 : 0) + (st.fourwd ? 1 : 0) +
        (s.engineOn ? 0 : 1);
      if (key === this.lastCluster) return;
      this.lastCluster = key;
      cabClusterDraw(this.clusterCv, { rpm: rpm, kmh: kmh, tank: tank,
        stop: s.paused, beacon: st.beacon, header: s.header, sep: st.sep,
        road: st.road, fourwd: st.fourwd, neut: !s.engineOn });
      this.clusterTex.needsUpdate = true;
    },

    /* щелчок тумблера: сэмпл freesound CC0, позиционный у консоли;
       запас - синтез WebAudio (шум с быстрым спадом через highpass).
       Блок 06 (ночь 21-11): выход в шину cab, синтез на общем ctx */
    playToggleClick: function (vol) {
      vol = vol || 1;
      const self = this;
      if (this.snd && this.snd.click && this.listener && this.cabInterior) {
        const c = this.oneShot('click', 'cab',
          { pos: [0.62, 2.98, -1.78], ref: 1.4, roll: 1.6, vol: 0.85 * vol, ms: 900 });
        if (c) return;
      }
      try {
        if (!this.ctx) this.ctx = THREE.AudioContext.getContext();
        const ctx = this.ctx;
        if (ctx.state === 'suspended') ctx.resume();
        if (!this.clickBuf) {
          const n = Math.floor(ctx.sampleRate * 0.045);
          this.clickBuf = ctx.createBuffer(1, n, ctx.sampleRate);
          const d = this.clickBuf.getChannelData(0);
          for (let i = 0; i < n; i++) {
            const e = Math.pow(1 - i / n, 2.2);
            d[i] = (Math.random() * 2 - 1) * e * (i < n * 0.18 ? 1 : 0.35);
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = this.clickBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'highpass'; f.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.value = 0.5 * vol;
        src.connect(f); f.connect(g);
        g.connect(this.sndBuses ? this.sndBuses.cab : ctx.destination);
        src.start();
      } catch (e) { /* без звука демо работает */ }
    },

    /* canvas-текстура приборки: перерисовка после загрузки DejaVu
       (приём hud-text): старт сразу, повтор по fonts.ready */
    cabClusterTexture: function () {
      const cv = document.createElement('canvas');
      cv.width = 720; cv.height = 480;   /* блок 04: аспект 1.5 = plane 0.24x0.16 (Д7) */
      const tex = new THREE.CanvasTexture(cv);
      this.clusterCv = cv;    /* блок 06: живая перерисовка ламп/стрелок */
      this.clusterTex = tex;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const draw = function () { cabClusterDraw(cv); tex.needsUpdate = true; };
      draw();
      if (document.fonts && document.fonts.load)
        document.fonts.load('bold 24px HUDFont').then(draw, function () {});
      if (document.fonts && document.fonts.ready)
        document.fonts.ready.then(draw);
      return tex;
    },

    /* волна В: посадка выбранной модели корпуса. Вызывается из init ДО
       buildField (прицеп/зона берут trailerX из this.M). Кабина из
       примитивов (#cab) переезжает целиком — органы, HUD и камера
       остаются в прежних локальных позах, логика не меняется. */
    applyCombineVisual: function () {
      const M = this.M;
      const body = document.getElementById('combine-body');
      if (body) {
        body.setAttribute('src', M.src);
        body.setAttribute('position', { x: M.pos[0], y: M.pos[1], z: M.pos[2] });
        if (M.rot) body.setAttribute('rotation', M.rot);
        if (M.scale) body.setAttribute('scale', M.scale);
      }
      const cab = document.getElementById('cab');
      if (cab) cab.setAttribute('position',
        { x: M.cabOffset[0], y: M.cabOffset[1], z: M.cabOffset[2] });
      const furn = document.getElementById('cabFurniture');
      if (furn) furn.setAttribute('visible', !M.hideFurniture);
      const whl = document.getElementById('cabWheel');
      if (whl) whl.setAttribute('visible', !M.hideWheel);
      /* блок 20: микроповорот носа делает placeMachine (heading машины),
         базовая посадка корпуса - просто атрибуты #combine-body внутри
         #machine, поворот отдельной обёртки больше не нужен */
      /* у grab3d живым рулём становится старый торус #cabWheel */
      if (!M.hideWheel && whl) this.wheelGrab = whl.querySelector('a-torus');
      /* кредиты лицензии на итоговом экране: hud-text может ещё не
         подняться на момент init — повторяем до успеха (максимум ~10 с) */
      const self = this;
      let tries = 0;
      (function credit() {
        const fc = self.ref('finalCredit');
        const comp = fc && fc.components && fc.components['hud-text'];
        if (comp) self.setText('finalCredit', M.credit);
        else if (tries++ < 20) setTimeout(credit, 500);
      })();
    },

    errorTrap: function () {
      const self = this;
      window.addEventListener('error', function (e) {
        const dg = document.getElementById('diagnostics');
        if (dg) dg.setAttribute('value', 'JS ERROR: ' + (e.message || e.type));
        console.error('HARVEST-GAME ERROR:', e.message);
      });
    },

    /* ================= волна А: земля, частицы, звук-ассеты ========== */

    /* земля: farm_soil 2k (Poly Haven, CC0) на плоскость поля 46х360,
       плитка ~1,9х2 м (repeat 24х180), анизотропия по возможностям GPU.
       Блок 03: текстура общая с дальней землёй (soilTexture, один
       экземпляр в GPU) */
    setupGround: function () {
      soilTexture(function (tex) {
        const plane = document.getElementById('ground');
        if (!plane) return;
        plane.object3D.traverse(function (o) {
          if (!o.isMesh) return;
          o.material.map = tex;
          o.material.roughness = 1;
          o.material.color.set('#ffffff');
          o.material.needsUpdate = true;
        });
      });
    },

    /* ================= блок 24: тени, текстуры и свет ================= */
    /* ТЗ ночь-21-11-план.md, блок 24 (слова Даниила: «не только
       десктоп, шлем потянет, если телефон не лагает»). Рецепт скилла
       webxr-demo-scenes: одна directional castShadow (mapSize 1024
       мобильное/шлем, 2048 десктоп, PCFSoft), shadow-камера тугая
       +-25 м и следует за машиной, кастуют крупные меши (комбайн/
       кабина/прицеп), пшеница и пропсы НЕ кастуют, земля принимает.
       Свет: ambient ниже, directional ярче и теплее (index.html),
       направление совмещено с нарисованным солнцем купола - тень на
       земле совпадает с солнцем в небе. Выключатель-страховка
       ?noshadow=1 гасит тени одним флагом (решение по живому замеру
       OVR на Quest за Даниилом). */
    setupShadows: function () {
      const self = this;
      const q = window.location.search || '';
      this.isMobile = ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
        (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
         Math.min(window.screen.width, window.screen.height) < 900);
      this.noshadow = /[?&]noshadow/.test(q);
      if (this.isMobile) ANISO_CAP = 4;
      /* направление на нарисованный диск солнца (horizonCanvas:
         u=0.8889, спек ~50 град влево от курса, высота ~17 град) */
      this.SUN_DIR = new THREE.Vector3(-586, 234, -493).normalize();
      const r = this.el.renderer;
      const sunEl = document.getElementById('sunLight');
      const light = sunEl && sunEl.getObject3D('light');
      this.sunLight = light || null;
      if (!this.noshadow) {
        r.shadowMap.enabled = true;
        /* three r184 (в бандле A-Frame 1.8): PCFSoftShadowMap
           ДЕПРЕКАЦИЯ - WebGLShadowMap.render сам даунгрейдит к PCF
           («PCFSoftShadowMap has been deprecated. Using PCFShadowMap
           instead», поймано ловушкой setter-а: стек bg.render,
           probe24f). Штатный тип теней здесь PCFShadowMap -
           преемник PCFSoft в r165+, мягкость краёв держит
           normalBias 0.05 + bias -0.0002. */
        r.shadowMap.type = THREE.PCFShadowMap;
      }
      /* env-свет PMREM придавить: контраст держат тени (three r163+) */
      try {
        if ('environmentIntensity' in this.el.object3D)
          this.el.object3D.environmentIntensity = 0.45;
      } catch (e) {}
      if (light) {
        /* NB: атрибут cast-shadow у примитива a-light НЕ доезжает до
           light-компонента (нет в mappings примитива, probe24:
           data.castShadow=false при cast-shadow="true") - включаем
           прямо на THREE-свете */
        light.castShadow = true;
        light.position.set(this.SUN_DIR.x * 100, this.SUN_DIR.y * 100,
                           this.SUN_DIR.z * 100);
        light.target.position.set(0, 0, 0);
        this.el.object3D.add(light.target);
        if (!this.noshadow) {
          const mapSize = this.isMobile ? 1024 : 2048;
          light.shadow.mapSize.set(mapSize, mapSize);
          const c = light.shadow.camera;
          c.left = -25; c.right = 25; c.top = 25; c.bottom = -25;
          c.near = 40; c.far = 170;
          c.updateProjectionMatrix();
          light.shadow.bias = -0.0002;
          light.shadow.normalBias = 0.05;
        }
      }
      /* земля принимает: #ground и ряды/стерня полос (дальняя земля -
         при создании в fake-horizon) */
      const gEl = document.getElementById('ground');
      if (gEl) gEl.object3D.traverse(function (o) {
        if (o.isMesh) o.receiveShadow = true;
      });
      if (this.rowMeshes) [1, 2].forEach(function (k) {
        if (self.rowMeshes[k]) self.rowMeshes[k].receiveShadow = true;
      });
      /* машина/прицеп кастуют: после сплита меши (buildMechNow);
         хвост - страховочный повтор на случай гонки загрузок */
      if (!this.noshadow) setTimeout(function () { self.applyShadowFlags(); }, 1500);
    },

    /* детальная земля (карта ночь-21-11/текстуры-карта.md, процедурная
       бесшовная) на игровой коридор: обе полосы + дуга + зона выгрузки
       (мир статичен с блока 20). Край гасится альфа-фейдом по UV
       геометрии (onBeforeCompile, прецедент шейдера ветра) - стык с
       farm_soil не читается линией; repeat 22x246 = плитка 1х1 м;
       анизотропия по возможностям устройства. */
    setupGroundDetail: function () {
      const self = this;
      new THREE.TextureLoader().load('assets/ground-detail-1024.png', function (map) {
        new THREE.TextureLoader().load('assets/ground-detail-normal.png', function (nrm) {
          [map, nrm].forEach(function (t) {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(22, 246);
            if (t === map) t.colorSpace = THREE.SRGBColorSpace;
            try {
              t.anisotropy = Math.min(self.isMobile ? 4 : 8,
                self.el.renderer.capabilities.getMaxAnisotropy());
            } catch (e) {}
          });
          const mat = new THREE.MeshStandardMaterial({
            map: map, normalMap: nrm, roughness: 0.95, metalness: 0,
            transparent: true,
            /* тон к farm_soil (#573f27): генератор давал средний
               RGB(143;125;83) - светлее почвы в 1,6 раза, плоскость
               читалась яркой полосой и мыла тень. Множитель
               (0,60; 0,50; 0,47) ставит средний ровно в тон почвы:
               остаётся микрорельеф и зерно, без сдвига яркости */
            color: '#998078'
          });
          mat.normalScale.set(0.6, 0.6);
          mat.onBeforeCompile = function (sh) {
            sh.vertexShader = sh.vertexShader
              .replace('#include <common>', '#include <common>\nvarying vec2 vPuv;')
              .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPuv = uv;');
            sh.fragmentShader = sh.fragmentShader
              .replace('#include <common>', '#include <common>\nvarying vec2 vPuv;')
              .replace('#include <alphamap_fragment>',
                '#include <alphamap_fragment>\n' +
                'float edge24 = smoothstep(0.0, 0.05, min(min(vPuv.x, vPuv.y), min(1.0 - vPuv.x, 1.0 - vPuv.y)));\n' +
                'diffuseColor.a *= edge24;');
          };
          const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 246), mat);
          m.rotation.x = -Math.PI / 2;
          m.position.set(-6, 0.012, -118);
          m.name = 'groundDetail';
          m.receiveShadow = true;
          self.el.object3D.add(m);
          self.groundDetail = m;
        });
      });
    },

    /* каст-флаги: только крупные непрозрачные НЕ-Basic меши машины,
       кабины, мех-сплита и прицепа. HUD-тексты/шторка/метка/глоу -
       transparent или MeshBasicMaterial (отсечены), хитбоксы -
       material.visible=false (отсечены), пыль/зерно - Points,
       пшеница - дети #field, сюда не попадает. Идемпотентно. */
    applyShadowFlags: function () {
      if (this.noshadow) return;
      let count = 0;
      const flag = function (root) {
        if (!root) return;
        root.traverse(function (o) {
          if (!o.isMesh || !o.material) return;
          const mats = o.material.isArray ? o.material : [o.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m.transparent || m.type === 'MeshBasicMaterial' || m.visible === false) return;
          }
          if (!o.castShadow) count++;
          o.castShadow = true;
          o.receiveShadow = true;
        });
      };
      flag(this.machineObj);
      const trEl = document.querySelector('a-gltf-model[src="#trailer-asset"]');
      if (trEl) flag(trEl.object3D);
      const grain = document.getElementById('grainInTrailer');
      if (grain) flag(grain.object3D);
      this.shadowCasters = count;
    },

    /* спрайт частиц: радиальный градиент на canvas 64х64, без файлов */
    softSprite: function (r, g, b) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const ctx = cv.getContext('2d');
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0.8)');
      grad.addColorStop(0.5, 'rgba(' + r + ',' + g + ',' + b + ',0.3)');
      grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    },

    /* пыль за жаткой + поток зерна: два THREE.Points, +2 draw call, пул
       точек создаётся один раз («no new in render loop») */
    setupParticles: function () {
      const mkPoints = function (sprite, n, size, opacity, additive) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        const mat = new THREE.PointsMaterial({
          map: sprite, size: size, transparent: true, opacity: opacity,
          depthWrite: false, sizeAttenuation: true,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        const pts = new THREE.Points(geo, mat);
        pts.frustumCulled = false;
        pts.visible = false;
        return pts;
      };
      /* пыль: блок 20 - ребёнок #MACHINE (локальные координаты машины),
         эмиттер у линии среза жатки; облако едет с машиной.
         Блок 09: пул 400 (середина диапазона 300-800 из ресёрша),
         спавн ПОЗАДИ линии среза (по стерне, не в несрезанном хлебе),
         файл-спрайт dust-sprite-128.png тон в спрайте */
      const dn = 400;
      const selfP = this;
      this.dust = {
        n: dn,
        points: mkPoints(this.softSprite(170, 155, 115), dn, 0.8, 0.45, false),
        vel: new Float32Array(dn * 3),
        age: new Float32Array(dn),
        dur: new Float32Array(dn)
      };
      new THREE.TextureLoader().load('assets/dust-sprite-128.png', function (t) {
        t.colorSpace = THREE.SRGBColorSpace;
        if (selfP.dust) selfP.dust.points.material.map = t;
      });
      for (let i = 0; i < dn; i++) {
        this.dust.age[i] = -1;   /* мёртвая: не рисуется (уходит под землю) */
        this.dust.points.geometry.attributes.position.array[i * 3 + 1] = -100;
      }
      /* блок 26 (крючок 9 ТЗ-графика): пер-точечная альфа пыли через
         onBeforeCompile - вход ~0.17 с и плавный выход к смерти,
         край шлейфа мягкий (ресёрч: fade обязателен, было мгновенное
         «подпрыгивание»). Гард: если include не найдется в бандле -
         пыль остаётся как была, varyings не объявляем */
      const dg = this.dust.points.geometry;
      dg.setAttribute('aFade', new THREE.BufferAttribute(new Float32Array(dn), 1));
      this.dust.fade = dg.attributes.aFade;
      const dmat = this.dust.points.material;
      dmat.onBeforeCompile = function (shader) {
        if (shader.fragmentShader.indexOf('#include <map_particle_fragment>') < 0 ||
            shader.vertexShader.indexOf('#include <begin_vertex>') < 0) {
          console.warn('aFade пыли: include не найден, затухание выключено');
          return;
        }
        shader.vertexShader = 'attribute float aFade; varying float vFade;\n' +
          shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n vFade = aFade;');
        shader.fragmentShader = 'varying float vFade;\n' +
          shader.fragmentShader.replace('#include <map_particle_fragment>',
            '#include <map_particle_fragment>\n diffuseColor.a *= vFade;');
      };
      if (this.machineObj) this.machineObj.add(this.dust.points);
      else this.field.object3D.add(this.dust.points);
      /* зерно: мировые координаты, дуга шнека при выгрузке */
      const gn = 220;
      this.grainP = {
        n: gn,
        points: mkPoints(this.softSprite(230, 194, 74), gn, 0.09, 0.95, true),
        t: new Float32Array(gn),
        dur: new Float32Array(gn),
        seed: new Float32Array(gn * 3)
      };
      for (let i = 0; i < gn; i++) {
        this.grainP.t[i] = -1;
        this.grainP.points.geometry.attributes.position.array[i * 3 + 1] = -100;
      }
      this.el.object3D.add(this.grainP.points);
      /* блок 09: полова/солома за соломотрясом - третий THREE.Points
         (ТЗ-детали-жизни п.4), машина-локальные координаты, спрайт
         straw-chaff-64.png (процедурный, CC0), гейт тот же, что у
         пыли (cutNow) - только в жатве; +1 dc в фазе жатвы */
      const sn = 180;
      this.strawP = {
        n: sn,
        points: mkPoints(this.softSprite(216, 196, 150), sn, 0.13, 0.85, false),
        vel: new Float32Array(sn * 3),
        age: new Float32Array(sn),
        dur: new Float32Array(sn)
      };
      new THREE.TextureLoader().load('assets/straw-chaff-64.png', function (t) {
        t.colorSpace = THREE.SRGBColorSpace;
        if (selfP.strawP) selfP.strawP.points.material.map = t;
      });
      for (let i = 0; i < sn; i++) {
        this.strawP.age[i] = -1;
        this.strawP.points.geometry.attributes.position.array[i * 3 + 1] = -100;
      }
      if (this.machineObj) this.machineObj.add(this.strawP.points);
      else this.field.object3D.add(this.strawP.points);
    },

    /* пыль видна только при резке (Core.cutting), эмиттер у линии среза;
       блок 20: координаты локальны машине (z линии среза = GEO.cutLineZ,
       прокрутки «- Core.stripF()» больше нет) */
    updateDust: function (dt, cutting) {
      const d = this.dust;
      if (!d) return;
      d.points.visible = cutting;
      if (!cutting) return;
      const z0 = GEO.cutLineZ;   /* локальная z линии среза у жатки машины */
      const posA = d.points.geometry.attributes.position;
      const fadeA = d.fade || null;   /* блок 26: пер-точечная альфа */
      for (let i = 0; i < d.n; i++) {
        if (d.age[i] < 0) {
          posA.array[i * 3] = (Math.random() * 2 - 1) * 3.3;  /* чуть шире жатки ~6 м */
          posA.array[i * 3 + 1] = 0.7 + Math.random() * 0.6;
          posA.array[i * 3 + 2] = z0 + 0.2 + Math.random() * 1.6;   /* блок 09: позади линии, по стерне */
          d.vel[i * 3] = (Math.random() - 0.5) * 0.5;
          d.vel[i * 3 + 1] = 1.2 + Math.random() * 0.8;   /* колонна выше мотовила */
          d.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
          d.age[i] = 0;
          d.dur[i] = 1.6 + Math.random() * 0.8;
          if (fadeA) fadeA.array[i] = 0;   /* рождается прозрачной */
        } else {
          d.age[i] += dt;
          if (d.age[i] >= d.dur[i]) {
            d.age[i] = -1;
            posA.array[i * 3 + 1] = -100;
            if (fadeA) fadeA.array[i] = 0;
            continue;
          }
          posA.array[i * 3] += d.vel[i * 3] * dt;
          posA.array[i * 3 + 1] += d.vel[i * 3 + 1] * dt;
          posA.array[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
          d.vel[i * 3 + 1] *= Math.max(0, 1 - 0.4 * dt);  /* пыль зависает */
          /* блок 26 (крючок 9): вход за ~0.17 с, спад к смерти
             по кривой (1 - age/dur)^1.5 - мягкий край шлейфа */
          if (fadeA) fadeA.array[i] = Math.min(1, d.age[i] * 6) *
            Math.pow(Math.max(0, 1 - d.age[i] / d.dur[i]), 1.5);
        }
      }
      posA.needsUpdate = true;
      if (fadeA) fadeA.needsUpdate = true;
    },

    /* блок 09: солома/полова за соломотрясом при жатве (ТЗ-детали-жизни
       п.4): спавн у кормового среза корпуса (машина-локально z 3.6..5.2),
       vy вверх 1.5..2.5, гравитация 4.5, гаснет у земли y<0.05; vz
       добавляет скорость машины - в мире шлейф висит на месте, а не
       едет с комбайном (сдвиг назад в локальной раме) */
    updateStraw: function (dt, cutting) {
      const d = this.strawP;
      if (!d) return;
      d.points.visible = cutting;
      if (!cutting) return;
      const spd = state.speed || 0;
      const posA = d.points.geometry.attributes.position;
      for (let i = 0; i < d.n; i++) {
        if (d.age[i] < 0) {
          posA.array[i * 3] = (Math.random() * 2 - 1) * 2.6;
          posA.array[i * 3 + 1] = 2.4 + Math.random() * 0.8;
          posA.array[i * 3 + 2] = 3.6 + Math.random() * 1.6;
          d.vel[i * 3] = (Math.random() * 2 - 1) * 1.5;
          d.vel[i * 3 + 1] = 1.5 + Math.random() * 1.0;
          d.vel[i * 3 + 2] = 1.2 + Math.random() * 1.8 + spd;
          d.age[i] = 0;
          d.dur[i] = 1.2 + Math.random() * 0.6;
        } else {
          d.age[i] += dt;
          if (d.age[i] >= d.dur[i] || posA.array[i * 3 + 1] < 0.05) {
            d.age[i] = -1;
            posA.array[i * 3 + 1] = -100;
            continue;
          }
          d.vel[i * 3 + 1] -= 4.5 * dt;   /* гравитация */
          posA.array[i * 3] += d.vel[i * 3] * dt;
          posA.array[i * 3 + 1] += d.vel[i * 3 + 1] * dt;
          posA.array[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
        }
      }
      posA.needsUpdate = true;
    },

    /* поток зерна вдоль дуги шнека: from (кабина) -> to (прицеп) */
    updateGrain: function (dt, from, to) {
      const g = this.grainP;
      if (!g) return;
      const active = !!from && !!to;
      g.points.visible = active;
      if (!active) return;
      const posA = g.points.geometry.attributes.position;
      for (let i = 0; i < g.n; i++) {
        if (g.t[i] < 0) {
          g.seed[i * 3] = (Math.random() - 0.5) * 0.16;
          g.seed[i * 3 + 1] = (Math.random() - 0.5) * 0.16;
          g.seed[i * 3 + 2] = (Math.random() - 0.5) * 0.16;
          g.dur[i] = 0.45 + Math.random() * 0.4;
          g.t[i] = 0;
        } else {
          g.t[i] += dt;
        }
        if (g.t[i] >= g.dur[i]) {
          g.t[i] = -1;
          posA.array[i * 3 + 1] = -100;
          continue;
        }
        const p = g.t[i] / g.dur[i];
        const w = (1 - p) * 4;   /* веер у выходного окна, сходится к прицепу */
        posA.array[i * 3] = from.x + (to.x - from.x) * p + g.seed[i * 3] * w;
        posA.array[i * 3 + 1] = from.y + (to.y - from.y) * p + g.seed[i * 3 + 1] * w +
                                Math.sin(p * Math.PI) * 0.25;
        posA.array[i * 3 + 2] = from.z + (to.z - from.z) * p + g.seed[i * 3 + 2] * w;
      }
      posA.needsUpdate = true;
    },

    /* ================= поле пшеницы (волна Б + блок 02 ночи 20-11) =====
       Методика: апгрейд-исследование.md, раздел 3 (§3.2, варианты А+Б).
       Дальняя часть: клампы из 2 скрещённых плоскостей (4 триса) с
       canvas-текстурой колоса, статический изгиб стебля (aLeanA) и
       случайный наклон пучка до ~12°, пер-инстанс оттенок золота.
       Ближние 12 м перед линией среза: инстансы CC0-модели Quaternius
       Wheat (assets/quaternius-wheat.glb, 408 трис без текстуры, узлы
       запекаются в геометрию) — пул buildNearWheat, окно катится за
       ходом; 12 тыс. инстансов модели целиком не ставим (~5 млн трис).
       Срез синхронен логике коробок: те же hideF по сегментам 5 м,
       переустановка — в layoutField. Ветер (§3.3) общий: uniform uTime,
       фаза клампов — атрибут aPhase, фаза пула — позиция инстанса. */

    /* текстура колоса: canvas 256x512, прозрачный фон, золотые колосья */
    makeWheatTexture: function () {
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 512;
      const ctx = cv.getContext('2d');
      let seed = 7;
      const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const ears = [
        { x: 36, h: 400, lean: 18 }, { x: 74, h: 430, lean: 26 },
        { x: 112, h: 415, lean: 8 }, { x: 150, h: 445, lean: -10 },
        { x: 188, h: 420, lean: -22 }, { x: 222, h: 395, lean: -30 },
        { x: 14, h: 360, lean: 30 }
      ];
      ears.forEach(function (e) {
        const bx = e.x, top = 512 - e.h;
        const stemTopY = top + 92;
        /* стебель: зелёно-золотой градиент */
        const grad = ctx.createLinearGradient(0, 512, 0, stemTopY);
        grad.addColorStop(0, '#8d8f3e');
        grad.addColorStop(1, '#c8b45c');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(bx, 512);
        ctx.quadraticCurveTo(bx + e.lean * 0.4, (512 + stemTopY) / 2, bx + e.lean, stemTopY);
        ctx.stroke();
        /* колос: корпус-градиент, зёрна-штрихи, ости */
        const ex = bx + e.lean, ey0 = stemTopY - 8, ey1 = top - 30;
        const g2 = ctx.createLinearGradient(0, ey0, 0, ey1);
        g2.addColorStop(0, '#caa64a');
        g2.addColorStop(0.55, '#e8c95c');
        g2.addColorStop(1, '#f2dc8a');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.ellipse(ex, (ey0 + ey1) / 2, 13, (ey0 - ey1) / 2 + 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,102,38,0.85)';
        ctx.lineWidth = 3;
        const rowsN = 9;
        for (let i = 0; i < rowsN; i++) {
          const yy = ey0 - 4 - i * (ey0 - ey1 - 14) / (rowsN - 1);
          const spread = 11 * (1 - i / rowsN * 0.55);
          ctx.beginPath(); ctx.moveTo(ex - spread, yy); ctx.lineTo(ex - spread + 4, yy + 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(ex + spread, yy); ctx.lineTo(ex + spread - 4, yy + 2); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(240,225,160,0.8)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 7; i++) {
          const ax = ex - 10 + i * 3.4;
          ctx.beginPath();
          ctx.moveTo(ax, ey1 + 6);
          ctx.lineTo(ax + (i - 3) * 1.6, ey1 - 34 - rnd() * 18);
          ctx.stroke();
        }
      });
      /* нижние листья для плотности у земли */
      ctx.strokeStyle = 'rgba(120,124,56,0.9)';
      ctx.lineWidth = 4;
      [[20, 60], [128, 46], [236, 64]].forEach(function (p) {
        ctx.beginPath();
        ctx.moveTo(p[0], 512);
        ctx.quadraticCurveTo(p[0] - 26, 470, p[0] - 46, 512 - p[1]);
        ctx.stroke();
      });
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    },

    /* пучок: 2 скрещённые плоскости 1.15x0.92, основание на y=0 (блок 02:
       объём ближней зоны держат GLB-инстансы, карточкам хватает двух) */
    wheatClumpGeometry: function () {
      const W = 1.15, H = 0.92, planes = 2;
      const pos = [], norm = [], uv = [], idx = [];
      for (let p = 0; p < planes; p++) {
        const a = (p / planes) * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        const v = p * 4;
        const corners = [[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]];
        corners.forEach(function (c) {
          pos.push(c[0] * ca, c[1], -c[0] * sa);   /* поворот вокруг Y */
          norm.push(sa, 0, ca);
          uv.push(c[0] / W + 0.5, c[1] / H);
        });
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      return geo;
    },

    /* поле: один InstancedMesh на полосу, внутри группы полосы;
       жатвенная полоса x -3..3 режется по сегментам 5 м, соседние полосы
       стоят несрезанными (как жёлтые полосы до волны Б) */
    buildWheat: function () {
      const self = this;
      const C = SCENE_CONFIG;
      const SEG = 5, LEN = C.stripLengthM;
      const TEX = this.makeWheatTexture();
      this.wheatTime = { value: 0 };                       /* uniform uTime */
      this.wheatAmp = { value: 0.14 };   /* блок 09: амплитуда ветра - от speed + gust (ТЗ-детали-жизни п.5) */
      this.wheatZero = new THREE.Matrix4().makeScale(0, 0, 0);
      this.wheat = { meshes: {}, count: {}, seg: {}, segRanges: {}, hideF: {}, base: {} };
      const bands = {
        1: [{ x0: -3, x1: 3, d: 3.0, cut: 1 }, { x0: 3, x1: 9, d: 1.3 }, { x0: 9, x1: 15, d: 1.3 }],
        /* блок 20: полоса 2 - МИРОВЫЕ координаты (ось x -6): жатвенная
           полоса [x -9..-3] режется по hideF, запас справа по ходу
           (курс +Z, правая сторона - минус X) [x -15..-9] */
        2: [{ x0: -9, x1: -3, d: 3.0, cut: 1 }, { x0: -15, x1: -9, d: 1.3 }]
      };
      Object.keys(bands).forEach(function (stripS) {
        const strip = parseInt(stripS, 10);
        const geo = self.wheatClumpGeometry();
        /* Lambert: свет и туман остаются штатными; ветер — onBeforeCompile
           (§3.3): uTime обновляется каждый кадр, матрицы не трогаем */
        const mat = new THREE.MeshLambertMaterial({
          map: TEX, side: THREE.DoubleSide, alphaTest: 0.38, color: 0xffffff
        });
        mat.onBeforeCompile = function (shader) {
          shader.uniforms.uTime = self.wheatTime;
          shader.uniforms.uAmp = self.wheatAmp;
          shader.vertexShader = 'attribute float aPhase;\nattribute float aLeanA;\nuniform float uTime;\nuniform float uAmp;\n' + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n' +
            'float wbend = pow(clamp(transformed.y / 0.92, 0.0, 1.0), 2.0);\n' +
            'transformed.x += aLeanA * wbend;\n' +   /* блок 02: статический изгиб стебля */
            'transformed.x += (sin(uTime * 1.7 + aPhase) + 0.55 * sin(uTime * 0.53 + aPhase * 1.9)) * wbend * uAmp;\n' +
            'transformed.z += sin(uTime * 1.31 + aPhase * 2.1) * wbend * uAmp * 0.36;\n');
        };
        const items = [];
        /* блок 20: z-база полосы - мировая: полоса 1 от -contourM вниз
           (-Z), полоса 2 от O2z+contourM вверх (+Z); сетка курса общая */
        const zA = strip === 1 ? -C.contourM : WORLD2.o2z + C.contourM;
        const zS = strip === 1 ? -1 : 1;
        bands[strip].forEach(function (b) {
          const n = Math.round((b.x1 - b.x0) * LEN * b.d);
          for (let i = 0; i < n; i++) {
            items.push({
              x: b.x0 + Math.random() * (b.x1 - b.x0),
              z: zA + zS * Math.random() * LEN,
              rot: Math.random() * Math.PI,
              s: 0.8 + Math.random() * 0.4,
              sy: 0.85 + Math.random() * 0.45,
              leanA: Math.random() * 0.19,          /* изгиб стебля: смещение верхушки, м */
              tiltA: Math.random() < 0.25 ? 0 : 0.04 + Math.random() * 0.17,
              tiltX: Math.random() - 0.5, tiltZ: Math.random() - 0.5,
              d: (Math.random() - 0.5) * 0.16,     /* пер-инстанс оттенок золота */
              central: !!b.cut
            });
          }
        });
        const count = items.length;
        const segN = Math.round(LEN / SEG);
        const phases = new Float32Array(count);
        const seg = new Int16Array(count); seg.fill(-1);
        const segRanges = [];
        for (let k = 0; k < segN; k++) segRanges.push([]);
        const base = { x: new Float32Array(count), z: new Float32Array(count),
                       rot: new Float32Array(count), s: new Float32Array(count),
                       sy: new Float32Array(count),
                       leanA: new Float32Array(count), tiltA: new Float32Array(count),
                       tiltX: new Float32Array(count), tiltZ: new Float32Array(count),
                       d: new Float32Array(count) };
        const leans = new Float32Array(count);
        items.forEach(function (it, i) {
          base.x[i] = it.x; base.z[i] = it.z; base.rot[i] = it.rot;
          base.s[i] = it.s; base.sy[i] = it.sy;
          base.leanA[i] = it.leanA; leans[i] = it.leanA;
          base.tiltA[i] = it.tiltA; base.tiltX[i] = it.tiltX; base.tiltZ[i] = it.tiltZ;
          base.d[i] = it.d;
          /* фаза: линейная по позиции -> волны ветра идут по полю,
             плюс мелкий случайный сдвиг против «пилы» */
          phases[i] = 0.55 * it.x + 0.32 * it.z + (Math.random() - 0.5) * 1.6;
          if (it.central) {
            /* блок 20: индекс сегмента в метрах курса u (сетка общая):
               полоса 1: u = -z, полоса 2: u = z - O2z */
            const u = (strip === 1 ? -it.z : it.z - WORLD2.o2z) - C.contourM;
            const k = Math.min(segN - 1, Math.floor(u / SEG));
            seg[i] = k;
            segRanges[k].push(i);
          }
        });
        geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
        geo.setAttribute('aLeanA', new THREE.InstancedBufferAttribute(leans, 1));
        const mesh = new THREE.InstancedMesh(geo, mat, count);
        mesh.frustumCulled = false;
        self.wheat.meshes[strip] = mesh;
        self.wheat.count[strip] = count;
        self.wheat.seg[strip] = seg;
        self.wheat.segRanges[strip] = segRanges;
        self.wheat.base[strip] = base;
        /* hideF сегментов — та же формула, что у коробок в buildRows */
        const hideFArr = [];
        for (let k = 0; k < segN; k++) hideFArr.push(GEO.cutLineZ - (-C.contourM - k * SEG));
        self.wheat.hideF[strip] = hideFArr;
        self.wheatCompose(strip, null);   /* старт: все пучки видимы */
        self.groups[strip].object3D.add(mesh);
      });
    },

    /* пересборка матриц полосы: скрыть пучки сегментов с hideF <= F —
       ровно то же правило, каким layoutField прячет коробки */
    wheatCompose: function (strip, F) {
      const w = this.wheat, mesh = w.meshes[strip], base = w.base[strip];
      const seg = w.seg[strip], hideF = w.hideF[strip];
      const m4 = new THREE.Matrix4(), p = new THREE.Vector3(),
            q = new THREE.Quaternion(), qt = new THREE.Quaternion(),
            sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0),
            txa = new THREE.Vector3(), col = new THREE.Color();
      for (let i = 0; i < w.count[strip]; i++) {
        if (seg[i] >= 0 && F !== null && hideF[seg[i]] <= F) {
          mesh.setMatrixAt(i, this.wheatZero);
          continue;
        }
        p.set(base.x[i], 0, base.z[i]);
        q.setFromAxisAngle(up, base.rot[i]);
        if (base.tiltA[i] > 0) {   /* блок 02: случайный наклон пучка до ~12° */
          txa.set(base.tiltX[i], 0, base.tiltZ[i]).normalize();
          qt.setFromAxisAngle(txa, base.tiltA[i]);
          q.multiply(qt);
        }
        sc.set(base.s[i], base.sy[i], base.s[i]);
        m4.compose(p, q, sc);
        mesh.setMatrixAt(i, m4);
        col.setRGB(1 + base.d[i], 1 + base.d[i] * 0.6, 1 - base.d[i] * 0.8);
        mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    resetWheat: function (strip, F) {
      if (this.wheat && this.wheat.meshes[strip]) this.wheatCompose(strip, F);
      /* блок 02: окно ближних GLB-инстансов переезжает вместе с полем */
      if (this.near) this.nearReseed(strip, F);
    },

    /* срез одного сегмента: обнулить матрицы его пучков — тем же событием,
       которым Core прячет коробку (вызов из tick, не из Core) */
    hideWheatRow: function (strip, k) {
      const w = this.wheat;
      if (!w || !w.meshes[strip]) return;
      const idxs = w.segRanges[strip][k];
      if (!idxs) return;
      const mesh = w.meshes[strip];
      for (let j = 0; j < idxs.length; j++) mesh.setMatrixAt(idxs[j], this.wheatZero);
      mesh.instanceMatrix.needsUpdate = true;
      /* блок 02: ближние GLB-инстансы того же сегмента гаснут вместе с пучками */
      const nw = this.near;
      if (nw && nw.data[strip]) {
        const d = nw.data[strip], pm = d.mesh;
        let hit = false;
        for (let j = 0; j < pm.count; j++) {
          if (d.slotSeg[j] === k) { pm.setMatrixAt(j, this.wheatZero); hit = true; }
        }
        if (hit) pm.instanceMatrix.needsUpdate = true;
      }
    },

    /* ============ блок 02 ночи 20-11: ближняя зона хлеба ================
       В 12 м перед линией среза поле держат инстансы CC0-модели Quaternius
       «Wheat» (assets/quaternius-wheat.glb, 408 трис, без текстуры; узлы
       GLB запекаются в геометрию, высота ~1,1 м). Дальше — клампы из 2
       плоскостей (buildWheat). Пул на полосу: «растения» центральной
       полосы лежат в локальных координатах поля (едут с ним бесплатно),
       активное окно [линия среза -12 м; +2,5 м] пересевается по ходу
       (раз в 2,5 м) и по событиям Core (срез сегмента, layoutField).
       Срез — те же hideF по сегментам 5 м, правило идентично wheatCompose.
       Ветер: uniform uTime (общий с клампами), фаза — из трансляции
       instanceMatrix, поэтому волны на пул и клампы совпадают. Если GLB
       или GLTFLoader недоступны — клампы на всех дистанциях (fallback). */
    buildNearWheat: function () {
      const self = this;
      if (typeof THREE.GLTFLoader !== 'function') {
        console.warn('блок 02: THREE.GLTFLoader недоступен - клампы на всех дистанциях');
        return;
      }
      new THREE.GLTFLoader().load('assets/quaternius-wheat.glb', function (gltf) {
        try { self.buildNearPools(gltf); }
        catch (e) { console.warn('блок 02: пул ближней пшеницы не собран', e); }
      }, undefined, function (err) {
        console.warn('блок 02: quaternius-wheat.glb не грузится - клампы на всех дистанциях', err);
      });
    },

    buildNearPools: function (gltf) {
      const self = this, C = SCENE_CONFIG;
      const SEG = 5, LEN = C.stripLengthM;
      /* запечь узлы GLB (поворот -90° X + масштаб 100) в саму геометрию,
         основание на y=0, центр по x/z — инстансам нужен чистый буфер */
      gltf.scene.updateMatrixWorld(true);
      let src = null;
      gltf.scene.traverse(function (o) { if (!src && o.isMesh && o.geometry) src = o; });
      if (!src) { console.warn('блок 02: в GLB нет меша'); return; }
      const geo = src.geometry.clone();
      geo.applyMatrix4(src.matrixWorld);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const HMODEL = Math.max(0.4, bb.max.y - bb.min.y);
      geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      /* Lambert в цвете спелого хлеба + ветер; фаза по позиции инстанса */
      const mat = new THREE.MeshLambertMaterial({ color: '#c49a3f', side: THREE.DoubleSide });
      mat.onBeforeCompile = function (shader) {
        shader.uniforms.uTime = self.wheatTime;
        shader.uniforms.uAmp = self.wheatAmp;
        shader.vertexShader = 'uniform float uTime;\nuniform float uAmp;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n' +
          'float wph = 0.55 * instanceMatrix[3][0] + 0.32 * instanceMatrix[3][2];\n' +
          'float wbend = pow(clamp(transformed.y / ' + HMODEL.toFixed(2) + ', 0.0, 1.0), 2.0);\n' +
          'transformed.x += (sin(uTime * 1.7 + wph) + 0.55 * sin(uTime * 0.53 + wph * 1.9)) * wbend * uAmp;\n' +
          'transformed.z += sin(uTime * 1.31 + wph * 2.1) * wbend * uAmp * 0.36;\n');
      };
      /* блок 26 (крючок 10 ТЗ-графика, числа из его раздела 5):
         окно пула шире и гуще - AHEAD 14 (было 12), DENS 3.6
         (2.8), CAP 520 (460): живых в кадре ~356 x 408 трис =
         ~145 тыс. (+46 тыс.), 0 новых draw calls */
      const AHEAD = 14, BEHIND = 2.5, DENS = 3.6, CAP = 520;
      this.near = { built: true, AHEAD: AHEAD, BEHIND: BEHIND,
                    data: {}, seedStrip: -1, seedF: -1e9 };
      const segN = Math.round(LEN / SEG);
      const mkPool = function (strip) {
        /* основания: центральная жатвенная полоса на всю длину, как у
           клампов; блок 20 - в МИРОВЫХ координатах полосы: полоса 1
           x -3..3, z от -contourM вниз (-Z); полоса 2 - ось x -6,
           полоса x -9..-3, z от O2z+contourM вверх (курс +Z) */
        const n = Math.round(6 * LEN * DENS);
        const bases = [];
        const x0 = strip === 1 ? -3 : WORLD2.courseX - 3;
        const zA = strip === 1 ? -C.contourM : WORLD2.o2z + C.contourM;
        const zS = strip === 1 ? -1 : 1;
        for (let i = 0; i < n; i++) {
          const z = zA + zS * Math.random() * LEN;
          const u = (strip === 1 ? -z : z - WORLD2.o2z) - C.contourM;
          bases.push({
            x: x0 + Math.random() * 6,
            z: z,
            seg: Math.min(segN - 1, Math.floor(u / SEG)),
            rot: Math.random() * Math.PI,
            s: 0.72 + Math.random() * 0.38,
            sy: 0.82 + Math.random() * 0.33,
            tiltA: Math.random() < 0.2 ? 0 : 0.04 + Math.random() * 0.19,
            tiltX: Math.random() - 0.5, tiltZ: Math.random() - 0.5,
            d: (Math.random() - 0.5) * 0.16
          });
        }
        const mesh = new THREE.InstancedMesh(geo, mat, CAP);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));   /* аллоцировать instanceColor */
        mesh.instanceColor.needsUpdate = true;
        self.groups[strip].object3D.add(mesh);
        self.near.data[strip] = { mesh: mesh, bases: bases, slotSeg: new Int16Array(CAP) };
      };
      mkPool(1); mkPool(2);
      /* стартовое окно — по текущему состоянию Core (сцена могла уехать) */
      this.nearReseed(state.strip, Core.stripF());
    },

    /* пересев окна: активны основания в 14 м перед линией среза и 2,5 м
       за ней (блок 26, было 12); срезанные сегменты (hideF <= F) не
       показываются — ровно то же правило, каким wheatCompose прячет
       пучки.
       Блок 20: окно в МИРОВЫХ координатах - прилипло к линии среза
       ДВИЖУЩЕЙСЯ машины: полоса 1 z0 = cutLineZ - F (курс -Z), полоса 2
       z0 = O2z + F - cutLineZ (курс +Z, вперёд - больше z) */
    nearReseed: function (strip, F) {
      const nw = this.near;
      if (!nw || !nw.data[strip]) return;
      const d = nw.data[strip];
      nw.seedStrip = strip; nw.seedF = F;
      const dir = strip === 1 ? -1 : 1;
      const z0 = (strip === 1 ? 0 : WORLD2.o2z) + dir * (F - GEO.cutLineZ);
      const zMin = z0 - (dir < 0 ? nw.AHEAD : nw.BEHIND);
      const zMax = z0 + (dir < 0 ? nw.BEHIND : nw.AHEAD);
      const hideF = this.wheat.hideF[strip];
      const mesh = d.mesh, bases = d.bases, CAP = d.slotSeg.length;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
            qt = new THREE.Quaternion(), p = new THREE.Vector3(),
            sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0),
            txa = new THREE.Vector3(), col = new THREE.Color();
      let cnt = 0;
      for (let i = 0; i < bases.length && cnt < CAP; i++) {
        const b = bases[i];
        if (b.z > zMax || b.z < zMin) continue;
        if (b.seg >= 0 && hideF[b.seg] <= F) continue;
        p.set(b.x, 0, b.z);
        q.setFromAxisAngle(up, b.rot);
        if (b.tiltA > 0) {
          txa.set(b.tiltX, 0, b.tiltZ).normalize();
          qt.setFromAxisAngle(txa, b.tiltA);
          q.multiply(qt);
        }
        sc.set(b.s, b.sy, b.s);
        m4.compose(p, q, sc);
        mesh.setMatrixAt(cnt, m4);
        col.setRGB(1 + b.d, 1 + b.d * 0.6, 1 - b.d * 0.8);
        mesh.setColorAt(cnt, col);
        d.slotSeg[cnt] = b.seg;
        cnt++;
      }
      mesh.count = cnt;
      mesh.visible = cnt > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    /* ---------- звук-ассеты (волна А): буферы грузятся после старта
       сцены, синтез WebAudio остаётся запасным (звук не должен
       блокировать загрузку — методика, раздел 5).
       Блок 06 (ночь 21-11): 12 новых обработанных CC0-сэмплов
       (assets-кандидаты/ночь-21-11-звуки-обработанные, карта
       _processed.json), мастер-шина 0.9 + 6 подшин (ТЗ-звук-микшер
       2.1-2.2), громкости/тоны от state считает mixerTick в блоке
       10 Гц. Позиционные источники движка/жатвы/слива - дети
       #machine: после блока 20 машина едет в мировых, звук едет
       с ней (старые узлы на сцене оставались в точке старта -
       движок замолкал уже к 30 м полосы). ---------- */
    loadSounds: function () {
      const self = this;
      if (this.snd) return;
      this.snd = { loaded: 0 };
      const cam = this.ref('cam');
      if (!cam) return;
      this.listener = new THREE.AudioListener();
      cam.object3D.add(this.listener);
      /* мастер + 6 подшин: listener снимается с destination, все
         звуки перецепляются в свои шины при создании; duck мастера
         0.30 на blackout - мотор за шторкой разворота слышно,
         полный ноль дают гейты шин от state, а не мастер */
      try {
        const actx = THREE.AudioContext.getContext();
        const master = actx.createGain();
        master.gain.value = 0.9;
        this.listener.getInput().disconnect();
        this.listener.getInput().connect(master);
        master.connect(actx.destination);
        const mkBus = function (v) {
          const g = actx.createGain();
          g.gain.value = v;
          g.connect(master);
          return g;
        };
        this.sndMaster = master;
        this.sndDuckM = 0.9;
        this.sndBuses = {
          engine: mkBus(0.95), harvest: mkBus(0.85), cab: mkBus(0.90),
          ambient: mkBus(0.70), unload: mkBus(0.80), foot: mkBus(0.80)
        };
        this.loops = {};          /* лупы живут по одному (Г1) */
        this.sndVoices = 0;       /* счётчик живых one-shot-ов (Г3) */
        this.sndEv = [];           /* протокол one-shot-событий для приёмки */
        this.sndFoot = 0;
      } catch (e) { /* шин нет - звуки остаются на listener */ }
      const loader = new THREE.AudioLoader();
      /* новые файлы - snd-*, старые обязательные (щелчок/cut) - как
         были; вышедшие из обвязки engine-loop/wind-loop/beep-error/
         door-close остаются в assets/ (README, блок 06) */
      const files = {
        dieselIdle: 'assets/snd-diesel-idle.mp3',
        dieselLoad: 'assets/snd-diesel-load.mp3',
        harvest: 'assets/snd-harvest.mp3',
        pour: 'assets/snd-grain-pour.mp3',
        auger: 'assets/snd-auger.mp3',
        beeper: 'assets/snd-beeper.mp3',
        hydro: 'assets/snd-hydraulics.mp3',
        wind: 'assets/snd-wind-field.mp3',
        steps: 'assets/snd-steps-gravel.mp3',
        soil: 'assets/snd-steps-soil.mp3',   /* блок 07: прогулка дальше площадки */
        boots: 'assets/snd-steps-boots.mp3',
        beep: 'assets/snd-beep-error.mp3',
        door: 'assets/snd-door-close.mp3',
        click: 'assets/toggle-click.mp3',   /* блок 06: щелчок тумблеров */
        cut: 'assets/cut-loop.mp3',        /* блок 08: механический ритм жатки */
      };
      Object.keys(files).forEach(function (k) {
        loader.load(files[k], function (buf) { self.snd[k] = buf; self.snd.loaded++; },
                    function () {}, function () { self.snd.loaded++; });  /* ошибка = синтез */
      });
    },

    /* ленивый луп: создаётся строго один раз (Г1), позиция - в
       локальных координатах #machine (кабельные - cabInterior),
       выход перецеплен из listener в свою шину (2.1) */
    ensureLoop: function (key, bus, opts) {
      if (!this.snd || !this.snd[key] || !this.listener || !this.sndBuses) return null;
      if (this.loops[key]) return this.loops[key];
      try {
        const actx = THREE.AudioContext.getContext();
        if (actx.state === 'suspended') {
          const p = actx.resume(); if (p && p.catch) p.catch(function () {});
        }
        const snd = opts.pos ?
          new THREE.PositionalAudio(this.listener) :
          new THREE.Audio(this.listener);
        snd.setBuffer(this.snd[key]);
        snd.setLoop(true);
        if (opts.pos) {
          snd.setRefDistance(opts.ref || 5);
          snd.setRolloffFactor(opts.roll || 1.2);
          snd.setDistanceModel('inverse');
          snd.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
          (opts.parent || this.machineObj || this.el.object3D).add(snd);
        }
        snd.setVolume(0);
        try { snd.gain.disconnect(); snd.gain.connect(this.sndBuses[bus]); } catch (e) {}
        snd.play();
        snd._v = 0;
        this.loops[key] = snd;
        this.sndCreated = (this.sndCreated || 0) + 1;
        /* сэмпл-дизель встал - синтез-запас больше не нужен */
        if (key === 'dieselIdle' && this.engineOsc) {
          try { this.engineOsc.stop(); } catch (e) {}
          this.engineOsc = null;
        }
        return snd;
      } catch (e) { return null; }
    },

    /* одноразовый звук: позиционный (табло/дверь/гидравлика) или
       сырой BufferSource (шаги с офсетом - three API офсета не
       умеет, по бандлу r184 startOffset отсутствует); стоп по
       таймеру, счётчик голосов - Г3 */
    oneShot: function (key, bus, opts) {
      if (!this.snd || !this.snd[key] || !this.listener || !this.sndBuses) return null;
      /* блок 31: шина foot выключена флагом (шаги/ботинки не создаются,
         см. FOOT_SOUND_ENABLED у EXAM_ENABLED) - раньше звалий, теперь
         честный null, как у потолка голосов */
      if (!FOOT_SOUND_ENABLED && bus === 'foot') return null;
      if ((this.sndVoices || 0) >= 16) return null;   /* потолок голосов */
      const self = this;
      try {
        const actx = THREE.AudioContext.getContext();
        if (actx.state === 'suspended') {
          const p = actx.resume(); if (p && p.catch) p.catch(function () {});
        }
        if (opts.pos) {
          const s = new THREE.PositionalAudio(this.listener);
          s.setBuffer(this.snd[key]);
          s.setRefDistance(opts.ref || 1.6);
          s.setRolloffFactor(opts.roll || 1.4);
          s.setDistanceModel('inverse');
          s.setVolume(opts.vol || 0.5);
          s.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
          (opts.parent || this.cabInterior || this.machineObj || this.el.object3D).add(s);
          try { s.gain.disconnect(); s.gain.connect(this.sndBuses[bus]); } catch (e) {}
          if (opts.rate) s.setPlaybackRate(opts.rate);
          s.play();
          this.sndVoices = (this.sndVoices || 0) + 1;
          setTimeout(function () {
            try { s.stop(); } catch (e) {}
            try { (opts.parent || self.cabInterior || self.machineObj).remove(s); } catch (e) {}
            self.sndVoices = Math.max(0, (self.sndVoices || 1) - 1);
          }, opts.ms || 900);
          return s;
        }
        const buf = this.snd[key];
        const src = actx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = opts.rate || 1;
        const g = actx.createGain();
        g.gain.value = opts.vol || 0.35;
        src.connect(g); g.connect(this.sndBuses[bus]);
        const dur = buf.duration;
        const off = opts.offset ? Math.max(0, Math.min(dur - 0.5, opts.offset)) : 0;
        src.start(0, off, opts.len || 0.45);
        this.sndVoices = (this.sndVoices || 0) + 1;
        setTimeout(function () {
          try { src.stop(); } catch (e) {}
          self.sndVoices = Math.max(0, (self.sndVoices || 1) - 1);
        }, (opts.len || 0.45) * 1000 + 150);
        return src;
      } catch (e) { return null; }
    },

    /* протокол one-shot-событий: экспорт W.sndEv + консоль-JSON
       (приёмка 5.3 ТЗ-звук-микшер) */
    sndEvLog: function (name, cause) {
      this.sndEv.push({ name: name, cause: cause });
      if (this.sndEv.length > 60) this.sndEv.splice(0, this.sndEv.length - 60);
      console.log(JSON.stringify({ snd: 'on', name: name, cause: cause }));
    },

    /* duck мастера на blackout: 0.9 -> 0.30 за ~0.25 c и назад;
       НЕ в ноль - за шторкой комбайн продолжает работать */
    duckMaster: function (on) {
      if (!this.sndMaster) return;
      try {
        const actx = THREE.AudioContext.getContext();
        const now = actx.currentTime;
        this.sndMaster.gain.cancelScheduledValues(now);
        this.sndMaster.gain.setTargetAtTime(on ? 0.30 : 0.90, now, on ? 0.06 : 0.15);
        this.sndDuckM = on ? 0.30 : 0.90;
        /* экспорт живой: mixerTick в этот проход мог ещё не выйти,
           а duck уже применён (beginBlackout синхронен) */
        if (this.sndMixState) this.sndMixState.duck = this.sndDuckM;
        console.log(JSON.stringify({ snd: 'duck', m: this.sndDuckM }));
      } catch (e) { /* без звука демо работает */ }
    },

    /* ---------- mixerTick (блок 06): все кривые громкости/тона от
       state в одном проходе 10 Гц. Лупы ленивые, жизнь = volume/
       rate + play/pause, рестарты узлы не пересоздают (Г1);
       гейт engineOn закрывает баг наследия «движок играет после
       рестарта F» (Г2) - узлы живут, но молчат. Сглаживание как в
       cutTick: вверх 0.35/тик, вниз 0.2 (фейд дизеля ~1 с). */
    mixerTick: function () {
      if (!this.snd || !this.listener || !this.sndBuses) return;
      /* блок 25: в свободной езде кривые едят ход/газ свободной
         машины (state.speed у Core спит на нуле); s - копия только
         для чтения, state не трогаем */
      const s = (this.freeMode && this.free) ?
        Object.assign({}, state, { speed: this.free.speed }) : state,
        C = SCENE_CONFIG,
        th = this.freeMode ? (this.rawThrottle || 0) : (Core.input.throttleFrac || 0);
      const M = this.M;
      const ev = this._mx = this._mx || { engStart: false, tankFull: false,
        tankFullT: -99, unload: false, hdrAnim: 0, hdrT: -9 };

      /* --- события (edge-детект), не кривые громкости --- */
      if (s.engineStarting && !ev.engStart) {
        ev.engStart = true;
        /* зуммер ключа при ПУСК (мануал OMZ92823) из потолочного табло */
        this.oneShot('beep', 'cab', { pos: [0, 3.775, -1.81], ref: 1.6, roll: 1.4, vol: 0.5, ms: 600 });
        this.sndEvLog('beep', 'key');
      } else if (!s.engineStarting) ev.engStart = false;
      if (s.tank >= 100 && !s.done) {
        const now = Core.tNow || 0;
        if (!ev.tankFull) { ev.tankFull = true; ev.tankFullT = now; }
        if (now - ev.tankFullT >= 10) ev.tankFullT = now;
        if (ev.tankFullT === now && now > (ev.tankBeepT || -99)) {
          ev.tankBeepT = now;
          /* серия бипов ~1.3 c из табло: бункер полон / старт слива */
          this.oneShot('beeper', 'cab', { pos: [0, 3.775, -1.81], ref: 1.6, roll: 1.4, vol: 0.5, ms: 1300 });
          this.sndEvLog('beeper', 'tank100');
        }
      } else ev.tankFull = false;
      if (s.unloadActive && !ev.unload) {
        ev.unload = true;
        this.oneShot('beeper', 'cab', { pos: [0, 3.775, -1.81], ref: 1.6, roll: 1.4, vol: 0.5, ms: 1300 });
        this.sndEvLog('beeper', 'unload');
      } else if (!s.unloadActive) ev.unload = false;
      /* гидравлика жатки: знак headerAnim Core ставит только на
         клике рычага (K-рестарт меняет header без него - верим
         факту, без звука); анти-спам 1.6 c */
      if (s.headerAnim !== 0 && s.headerAnim !== ev.hdrAnim && !s.paused &&
          !s.turnStage && !s.done && (Core.tNow || 0) - ev.hdrT >= 1.6) {
        ev.hdrT = Core.tNow || 0;
        this.oneShot('hydro', 'harvest', {
          pos: [0, 1.3, M.frontZ + 0.8], ref: 4, roll: 1.4, vol: 0.45, ms: 1500,
          rate: s.headerAnim > 0 ? 1.0 : 1.06 });   /* подъём чуть выше тоном */
        this.sndEvLog('hydro', s.headerAnim > 0 ? 'down' : 'up');
      }
      ev.hdrAnim = s.headerAnim;

      /* --- кривые громкости/тона --- */
      const smooth = function (snd, tv, rate) {
        if (!snd) return 0;
        const cur = snd._v || 0;
        const nv = cur + (tv - cur) * (tv > cur ? 0.35 : 0.2);
        snd._v = nv;
        try {
          if (tv > 0.02 || nv > 0.02) {
            if (!snd.isPlaying) snd.play();
            snd.setVolume(nv);
            if (rate) snd.setPlaybackRate(rate);
          } else if (snd.isPlaying) snd.pause();
        } catch (e) { /* без звука демо работает */ }
        return nv;
      };

      /* дизель-холостой: прогрев 3 c (0.30->0.55, тон 0.88->1.0),
         дальше 0.55 + лёгкий тон от газа + декоративные «обороты» */
      let idleT = 0, idleR = 1;
      if ((s.engineOn || s.engineStarting) && !s.done) {
        if (s.engineStarting) {
          const w = Math.min(1, s.warmT / C.warmupSec);
          idleT = 0.30 + 0.25 * w;
          idleR = 0.88 + 0.12 * w;
        } else {
          idleT = 0.55;
          idleR = 1.0 + 0.03 * th +
            (this.togState ? this.togState.rpm * 0.05 : 0);
        }
      }
      const idle = this.ensureLoop('dieselIdle', 'engine',
        { pos: [0, 1.2, 2.5], ref: 6, roll: 1.5 });
      const idleV = smooth(idle, idleT, idleR);

      /* дизель-нагрузка: слой от газа и хода, потолок 0.70 */
      let loadT = 0, loadR = 1;
      if (s.engineOn && !s.done && !s.paused && th > 0) {
        loadT = 0.55 * th +
          (s.speed > 0.05 ? 0.15 * Math.min(1, s.speed / C.speedHardCap) : 0);
        loadT = Math.min(0.70, loadT);
        loadR = 1 + 0.25 * th + 0.10 * Math.min(1, s.speed / C.speedHardCap) +
          (this.togState ? this.togState.rpm * 0.05 : 0);
      }
      const load = this.ensureLoop('dieselLoad', 'engine',
        { pos: [0, 1.2, 2.5], ref: 6, roll: 1.5 });
      const loadV = smooth(load, loadT, loadR);

      /* жатва-гул: реальный комбайн в поле, громкость от скорости;
         cut-loop остаётся вторым слоем «механический ритм» на
         0.35 от этой (его ассет уже highpass 220 Гц); блок 25:
         в свободной езде гейт - фронт-линия над хлебом (cutGate) */
      const cut = !s.paused && !s.done && !s.turnStage && this.cutGate();
      let harvT = 0, harvR = 1;
      if (cut) {
        harvT = 0.50 + 0.40 * Math.min(1, s.speed / 2);
        harvR = 1 + Math.min(0.25, s.speed * 0.12);
      }
      this._harvTarget = harvT;
      const harv = this.ensureLoop('harvest', 'harvest',
        { pos: [0, 1.15, M.frontZ + 0.5], ref: 5, roll: 1.2 });
      const harvV = smooth(harv, harvT, harvR);

      /* слив: сыпучее зерно + гул привода шнека под ним; блок 27:
         гейт как у стрелы - рукав ПОЛНОСТЬЮ развёрнут и выдвинут
         (t > 0.99, зерно и звук начинаются после разворота);
         тронулся (speed > 0.2) - шины в 0, tank 0 - итог */
      const aug = this.auger;
      const pourGate = s.unloadActive && !s.done &&
        s.speed <= C.unloadSpeedMax && s.tank > 0 && (!aug || aug.t > 0.99);
      const sf = M.streamFrom;
      const pour = this.ensureLoop('pour', 'unload',
        { pos: [sf[0], sf[1], sf[2]], ref: 3.5, roll: 1.3 });
      const pourV = smooth(pour, pourGate ? 0.50 : 0, 1);
      const auger = this.ensureLoop('auger', 'unload',
        { pos: [sf[0], sf[1], sf[2]], ref: 3.5, roll: 1.3 });
      const augV = smooth(auger, pourGate ? 0.40 : 0, 1);

      /* ветер-поле: ambient до ПУСК и после, громкость от хода */
      const windT = 0.10 + 0.25 * Math.min(1, s.speed / C.speedHardCap);
      const wind = this.ensureLoop('wind', 'ambient', {});
      const windV = smooth(wind, windT, 1 + 0.05 * th);

      /* голоса: лупы играющие + one-shot-ы; потолок 16 (Г3) */
      let v = this.sndVoices || 0;
      for (const k in this.loops) {
        const lp = this.loops[k];
        if (lp && lp.isPlaying && (lp._v || 0) > 0.02) v++;
      }
      this.sndMaxV = Math.max(this.sndMaxV || 0, v);

      /* экспорт приёмки (drv06) + консоль-протокол не чаще 1 c */
      const lpr = this.loops.dieselIdle && this.loops.dieselIdle.parent;
      this.sndMixState = {
        v: v, maxV: this.sndMaxV,
        eng: [Math.round(idleV * 1000) / 1000, Math.round(loadV * 1000) / 1000],
        harv: Math.round(harvV * 1000) / 1000,
        cut: Math.round((this.cutVol || 0) * 1000) / 1000,
        unl: [Math.round(pourV * 1000) / 1000, Math.round(augV * 1000) / 1000],
        amb: Math.round(windV * 1000) / 1000,
        foot: this.sndFoot || 0,
        duck: this.sndDuckM || 0.9,
        created: this.sndCreated || 0,
        engParent: lpr ? (lpr === this.machineObj ? 'machine' : 'other') : 'none'
      };
      const key = idleV.toFixed(2) + '|' + loadV.toFixed(2) + '|' + harvV.toFixed(2) +
        '|' + pourV.toFixed(2) + '|' + augV.toFixed(2) + '|' + windV.toFixed(2) + '|' + v;
      if (key !== this._mixKey && Date.now() - (this._mixLogAt || 0) >= 1000) {
        this._mixKey = key;
        this._mixLogAt = Date.now();
        console.log(JSON.stringify({ snd: 'mix', t: Math.round(Core.tNow || 0),
          v: v, eng: this.sndMixState.eng, harv: this.sndMixState.harv,
          unl: this.sndMixState.unl, amb: this.sndMixState.amb, foot: this.sndFoot || 0 }));
      }
    },

    playBeepSample: function () {
      /* блок 06: короткий зуммер ошибок из потолочного табло
         (сэмпл beep-nav-error, 0.32 c) */
      const s = this.oneShot('beep', 'cab', { pos: [0, 3.775, -1.81], ref: 1.6, roll: 1.4, vol: 0.5, ms: 600 });
      if (s) this.sndEvLog('beep', 'error');
      return !!s;
    },

    /* ---------- блок 08: звук жатвы и кабины ---------- */
    /* Блок 06 (ночь 21-11): cut-loop - ВТОРОЙ слой «механический
       ритм» поверх жатва-гула (громкость 0.35 от него, ТЗ 3.1 №3);
       узел - ребёнок #machine (машина едет в мировых с блока 20),
       выход перецеплен в шину harvest. Гейт как раньше:
       Core.cutting() && !paused && !done && !turnStage. */
    cutTick: function () {
      if (!this.snd || !this.snd.cut || !this.listener || !this.sndBuses) return;
      const s = state;
      /* блок 25: гейт резки в свободной езде - cutGate (фронт над
         хлебом), тон - от хода свободной машины */
      const cut = !s.paused && !s.done && !s.turnStage && this.cutGate();
      const spd = (this.freeMode && this.free) ? this.free.speed : s.speed;
      if (cut && !this.cutSnd) {
        try {
          const actx = THREE.AudioContext.getContext();
          if (actx.state === 'suspended') {
            const p = actx.resume(); if (p && p.catch) p.catch(function () {});
          }
          const c = new THREE.PositionalAudio(this.listener);
          c.setBuffer(this.snd.cut);
          c.setLoop(true);
          c.setRefDistance(5);
          c.setRolloffFactor(1.2);
          c.setDistanceModel('inverse');
          c.setVolume(0);
          /* жатка: чуть внутри от фронта модели, высота режущего стола */
          c.position.set(0, 1.15, this.M.frontZ + 0.5);
          (this.machineObj || this.el.object3D).add(c);
          try { c.gain.disconnect(); c.gain.connect(this.sndBuses.harvest); } catch (e) {}
          c.play();
          this.cutSnd = c;
          this.cutVol = 0;
        } catch (e) { this.cutSnd = null; return; }
      }
      if (!this.cutSnd) return;
      /* цель громкости: 0.35 от цели жатва-гула (mixerTick пишет
         _harvTarget тем же гейтом); срез на паузе/развороте/итоге
         молчит, как поле в Core */
      const tv = cut ? 0.35 * (this._harvTarget || 0) : 0;
      const nv = (this.cutVol || 0) + (tv - (this.cutVol || 0)) * 0.35;
      this.cutVol = nv;
      try {
        if (cut || nv > 0.02) {
          if (!this.cutSnd.isPlaying) this.cutSnd.play();
          this.cutSnd.setVolume(nv);
          /* тон растёт со скоростью — как слой нагрузки дизеля */
          this.cutSnd.setPlaybackRate(1 + Math.min(0.3, spd * 0.12));
        } else if (this.cutSnd.isPlaying) {
          this.cutSnd.pause();
        }
      } catch (e) { /* без звука демо работает */ }
    },

    /* дверь кабины: сэмпл CC0 позиционный у левого борта (блок 04),
       запас — синтез WebAudio (глухой удар ~80 Гц с щелчком latch).
       Блок 06 (ночь 21-11): сэмпл - обработанный door-close-488053
       (0.31 c, LUFS-выровнен, карта _processed.json), выход в шину
       cab; синтез сведён на общий ctx three и тоже в шину (Г4) */
    playDoorClose: function () {
      const self = this;
      if (this.snd && this.snd.door && this.listener && this.cabInterior) {
        const d = this.oneShot('door', 'cab',
          { pos: [-0.8, 2.45, -1.83], ref: 1.6, roll: 1.6, vol: 0.8, ms: 700 });
        if (d) return;
      }
      try {
        if (!this.ctx) this.ctx = THREE.AudioContext.getContext();
        const ctx = this.ctx;
        if (ctx.state === 'suspended') ctx.resume();
        if (!this.doorBuf) {
          const n = Math.floor(ctx.sampleRate * 0.22);
          this.doorBuf = ctx.createBuffer(1, n, ctx.sampleRate);
          const d = this.doorBuf.getChannelData(0);
          for (let i = 0; i < n; i++) {
            const u = i / n;
            d[i] = Math.sin(2 * Math.PI * 82 * u) * Math.pow(1 - u, 2.6) * 0.9 +
                   (Math.random() * 2 - 1) * Math.pow(1 - u, 18) * 0.5;
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = this.doorBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = 420;
        const g = ctx.createGain();
        g.gain.value = 0.5;
        src.connect(f); f.connect(g);
        g.connect(this.sndBuses ? this.sndBuses.cab : ctx.destination);
        src.start();
      } catch (e) { /* без звука демо работает */ }
    },

    /* ---------- поле: три полосы по ширине жатки, 200 м ---------- */
    buildField: function () {
      const C = SCENE_CONFIG, B = BOUNDS;
      const mk = function (tag, attrs, parent) {
        const el = document.createElement(tag);
        Object.keys(attrs).forEach(function (k) {
          if (attrs[k] !== undefined && attrs[k] !== null) el.setAttribute(k, attrs[k]);
        });
        (parent || null) && parent.appendChild(el);
        return el;
      };
      this.mk = mk;
      const field = this.field;

      /* группы полос: одинаковая разметка локальных координат */
      const g1 = mk('a-entity', { id: 'strip1Group' }, field);
      const g2 = mk('a-entity', { id: 'strip2Group', visible: 'false' }, field);
      this.groups = { 1: g1, 2: g2 };

      const SEG = 5, LEN = C.stripLengthM;
      /* блок 10 (оптимизация): сегменты-«основания хлебной массы» - один
         InstancedMesh на тип геометрии в группе полосы вместо a-box на
         каждый сегмент (было ~80 вызовов на видимую полосу, стало 2-3).
         Материал тот же, что у a-box (standard, roughness 0.5), цвет -
         instanceColor: геометрия несёт белый color-атрибут из единиц,
         инстанс красится setColorAt. Срез/видимость сегмента - обнуление
         матрицы инстанса (как у пшеницы), правило hideF прежнее
         (rowCompose/rowHide ниже). Волна Б: коробки остались низким
         основанием ~0,3 м - высоту и объём поля держат инстансы пшеницы. */
      this.rowZero = new THREE.Matrix4().makeScale(0, 0, 0);
      const mkRowMesh = function (group, boxes, w, h, d) {
        const geo = new THREE.BoxGeometry(w, h, d);
        const ones = new Float32Array(geo.attributes.position.count * 3).fill(1);
        geo.setAttribute('color', new THREE.BufferAttribute(ones, 3));
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
        const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
        mesh.frustumCulled = false;
        const m4 = new THREE.Matrix4(), col = new THREE.Color();
        boxes.forEach(function (b, i) {
          m4.makeTranslation(b.x, b.y, b.z);
          mesh.setMatrixAt(i, m4);
          col.set(b.color);
          mesh.setColorAt(i, col);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        group.object3D.add(mesh);
        return mesh;
      };
      /* полоса 1 (вид): жатва [-3,3] (сегменты 5 м, режутся по hideF),
         следующая [3,9] + запас [9,15] (сегменты 10 м, не режутся) */
      const r1 = [];
      for (let z0 = -C.contourM; z0 > -(C.contourM + LEN); z0 -= SEG) {
        r1.push({
          x: 0, y: 0.16, z: z0 - SEG / 2,
          color: (Math.round(z0 / SEG) % 2 === 0) ? '#cfa63d' : '#c29a35',
          hideF: GEO.cutLineZ - z0        /* F, при котором передний край достигает линии среза */
        });
      }
      this.rows1 = r1;
      this.rowMeshes = { 1: mkRowMesh(g1, r1, 6, 0.32, SEG) };
      const side1 = [];
      for (let z0 = -C.contourM; z0 > -(C.contourM + LEN); z0 -= 10) {
        side1.push({ x: 6, y: 0.16, z: z0 - 5, color: '#c69a33' });
      }
      for (let z0 = -C.contourM; z0 > -(C.contourM + LEN); z0 -= 10) {
        side1.push({ x: 12, y: 0.16, z: z0 - 5, color: '#bd9330' });
      }
      mkRowMesh(g1, side1, 6, 0.32, 10);
      /* полоса 2 (вид): блок 20 - МИРОВЫЕ координаты (ТЗ 2.2): курс +Z,
         ось x -6, сегменты z = O2z + contourM + 5k (сетка курса та же,
         что у полосы 1, поэтому hideF не менялся - правила Core
         идентичны). Группу НЕ вращать (риск 3): знаки выведены
         тождеством камня ТЗ 3.4. stub-обманка стерни удалена - слева
         по ходу теперь РЕАЛЬНО стоит срезанная полоса 1 (x -3..3) */
      const segN2 = Math.round(LEN / SEG);
      const r2 = [];
      for (let k = 0; k < segN2; k++) {
        const z0u = C.contourM + k * SEG;   /* старт сегмента в метрах курса */
        r2.push({
          x: WORLD2.courseX, y: 0.16, z: WORLD2.o2z + z0u + SEG / 2,
          color: (k % 2 === 0) ? '#c29a35' : '#cfa63d',
          /* 10,55 + 5k - как у полосы 1: u положителен, поэтому ПЛЮС
             (старая формула была с отрицательным локальным z0) */
          hideF: GEO.cutLineZ + z0u
        });
      }
      this.rows2 = r2;
      this.rowMeshes[2] = mkRowMesh(g2, r2, 6, 0.32, SEG);
      /* блок 22: стерня-по-событию. Срезанный сегмент не исчезает в
         «голую землю», а оседает низкой стернёй (0,09 м) в сухом
         соломенном цвете - тот же InstancedMesh, 0 новых draw calls,
         матрица появляется ровно тем же событием, что раньше обнуляла
         сегмент (rowHide в тике среза). Мир статичен (блок 20) -
         срез копится в мировых честно, восстановление при rowCompose
         (рестарты/чекпоинты) - полный рост и исходный цвет по hideF */
      const mkStub = function (rows) {
        return rows.map(function (r) {
          return new THREE.Matrix4().makeScale(1, 0.09 / 0.32, 1)
            .premultiply(new THREE.Matrix4().makeTranslation(r.x, 0.045, r.z));
        });
      };
      this.rowStub = { 1: mkStub(r1), 2: mkStub(r2) };
      this.rowStubCol = new THREE.Color('#d9c48f');
      /* запас хлеба справа по ходу полосы 2 (курс +Z, правая сторона -
         минус X): полоса [x -15..-9], сегменты 10 м */
      const side2 = [];
      const sideN2 = Math.round(LEN / 10);
      for (let k = 0; k < sideN2; k++) {
        side2.push({ x: WORLD2.courseX - 6, y: 0.16,
                     z: WORLD2.o2z + C.contourM + k * 10 + 5, color: '#c69a33' });
      }
      mkRowMesh(g2, side2, 6, 0.32, 10);

      /* камень на полосе 2, середина, смещён от оси (мир: courseX +
         rockLocalX, o2z - rockLocalZ = (-3,9; -121,45) - тождество
         rockInCourse ТЗ 3.4 сохранено) */
      mk('a-dodecahedron', {
        position: (WORLD2.courseX + GEO.rockLocalX) + ' 0.32 ' +
                  (WORLD2.o2z - GEO.rockLocalZ),
        radius: 0.55, color: '#8d8d92', scale: '1 0.75 1'
      }, g2);

      /* прицеп + зона выгрузки: блок 20 - мировые координаты. Кольцо
         радиусом 5 м на ОСИ полосы 2 в метре зоны (courseX; o2z + 226 =
         -10,45 - машина в зоне встаёт ЦЕНТРОМ в кольцо). Прицеп стоит
         на локальной ПРАВОЙ стороне машины (за выгрузным шнеком
         выбранной модели, волна В) и 5,5 м по курсу от центра зоны:
         мир = поза машины в центре зоны + R(pi)*(tX; -5,5) - у JD
         (tX +4,2) это (-10,2; -4,95), у «Нивы» (tX -4,2) - (-1,8;
         -4,95); дышло к машине: +180 град к trailerRotY */
      const tX = this.M.trailerX;
      const ringZ = WORLD2.o2z + WORLD2.zoneU;
      const trX = WORLD2.courseX - tX, trZ = ringZ + 5.5;
      this.trailerWorld = { x: trX, z: trZ, y: 1.35 };
      /* блок 23: y 0.46 -> 0 - у farm-trailer низ колёс на модельном
         y=0.000 (bbox-парсер scan23.py: wheels 0.000..0.920), старые
         0.46 были посадкой Grab3D-прицепа v0.1 - на живом ПК-кадре
         прицеп висел в воздухе. Кузов (модель): пол y 0.970, борта
         до 1.738, cargo z -2.45..2.50 - зерно-бокс вписан под борта,
         низ бокса фиксируется на полу кузова (мир y 0.97) */
      const trailer = mk('a-gltf-model', {
        src: '#trailer-asset', position: trX + ' 0 ' + trZ,
        rotation: '0 ' + ((this.M.trailerRotY || 0) + 180) + ' 0'
      }, g2);
      this.grainInTrailer = mk('a-box', {
        id: 'grainInTrailer',
        position: trX + ' 1.355 ' + trZ, width: 1.85, height: 0.77, depth: 4.8,
        color: '#e6c24a', visible: 'false'
      }, g2);
      this._gitVis = false;   /* блок 14: кэш видимости зерна в прицепе */
      this.zoneRing = mk('a-ring', {
        position: WORLD2.courseX + ' 0.02 ' + ringZ, 'inner-radius': 4.55, 'outer-radius': 5,
        rotation: '-90 0 0', color: '#ffd23f', opacity: 0.75, side: 'double'
      }, g2);
      /* блок 10: столбики зоны выгрузки - один InstancedMesh вместо 8 мешей */
      {
        const pgeo = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8);
        const pmesh = new THREE.InstancedMesh(pgeo,
          new THREE.MeshStandardMaterial({ color: '#f5f0e6', roughness: 0.5, metalness: 0 }), 8);
        pmesh.frustumCulled = false;
        const pm4 = new THREE.Matrix4();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          pm4.makeTranslation(Math.cos(a) * 5 + WORLD2.courseX, 0.6,
                              ringZ + Math.sin(a) * 5);
          pmesh.setMatrixAt(i, pm4);
        }
        pmesh.instanceMatrix.needsUpdate = true;
        g2.object3D.add(pmesh);
      }
      /* линия конца поля за прицепом (мир: ось полосы 2, o2z + 240) */
      mk('a-box', {
        position: WORLD2.courseX + ' 0.02 ' + (WORLD2.o2z - GEO.endLineLocalZ),
        width: 24, height: 0.05, depth: 0.35, color: '#a33'
      }, g2);

      /* мировая кнопка «РАЗВОРОТ» у конца полосы 1 */
      const turnPanel = mk('a-entity', {
        id: 'turnPanel', position: '0 1.7 ' + GEO.turnPanelLocalZ, visible: 'false'
      }, g1);
      mk('a-plane', { width: 2.6, height: 1.1, color: '#173a5e', opacity: 0.92 }, turnPanel);
      mk('a-text', {
        value: 'РАЗВОРОТ', align: 'center', color: '#ffe08a', width: 2.4,
        position: '0 0.1 0.02', font: 'dejavu'
      }, turnPanel);
      this.turnPanel = turnPanel;

      /* шнек-струя зерна при выгрузке (позиция пересчитывается на старте) */
      this.grainStream = mk('a-cylinder', {
        id: 'grainStream', radius: 0.06, height: 4, color: '#e6c24a', visible: 'false'
      }, this.field);
      this._gsVis = false;   /* блок 14: кэш видимости стрелы (драйверы читают getAttribute) */
    },

    /* ============ блок 15 (ночь 21-11): пропсы CC0 в мировых ============ */
    /* Ставит PROPS_LAYOUT детьми #field.object3D (мир статичен с блока
       20 - один раз, релейауты/рестарты пропсы не трогают). Один вид =
       один InstancedMesh на материал (цветок-02 - 7 мешей на 1 материал,
       амбар - 5 мешей на 4 материала: части смёржены вручную
       toNonIndexed+concat, BufferGeometryUtils в бандле нет - прецедент
       mergeParts); низ вида на земле по общему bbox. Птицы - спрайты
       (план блока), дрейф в birdTick. Пропсы НЕ кастуют тени (белый
       список B24 их не видит - дети #field), frustumCulled=false. */
    buildProps: function () {
      const self = this;
      this.props = { species: 0, meshes: 0, inst: 0, birds: 0, fail: 0 };
      if (HarvestDemo.W) HarvestDemo.W.props = this.props;
      if (typeof THREE.GLTFLoader !== 'function') {
        this.props.fail = -1;
        console.warn('блок 15: THREE.GLTFLoader недоступен - пропсов нет');
        return;
      }
      const loader = new THREE.GLTFLoader();
      PROPS_LAYOUT.forEach(function (P) {
        loader.load(P.file, function (gltf) {
          try { self.propPlace(gltf, P); }
          catch (e) { self.props.fail++; console.warn('блок 15: пропс не поставлен ' + P.file, e); }
        }, undefined, function (err) {
          self.props.fail++;
          console.warn('блок 15: не грузится ' + P.file, err);
        });
      });
      this.buildBirds();
    },

    propPlace: function (gltf, P) {
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse(function (o) {
        if (o.isMesh && o.geometry && !Array.isArray(o.material)) {
          const g = o.geometry.clone();
          g.applyMatrix4(o.matrixWorld);
          parts.push({ g: g.index ? g.toNonIndexed() : g, m: o.material });
        }
      });
      if (!parts.length) { this.props.fail++; return; }
      const byMat = new Map();
      for (let i = 0; i < parts.length; i++) {
        const k = parts[i].m.uuid;
        if (!byMat.has(k)) byMat.set(k, { m: parts[i].m, gs: [] });
        byMat.get(k).gs.push(parts[i].g);
      }
      /* общий низ вида: одинаковый перенос всем частям, взаимное
         расположение частей сохраняется */
      let minY = 1e9;
      byMat.forEach(function (grp) {
        grp.gs.forEach(function (g) {
          g.computeBoundingBox();
          if (g.boundingBox.min.y < minY) minY = g.boundingBox.min.y;
        });
      });
      byMat.forEach(function (grp) {
        const attrs = ['position', 'normal', 'uv', 'color'].filter(function (a) {
          return grp.gs.every(function (g) { return g.getAttribute(a); });
        });
        let total = 0;
        grp.gs.forEach(function (g) { total += g.getAttribute('position').count; });
        const merged = new THREE.BufferGeometry();
        attrs.forEach(function (a) {
          const it = grp.gs[0].getAttribute(a).itemSize;
          const arr = new Float32Array(total * it);
          let off = 0;
          grp.gs.forEach(function (g) {
            arr.set(g.getAttribute(a).array, off);
            off += g.getAttribute(a).array.length;
          });
          merged.setAttribute(a, new THREE.BufferAttribute(arr, it));
        });
        merged.translate(0, -minY, 0);
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        grp.geo = merged;
      });
      const field = this.field.object3D, self = this;
      const m4 = new THREE.Matrix4(), eu = new THREE.Euler(),
            q = new THREE.Quaternion(), pv = new THREE.Vector3(),
            sv = new THREE.Vector3();
      byMat.forEach(function (grp) {
        const n = P.inst.length;
        const im = new THREE.InstancedMesh(grp.geo, grp.m, n);
        im.frustumCulled = false;
        im.castShadow = false;    /* блок 24: пропсы не кастуют */
        for (let i = 0; i < n; i++) {
          const it = P.inst[i];
          eu.set(0, (it[2] || 0) * Math.PI / 180, 0);
          q.setFromEuler(eu);
          const s = (it[3] != null) ? it[3] : 1;
          pv.set(it[0], 0, it[1]); sv.set(s, s, s);
          m4.compose(pv, q, sv);
          im.setMatrixAt(i, m4);
        }
        im.instanceMatrix.needsUpdate = true;
        field.add(im);
        self.props.meshes++; self.props.inst += n;
      });
      this.props.species++;
    },

    buildBirds: function () {
      const self = this;
      const tl = new THREE.TextureLoader();
      tl.load('assets/bird-sprite-64.png', function (tex) {
        self.birds = [];
        PROPS_BIRDS.forEach(function (b) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({
            map: tex, transparent: true, fog: true }));
          s.scale.set(1.6, 1.6, 1);
          s.position.set(b[0], b[1], b[2]);
          self.field.object3D.add(s);
          self.birds.push({ s: s, cx: b[0], cy: b[1], cz: b[2],
            ph: Math.random() * 6.28 });
          self.props.birds++;
        });
      }, undefined, function (err) {
        console.warn('блок 15: bird-sprite-64 не грузится', err);
      });
    },

    /* лёгкий дрейф птиц (план: «допустим лёгкий дрейф позиции») -
       3 спрайта, 3 прямых write, класс placeMachine */
    birdTick: function () {
      if (!this.birds || !this.birds.length) return;
      const t = this.wheatTime ? this.wheatTime.value : 0;
      for (let i = 0; i < this.birds.length; i++) {
        const b = this.birds[i];
        b.s.position.set(
          b.cx + Math.sin(t * 0.11 + b.ph) * 2.2,
          b.cy + Math.sin(t * 0.07 + b.ph * 2.0) * 0.8,
          b.cz + Math.cos(t * 0.09 + b.ph) * 2.8);
      }
    },

    /* раскладка: блок 20 - мир СТАТИЧЕН, релейаут ставит МАШИНУ по
       (strip, F) формулами placeMachine; обе группы полос видимы всегда
       (мир один, срезанное помнит мир). Рестарты «Сначала»/чекпоинт К1
       (strip 1, F 0) восстанавливают и полосу 2 - старт нового прохода;
       clickTurn (strip 2, F 0) полосу 1 НЕ трогает: её срез - реальная
       история заезда. Правило hideF прежнее, Core не тронут */
    layoutField: function (strip, F) {
      /* блок 22: релейаут Core = мир переехал по его воле (рестарт,
         чекпоинт, разворот) - живая дуга гаснет (abortArc в тике
         успевает первым; здесь страховка для прямых вызовов) */
      if (this.turnArc && strip !== 1) this.turnArc = null;
      this.groups[1].setAttribute('visible', true);
      this.groups[2].setAttribute('visible', true);
      this.rowCompose(strip, F);   /* блок 10: матрицы сегментов, правило hideF > F прежнее */
      this.cutIdx = 0;
      this.cutStrip = strip;
      state.stripStartDist = state.dist - F;
      this.resetWheat(strip, F);   /* волна Б: пучки по тому же правилу hideF > F */
      if (strip === 1) {
        /* полный сброс мира: полоса 2 возвращается к свежему хлебу (рестарт/К1/init) */
        this.rowCompose(2, 0);
        this.resetWheat(2, 0);
      }
      this.placeMachine();
    },

    /* блок 10: пересборка матриц сегментов полосы - видимость hideF > F,
       ровно то же правило, каким до слияния прятались a-box (layoutField).
       Блок 22: за линией среза сегмент теперь не обнуляется, а оседает
       стернёй (честный след жатвы в статичном мире); рестарт/чекпоинт
       восстанавливает полный рост и исходный цвет сегмента */
    rowCompose: function (strip, F) {
      const mesh = this.rowMeshes && this.rowMeshes[strip];
      if (!mesh) return;
      const rows = strip === 1 ? this.rows1 : this.rows2;
      const stub = this.rowStub && this.rowStub[strip];
      const m4 = new THREE.Matrix4();
      const cc = new THREE.Color();
      for (let i = 0; i < rows.length; i++) {
        if (F !== null && rows[i].hideF <= F) {
          mesh.setMatrixAt(i, stub ? stub[i] : this.rowZero);
          if (stub) mesh.setColorAt(i, this.rowStubCol);
        } else {
          m4.makeTranslation(rows[i].x, rows[i].y, rows[i].z);
          mesh.setMatrixAt(i, m4);
          if (stub) { cc.set(rows[i].color); mesh.setColorAt(i, cc); }
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    /* блок 10: срез одного сегмента; вызов из tick тем же событием,
       каким Core прятал коробку. Блок 22: сегмент оседает стернёй
       (матрица сжимается по Y и красится в сухой соломенный), а не
       обнуляется - за комбайном остаётся срез в мировых */
    rowHide: function (strip, i) {
      const mesh = this.rowMeshes && this.rowMeshes[strip];
      if (!mesh) return;
      const stub = this.rowStub && this.rowStub[strip];
      mesh.setMatrixAt(i, stub ? stub[i] : this.rowZero);
      if (stub) mesh.setColorAt(i, this.rowStubCol);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    setBlackout: function (on) {
      /* блок 22 (попытка 2): после ЖИВОЙ дуги машина уже стоит на O2 -
         шторку разворота скрываем (turnHold), кадр держится сам,
         релейаут Core закрывает позу со слепом ~0. Прямой
         Core.clickTurn без дуги (консоль/автодрайв/QC-драйверы) -
         телепорт из-под шторки, как в попытке 1: гейт по turnHold,
         НЕ по phase. Рестарты (phase 'run'/'inspect') шторку
         сохраняют как было */
      if (on && state.phase === 'turn' && this.turnHold) on = false;
      const bo = document.getElementById('blackout');
      if (bo) bo.setAttribute('visible', on);
    },

    /* ================= блок 09: мини-зачёт (DOM-оверлей) ============== */
    /* ТЗ ночь-20-11-план.md, блок 09: экран зачёта после итога заезда -
       5 вопросов из методички (EXAM_QUESTIONS выше) с вариантами,
       DOM вне сцены (не 3D: зачёт по методичке идёт вне шлема, на
       экране 2D-браузера), порог 4/5. Результат вписывается строкой
       #finalExam в итоговую панель. Core не тронут: зачёт слушает
       state.done, в state ничего не пишет. Автопоказ - на итог
       «выполнен / не засчитан» (updateFinal); «Выход» (заезд прерван)
       сам не открывает - доступен по Q и кнопке-табу. Рестарты F/K
       снимают state.done: оверлей закрывается (updateFinal). */
    setupExam: function () {
      this.examAnswers = [null, null, null, null, null];
      this.examChecked = false;   /* проверка состоялась: ввод заморожен */
      this.examScore = null;      /* результат последней проверки: 0..5 */
      this.examOpenFlag = false;  /* оверлей сейчас открыт */
      this.examAutoShown = false; /* автопоказ на текущем итог уже был */
      const self = this;
      this.examOverlayEl = document.getElementById('examOverlay');
      this.examBodyEl = document.getElementById('examBody');
      this.examTabEl = document.getElementById('examTab');
      this.examWarnEl = document.getElementById('examWarn');
      this.examResultEl = document.getElementById('examResult');
      this.examCheckEl = document.getElementById('examCheck');
      this.examRetryEl = document.getElementById('examRetry');
      if (!this.examOverlayEl || !this.examBodyEl) return; /* DOM нет - тишина */
      this.examRender();
      this.examBodyEl.addEventListener('click', function (ev) {
        if (self.examChecked) return;
        const t = ev.target && ev.target.closest ? ev.target.closest('.exam-opt') : null;
        if (!t) return;
        self.examAnswers[+t.dataset.q] = +t.dataset.o;
        const opts = document.querySelectorAll('#exam-q' + t.dataset.q + ' .exam-opt');
        for (let j = 0; j < opts.length; j++) {
          opts[j].className = 'exam-opt' + (opts[j] === t ? ' sel' : '');
        }
      });
      this.examCheckEl.addEventListener('click', function () { self.examCheck(); });
      this.examRetryEl.addEventListener('click', function () { self.examReset(); });
      document.getElementById('examClose').addEventListener('click',
        function () { self.examOpen(false); });
      if (this.examTabEl) {
        this.examTabEl.addEventListener('click', function () { self.examOpen(true); });
      }
    },
    examRender: function () {
      if (!this.examBodyEl) return;
      let html = '';
      for (let i = 0; i < EXAM_QUESTIONS.length; i++) {
        const Q = EXAM_QUESTIONS[i];
        html += '<div class="exam-q" id="exam-q' + i + '">';
        html += '<div class="exam-q-text">' + (i + 1) + '. ' + Q.q + '</div>';
        for (let j = 0; j < Q.opts.length; j++) {
          html += '<div class="exam-opt' + (this.examAnswers[i] === j ? ' sel' : '') +
            '" data-q="' + i + '" data-o="' + j + '">' + Q.opts[j] + '</div>';
        }
        html += '</div>';
      }
      this.examBodyEl.innerHTML = html;
    },
    examOpen: function (open) {
      /* только на итоговом экране (блок 09); блок 18: при выключенном
         EXAM_ENABLED открытие невозможно из любой точки (Q, таб,
         автопоказ), закрытие остаётся */
      if (open && (!EXAM_ENABLED || !state.done)) return;
      this.examOpenFlag = open;
      if (this.examOverlayEl) {
        this.examOverlayEl.style.display = open ? 'block' : 'none';
      }
    },
    examCheck: function () {
      if (this.examChecked) return;
      const miss = [];
      for (let i = 0; i < this.examAnswers.length; i++) {
        if (this.examAnswers[i] === null) miss.push(i + 1);
      }
      if (this.examWarnEl) {
        this.examWarnEl.textContent = miss.length
          ? 'Без ответа: № ' + miss.join(', ') : '';
      }
      if (miss.length) return;
      let score = 0;
      for (let i = 0; i < EXAM_QUESTIONS.length; i++) {
        const Q = EXAM_QUESTIONS[i];
        const opts = document.querySelectorAll('#exam-q' + i + ' .exam-opt');
        for (let j = 0; j < opts.length; j++) {
          const right = j === Q.correct, chosen = this.examAnswers[i] === j;
          opts[j].className = 'exam-opt ' + (right ? 'ok' : (chosen ? 'bad' : ''));
        }
        if (this.examAnswers[i] === Q.correct) score++;
      }
      this.examChecked = true;
      this.examScore = score;   /* порог методички (раздел 5): сдан при 4 из 5 */
      const passed = score >= 4;
      if (this.examResultEl) {
        this.examResultEl.textContent = 'Результат: ' + score + ' из 5 · ' +
          (passed ? 'сдан' : 'не сдан (порог 4 из 5)');
        this.examResultEl.style.color = passed ? '#57d95f' : '#f85149';
      }
      if (this.examCheckEl) this.examCheckEl.style.display = 'none';
      if (this.examRetryEl) this.examRetryEl.style.display = 'inline-block';
    },
    examReset: function () {
      /* «Пройти ещё раз»: снять выбор и разморозить ввод; строка на
         панели держит прошлый результат до новой проверки */
      this.examAnswers = [null, null, null, null, null];
      this.examChecked = false;
      if (this.examWarnEl) this.examWarnEl.textContent = '';
      if (this.examResultEl) this.examResultEl.textContent = '';
      if (this.examCheckEl) this.examCheckEl.style.display = 'inline-block';
      if (this.examRetryEl) this.examRetryEl.style.display = 'none';
      this.examRender();
    },

    /* ---------- клавиатура (десктоп-тест) ---------- */
    wireKeyboard: function () {
      const self = this;
      const updThrottle = function () {
        if (self.freeMode) return;   /* блок 25: газ ест freeTick, Core не дергаем */
        const up = self.keys['KeyW'] || self.keys['ArrowUp'];
        if (!up) { Core.triggerUpKey(); return; }
        const race = self.keys['ShiftLeft'] || self.keys['ShiftRight'];
        /* W = рабочая скорость 2,0; Shift+W = потолок 3,5 (демо «гонки») */
        Core.triggerDownKey(race ? 1 : SCENE_CONFIG.workSpeedTarget / SCENE_CONFIG.speedHardCap);
      };
      window.addEventListener('keydown', function (e) {
        if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
        if (e.repeat) { self.keys[e.code] = true;
          if (self.turnArc) return;   /* блок 03: в дуге рулит опрос входов */
          if (self.boarded) updThrottle(); return; }
        self.keys[e.code] = true;
        /* блок 03 (ночь 21-11): во время дуги разворота Core-клавиши
           молчат - поле вращает arcTick, рестарты/пауза не мешают */
        if (self.turnArc) return;
        /* блок 05: до посадки Core-клавиши молчат (шаг - W/A/S/D в
           walkPreBoard, посадка - E); после посадки всё как раньше */
        const CORE_KEYS = { KeyH: 1, KeyP: 1, KeyU: 1, KeyR: 1, KeyF: 1,
                            KeyK: 1, KeyX: 1, Space: 1, Digit1: 1, Digit2: 1, Digit3: 1 };
        if (!self.boarded && CORE_KEYS[e.code]) return;
        switch (e.code) {
          case 'KeyE':   /* блок 05: посадка; блок 07: из кабины - выход */
            if (!self.boarded) self.tryBoard(); else self.tryExit();
            break;
          case 'KeyH': Core.clickHeaderLever(); break;
          case 'KeyP': if (Core.clickStart()) self.audio('engine'); break;
          case 'KeyU': Core.clickUnload(); break;
          case 'KeyR': self.tryTurn(); break;   /* блок 03: живая дуга разворота */
          /* блок 25: в свободной езде F = поле заново (хлеб обеих
             полос), итог/чекпоинт/пауза упражнения не живут */
          case 'KeyF': if (self.freeMode) { self.freeResetField(); break; }
                       Core.restartFull(); break;
          case 'KeyK': if (self.freeMode) break;
                       Core.restartCheckpoint(); break;
          case 'KeyX': if (self.freeMode) break;
                       Core.clickExit(); break;
          case 'KeyQ': self.examOpen(!self.examOpenFlag); break;   /* блок 09; блок 18: гейт EXAM_ENABLED внутри examOpen */
          case 'Space': if (self.freeMode) break;
                        Core.togglePause(); break;
          case 'Digit1': Core.clickInspect(0); break;
          case 'Digit2': Core.clickInspect(1); break;
          case 'Digit3': Core.clickInspect(2); break;
        }
        if (self.boarded) updThrottle();   /* блок 05: газ только из кабины */
      });
      window.addEventListener('keyup', function (e) {
        self.keys[e.code] = false;
        if (self.boarded) updThrottle();
      });
    },

    /* ---------- XR: триггер правого, стик левого ---------- */
    wireXR: function () {
      const self = this;
      const right = document.getElementById('hand-right');
      const left = document.getElementById('hand-left');
      if (right) {
        right.addEventListener('triggerdown', function () { self.xrTrigger = true; });
        right.addEventListener('triggerup', function () { self.xrTrigger = false; });
      }
      this.xrTrigger = false;
      this.leftHand = left;
      /* блок 07 (ночь 21-11): Y левого контроллера - выход из кабины /
       * посадка обратно, XR-дубль клавиши E */
      if (left) {
        left.addEventListener('ybuttondown', function () {
          if (self.boarded) self.tryExit(); else self.tryBoard();
        });
      }
      /* блок 10 (ночь 21-11, план, ТЗ-управление ч.3.3): кнопки Quest -
       * дубли штатных Core-входов (клавиши H/U/Space): A (правая рука) -
       * жатка, B (правая) - выгрузка, X (левая) - пауза Quick-Stop.
       * Гейты - одна точка xrBtn (boarded/не done/не дуга); тонкие
       * гейты (зона выгрузки, скорость, turnStage) - внутри Core, как
       * у клавиатуры. Курок остаётся газом (свойство сцены с v0.1) */
      if (right) {
        right.addEventListener('abuttondown', function () { self.xrBtn('header'); });
        right.addEventListener('bbuttondown', function () { self.xrBtn('unload'); });
      }
      if (left) {
        left.addEventListener('xbuttondown', function () { self.xrBtn('pause'); });
      }
      /* блок 03 (ночь 21-11): маркер платформы для подсказок - в шлеме
         своя карта кнопок (левый стик руль, курок газ, правый стик сдвиг) */
      this.el.addEventListener('enter-vr', function () { self.xrActive = true; });
      this.el.addEventListener('exit-vr', function () {
        self.xrActive = false;
        /* быстрый-фикс XR: вернуть ПК-высоту глаз после НАСТОЯЩЕГО шлема
           (xrFloor - была ли immersive-сессия; телефонный «VR-режим»
           без сессии высот не трогал - ультра-фикс 21.11) */
        if (self.rig && self.xrFloor) {
          self.rig.object3D.position.y = self.boarded
            ? self.seatLocal.y
            : (self.approachWorld.y - self.M.cabOffset[1]);
        }
        self.xrFloor = false;
      });
    },
    /* блок 10: кнопки A/B/X контроллеров - гейты в одной точке.
       До посадки и в дуге молчат (как Core-клавиши keydown), на
       итоговом экране молчат (ТЗ ч.3.3 - как у тумблеров), в
       свободной езде живёт только A: выгрузки/паузы упражнения
       там нет (зеркало freeMode-гейта клавиш Space/K/X) */
    xrBtn: function (act) {
      if (!this.boarded || this.turnArc || state.done) return;
      if (this.freeMode && act !== 'header') return;
      if (act === 'header') Core.clickHeaderLever();
      else if (act === 'unload') Core.clickUnload();
      else if (act === 'pause') Core.togglePause();
    },
    pollXR: function () {
      /* блок 05: до посадки курок/стик Core не дергают - посадка это
         клик лучом по жёлтой метке у двери */
      if (!this.boarded) { Core.input.throttleFrac = 0; Core.input.stickX = 0;
        this.steerIn = 0; this.rawThrottle = 0; return; }
      /* аналоговое значение курка правого контроллера: 0..1 */
      let frac = null;
      if (this.xrTrigger) {
        frac = 1;
        const right = document.getElementById('hand-right');
        const tc = right && right.components && right.components['tracked-controls'];
        const gp = tc && tc.controller && tc.controller.gamepad;
        if (gp && gp.buttons && gp.buttons[0] && typeof gp.buttons[0].value === 'number') {
          frac = Math.max(0.3, gp.buttons[0].value); /* лёгкое касание тоже газ */
        }
      }
      /* блок 03 (ночь 21-11): «сырой» газ для дуги разворота - из
         любого источника: курок XR или клавиши десктопа (W = рабочая
         скорость, Shift+W = потолок, как в updThrottle) */
      let rawT = frac !== null ? frac : 0;
      if (frac === null && (this.keys['KeyW'] || this.keys['ArrowUp'])) {
        rawT = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) ? 1 :
          SCENE_CONFIG.workSpeedTarget / SCENE_CONFIG.speedHardCap;
      }
      this.rawThrottle = rawT;
      if (frac !== null && !this.keys['KeyW'] && !this.keys['ArrowUp']) {
        Core.input.throttleFrac = frac;
      }
      /* блок 03: стик ЛЕВОГО контроллера, ось X - РУЛЬ (был: боковой
         сдвиг); десктоп-дублер - A/D. Стрелки НЕ руль: они заняты
         боковым сдвигом, Q/E не трогаем (Q - мини-зачёт, E - посадка;
         план блока, ТЗ ч. 3.4) */
      let steer = 0;
      const tcL = this.leftHand && this.leftHand.components && this.leftHand.components['tracked-controls'];
      const gpL = tcL && tcL.controller && tcL.controller.gamepad;
      if (gpL && gpL.axes && gpL.axes.length) {
        const x = gpL.axes.length >= 3 ? gpL.axes[2] : gpL.axes[0];
        if (typeof x === 'number' && Math.abs(x) > 0.15) steer = x;
      }
      if (steer === 0) {
        if (this.keys['KeyA']) steer = -1;
        if (this.keys['KeyD']) steer = 1;
      }
      this.steerIn = steer;
      /* боковой сдвиг поля: правый стик X (был: левый стик);
         десктоп-дублер - стрелки (объезд камня), Q/E свободными
         оставлены их штатным ролям */
      let sx = 0;
      const rightEl = document.getElementById('hand-right');
      const tcR = rightEl && rightEl.components && rightEl.components['tracked-controls'];
      const gpR = tcR && tcR.controller && tcR.controller.gamepad;
      if (gpR && gpR.axes && gpR.axes.length) {
        const x = gpR.axes.length >= 3 ? gpR.axes[2] : gpR.axes[0];
        if (typeof x === 'number' && Math.abs(x) > 0.15) sx = x;
      }
      if (sx === 0) {
        if (this.keys['ArrowLeft']) sx = -1;
        if (this.keys['ArrowRight']) sx = 1;
      }
      /* блок 03: в дуге разворота Core-входы заморожены (газ и руль
         ест дуга, поле вращает arcTick), скорость только падает */
      if (this.turnArc) { Core.input.throttleFrac = 0; Core.input.stickX = 0; return; }
      /* блок 25 (?free=1): газ/руль забирает freeTick визуального
         слоя; Core-входы держим нулевыми - упражнение спит, ошибки
         и полосы невозможны по построению */
      if (this.freeMode) { Core.input.throttleFrac = 0; Core.input.stickX = 0; return; }
      Core.input.stickX = sx;
    },

    /* ---------- клики по органам (луч XR, мышь, итог-кнопки) ---------- */
    wireClickables: function () {
      const self = this;
      const organs = { 'organ-panel': 0, 'organ-feed': 1, 'organ-header': 2 };
      document.querySelectorAll('.clickable').forEach(function (el) {
        el.addEventListener('click', function (evt) {
          const o = el.getAttribute('data-organ');
          const act = el.getAttribute('data-action');
          /* блок 05: жёлтая метка у двери работает до посадки;
             блок 07: она же из кабины - выход (одна точка, вход/выход);
             органы и кнопки до посадки не отвечают (камера снаружи) */
          if (act === 'board') {
            if (self.boarded) self.tryExit(); else self.tryBoard();
            return;
          }
          if (!self.boarded) return;
          /* блок 03 (ночь 21-11): в дуге разворота клики по органам и
             кнопкам молчат - рестарты/пауза не рвут дугу */
          if (self.turnArc) return;
          if (o !== null && organs[o] !== undefined) {
            if (state.phase === 'inspect') { Core.clickInspect(organs[o]); self.syncButtons(); return; }
            if (o === 'organ-header') { Core.clickHeaderLever(); self.syncButtons(); return; }
            return; /* рычаг подачи после осмотра функции не имеет (v0.1) */
          }
          if (act) {
            /* блок 25: в свободной езде рестарт = поле заново,
               остальные кнопки упражнения молчат (итога нет) */
            if (self.freeMode) {
              if (act === 'restart') self.freeResetField();
              return;
            }
            if (act === 'start') { if (Core.clickStart()) self.audio('engine'); }
            else if (act === 'unload') Core.clickUnload();
            else if (act === 'turn') self.tryTurn();   /* блок 03: живая дуга */
            else if (act === 'pause') Core.togglePause();
            else if (act === 'restart') Core.restartFull();
            else if (act === 'checkpoint') Core.restartCheckpoint();
            else if (act === 'exit') Core.clickExit();
            self.syncButtons();
          }
        });
      });
      /* мировая кнопка «РАЗВОРОТ» строится кодом — слушатель отдельно */
      this.turnPanel.addEventListener('click', function () { self.tryTurn(); self.syncButtons(); });
      this.turnPanel.classList.add('clickable');
    },

    /* ---------- кнопки: подсветка активной/неактивной ---------- */
    syncButtons: function () {
      const setBtn = function (id, activeColor, active) {
        const el = document.getElementById(id);
        if (!el) return;
        /* блок 14: цвет - диф по значению (было 6 записей/100 мс) */
        const col = active ? activeColor : '#5a6068';
        if (el._lc === col) return;
        el._lc = col;
        el.setAttribute('color', col);
      };
      setBtn('btnStart', '#35d461', state.checklist >= 3 && !state.engineOn);
      setBtn('btnUnload', '#35d461', Core.inZone() && state.speed < SCENE_CONFIG.unloadSpeedMax && state.tank > 0);
      setBtn('btnPause', '#e3b341', state.paused);
      /* органы осмотра подсвечены по очереди жёлтым */
      const hl = state.phase === 'inspect' && state.checklist < 3 ? state.checklist : -1;
      const mark = function (id, on) {
        const el = document.getElementById(id);
        if (!el) return;
        const col = on ? '#ffe34d' : (id === 'organ-header' ? '#6b4a2f' : (id === 'organ-feed' ? '#565b63' : '#23282e'));
        if (el._lc === col) return;
        el._lc = col;
        el.setAttribute('color', col);
      };
      mark('organ-panel', hl === 0);
      mark('organ-feed', hl === 1);
      mark('organ-header', hl === 2);
    },

    /* ---------- звук: сэмплы (волна А) с синтез-запасом ----------
       Блок 06 (ночь 21-11): синтез сведён на общий ctx three (Г4),
       осциллятор - в шину engine; сэмпл-лупы поднимает mixerTick
       (лениво, при ПУСК), здесь только фолбэк на случай, когда
       дизель-буфер ещё не приехал. Зуммер ключа при ПУСК теперь
       даёт mixerTick (edge engineStarting) - тут его нет. */
    audio: function (kind) {
      try {
        if (!this.ctx) this.ctx = THREE.AudioContext.getContext();
        const ctx = this.ctx;
        if (kind === 'engine') {
          if (this.loops && this.loops.dieselIdle) return;   /* сэмпл-луп в микшере */
          if (this.snd && this.snd.dieselIdle) {             /* буфер готов - луп поднимет mixerTick */
            try { this.mixerTick(); } catch (e) {}
            return;
          }
          if (this.engineOsc) return;            /* синтез уже играет: без дубля */
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.type = 'sawtooth'; osc.frequency.value = 52;
          gain.gain.value = 0.035;
          osc.connect(gain);
          gain.connect(this.sndBuses ? this.sndBuses.engine : ctx.destination);
          osc.start();
          this.engineOsc = osc; this.engineGain = gain;
        } else if (kind === 'beep') {
          if (this.playBeepSample()) return;     /* ассет-бип, иначе синтез */
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.type = 'square'; osc.frequency.value = 880;
          gain.gain.value = 0.05;
          osc.connect(gain);
          gain.connect(this.sndBuses ? this.sndBuses.cab : ctx.destination);
          osc.start(); osc.stop(ctx.currentTime + 0.18);
        }
      } catch (e) { /* без звука демо работает */ }
    },

    /* сценарный прогон: осмотр, пуск, газ, жатка вниз у хлеба */
    autoDriveTick: function (dt) {
      if (!this.ad) this.ad = { t: 0, throttle: false, headerDone: false };
      const ad = this.ad, s = state;
      ad.t += dt;
      if (s.done || s.paused || s.turnStage) return;
      if (s.phase === 'inspect' && s.checklist < 3) {
        if (ad.t > 0.8 + s.checklist * 0.7) Core.clickInspect(s.checklist);
        return;
      }
      if (s.phase === 'inspect' && s.checklist === 3 && !s.engineOn && !s.engineStarting && ad.t > 3.6) {
        if (Core.clickStart()) { this.audio('engine'); }   /* зуммер ключа - mixerTick */
        return;
      }
      if (s.phase === 'ready' && !ad.throttle) {
        ad.throttle = true;
        Core.triggerDownKey(SCENE_CONFIG.workSpeedTarget / SCENE_CONFIG.speedHardCap);
      }
      if (s.phase === 'run' && !s.header && !ad.headerDone && Core.distToGrain() < 8) {
        ad.headerDone = true;
        Core.clickHeaderLever();
      }
    },

    /* ---------- HUD ---------- */
    refs: {},
    ref: function (id) {
      if (!this.refs[id]) this.refs[id] = document.getElementById(id);
      return this.refs[id];
    },
    setText: function (id, val, color) {
      const el = this.ref(id);
      if (!el) return;
      /* фикс волны А: атрибут "value" не пробрасывается в компонент hud-text
         (нет примитивного маппинга), текст HUD не перерисовывался;
         обновляем данные компонента напрямую */
      const comp = el.components && el.components['hud-text'];
      if (!comp) return;
      if (comp.data.value !== val) el.setAttribute('hud-text', { value: val });
      if (color && comp.data.color !== color) el.setAttribute('hud-text', { color: color });
    },
    fmtTime: function (t) {
      const m = Math.floor(t / 60), s = Math.floor(t % 60);
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    },
    /* блок 08 (ночь 21-11): хвост органов ввода в подсказке заезда -
       по платформе. Словари выше (XR_HINT_* / PC_HINT_SUB); осмотр -
       префикс (Core добавляет имя органа). Гулять/дуга/свободная езда
       уже платформо-раздельные (блоки 03/07/25) - сюда не попадают */
    platformHint: function (h) {
      let l1 = h.line1 || '', l2 = h.line2 || '';
      if (this.xrActive) {
        if (l1.indexOf('осмотр: кликни подсвеченный орган') === 0)
          l1 = 'осмотр: наведи луч на подсвеченный орган';
        if (XR_HINT_L1[l1]) l1 = XR_HINT_L1[l1];
        if (XR_HINT_L2[l2]) l2 = XR_HINT_L2[l2];
      } else {
        if (l1.indexOf('осмотр: кликни подсвеченный орган') === 0) {
          /* орган уже назван в строке осмотра hudInspect с галочками -
             хвост «или клик мышью» короче */
          l2 = 'клавиши 1 / 2 / 3 или клик мышью';
        }
        for (let i = 0; i < PC_HINT_SUB.length; i++) {
          if (l1 === PC_HINT_SUB[i][0]) l1 = PC_HINT_SUB[i][1];
          if (l2 === PC_HINT_SUB[i][0]) l2 = PC_HINT_SUB[i][1];
        }
      }
      return { color: h.color, line1: l1, line2: l2 };
    },

    updateHUD: function () {
      const C = SCENE_CONFIG, s = state;
      /* блок 25: скорость - ход свободной машины (у Core на нуле) */
      const spd = (this.freeMode && this.free) ? this.free.speed : s.speed;
      const kmh = spd * 3.6;
      const spdCol = spd <= C.workSpeedTarget + 0.01 ? '#57d95f' :
                     (spd <= C.err2SpeedMin ? '#e3b341' : '#f85149');
      /* блок 07: скорость в км/ч, компактная ячейка нижней полосы HUD */
      this.setText('hudSpeed', kmh.toFixed(1).replace('.', ',') + ' км/ч', spdCol);

      /* таймер до ошибки: только выше 2,5 м/с; блок 25: ошибок нет */
      if (!this.freeMode && spd > C.err2SpeedMin && !s.err2Active) {
        const left = Math.max(1, Math.ceil(C.err2HoldSec - s.err2HoldT));
        this.setText('hudErr2', 'до ошибки: ' + left, '#f85149');
      } else this.setText('hudErr2', '');

      /* блок 07: статус жатки цветом - вниз (рабочая) зелёным,
         вверх (транспорт) серым */
      this.setText('hudHeader', s.header ? 'жатка: вниз' : 'жатка: вверх',
                    s.header ? '#57d95f' : '#9aa4b5');
      const tankCol = s.tank >= 100 ? '#e3b341' : '#cfd6e4';
      /* блок 07: бункер в % и тоннах (ёмкость CTS ~6 т, визуальный слой);
         бар жёлтый лежит прямо на тёмной полосе HUD. Блок 08: тонны
         округлены (строка короче - ячейки сжаты под полосу 1,62) */
      this.setText('hudTank', 'бункер ' + Math.round(s.tank) + ' % · ' +
                    Math.round(s.tank * 0.06) + ' т', tankCol);
      const bar = this.ref('hudTankBar');
      if (bar) {
        const bw = Math.max(0.004, 0.24 * s.tank / 100);
        /* блок 14: бары - диф по значению, в покое 0 записей */
        if (Math.abs(bw - (this._tankBarW === undefined ? -1 : this._tankBarW)) > 1e-4) {
          this._tankBarW = bw;
          bar.setAttribute('width', bw);
          bar.setAttribute('position', { x: -0.22 + bw / 2, y: 3.055, z: -2.305 });
        }
      }
      const lossCol = s.losses > 10 ? '#f85149' : (s.losses > 5 ? '#e3b341' : '#cfd6e4');
      this.setText('hudLoss', 'потери ' + Math.round(s.losses) + ' %', lossCol);
      /* блок 07: счётчик + остаток допуска зачётного профиля (ТЗ раздел 9:
         0 ошибок типов 1-2, не больше одной из 3-7); слово последней ошибки
         показывают красные строки подсказок и итоговый экран */
      let n12 = 0, n37 = 0;
      (s.errorLog || []).forEach(function (e) {
        if (e.type === 1 || e.type === 2) n12++; else if (e.type >= 3) n37++;
      });
      const allowed = n12 > 0 ? 0 : Math.max(0, 1 - n37);
      const errCol = s.errors === 0 ? '#cfd6e4' : (allowed > 0 ? '#e3b341' : '#f85149');
      /* блок 08: «допустимо» -> «доп.» - полная ширина строки не
         влезала в сжатую полосу (замер DejaVu: 0,475 м); слово целиком
         остаётся на итоговой панели */
      this.setText('hudErr', 'ошибки ' + s.errors + ' · доп. ' + allowed, errCol);
      this.setText('hudTime', this.fmtTime(s.time));

      /* блок 07: прогресс «полоса N из 2 · P/T м» + бар полосы заезда;
         после хлеба на полосе 2 - зона выгрузки */
      const F = Core.stripF();
      const T = Math.max(1, Math.round(BOUNDS.cutEndF - BOUNDS.cutStartF));
      let prog, frac;
      /* блок 25: полос упражнения нет - живёт счёт среза (стерня
         копится честно, обе полосы); бар полосы показывает его же */
      if (this.freeMode) {
        const tot = this.freeCut ? this.freeCut[1].length + this.freeCut[2].length : 80;
        const pct = Math.round((this.freeCutN || 0) / tot * 100);
        prog = 'свободная езда · срез ' + pct + ' %';
        frac = Math.min(1, (this.freeCutN || 0) / tot);
      } else if (s.done) {
        prog = 'заезд завершён'; frac = 1;
      } else if (s.strip === 2 && F >= BOUNDS.cutEndF) {
        const dz = Math.max(0, Math.round(Core.distToZone()));
        prog = dz > 0 ? 'до зоны выгрузки ' + dz + ' м' : 'в зоне выгрузки';
        frac = 1;
      } else if (s.strip === 1 && F >= BOUNDS.cutEndF) {
        prog = 'полоса 1 из 2 · ' + T + '/' + T + ' м'; frac = 1;
      } else {
        const passed = Math.round(Math.min(T, Math.max(0, F - BOUNDS.cutStartF)));
        prog = 'полоса ' + s.strip + ' из ' + C.stripsTotal + ' · ' + passed + '/' + T + ' м';
        frac = Math.min(1, Math.max(0,
          (F - BOUNDS.cutStartF) / (BOUNDS.cutEndF - BOUNDS.cutStartF)));
      }
      /* блок 03 (ночь 21-11): в дуге разворота строка прогресса
         показывает саму дугу */
      if (this.turnArc) prog = 'полоса 1 из 2 · разворот ' +
        Math.round(this.turnArc.a * 100 / Math.PI) + ' %';
      this.setText('hudProgress', prog);
      const pb = this.ref('hudProgBar');
      if (pb) {
        const pw = Math.max(0.004, 0.54 * frac);
        /* блок 14: диф по значению */
        if (Math.abs(pw - (this._progBarW === undefined ? -1 : this._progBarW)) > 1e-4) {
          this._progBarW = pw;
          pb.setAttribute('width', pw);
          pb.setAttribute('position', { x: 0.075 + pw / 2, y: 3.055, z: -2.305 });
        }
      }

      /* блок 07: на итоговом экране полоса данных скрыта целиком -
         панель итога занимает кадр, дублирующие строки поверх неё
         не висят; рестарты F/K/X снимают state.done и полоса
         возвращается (Core не тронут, это только видимость слоя) */
      const stripVis = !s.done;
      /* блок 14: массовое visible - диф по значению (было 11 записей
         каждые 100 мс безусловно) */
      if (this._stripVis !== stripVis) {
        this._stripVis = stripVis;
        const stripIds = ['hudStrip', 'hudSpeed', 'hudHeader', 'hudTank',
          'hudTankBar', 'hudLoss', 'hudErr', 'hudProgress', 'hudProgBar',
          'hudTime', 'hudErr2'];
        for (let i = 0; i < stripIds.length; i++) {
          const el = this.ref(stripIds[i]);
          if (el) el.setAttribute('visible', stripVis);
        }
      }
      /* блок 25: в свободной езде ячейки упражнения пусты по смыслу
         (бункер не растёт, ошибок/времени нет) - скрываем ПОСЛЕ
         дифа stripVis (иначе он перезажигает их на первом проходе);
         остаются скорость, жатка и счёт среза */
      if (this.freeMode && !this._freeHud) {
        this._freeHud = true;
        const freeHide = ['hudTank', 'hudTankBar', 'hudLoss', 'hudErr', 'hudTime'];
        for (let i = 0; i < freeHide.length; i++) {
          const el = this.ref(freeHide[i]);
          if (el) el.setAttribute('visible', false);
        }
      }

      /* осмотр: только блок А */
      const insp = this.ref('hudInspect');
      if (insp) {
        const inspVis = s.phase === 'inspect' && this.boarded;
        if (this._inspVis !== inspVis) {   /* блок 14: диф по значению */
          this._inspVis = inspVis;
          insp.setAttribute('visible', inspVis);
        }
        if (s.phase === 'inspect') {
          const m = function (i) { return s.checklist > i ? '[x] ' : '[ ] '; };
          this.setText('hudInspect',
            'осмотр: ' + m(0) + 'панель  ' + m(1) + 'рычаг подачи  ' + m(2) + 'рычаг жатки');
        }
      }

      /* подсказки: центр, 2 строки; при свежей ошибке 7 — ярче */
      let h = Core.hint;
      /* блок 03 (ночь 21-11): в дуге разворота - своя подсказка по
         платформе (шлем - свои кнопки); тексты Core про объезд камня
         говорят про СТАРЫЕ клавиши A/D (Core не тронут) - на экране
         показываем новую карту стрелок */
      if (this.turnArc) {
        /* блок 22: дуга на машине - ведём курсанта к отметке заворота
           (z = O2z), у отметки - руль, в свинге - процент дуги, в хвосте
           - «доехать» либо «отмотать D» (см. arcTick) */
        const A = this.turnArc, mp = this.machinePos;
        let l1, l2;
        if (A.a >= Math.PI - 1e-4) {
          if ((WORLD2.o2z - mp.z) > 0.01) {
            l1 = 'разворот: доехать до полосы ' + Math.max(0, Math.round(WORLD2.o2z - mp.z)) + ' м (газ)';
            l2 = 'руль прямо (A/D отпустить) и газ (W)';
          } else {
            l1 = 'разворот: проскочил отметку - держи D';
            l2 = 'отмотай дугу и заверши позже, либо жди: страховой слеп через ' + Math.max(0, Math.ceil(6 - (A.stallT || 0))) + ' с';
          }
        } else if (A.a <= 0.02 && mp.z > WORLD2.o2z) {
          l1 = 'разворот: проедь прямо ' + Math.max(0, Math.round(mp.z - WORLD2.o2z)) + ' м до отметки';
          l2 = this.xrActive ? 'потом левый стик влево и курок' : 'потом руль влево (A) и газ (W)';
        } else {
          l1 = this.xrActive ? 'разворот: левый стик влево и курок' : 'разворот: руль влево (A) и газ (W)';
          l2 = 'дуга ' + Math.round(A.a * 100 / Math.PI) + ' % · ' +
            (this.xrActive ? 'стик вправо отматывает' : 'D отматывает назад');
        }
        h = { color: 'yellow', line1: l1, line2: l2 };
      } else if (this.freeMode && this.boarded && !s.done) {
        /* блок 25: подсказка свободной езды по платформе - без
           подшагов упражнения; DOM в шлеме невидим, текст только 3D */
        h = this.xrActive ?
          { color: 'yellow', line1: 'Свободная езда: курок - газ, левый стик - руль',
            line2: 'жатка: кнопка A или тумблер · Y - выход' } :
          { color: 'yellow', line1: 'Свободная езда: W/S газ · A/D руль',
            line2: 'H - жатка · E - выход · F - поле заново' };
      } else {
        /* блок 08 (ночь 21-11, ТЗ-HUD 4.1/4.2): хвост органов ввода в
           подсказке заезда - по платформе. Core.hint платформо-нейтрален
           (субъект действия), клавишные хвосты пишет визуальный слой:
           ПК - рабочие клавиши, шлем - курки/стики/луч; дублирование
           «правый триггер (клавиша W)» в одной строке исчезает */
        h = this.platformHint(h);
      }
      /* блок 05: до посадки - одна подсказка про посадку (осмотр
         Core уже в inspect, его подсказки включаются после посадки).
         Блок 07: после выхода из кабины (walkMode) - тексты прогулки
         по платформе; DOM в шлеме невидим - вся подсказка здесь */
      if (!this.boarded && !s.done) {
        const wk = this.walkMode;
        if (wk) {
          h = this.xrActive ?
            { color: 'yellow', line1: 'Прогулка: левый стик - ход',
              line2: 'поворот - правый стик · в кабину: метка, триггер или Y' } :
            { color: 'yellow', line1: 'Прогулка: WASD + мышь',
              line2: 'в кабину: жёлтая метка у двери, E или подход' };
        } else {
          h = { color: 'yellow', line1: 'Подойди и заберись в кабину',
                line2: 'жёлтая метка у двери: клик/E или подойди к лестнице' };
        }
        /* head-locked плашка: снаружи видна всегда, гасим по посадке
           и на время анимаций входа/выхода; блок 14: диф по значению */
        const bhVis = !this.boarding && !this.exiting;
        if (this.boardHint && this._bhVis !== bhVis) {
          this._bhVis = bhVis;
          this.boardHint.setAttribute('visible', bhVis);
        }
        /* блок 07: строки плашки - по режиму и платформе (кэш-диф) */
        const bkey = wk ? (this.xrActive ? 'wx' : 'wp') : 'pre';
        if (this._bhKey !== bkey) {
          this._bhKey = bkey;
          const t = bkey === 'wx' ?
              ['Прогулка: левый стик - ход', 'поворот - правый · у метки триггер/Y'] :
            bkey === 'wp' ?
              ['Прогулка: WASD + мышь', 'в кабину: метка у двери, E'] :
              ['Подойди и заберись в кабину', 'жёлтая метка у двери: клик/E или подход'];
          this.setText('boardHintL1', t[0], '#ffe34d');
          this.setText('boardHintL2', t[1], '#c8cfd8');
        }
      } else if (this.boardHint && this._bhVis !== false) {
        this._bhVis = false;
        this.boardHint.setAttribute('visible', false);
      }
      /* блок 08: карточка управления при старте - только своя
         платформа (ПК - DOM, шлем - 3D), только до первой посадки:
         гейты walkMode/exiting держат её от возврата после выхода
         из кабины (B07), cardClosed - «понятно»/клавиша, рестарты
         F/K не возвращают (boarded вне Core-state). Блок 14: диф */
      const cardVis = !this.boarded && !this.autodrive && !this.cardClosed &&
                      !this.xrActive && !this.walkMode && !this.exiting &&
                      !s.done;
      if (this._cardVis !== cardVis) {
        this._cardVis = cardVis;
        if (this.cardEl) this.cardEl.style.display = cardVis ? 'block' : 'none';
      }
      const vrVis = !this.boarded && this.xrActive &&
                    !this.walkMode && !this.exiting && !s.done;
      if (this._vrVis !== vrVis) {
        this._vrVis = vrVis;
        if (this.vrCard) {
          this.vrCard.setAttribute('visible', vrVis);
          /* плашка посадки уезжает вниз при показе карточки (нет
             наезда), возвращается на место при гашении */
          if (this.boardHint)
            this.boardHint.object3D.position.y = vrVis ? -0.92 : -0.52;
        }
      }
      const cols = { red: '#f85149', yellow: '#e3b341', grey: '#c8cfd8' };
      const err7Fresh = state.err7LastT !== null && (state.time - state.err7LastT) < 2;
      const c1 = err7Fresh && h.color === 'red' ? '#ff7b72' : (cols[h.color] || '#c8cfd8');
      /* волна Б: полупрозрачная плашка под подсказками — видна только с текстом;
         блок 07: на итоговом экране подсказки погашены (панель итога сама
         говорит, что делать, кнопки подписаны) */
      const hp = this.ref('hintPlate');
      if (hp) {
        /* блок 14: диф по значению */
        const hpVis = !!h.line1 && !s.done;
        if (this._hpVis !== hpVis) {
          this._hpVis = hpVis;
          hp.setAttribute('visible', hpVis);
        }
      }
      if (h.line1 && !s.done) {
        this.setText('hint1', h.line1, c1);
        this.setText('hint2', h.line2, cols[h.color]);
      } else {
        this.setText('hint1', '');
        this.setText('hint2', '');
      }

      /* красная/жёлтая рамки */
      const redOn = s.err1Active || s.err2Active || (s.err1FrameT > 0) ||
                    (s.err6Active && !Core.inZone() && s.tank > C.tankResiduePercent) || s.rockStop;
      const yelOn = !redOn && s.strip === 2 && Core.rockAhead() <= C.rockWarnDist &&
                    Core.rockAhead() > -1 && Core.rockInCourse() && !s.rockPassed;
      this.setFrame('redFrame', redOn, true);
      this.setFrame('yellowFrame', yelOn, false);

      /* стрелка объезда камня */
      const arrow = this.ref('rockArrow');
      if (arrow) {
        /* блок 14: диф по значению */
        if (s.rockStop) {
          const left = s.lateral > 0;
          if (arrow._f14v !== true) {
            arrow._f14v = true;
            arrow.setAttribute('visible', true);
          }
          const rz = left ? 90 : -90;
          if (arrow._f14r !== rz) {
            arrow._f14r = rz;
            arrow.setAttribute('rotation', { x: 0, y: 0, z: rz });
          }
        } else if (arrow._f14v !== false) {
          arrow._f14v = false;
          arrow.setAttribute('visible', false);
        }
      }

      /* мировая кнопка «РАЗВОРОТ»: появляется у конца полосы;
         блок 03: в дуге табличка спрятана (мир вращается) */
      if (this.turnPanel) {
        /* блок 14: диф по значению */
        const tpVis = Core.turnAvailable() && !this.turnArc;
        if (this._tpVis !== tpVis) {
          this._tpVis = tpVis;
          this.turnPanel.setAttribute('visible', tpVis);
        }
      }
      /* зона выгрузки: кольцо ярче при ошибке 6 */
      if (this.zoneRing) {
        /* блок 14: цвет/прозрачность кольца - диф по состоянию */
        const ringErr = s.err6Active && !Core.inZone();
        if (this._ringErr !== ringErr) {
          this._ringErr = ringErr;
          this.zoneRing.setAttribute('opacity', ringErr ? 1 : 0.75);
          this.zoneRing.setAttribute('color', ringErr ? '#ff6a5e' : '#ffd23f');
        }
      }
      /* итоговый экран */
      this.updateFinal();
      /* живая диагностика для headless-проверки (--dump-dom);
         блок 14: диф по строке (t меняется раз в секунду,
         драйверы читают текущее значение как раньше) */
      const dg = this.ref('diagnostics');
      if (dg) {
        const dval = 't=' + Math.round(s.time) + ' v=' + s.speed.toFixed(1) +
                        ' cl=' + s.checklist + ' eng=' + (s.engineOn ? 1 : 0) +
                        ' F=' + Math.round(Core.stripF()) + ' ad=' + (this.autodrive ? 1 : 0) +
                        ' bd=' + (this.boarded ? 1 : 0) +   /* блок 05 */
                        ' wk=' + (this.walkMode ? 1 : 0) +   /* блок 07: прогулка */
                        ' xt=' + (this.exiting ? 1 : 0) +    /* блок 07: анимация выхода */
                        ' au=' + (this.snd ? this.snd.loaded : 0) +
                        ' cut=' + (this.cutSnd && this.cutSnd.isPlaying ? 1 : 0) +   /* блок 08 */
                        ' ex=' + (this.examOpenFlag ? 1 : 0) +                     /* блок 09 */
                        ' qs=' + (this.examScore === null ? -1 : this.examScore) +   /* блок 09 */
                        ' ta=' + (this.turnArc ? Math.round(this.turnArc.a * 180 / Math.PI) : -1) +  /* блок 03: дуга, градусы */
                        ' fm=' + (this.freeMode ? 1 : 0) +   /* блок 25: свободная езда */
                        ' fs=' + (this.free ? this.free.speed.toFixed(1) : -1) +   /* блок 25: ход свободной машины */
                        ' cd=' + (this._cardVis ? 1 : 0) +   /* блок 08: карточка ПК */
                        ' vc=' + (this._vrVis ? 1 : 0) +     /* блок 08: карточка шлема */
                        ' ft=' + (FOOT_SOUND_ENABLED ? 1 : 0);  /* блок 31: шина ходьбы (0 = вырублена флагом) */
        if (this._dgVal !== dval) {
          this._dgVal = dval;
          dg.setAttribute('value', dval);
        }
      }
    },
    setFrame: function (id, on, blink) {
      const fr = this.ref(id);
      if (!fr) return;
      /* блок 14: диф по значению; мигание активной ошибки пишет
         только на флип фазы (2,5/с вместо 10 Гц) */
      if (!on) {
        if (fr._f14v !== false) { fr._f14v = false; fr.setAttribute('visible', false); }
        return;
      }
      if (blink) {
        const v = Math.floor(state.time * 2.5) % 2 === 0;
        if (fr._f14v !== v) { fr._f14v = v; fr.setAttribute('visible', v); }
        return;
      }
      if (fr._f14v !== true) { fr._f14v = true; fr.setAttribute('visible', true); }
    },

    updateFinal: function () {
      const fs = this.ref('finalScreen');
      if (!fs) return;
      /* блок 14: диф по значению */
      if (this._fsVis !== !!state.done) {
        this._fsVis = !!state.done;
        fs.setAttribute('visible', state.done);
      }
      if (!state.done) {
        /* блок 09: рестарт снял итог - зачёт закрываем, таб прячем */
        if (this.examAutoShown) { this.examAutoShown = false; this.examOpen(false); }
        if (this.examTabEl) this.examTabEl.style.display = 'none';
        return;
      }
      const s = state, sum = s.summary || {};
      const title = s.doneFail ? 'ЗАЕЗД НЕ ЗАСЧИТАН: ЗЕРНО В БУНКЕРЕ' :
        (s.doneReason === 'unloaded' ? 'ЗАЕЗД ВЫПОЛНЕН' : 'ЗАЕЗД ПРЕРВАН');
      /* блок 08 (Д5 из ТЗ-HUD): «ПРЕРВАН» жёлтым - курсант отличал
         «нормально закончил» (зелёный) от «вышел на середине» раньше
         не мог: оба красились одним зелёным #57d95f */
      const titleCol = s.doneFail ? '#f85149' :
        (s.doneReason === 'unloaded' ? '#57d95f' : '#e3b341');
      this.setText('finalTitle', title, titleCol);
      const words = s.errorLog.map(function (e) { return e.word; });
      const uniq = words.filter(function (w, i) { return words.indexOf(w) === i; });
      const yn = function (b) { return b ? 'да' : 'нет'; };
      this.setText('finalStats',
        'время: ' + this.fmtTime(s.time) +
        '\nбункер: ' + Math.round(s.tank) + ' %' +
        '\nпотери: ' + Math.round(s.losses) + ' %' +
        '\nошибки: ' + s.errors + (uniq.length ? ' - ' + uniq.join('; ') : '') +
        '\n\nконтрольные действия:' +
        '\nосмотр и пуск: ' + yn(s.marks.m1) +
        '\nжатка опущена до входа в хлеб: ' + yn(s.marks.m2) +
        '\nскорость без потерь: ' + yn(s.marks.m3) +
        '\nвыгрузка в прицеп: ' + yn(s.marks.m4));
      this.setText('finalProfile', 'профиль зачётной попытки: ' + (s.profile || 'нет'),
        s.profile === 'да' ? '#57d95f' : '#f85149');
      /* блок 09: строка мини-зачёта на панели итога - свободная строка
         между профилем и кредитами (раскладка блока 07); до первой
         проверки - подсказка про Q, после - результат с порогом 4/5.
         Блок 18 (ночь 21-11): при EXAM_ENABLED=false строка и таб не
         показываются (зачёт временно выключен); возврат флагом сам
         восстановит видимость (visible-диф ниже) */
      const feExam = this.ref('finalExam');
      if (EXAM_ENABLED) {
        const took = this.examScore !== null;
        this.setText('finalExam',
          took ? 'мини-зачёт: ' + this.examScore + '/5 · ' +
                 (this.examScore >= 4 ? 'сдан' : 'не сдан')
               : 'мини-зачёт: не пройден (Q)',
          took ? (this.examScore >= 4 ? '#57d95f' : '#f85149') : '#9aa4b5');
        if (feExam && feExam.getAttribute('visible') === false) {
          feExam.setAttribute('visible', true);   /* блок 18: возврат флагом */
        }
        /* таб-кнопка повторного входа: на любом итоговом экране при
           закрытом оверлее (для тача - клавиатуры в 2D-режиме нет) */
        if (this.examTabEl) {
          this.examTabEl.style.display = this.examOpenFlag ? 'none' : 'block';
        }
      } else {
        if (feExam && feExam.getAttribute('visible') !== false) {
          feExam.setAttribute('visible', false);   /* блок 18: строка скрыта */
        }
        if (this.examTabEl && this.examTabEl.style.display !== 'none') {
          this.examTabEl.style.display = 'none';   /* блок 18: таб скрыт */
        }
      }
      /* автопоказ зачёта после итога заезда: «выполнен» или «не
         засчитан» (ошибка 3); «Выход» (заезд прерван) сам не
         открывает - только Q/таб; блок 18: гейт EXAM_ENABLED */
      if (EXAM_ENABLED && !this.examAutoShown &&
          (s.doneFail || s.doneReason === 'unloaded')) {
        this.examAutoShown = true;
        this.examOpen(true);
      }
    },

    /* ---------- основной tick ---------- */
    tick: function (t, dtms) {
      let dt = Math.min(0.1, dtms / 1000);
      if (this.speedup > 1) dt = Math.min(0.5, dt * this.speedup);  /* только тест */
      if (this.autodrive) this.autoDriveTick(dt);
      this.pollXR();
      /* ультра-фикс 21.11 (телефон: «полный экран -> проваливаюсь под
         текстуры»): A-Frame на телефоне влетает в «VR-режим» БЕЗ
         XR-сессии - высотные правки v0.44 для него НЕ действуют.
         xrFloor = только настоящая immersive-сессия (шлем) */
      this.xrFloor = !!(this.xrActive && this.el.xrSession);
      /* быстрый-фикс XR 21.11: в шлеме rig держится на ПОЛУ контекста
         (сидя 1,9 = пол кабины, прогулка 0 = земля) - local-floor сам
         добавляет реальную высоту головы; вне сессии гейт выключен */
      if (this.xrFloor && this.rig && !this.boarding && !this.exiting) {
        const ty = this.boarded ? 1.9 : 0;
        const rp = this.rig.object3D.position;
        if (Math.abs(rp.y - ty) > 0.002) rp.y += (ty - rp.y) * Math.min(1, 8 * dt);
      }
      /* блок 05: посадка/шаг - визуальные фазы, Core не задеты.
         Блок 07: выход - зеркальная фаза, дальше прогулка - на
         десктопе WASD (walkPreBoard), в шлеме - стики (walkXR);
         Core-гейты в прогулке закрыты флагом boarded (как до посадки) */
      if (this.boarding) this.boardingTick(dt);
      else if (this.exiting) this.exitTick(dt);
      else if (!this.boarded && !state.done) {
        if (this.xrActive) this.walkXR(dt);
        else this.walkPreBoard(dt);
      }
      /* блок 06: анимации тумблеров/ручек/гидроручки - визуальный слой */
      if (this.togs) this.animTick(dt);
      Core.tick(dt);
      if (this.wheatTime) this.wheatTime.value += dt;   /* волна Б: ход ветра, матрицы не трогаем */
      /* блок 09: амплитуда ветра от скорости машины + порывы gust
         (ТЗ-детали-жизни п.5): 0,14 * (0,7 + 0,18*speed + 0,4*gust),
         gust = 0,5+0,5*sin(uTime*0,23), потолок 0,22 */
      if (this.wheatAmp) {
        const wsp = state.speed || 0;
        const gust = 0.5 + 0.5 * Math.sin(this.wheatTime.value * 0.23);
        this.wheatAmp.value = Math.min(0.22,
          0.14 * (0.7 + 0.18 * wsp + 0.4 * gust));
      }
      this.birdTick();   /* блок 15: лёгкий дрейф птиц-спрайтов у лесополос */

      /* блок 20: комбайн - объект мира. Дорожка «мир едет под стоящей
         машиной» удалена: руль даёт visYaw (steerTick), placeMachine
         ставит позицию/heading одним write; #field навсегда в (0,0,0).
         Блок 22: живая дуга разворота ведёт машину сама (arcTick),
         после конца дуги turnHold держит кадр с O2 до релейаута Core */
      this.steerTick(dt);
      if (this.turnHold && !state.turnStage) this.turnHold = false;
      if (this.turnArc) this.arcTick(dt);
      else if (this.freeMode) this.freeTick(dt);   /* блок 25: своб. езда */
      else this.placeMachine();

      /* блок 20: купол неба едет за камерой (мир статичен, машина
         уезжает до ~-260 м - фиксированный купол уводил бы солнце от
         линии тумана); поиск меша один раз, дальше 2 write за тик */
      if (!this.dome) {
        if ((this.domeTry || 0) < 240) {
          this.domeTry = (this.domeTry || 0) + 1;
          const self = this;
          this.el.object3D.traverse(function (o) {
            if (o.name === 'skyDome') self.dome = o;
          });
        }
      }
      if (this.dome && this.camEl) {
        this.camEl.object3D.getWorldPosition(this._v3);
        this.dome.position.set(this._v3.x, 0, this._v3.z);
      }

      /* блок 24: солнце с тенью едет за машиной - свет и таргет в
         мировых, тугая shadow-камера +-25 м вокруг машины всегда */
      if (this.sunLight) {
        const mp = this.machinePos;
        const sd = this.SUN_DIR;
        this.sunLight.position.set(mp.x + sd.x * 100, sd.y * 100, mp.z + sd.z * 100);
        this.sunLight.target.position.set(mp.x, 0, mp.z);
        this.sunLight.target.updateMatrixWorld();
      }

      /* стрела выгрузки, поток зерна (частицы) и зерно в прицепе -
         блок 20: мировые координаты. Дуга шнека идёт от бункера
         выбранной модели (streamFrom, локальные координаты машины,
         разворот по heading) к прицепу на его стороне (trailerWorld,
         константа мира). Блок 21: у JD стрела стартует из СРЕЗА
         РУКАВА прокси-шнека (auger.sleeveEnd). Блок 27: зерно
         показываем ТОЛЬКО после ПОЛНОГО разворота+выдвижения
         (t >= 0.99, ТЗ: «зерно льётся из конца ПОСЛЕ разворота») -
         не из воздуха на середине дуги; модели без механики -
         прежний streamFrom */
      const aug = this.auger;
      if (state.unloadActive && state.speed <= SCENE_CONFIG.unloadSpeedMax &&
          (!aug || aug.t > 0.99)) {
        /* блок 14: visible - кэш-диф (драйверы приёмки читают
           getAttribute('visible')); позиция/длина/кватернион - прямо в
           object3D; векторы переиспользуемые, 0 аллокаций на кадр.
           Длина цилиндра - через mesh.scale.y = len/4 (базовая высота
           геометрии 4): геометрия больше НЕ пересобирается каждый кадр */
        if (this._gsVis !== true) {
          this._gsVis = true;
          this.grainStream.setAttribute('visible', true);
        }
        const hb = (state.strip === 1) ? 0 : Math.PI;
        const ch = Math.cos(hb), sh = Math.sin(hb);
        const sf = aug ? aug.sleeveEnd : this.M.streamFrom;
        const from = this._gsFrom, to = this._gsTo, dir = this._gsDir;
        from.x = this.machinePos.x + sf[0] * ch + sf[2] * sh;
        from.y = sf[1];
        from.z = this.machinePos.z - sf[0] * sh + sf[2] * ch;
        to.x = this.trailerWorld.x; to.y = this.trailerWorld.y; to.z = this.trailerWorld.z;
        dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
        const len = dir.length();
        const o = this.grainStream.object3D;
        o.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
        const gsMesh = this._gsMesh || (this._gsMesh = this.grainStream.getObject3D('mesh'));
        if (gsMesh) gsMesh.scale.y = len / 4;
        o.quaternion.setFromUnitVectors(this._gsUp, dir.normalize());
        this.updateGrain(dt, from, to);
      } else {
        if (this._gsVis !== false) {
          this._gsVis = false;
          this.grainStream.setAttribute('visible', false);
        }
        this.updateGrain(dt, null, null);
      }
      const gIT = this.grainInTrailer;
      if (gIT) {
        /* блок 23: уровень зерна - аккумулятор фактического слива в
           визуальном слое (tank только читается, Core не тронут).
           Прежняя формула 1 - tank/100 при tank=0 показывала ПОЛНЫЙ
           кузов на живом ПК-кадре; теперь пустой на старте каждой
           попытки (attempt) и наполняется только пока идёт выгрузка;
           К-рестарт внутри одной попытки честно копит (cap 100) */
        if (state.attempt !== this._gitA) {
          this._gitA = state.attempt;
          this._gitFill = 0; this._gitTank = state.tank;
        }
        /* tank убывает ТОЛЬКО сливом выгрузки (жатва растит, рестарты
           закрыты attempt-веткой выше, К-чекпоинт танку не убавляет):
           детекция убывания ловит каждый тик слива, включая последний,
           который флаг unloadActive пропускал (98,75 вместо 100) */
        if (state.tank < this._gitTank) {
          this._gitFill = Math.min(100, (this._gitFill || 0) +
            (this._gitTank - state.tank));
        }
        this._gitTank = state.tank;
        const gPart = Math.min(1, (this._gitFill || 0) / 100);
        if (gPart > 0.004) {
          if (this._gitVis !== true) {
            this._gitVis = true;
            gIT.setAttribute('visible', true);
          }
          /* блок 14: scale/position прямо в object3D (без строк и
             парса); блок 23: пол кузова y 0.97, борта до 1.74 - низ
             бокса фиксирован, рост вверх от пола */
          gIT.object3D.scale.set(1, Math.max(0.06, gPart), 1);
          gIT.object3D.position.set(this.trailerWorld.x, 0.97 + 0.385 * gPart,
            this.trailerWorld.z);
        } else if (this._gitVis !== false) {
          this._gitVis = false;
          gIT.setAttribute('visible', false);
        }
      }

      /* срез хлеба: сегмент прячется, только если он пересёк линию среза
         с опущенной жаткой на ходу; иначе виден несрезанный хлеб (непрокос).
         Блок 22: сегменты входа (hideF < cutStartF) срезаются тем же
         событием - жатка опущена на ходу, комбайн физически прошёл над
         ними; раньше «стоячий хлеб» на входе не бросался в глаза, со
         стернёй контраст виден. Пул ближних пучков уже считал их
         срезанными (nearReseed исключает по голому hideF). Core не
         тронут: его окно жатвы/ошибок считает только он сам */
      const F = Core.stripF();
      const rows = state.strip === 1 ? this.rows1 : this.rows2;
      /* блок 25: в свободной езде гейт резки - cutGate (фронт над
         хлебом); цикл cutIdx спит (F=0, первый hideF 10,55 > 0 -
         цикл останавливается на первом сегменте), срезом владеет
         freeCutSweep */
      const cutNow = this.cutGate();
      const cutPass = cutNow ||
        (state.header && state.speed > SCENE_CONFIG.err1SpeedMin);
      this.updateDust(dt, cutNow);   /* пыль за жаткой — только при резке */
      this.updateStraw(dt, cutNow);  /* блок 09: полова/солома за соломотрясом */
      this.reelTick(dt);   /* блок 15: мотовило - крутится при резке, гейт как у пыли */
      this.mechTick(dt);   /* блок 21: колёса/наклон жатки/шнек */
      if ((this.cutStrip || 0) !== state.strip) { this.cutIdx = 0; this.cutStrip = state.strip; }
      while (this.cutIdx < rows.length) {
        const row = rows[this.cutIdx];
        if (row.hideF > F) break;
        if (cutPass) {
          this.rowHide(state.strip, this.cutIdx);   /* блок 22: сегмент оседает стернёй */
          this.hideWheatRow(state.strip, this.cutIdx);   /* волна Б: пучки гаснут вместе с сегментом */
        }
        this.cutIdx++;
      }

      /* блок 02: пересев окна ближних GLB-инстансов — раз в 2,5 м хода
         или при смене полосы (только по событию, не в каждом кадре);
         блок 25: в свободной езде окно ведёт freeTick/freeReseed */
      if (this.freeMode) {
        /* окно - вокруг машины, триггер в freeTick */
      } else if (this.near && this.near.built &&
          (state.strip !== this.near.seedStrip || Math.abs(F - this.near.seedF) >= 2.5)) {
        this.nearReseed(state.strip, F);
      }

      /* двигатель: звук и стрелка прибора */
      if (state.engineOn && this.engineOsc) {
        try { this.engineOsc.frequency.value = 48 + state.speed * 14 +
          (this.togState ? this.togState.rpm * 3 : 0); } catch (e) {}
      }
      /* сэмпл-двигатель: тон растёт со скоростью (1,0 на холостых -> 1,3 на 2 м/с);
         блок 06 (ночь 21-11): тон дизеля считает mixerTick
         (холостой + слой нагрузки от газа и хода) */
      const needle = this.ref('gaugeNeedle');
      if (needle && state.engineOn) {
        /* блок 14: стрелка - прямой object3D (градусы -> радианы),
           setAttribute-парс из кадра убран */
        needle.object3D.rotation.set(0, 0,
          THREE.MathUtils.degToRad(-60 + Math.sin(state.time * 6) * 8));
      }

      /* HUD обновляем из tick, но не чаще 10 Гц */
      this.hudT += dt;
      if (this.hudT >= 0.1) {
        this.hudT = 0;
        this.updateHUD();
        this.syncButtons();
        /* блок 06: hover-рейкаст, зеркало Core-состояний, приборка */
        if (this.togs) {
          this.pollHover();
          this.mirrorTick();
          this.clusterTick();
        }
        /* блок 06 (ночь 21-11): микшер - все кривые громкости/тона
           от state + edge-события (зуммер/бипер/гидравлика);
           блок 08: луп среза/мотовила - вторым слоем после него */
        this.mixerTick();
        this.cutTick();
        /* блок 05: пульс жёлтой метки у двери (state.time до старта стоит);
           блок 07: в кабине стоит статичной 0.4, в анимациях входа/выхода
           не пульсирует */
        if (this.boardMarker && !this.boarded && !this.boarding && !this.exiting) {
          this.pulseT += 0.1;
          this.boardMarker.setAttribute('material',
            { opacity: 0.55 + 0.38 * (0.5 + 0.5 * Math.sin(this.pulseT * 3.4)) });
        }
      }

      /* звук на событиях ошибок */
      const errs = state.errorLog.length;
      if ((this.lastErrCount || 0) < errs) {
        this.lastErrCount = errs;
        this.audio('beep');
      }
    }
  });

  /* вызовы событий с клавиатуры, дублирующие триггер XR */
  Core.triggerDownKey = function (frac) {
    if (Core.input.throttleFrac === frac) return;
    const was = Core.input.throttleFrac > 0;
    Core.input.throttleFrac = frac;
    if (!was && frac > 0) Core.triggerDown(frac);
    if (was && frac === 0) Core.triggerUp();
  };
  Core.triggerUpKey = function () {
    if (Core.input.throttleFrac === 0) return;
    Core.input.throttleFrac = 0;
    Core.triggerUp();
  };
} else {
  /* node/тест: триггер напрямую */
  Core.triggerDownKey = function (frac) { Core.triggerDown(frac); };
  Core.triggerUpKey = function () { Core.triggerUp(); };
}

/* выставляем наружу для тестов и отладки в chrome://inspect */
global.HarvestDemo = { SCENE_CONFIG: SCENE_CONFIG, state: state, Core: Core,
                       ERR_WORDS: ERR_WORDS, GEO: GEO, BOUNDS: BOUNDS,
                       COMBINE_MODEL: COMBINE_MODEL, COMBINE_MODELS: COMBINE_MODELS,
                       EXAM_QUESTIONS: EXAM_QUESTIONS };   /* блок 09 */
if (typeof window !== 'undefined' && window.location && window.location.search &&
    window.location.search.indexOf('demo=1') >= 0) {
  Core.demo = true;   /* пустой прогон преподавателя: лог не пишется */
}

})(typeof window !== 'undefined' ? window : globalThis);
