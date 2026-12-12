// Méthode de Médine (Durûs al-lugha al-ʿarabiyya, Dr V. Abdur Rahim) — tome 1, leçon par leçon.
// Fiches récap (rédigées pour Rihal, avec nos propres exemples) et mots de chaque leçon pour les cartes.
// Mot : { a: arabe vocalisé, f: français, i: image (émoji, ou "svg:nom" dessiné ci-dessous ; vide = pas d'image possible),
//         c: phrase arabe à trou (… = le mot), t: sa traduction, p: pluriel }
(function () {
const SVG = {
  desk: '<svg viewBox="0 0 64 64"><rect x="6" y="20" width="52" height="7" rx="2" fill="#b07a45"/><rect x="38" y="27" width="18" height="27" rx="2" fill="#c98f55"/><rect x="41" y="31" width="12" height="7" rx="1.5" fill="#e3b57f"/><rect x="41" y="42" width="12" height="7" rx="1.5" fill="#e3b57f"/><circle cx="47" cy="34.5" r="1.3" fill="#7a5230"/><circle cx="47" cy="45.5" r="1.3" fill="#7a5230"/><rect x="9" y="27" width="5" height="27" rx="2" fill="#a06a3a"/><rect x="18" y="12" width="13" height="8" rx="1" fill="#4a90d9"/><rect x="20" y="10" width="9" height="2.5" fill="#2f6fb3"/></svg>',
  board: '<svg viewBox="0 0 64 64"><rect x="6" y="10" width="52" height="34" rx="3" fill="#8a5a33"/><rect x="9" y="13" width="46" height="28" rx="2" fill="#2e6b4f"/><path d="M15 21h16M15 27h22M15 33h12" stroke="#e8f3ec" stroke-width="2.2" stroke-linecap="round"/><path d="M41 21l8 11" stroke="#e8f3ec" stroke-width="2" stroke-linecap="round"/><rect x="14" y="44" width="36" height="3" rx="1.5" fill="#8a5a33"/><rect x="20" y="47" width="3" height="10" fill="#8a5a33"/><rect x="41" y="47" width="3" height="10" fill="#8a5a33"/></svg>',
  hanky: '<svg viewBox="0 0 64 64"><path d="M12 14h40v36H12z" fill="#fff" stroke="#7fb2e5" stroke-width="3"/><path d="M18 20h28v24H18z" fill="none" stroke="#b9d6f2" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M38 50c4-6 9-9 14-10v10z" fill="#e3effa" stroke="#7fb2e5" stroke-width="2"/><circle cx="24" cy="26" r="3" fill="#f28fb0"/></svg>',
  fridge: '<svg viewBox="0 0 64 64"><rect x="16" y="4" width="32" height="56" rx="5" fill="#eef3f7" stroke="#9fb3c4" stroke-width="2.5"/><path d="M16 24h32" stroke="#9fb3c4" stroke-width="2.5"/><rect x="40" y="11" width="3" height="8" rx="1.5" fill="#7d93a6"/><rect x="40" y="30" width="3" height="14" rx="1.5" fill="#7d93a6"/><circle cx="22" cy="10" r="1.6" fill="#6bb6ff"/></svg>',
  iron: '<svg viewBox="0 0 64 64"><path d="M20 22c0-5 4-8 9-8h15c3 0 5 2 5 4v8" fill="none" stroke="#3b5ea8" stroke-width="4" stroke-linecap="round"/><path d="M8 46c2-12 12-20 28-20h15c3 0 5 2 5 5v15z" fill="#5b8def"/><path d="M8 46h48v5H8z" fill="#c9d3df"/><circle cx="43" cy="37" r="2.6" fill="#ffd166"/><path d="M12 57h8M26 57h8M40 57h8" stroke="#b9c4d1" stroke-width="2" stroke-linecap="round"/></svg>',
  fan: '<svg viewBox="0 0 64 64"><circle cx="32" cy="26" r="20" fill="#e9f2fb" stroke="#8fb0cf" stroke-width="2.5"/><g fill="#5aa0e6"><ellipse cx="32" cy="15" rx="5" ry="9"/><ellipse cx="32" cy="15" rx="5" ry="9" transform="rotate(120 32 26)"/><ellipse cx="32" cy="15" rx="5" ry="9" transform="rotate(240 32 26)"/></g><circle cx="32" cy="26" r="3.5" fill="#2f6fb3"/><rect x="30" y="46" width="4" height="8" fill="#8fb0cf"/><rect x="20" y="54" width="24" height="5" rx="2.5" fill="#8fb0cf"/></svg>',
  mihrab: '<svg viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="50" rx="3" fill="#e6d3b3"/><path d="M18 56V30c0-9 6-16 14-20 8 4 14 11 14 20v26z" fill="#2c7a6b"/><path d="M22 56V31c0-7 4-12 10-15 6 3 10 8 10 15v25z" fill="#3a9a87"/><path d="M8 58h48" stroke="#b89b6e" stroke-width="3"/><circle cx="32" cy="22" r="2" fill="#f2d16b"/></svg>',
  sugar: '<svg viewBox="0 0 64 64"><g stroke="#c2c8d1" stroke-width="1.5" stroke-linejoin="round"><path d="M8 36l12-6 12 6-12 6z" fill="#fff"/><path d="M8 36v14l12 6V42z" fill="#eef1f5"/><path d="M32 36v14l-12 6V42z" fill="#dde2e9"/><path d="M30 24l12-6 12 6-12 6z" fill="#fff"/><path d="M30 24v14l12 6V30z" fill="#eef1f5"/><path d="M54 24v14l-12 6V30z" fill="#dde2e9"/></g></svg>',
  thobe: '<svg viewBox="0 0 64 64"><path d="M24 6l8 5 8-5 12 7-5 10-5-3v38H22V20l-5 3-5-10z" fill="#f7f7f2" stroke="#b9b9ad" stroke-width="2" stroke-linejoin="round"/><path d="M32 11v18" stroke="#b9b9ad" stroke-width="1.5"/><circle cx="32" cy="17" r="1.2" fill="#b9b9ad"/><circle cx="32" cy="23" r="1.2" fill="#b9b9ad"/></svg>',
  cup: '<svg viewBox="0 0 64 64"><path d="M14 24h30v6c0 10-7 16-15 16s-15-6-15-16z" fill="#fff" stroke="#8aa1b8" stroke-width="2.5"/><path d="M44 28c6 0 8 3 8 6s-3 6-9 6" fill="none" stroke="#8aa1b8" stroke-width="2.5"/><ellipse cx="29" cy="50" rx="22" ry="4" fill="#e6edf4" stroke="#8aa1b8" stroke-width="2"/><path d="M21 17c0-3 3-3 3-6M30 17c0-3 3-3 3-6" stroke="#c4d2df" stroke-width="2" stroke-linecap="round" fill="none"/></svg>',
  classe: '<svg viewBox="0 0 64 64"><rect x="10" y="6" width="44" height="22" rx="2" fill="#2e6b4f" stroke="#8a5a33" stroke-width="2.5"/><path d="M16 14h14M16 20h20" stroke="#e8f3ec" stroke-width="2" stroke-linecap="round"/><g fill="#b07a45"><rect x="8" y="38" width="20" height="4" rx="1"/><rect x="36" y="38" width="20" height="4" rx="1"/><rect x="8" y="50" width="20" height="4" rx="1"/><rect x="36" y="50" width="20" height="4" rx="1"/></g><g fill="#5b8def"><circle cx="18" cy="34" r="3"/><circle cx="46" cy="34" r="3"/><circle cx="18" cy="46" r="3"/><circle cx="46" cy="46" r="3"/></g></svg>'
};

const T1 = [
{ n: 1, t: "Ceci, qu'est-ce que c'est, qui est-ce ?", k: "هَذَا",
  f: [
    ["هَذَا = « ceci », « c'est »", "Pour montrer une chose ou une personne proche, au masculin. Au présent, l'arabe n'a pas de verbe « être » : هَذَا بَيْتٌ = « ceci (est) une maison ».", [["هَذَا بَيْتٌ.", "C'est une maison."], ["هَذَا مَسْجِدٌ.", "C'est une mosquée."]]],
    ["Le tanwîn ـٌ = « un, une »", "Le double signe à la fin (« -oun ») marque un nom indéfini : كِتَابٌ (kitâboun) = un livre.", [["هَذَا كِتَابٌ.", "C'est un livre."], ["هَذَا قَلَمٌ.", "C'est un stylo."]]],
    ["مَا هَذَا ؟ = « Qu'est-ce que c'est ? »", "مَا pour une chose ou un animal. On répond avec هَذَا + le nom.", [["مَا هَذَا ؟ هَذَا مِفْتَاحٌ.", "Qu'est-ce que c'est ? C'est une clé."]]],
    ["مَنْ هَذَا ؟ = « Qui est-ce ? »", "مَنْ pour une personne.", [["مَنْ هَذَا ؟ هَذَا طَبِيبٌ.", "Qui est-ce ? C'est un médecin."], ["مَنْ هَذَا ؟ هَذَا وَلَدٌ.", "Qui est-ce ? C'est un garçon."]]],
    ["أَ… ؟ = question oui / non", "On colle أَ au début de la phrase. Réponse : نَعَمْ (oui) ou لَا (non).", [["أَهَذَا بَيْتٌ ؟ نَعَمْ، هَذَا بَيْتٌ.", "Est-ce une maison ? Oui, c'est une maison."], ["أَهَذَا قَلَمٌ ؟ لَا، هَذَا مِفْتَاحٌ.", "Est-ce un stylo ? Non, c'est une clé."]]],
    ["وَ = « et »", "Il s'écrit collé au mot qui suit.", [["هَذَا قَلَمٌ وَهَذَا كِتَابٌ.", "Ceci est un stylo et ceci est un livre."]]]
  ],
  v: [
    { a: "بَيْتٌ", f: "maison", i: "🏠", p: "بُيُوتٌ" }, { a: "مَسْجِدٌ", f: "mosquée", i: "🕌", p: "مَسَاجِدُ" }, { a: "بَابٌ", f: "porte", i: "🚪", p: "أَبْوَابٌ" },
    { a: "كِتَابٌ", f: "livre", i: "📖", p: "كُتُبٌ" }, { a: "قَلَمٌ", f: "stylo", i: "🖊️", p: "أَقْلَامٌ" }, { a: "مِفْتَاحٌ", f: "clé", i: "🔑", p: "مَفَاتِيحُ" },
    { a: "مَكْتَبٌ", f: "bureau (meuble)", i: "svg:desk", p: "مَكَاتِبُ" }, { a: "سَرِيرٌ", f: "lit", i: "🛏️", p: "أَسِرَّةٌ" }, { a: "كُرْسِيٌّ", f: "chaise", i: "🪑", p: "كَرَاسِيُّ" },
    { a: "طَبِيبٌ", f: "médecin", i: "👨‍⚕️", p: "أَطِبَّاءُ" }, { a: "وَلَدٌ", f: "garçon, enfant", i: "👦", p: "أَوْلَادٌ" }, { a: "طَالِبٌ", f: "étudiant", i: "👨‍🎓", p: "طُلَّابٌ" },
    { a: "رَجُلٌ", f: "homme", i: "👨", p: "رِجَالٌ" }, { a: "تَاجِرٌ", f: "commerçant", i: "👨‍💼🛍️", p: "تُجَّارٌ" }, { a: "مُدَرِّسٌ", f: "enseignant", i: "👨‍🏫", p: "مُدَرِّسُونَ" },
    { a: "قَمِيصٌ", f: "chemise", i: "👕", p: "قُمْصَانٌ" }, { a: "نَجْمٌ", f: "étoile", i: "⭐", p: "نُجُومٌ" }, { a: "دِيكٌ", f: "coq", i: "🐓", p: "دِيَكَةٌ" },
    { a: "حِمَارٌ", f: "âne", i: "🫏", p: "حَمِيرٌ" }, { a: "كَلْبٌ", f: "chien", i: "🐕", p: "كِلَابٌ" }, { a: "قِطٌّ", f: "chat", i: "🐈", p: "قِطَطٌ" },
    { a: "حِصَانٌ", f: "cheval", i: "🐎", p: "أَحْصِنَةٌ" }, { a: "جَمَلٌ", f: "chameau", i: "🐪", p: "جِمَالٌ" }, { a: "مِنْدِيلٌ", f: "mouchoir", i: "svg:hanky", p: "مَنَادِيلُ" },
    { a: "نَعَمْ", f: "oui", c: "أَهَذَا بَيْتٌ ؟ … ، هَذَا بَيْتٌ.", t: "Est-ce une maison ? Oui, c'est une maison." },
    { a: "لَا", f: "non", c: "أَهَذَا قَلَمٌ ؟ … ، هَذَا مِفْتَاحٌ.", t: "Est-ce un stylo ? Non, c'est une clé." },
    { a: "مَا", f: "qu'est-ce que ? (chose)", c: "… هَذَا ؟ هَذَا كِتَابٌ.", t: "Qu'est-ce que c'est ? C'est un livre." },
    { a: "مَنْ", f: "qui ? (personne)", c: "… هَذَا ؟ هَذَا طَبِيبٌ.", t: "Qui est-ce ? C'est un médecin." },
    { a: "هَذَا", f: "ceci, c'est (masc., proche)", c: "… بَيْتٌ.", t: "C'est une maison." }
  ] },
{ n: 2, t: "Cela (loin)", k: "ذَلِكَ",
  f: [
    ["ذَلِكَ = « cela », « c'est (là-bas) »", "Pour une chose ou une personne éloignée, au masculin. C'est le contraire de هَذَا (proche).", [["هَذَا بَيْتٌ، وَذَلِكَ مَسْجِدٌ.", "Ceci est une maison, et cela est une mosquée."], ["ذَلِكَ نَجْمٌ.", "Cela est une étoile."]]],
    ["Les mêmes questions qu'avec هَذَا", "مَا ذَلِكَ ؟ — مَنْ ذَلِكَ ؟ — أَذَلِكَ… ؟", [["مَا ذَلِكَ ؟ ذَلِكَ حَجَرٌ.", "Qu'est-ce que c'est (là-bas) ? C'est une pierre."], ["مَنْ ذَلِكَ ؟ ذَلِكَ إِمَامٌ.", "Qui est-ce ? C'est un imam."], ["أَذَلِكَ حِصَانٌ ؟ لَا، ذَلِكَ حِمَارٌ.", "Est-ce un cheval ? Non, c'est un âne."]]],
    ["Ça se lit « dhâlika »", "Comme هَذَا (hâdhâ), ذَلِكَ s'écrit sans alif après le ذ, mais on prolonge le « â ».", []]
  ],
  v: [
    { a: "حَجَرٌ", f: "pierre", i: "🪨", p: "حِجَارَةٌ" }, { a: "لَبَنٌ", f: "lait", i: "🥛" }, { a: "سُكَّرٌ", f: "sucre", i: "svg:sugar" },
    { a: "إِمَامٌ", f: "imam (celui qui dirige la prière)", c: "مَنْ ذَلِكَ ؟ ذَلِكَ … الْمَسْجِدِ.", t: "Qui est-ce ? C'est l'imam de la mosquée.", p: "أَئِمَّةٌ" },
    { a: "ذَلِكَ", f: "cela (masc., loin)", c: "هَذَا بَيْتٌ وَ… مَسْجِدٌ.", t: "Ceci est une maison et cela est une mosquée." }
  ] },
{ n: 3, t: "L'article الْ, les adjectifs, lettres solaires et lunaires", k: "الْ",
  f: [
    ["الْ = « le, la, les »", "الْ rend le nom défini ; il perd alors son tanwîn : بَيْتٌ (une maison) → الْبَيْتُ (la maison).", [["الْبَيْتُ كَبِيرٌ.", "La maison est grande."], ["الْقَلَمُ مَكْسُورٌ.", "Le stylo est cassé."]]],
    ["La phrase nominale : sujet défini + attribut indéfini", "الْكِتَابُ جَدِيدٌ = « le livre (est) neuf ». Le sujet (مُبْتَدَأ) a الْ, l'attribut (خَبَر) a le tanwîn, et les deux finissent en ـُ (cas sujet).", [["الْمَاءُ بَارِدٌ.", "L'eau est froide."], ["الطَّالِبُ جَالِسٌ.", "L'étudiant est assis."]]],
    ["Lettres lunaires : le ل se prononce", "Devant ا ب ج ح خ ع غ ف ق ك م ه و ي on dit « al- » : الْقَمَرُ (al-qamar).", [["الْقَمَرُ", "la lune"], ["الْكِتَابُ", "le livre"]]],
    ["Lettres solaires : le ل ne se prononce pas", "Devant ت ث د ذ ر ز س ش ص ض ط ظ ل ن, la lettre qui suit est doublée (chadda) : الشَّمْسُ (ach-chams).", [["الشَّمْسُ", "le soleil"], ["الرَّجُلُ", "l'homme"], ["النَّجْمُ", "l'étoile"]]],
    ["La hamza de liaison", "Après un mot, on enchaîne sans dire le « a » de الْ : وَالْبَيْتُ → « wal-baytou ». C'est la même règle qu'en récitation du Coran.", [["هَذَا الطَّالِبُ", "hâdha t-tâlibou"]]]
  ],
  v: [
    { a: "كَبِيرٌ", f: "grand", i: "🐘", c: "هَذَا …", p: "كِبَارٌ" }, { a: "صَغِيرٌ", f: "petit", i: "🐭", c: "هَذَا …", p: "صِغَارٌ" },
    { a: "جَدِيدٌ", f: "neuf, nouveau", i: "🆕", c: "الْقَمِيصُ …", p: "جُدُدٌ" }, { a: "قَدِيمٌ", f: "vieux, ancien", i: "🏚️", c: "الْبَيْتُ …" },
    { a: "مَكْسُورٌ", f: "cassé", c: "الْقَلَمُ ….", t: "Le stylo est cassé." }, { a: "مَفْتُوحٌ", f: "ouvert", i: "🔓", c: "الْبَابُ …" },
    { a: "جَالِسٌ", f: "assis", c: "الْمُدَرِّسُ … وَالطَّالِبُ وَاقِفٌ.", t: "Le professeur est assis et l'étudiant est debout." },
    { a: "وَاقِفٌ", f: "debout", i: "🧍", c: "الْوَلَدُ …" },
    { a: "بَارِدٌ", f: "froid", i: "🧊", c: "الْمَاءُ …" }, { a: "حَارٌّ", f: "chaud", i: "♨️", c: "الْمَاءُ …" },
    { a: "قَرِيبٌ", f: "proche", c: "الْمَسْجِدُ … وَالْجَامِعَةُ بَعِيدَةٌ.", t: "La mosquée est proche et l'université est loin." },
    { a: "بَعِيدٌ", f: "loin, lointain", c: "الْقَمَرُ ….", t: "La lune est loin." },
    { a: "ثَقِيلٌ", f: "lourd", i: "🏋️", c: "الْحَجَرُ …" }, { a: "خَفِيفٌ", f: "léger", i: "🪶", c: "الْقَلَمُ …" },
    { a: "نَظِيفٌ", f: "propre", i: "🧽✨", c: "الْقَمِيصُ …" }, { a: "وَسِخٌ", f: "sale", c: "الْمِنْدِيلُ ….", t: "Le mouchoir est sale." },
    { a: "طَوِيلٌ", f: "grand (de taille), long", i: "🦒", c: "الرَّجُلُ …", p: "طِوَالٌ" },
    { a: "قَصِيرٌ", f: "petit (de taille), court", c: "الْوَلَدُ … وَالرَّجُلُ طَوِيلٌ.", t: "Le garçon est petit et l'homme est grand.", p: "قِصَارٌ" },
    { a: "غَنِيٌّ", f: "riche", i: "💰", c: "التَّاجِرُ …", p: "أَغْنِيَاءُ" }, { a: "فَقِيرٌ", f: "pauvre", c: "الرَّجُلُ ….", t: "L'homme est pauvre.", p: "فُقَرَاءُ" },
    { a: "مَرِيضٌ", f: "malade", i: "🤒", c: "الْوَلَدُ …", p: "مَرْضَى" }, { a: "جَمِيلٌ", f: "beau", i: "🌕", c: "الْقَمَرُ …" },
    { a: "حُلْوٌ", f: "sucré, doux", i: "🍯", c: "السُّكَّرُ …" }, { a: "لَذِيذٌ", f: "délicieux", i: "😋", c: "الْخُبْزُ …" },
    { a: "الْقَمَرُ", f: "la lune", i: "🌙" }, { a: "الشَّمْسُ", f: "le soleil", i: "☀️" }, { a: "الْمَاءُ", f: "l'eau", i: "💧" },
    { a: "الْخُبْزُ", f: "le pain", i: "🍞" }, { a: "اللَّحْمُ", f: "la viande", i: "🥩" }, { a: "السَّمَكُ", f: "le poisson", i: "🐟" },
    { a: "التُّفَّاحُ", f: "les pommes", i: "🍎" }, { a: "الدَّفْتَرُ", f: "le cahier", i: "📓", p: "دَفَاتِرُ" }, { a: "الْوَرَقُ", f: "le papier", i: "📄" },
    { a: "الدُّكَّانُ", f: "la boutique", i: "🏪", p: "دَكَاكِينُ" }, { a: "الْعَيْنُ", f: "l'œil", i: "👁️" }, { a: "الْوَجْهُ", f: "le visage", i: "🙂", p: "وُجُوهٌ" },
    { a: "الرَّأْسُ", f: "la tête", i: "🗣️" }, { a: "الْيَدُ", f: "la main", i: "✋" }, { a: "الْفَمُ", f: "la bouche", i: "👄" },
    { a: "الْإِصْبَعُ", f: "le doigt", i: "☝️", p: "أَصَابِعُ" }, { a: "الظُّفُرُ", f: "l'ongle", i: "💅" }, { a: "الصَّابُونُ", f: "le savon", i: "🧼" },
    { a: "الذَّهَبُ", f: "l'or", i: "🪙" }, { a: "الزَّهْرَةُ", f: "la fleur", i: "🌸", p: "أَزْهَارٌ" }, { a: "الْهَوَاءُ", f: "l'air", i: "🌬️" },
    { a: "الثَّوْبُ", f: "le vêtement (thobe)", i: "svg:thobe", p: "ثِيَابٌ" }, { a: "الْحَدِيقَةُ", f: "le jardin", i: "🌷🌳", p: "حَدَائِقُ" },
    { a: "الصَّدِيقُ", f: "l'ami", i: "🤝", p: "أَصْدِقَاءُ" }, { a: "الْكَعْبَةُ", f: "la Kaaba", i: "🕋" },
    { a: "الْفَجْرُ", f: "l'aube (prière de l'aube)", i: "🌄" }, { a: "الظُّهْرُ", f: "midi (prière de midi)", i: "🕛" },
    { a: "الْعَصْرُ", f: "l'après-midi (prière de ʿasr)", i: "🕓" }, { a: "الْمَغْرِبُ", f: "le coucher du soleil (prière)", i: "🌇" },
    { a: "الْعِشَاءُ", f: "le soir (prière de la nuit)", i: "🌃" }, { a: "الْغَدَاءُ", f: "le déjeuner", i: "🍛" },
    { a: "الضَّيْفُ", f: "l'invité", c: "… فِي الْبَيْتِ.", t: "L'invité est dans la maison.", p: "ضُيُوفٌ" },
    { a: "الصَّدْرُ", f: "la poitrine" }, { a: "الظَّهْرُ", f: "le dos" },
    { a: "الْقُرْآنُ", f: "le Coran", c: "… كِتَابُ اللَّهِ.", t: "Le Coran est le Livre d'Allah." },
    { a: "الصَّلَاةُ", f: "la prière", c: "… فِي الْمَسْجِدِ.", t: "La prière est à la mosquée." },
    { a: "الرَّسُولُ", f: "le Messager" }
  ] },
{ n: 4, t: "Prépositions, où ?, il / elle, je / tu", k: "فِي — عَلَى",
  f: [
    ["فِي (dans), عَلَى (sur), مِنْ (de), إِلَى (vers, à)", "Le nom après une préposition finit par la kasra (ـِ / ـٍ) : c'est le cas indirect (majrûr).", [["الْكِتَابُ عَلَى الْمَكْتَبِ.", "Le livre est sur le bureau."], ["الطَّالِبُ فِي الْفَصْلِ.", "L'étudiant est dans la classe."], ["ذَهَبَ مُحَمَّدٌ إِلَى الْمَسْجِدِ.", "Mohammed est allé à la mosquée."], ["خَرَجَ عَلِيٌّ مِنَ الْبَيْتِ.", "Ali est sorti de la maison."]]],
    ["أَيْنَ ؟ = « où ? »", "", [["أَيْنَ الْمُدَرِّسُ ؟ هُوَ فِي الْفَصْلِ.", "Où est le professeur ? Il est dans la classe."]]],
    ["هُوَ (il) et هِيَ (elle)", "Pour les choses aussi : nom masculin → هُوَ, nom féminin → هِيَ.", [["أَيْنَ الْقَلَمُ ؟ هُوَ عَلَى الْمَكْتَبِ.", "Où est le stylo ? Il est sur le bureau."], ["أَيْنَ آمِنَةُ ؟ هِيَ فِي الْمَطْبَخِ.", "Où est Amina ? Elle est dans la cuisine."]]],
    ["أَنَا (je) et أَنْتَ (tu, à un homme)", "", [["مِنْ أَيْنَ أَنْتَ ؟ أَنَا مِنَ الْيَابَانِ.", "D'où viens-tu ? Je viens du Japon."]]],
    ["مِنْ devant الْ → مِنَ", "Le ن prend une fatha pour la liaison : مِنَ الْبَيْتِ.", [["مِنَ الْمَسْجِدِ", "de la mosquée"]]],
    ["Les prénoms féminins n'ont pas de tanwîn", "فَاطِمَةُ، آمِنَةُ، مَرْيَمُ، زَيْنَبُ… et au cas indirect ils prennent une fatha : مِنْ مَرْيَمَ.", [["أَيْنَ زَيْنَبُ ؟ هِيَ فِي الْبَيْتِ.", "Où est Zaynab ? Elle est à la maison."]]]
  ],
  v: [
    { a: "فِي", f: "dans", c: "الطَّالِبُ … الْفَصْلِ.", t: "L'étudiant est dans la classe." },
    { a: "عَلَى", f: "sur", c: "الْكِتَابُ … الْمَكْتَبِ.", t: "Le livre est sur le bureau." },
    { a: "مِنْ", f: "de (provenance)", c: "… أَيْنَ أَنْتَ ؟", t: "D'où viens-tu ?" },
    { a: "إِلَى", f: "vers, à", c: "ذَهَبَ مُحَمَّدٌ … الْمَسْجِدِ.", t: "Mohammed est allé à la mosquée." },
    { a: "أَيْنَ", f: "où ?", c: "… الْمُدَرِّسُ ؟", t: "Où est le professeur ?" },
    { a: "هُوَ", f: "il, lui", c: "أَيْنَ الْقَلَمُ ؟ … عَلَى الْمَكْتَبِ.", t: "Où est le stylo ? Il est sur le bureau." },
    { a: "هِيَ", f: "elle", c: "أَيْنَ آمِنَةُ ؟ … فِي الْمَطْبَخِ.", t: "Où est Amina ? Elle est dans la cuisine." },
    { a: "أَنَا", f: "je, moi", c: "مِنْ أَيْنَ أَنْتَ ؟ … مِنَ الْيَابَانِ.", t: "D'où viens-tu ? Moi, je viens du Japon." },
    { a: "أَنْتَ", f: "tu, toi (à un homme)", c: "مِنْ أَيْنَ … ؟", t: "D'où viens-tu ?" },
    { a: "ذَهَبَ", f: "il est allé", i: "🚶", c: "… الْوَلَدُ إِلَى الْمَدْرَسَةِ." },
    { a: "خَرَجَ", f: "il est sorti", i: "🏃🚪", c: "… الْمُدَرِّسُ مِنَ الْفَصْلِ." },
    { a: "غُرْفَةٌ", f: "chambre, pièce", i: "🛋️", p: "غُرَفٌ" }, { a: "مَطْبَخٌ", f: "cuisine (la pièce)", i: "🍳" },
    { a: "حَمَّامٌ", f: "salle de bain", i: "🛁" }, { a: "مِرْحَاضٌ", f: "toilettes", i: "🚽" },
    { a: "فَصْلٌ", f: "salle de classe", i: "svg:classe", p: "فُصُولٌ" }, { a: "مَدْرَسَةٌ", f: "école", i: "🏫", p: "مَدَارِسُ" },
    { a: "جَامِعَةٌ", f: "université", i: "🎓🏛️", p: "جَامِعَاتٌ" }, { a: "مُدِيرٌ", f: "directeur", i: "👨‍💼" },
    { a: "سُوقٌ", f: "marché", i: "🛒", p: "أَسْوَاقٌ" }, { a: "سَاعَةٌ", f: "montre, heure", i: "⌚", p: "سَاعَاتٌ" },
    { a: "السَّمَاءُ", f: "le ciel", i: "🌤️", c: "الشَّمْسُ فِي …" },
    { a: "الْيَابَانُ", f: "le Japon", i: "🇯🇵" }, { a: "الصِّينُ", f: "la Chine", i: "🇨🇳" },
    { a: "الْهِنْدُ", f: "l'Inde", i: "🇮🇳" }, { a: "الْفِلِبِّينُ", f: "les Philippines", i: "🇵🇭" }
  ] },
{ n: 5, t: "L'annexion (« le livre de… »), ô, ici / là-bas", k: "كِتَابُ مُحَمَّدٍ",
  f: [
    ["L'annexion (iḍâfa) : « le … de … »", "Deux noms qui se suivent : le 1er n'a ni الْ ni tanwîn, le 2e est au cas indirect (ـِ / ـٍ). كِتَابُ مُحَمَّدٍ = le livre de Mohammed.", [["كِتَابُ الطَّالِبِ", "le livre de l'étudiant"], ["بَابُ الْبَيْتِ", "la porte de la maison"], ["مِفْتَاحُ السَّيَّارَةِ", "la clé de la voiture"]]],
    ["Le 1er nom est défini, même sans الْ", "كِتَابُ مُحَمَّدٍ = « LE livre de Mohammed ».", [["هَذَا قَلَمُ الْمُدَرِّسِ.", "C'est le stylo du professeur."], ["اسْمُ الطَّالِبِ حَامِدٌ.", "Le nom de l'étudiant est Hamid."]]],
    ["يَا = « ô » (pour appeler quelqu'un)", "Le nom appelé finit par une damma, sans tanwîn : يَا مُحَمَّدُ.", [["يَا عَلِيُّ، أَيْنَ الْكِتَابُ ؟", "Ali, où est le livre ?"]]],
    ["هُنَا (ici), هُنَاكَ (là-bas), تَحْتَ (sous)", "", [["الْكِتَابُ هُنَا وَالْقَلَمُ هُنَاكَ.", "Le livre est ici et le stylo là-bas."], ["الْقِطُّ تَحْتَ السَّرِيرِ.", "Le chat est sous le lit."]]],
    ["Le nom اللَّه", "Après fatha ou damma, le ل est emphatique (« Allâh ») ; après kasra il est léger (« lillâh »). Même règle en tajwid.", [["بَيْتُ اللَّهِ", "la maison d'Allah (la Kaaba)"], ["بِسْمِ اللَّهِ", "au nom d'Allah"]]]
  ],
  v: [
    { a: "اسْمٌ", f: "nom, prénom", c: "… الطَّالِبِ حَامِدٌ.", t: "Le nom de l'étudiant est Hamid.", p: "أَسْمَاءٌ" },
    { a: "أُسْتَاذٌ", f: "professeur", i: "👨‍🏫🎓", p: "أَسَاتِذَةٌ" }, { a: "وَزِيرٌ", f: "ministre", p: "وُزَرَاءُ" },
    { a: "سَيَّارَةٌ", f: "voiture", i: "🚗", p: "سَيَّارَاتٌ" },
    { a: "ابْنٌ", f: "fils", c: "حَامِدٌ … الْمُدَرِّسِ.", t: "Hamid est le fils du professeur.", p: "أَبْنَاءٌ" },
    { a: "بِنْتٌ", f: "fille", i: "👧", p: "بَنَاتٌ" },
    { a: "عَمٌّ", f: "oncle (frère du père)", p: "أَعْمَامٌ" }, { a: "خَالٌ", f: "oncle (frère de la mère)", p: "أَخْوَالٌ" },
    { a: "مُغْلَقٌ", f: "fermé", i: "🔒", c: "الْبَابُ …" }, { a: "مُنِيرٌ", f: "lumineux, éclairé", i: "💡", c: "الْمَسْجِدُ …" },
    { a: "هُنَا", f: "ici", c: "الْكِتَابُ … وَالْقَلَمُ هُنَاكَ.", t: "Le livre est ici et le stylo là-bas." },
    { a: "هُنَاكَ", f: "là-bas", c: "الْكِتَابُ هُنَا وَالْقَلَمُ ….", t: "Le livre est ici et le stylo là-bas." },
    { a: "تَحْتَ", f: "sous", c: "الْقِطُّ … السَّرِيرِ.", t: "Le chat est sous le lit." },
    { a: "يَا", f: "ô (pour appeler)", c: "… عَلِيُّ، أَيْنَ الْكِتَابُ ؟", t: "Ali, où est le livre ?" },
    { a: "حَقِيبَةٌ", f: "sac, cartable", i: "🎒", p: "حَقَائِبُ" }, { a: "شَارِعٌ", f: "rue", i: "🛣️", p: "شَوَارِعُ" },
    { a: "الْعِرَاقُ", f: "l'Irak", i: "🇮🇶" }
  ] },
{ n: 6, t: "Ceci (féminin) et le féminin", k: "هَذِهِ",
  f: [
    ["هَذِهِ = « ceci, c'est » au féminin", "Pour un nom féminin proche. On prononce « hâdhihi » (le « â » ne s'écrit pas).", [["هَذِهِ سَيَّارَةٌ.", "C'est une voiture."], ["هَذِهِ بِنْتٌ.", "C'est une fille."]]],
    ["Le féminin en ـة (tâ' marbûṭa)", "La plupart des noms féminins finissent par ـة, prononcé « a » à la pause : مُدَرِّسٌ → مُدَرِّسَةٌ، طَبِيبٌ → طَبِيبَةٌ.", [["هَذِهِ مُدَرِّسَةٌ.", "C'est une enseignante."], ["هَذِهِ طَبِيبَةٌ.", "C'est une médecin."]]],
    ["Féminins sans ـة", "Les femmes (أُمٌّ، بِنْتٌ، أُخْتٌ), les parties du corps qui vont par deux (عَيْنٌ، أُذُنٌ، يَدٌ، رِجْلٌ) et quelques mots (شَمْسٌ، أَرْضٌ، نَارٌ، دَارٌ، بِئْرٌ، رِيحٌ).", [["هَذِهِ يَدٌ.", "C'est une main."], ["هَذِهِ أُذُنٌ.", "C'est une oreille."]]],
    ["L'adjectif s'accorde", "Nom féminin → adjectif en ـة.", [["السَّيَّارَةُ جَدِيدَةٌ.", "La voiture est neuve."], ["الْمِلْعَقَةُ نَظِيفَةٌ.", "La cuillère est propre."]]],
    ["لِمَنْ ؟ = « à qui ? » ; لِـ = « à, pour »", "On répond avec لِـ + nom au cas indirect.", [["لِمَنْ هَذِهِ ؟ هِيَ لِفَاطِمَةَ.", "À qui est-ce ? C'est à Fatima."], ["الْبَيْتُ لِلْمُدِيرِ.", "La maison est au directeur."]]],
    ["أَيْضًا (aussi), جِدًّا (très)", "", [["الْبَيْتُ جَمِيلٌ جِدًّا.", "La maison est très belle."], ["أَنَا طَالِبٌ، وَأَنْتَ طَالِبٌ أَيْضًا.", "Je suis étudiant, et toi aussi."]]]
  ],
  v: [
    { a: "هَذِهِ", f: "ceci, c'est (fém., proche)", c: "… سَيَّارَةٌ.", t: "C'est une voiture." },
    { a: "يَدٌ", f: "main", i: "✋", c: "هَذِهِ …" }, { a: "عَيْنٌ", f: "œil", i: "👁️", c: "هَذِهِ …" },
    { a: "أُذُنٌ", f: "oreille", i: "👂", c: "هَذِهِ …" }, { a: "رِجْلٌ", f: "jambe, pied", i: "🦵", c: "هَذِهِ …" },
    { a: "أَنْفٌ", f: "nez", i: "👃", c: "هَذَا …" },
    { a: "أُمٌّ", f: "mère", i: "👩‍👧", p: "أُمَّهَاتٌ" },
    { a: "أُخْتٌ", f: "sœur", c: "فَاطِمَةُ … عَلِيٍّ.", t: "Fatima est la sœur d'Ali.", p: "أَخَوَاتٌ" },
    { a: "طَبِيبَةٌ", f: "médecin (femme)", i: "👩‍⚕️🩺" },
    { a: "سَيَّارَةٌ جَدِيدَةٌ", f: "une voiture neuve", i: "🚗🆕" },
    { a: "دَرَّاجَةٌ", f: "vélo", i: "🚲", p: "دَرَّاجَاتٌ" }, { a: "مِلْعَقَةٌ", f: "cuillère", i: "🥄", p: "مَلَاعِقُ" },
    { a: "قِدْرٌ", f: "marmite (fém.)", i: "🍲" }, { a: "ثَلَّاجَةٌ", f: "réfrigérateur", i: "svg:fridge" },
    { a: "مِكْوَاةٌ", f: "fer à repasser", i: "svg:iron" }, { a: "نَافِذَةٌ", f: "fenêtre", i: "🪟", p: "نَوَافِذُ" },
    { a: "شَايٌ", f: "thé", i: "🍵" }, { a: "قَهْوَةٌ", f: "café", i: "☕" },
    { a: "بَقَرَةٌ", f: "vache", i: "🐄" }, { a: "فَلَّاحٌ", f: "agriculteur", i: "👨‍🌾", p: "فَلَّاحُونَ" },
    { a: "جَمِيلَةٌ", f: "belle", i: "🌸", c: "الزَّهْرَةُ …" },
    { a: "مُسْلِمٌ", f: "musulman", p: "مُسْلِمُونَ" },
    { a: "لِمَنْ", f: "à qui ?", c: "… هَذِهِ ؟ هِيَ لِفَاطِمَةَ.", t: "À qui est-ce ? C'est à Fatima." },
    { a: "أَيْضًا", f: "aussi", c: "أَنَا طَالِبٌ، وَأَنْتَ طَالِبٌ ….", t: "Je suis étudiant, et toi aussi." },
    { a: "جِدًّا", f: "très", c: "الْبَيْتُ جَمِيلٌ ….", t: "La maison est très belle." },
    { a: "الْحَمْدُ لِلَّهِ", f: "louange à Allah" }
  ] },
{ n: 7, t: "Cela (féminin)", k: "تِلْكَ",
  f: [
    ["تِلْكَ = « cela » au féminin (loin)", "C'est le féminin de ذَلِكَ.", [["تِلْكَ سَيَّارَةٌ.", "Cela est une voiture."], ["مَنْ تِلْكَ ؟ تِلْكَ مُمَرِّضَةٌ.", "Qui est-ce ? C'est une infirmière."]]],
    ["Les 4 démonstratifs", "Proche : هَذَا (m.) / هَذِهِ (f.). Loin : ذَلِكَ (m.) / تِلْكَ (f.).", [["هَذَا دِيكٌ وَتِلْكَ دَجَاجَةٌ.", "Ceci est un coq et cela une poule."], ["هَذِهِ بَقَرَةٌ وَذَلِكَ جَمَلٌ.", "Ceci est une vache et cela un chameau."]]],
    ["Les adjectifs au féminin", "طَوِيلٌ → طَوِيلَةٌ، قَصِيرٌ → قَصِيرَةٌ.", [["الْمُدَرِّسَةُ طَوِيلَةٌ.", "L'enseignante est grande."], ["الْبِنْتُ قَصِيرَةٌ.", "La fille est petite."]]]
  ],
  v: [
    { a: "تِلْكَ", f: "cela (fém., loin)", c: "هَذَا دِيكٌ وَ… دَجَاجَةٌ.", t: "Ceci est un coq et cela une poule." },
    { a: "مُمَرِّضَةٌ", f: "infirmière", i: "👩‍⚕️💉", p: "مُمَرِّضَاتٌ" }, { a: "دَجَاجَةٌ", f: "poule", i: "🐔", p: "دَجَاجٌ" },
    { a: "نَاقَةٌ", f: "chamelle", i: "🐪", c: "هَذَا جَمَلٌ وَتِلْكَ …" }, { a: "بَطَّةٌ", f: "canard", i: "🦆" },
    { a: "بَيْضَةٌ", f: "œuf", i: "🥚", p: "بَيْضٌ" }, { a: "حَدِيقَةٌ", f: "jardin", i: "🌷🌳", p: "حَدَائِقُ" },
    { a: "مُؤَذِّنٌ", f: "muezzin (celui qui appelle à la prière)", i: "🧔📢" }, { a: "مُدَرِّسَةٌ", f: "enseignante", i: "👩‍🏫", p: "مُدَرِّسَاتٌ" },
    { a: "طَوِيلَةٌ", f: "grande (de taille), longue", c: "الْمُدَرِّسَةُ … وَالْبِنْتُ قَصِيرَةٌ.", t: "L'enseignante est grande et la fille est petite." },
    { a: "قَصِيرَةٌ", f: "petite (de taille), courte", c: "الْمُدَرِّسَةُ طَوِيلَةٌ وَالْبِنْتُ ….", t: "L'enseignante est grande et la fille est petite." }
  ] },
{ n: 8, t: "« Ce livre », devant / derrière", k: "هَذَا الْكِتَابُ",
  f: [
    ["هَذَا الْكِتَابُ = « ce livre »", "Démonstratif + nom avec الْ = « ce … ». À ne pas confondre avec هَذَا كِتَابٌ (« c'est un livre »), qui est une phrase.", [["هَذَا الْكِتَابُ جَدِيدٌ.", "Ce livre est neuf."], ["هَذِهِ السَّيَّارَةُ لِلْمُدِيرِ.", "Cette voiture est au directeur."], ["ذَلِكَ الرَّجُلُ طَبِيبٌ.", "Cet homme-là est médecin."]]],
    ["Avec une annexion, le démonstratif vient après", "كِتَابُ الطَّالِبِ هَذَا = « ce livre de l'étudiant ».", [["قَلَمُ الْمُدَرِّسِ هَذَا مَكْسُورٌ.", "Ce stylo du professeur est cassé."]]],
    ["أَمَامَ (devant), خَلْفَ (derrière)", "Comme après une préposition, le nom qui suit est au cas indirect.", [["الْمُدَرِّسُ أَمَامَ السَّبُّورَةِ.", "Le professeur est devant le tableau."], ["الْحَدِيقَةُ خَلْفَ الْبَيْتِ.", "Le jardin est derrière la maison."]]],
    ["الْآنَ = « maintenant »", "", [["أَيْنَ الْمُدِيرُ الْآنَ ؟", "Où est le directeur maintenant ?"]]]
  ],
  v: [
    { a: "أَمَامَ", f: "devant", c: "الْمُدَرِّسُ … السَّبُّورَةِ.", t: "Le professeur est devant le tableau." },
    { a: "خَلْفَ", f: "derrière", c: "الْحَدِيقَةُ … الْبَيْتِ.", t: "Le jardin est derrière la maison." },
    { a: "سِكِّينٌ", f: "couteau", i: "🔪", p: "سَكَاكِينُ" }, { a: "مُسْتَشْفًى", f: "hôpital", i: "🏥", p: "مُسْتَشْفَيَاتٌ" },
    { a: "سَبُّورَةٌ", f: "tableau (de classe)", i: "svg:board" }, { a: "مِحْرَابٌ", f: "mihrab (niche de l'imam)", i: "svg:mihrab" },
    { a: "الْآنَ", f: "maintenant", c: "أَيْنَ الْمُدِيرُ … ؟", t: "Où est le directeur maintenant ?" },
    { a: "أَمْرِيكَا", f: "l'Amérique", i: "🇺🇸" }, { a: "إِنْجِلْتَرَا", f: "l'Angleterre", i: "🇬🇧" },
    { a: "سُوِيسْرَا", f: "la Suisse", i: "🇨🇭" }, { a: "أَلْمَانِيَا", f: "l'Allemagne", i: "🇩🇪" }, { a: "فَرَنْسَا", f: "la France", i: "🇫🇷" }
  ] },
{ n: 9, t: "L'adjectif épithète, qui (الَّذِي), pourquoi, avec", k: "الْكِتَابُ الْجَدِيدُ",
  f: [
    ["L'adjectif suit le nom et s'accorde en tout", "Même genre, même cas, défini ou indéfini comme lui : قَلَمٌ جَدِيدٌ (un stylo neuf) / الْقَلَمُ الْجَدِيدُ (le stylo neuf).", [["هَذَا كِتَابٌ جَدِيدٌ.", "C'est un livre neuf."], ["الْكِتَابُ الْجَدِيدُ عَلَى الْمَكْتَبِ.", "Le livre neuf est sur le bureau."], ["الْبِنْتُ الصَّغِيرَةُ فِي الْبَيْتِ.", "La petite fille est à la maison."]]],
    ["Épithète ou attribut ?", "الْبَيْتُ الْكَبِيرُ = la grande maison (un groupe de mots) ; الْبَيْتُ كَبِيرٌ = la maison est grande (une phrase).", [["الْبَيْتُ الْكَبِيرُ", "la grande maison"], ["الْبَيْتُ كَبِيرٌ.", "La maison est grande."]]],
    ["الَّذِي = « qui, que » (après un nom masculin défini)", "", [["الطَّالِبُ الَّذِي فِي الْفَصْلِ مُجْتَهِدٌ.", "L'étudiant qui est dans la classe est travailleur."]]],
    ["لِمَاذَا ؟ = « pourquoi ? » ; مَعَ = « avec »", "", [["لِمَاذَا أَنْتَ غَضْبَانُ ؟", "Pourquoi es-tu en colère ?"], ["مُحَمَّدٌ مَعَ الْمُدَرِّسِ.", "Mohammed est avec le professeur."]]],
    ["Les adjectifs en ـَانُ : jamais de tanwîn", "عَطْشَانُ (assoiffé), غَضْبَانُ (en colère), شَبْعَانُ (rassasié), كَسْلَانُ (paresseux).", [["الْوَلَدُ عَطْشَانُ.", "Le garçon a soif."]]]
  ],
  v: [
    { a: "مَشْهُورٌ", f: "célèbre", c: "هَذَا طَبِيبٌ ….", t: "C'est un médecin célèbre." },
    { a: "صَعْبٌ", f: "difficile", c: "هَذَا الْكِتَابُ … وَذَلِكَ سَهْلٌ.", t: "Ce livre est difficile et celui-là est facile." },
    { a: "سَهْلٌ", f: "facile", c: "هَذَا الْكِتَابُ صَعْبٌ وَذَلِكَ ….", t: "Ce livre est difficile et celui-là est facile." },
    { a: "لُغَةٌ", f: "langue", i: "🗣️", p: "لُغَاتٌ" }, { a: "الْعَرَبِيَّةُ", f: "l'arabe (la langue)" },
    { a: "الْإِنْجِلِيزِيَّةُ", f: "l'anglais (la langue)", i: "🇬🇧🗣️" },
    { a: "فِنْجَانٌ", f: "tasse", i: "svg:cup", p: "فَنَاجِينُ" },
    { a: "لِمَاذَا", f: "pourquoi ?", c: "… أَنْتَ غَضْبَانُ ؟", t: "Pourquoi es-tu en colère ?" },
    { a: "الْيَوْمَ", f: "aujourd'hui", c: "الْمُدَرِّسُ مَرِيضٌ ….", t: "Le professeur est malade aujourd'hui." },
    { a: "مَعَ", f: "avec", c: "مُحَمَّدٌ … الْمُدَرِّسِ.", t: "Mohammed est avec le professeur." },
    { a: "الَّذِي", f: "qui, que (masc.)", c: "الطَّالِبُ … فِي الْفَصْلِ مُجْتَهِدٌ.", t: "L'étudiant qui est dans la classe est travailleur." },
    { a: "مَكْتَبَةٌ", f: "bibliothèque, librairie", i: "📚" }, { a: "مُسْتَوْصَفٌ", f: "dispensaire", i: "🩺" },
    { a: "مِرْوَحَةٌ", f: "ventilateur", i: "svg:fan" }, { a: "فَاكِهَةٌ", f: "fruits", i: "🍇🍊🍌", p: "فَوَاكِهُ" },
    { a: "عُصْفُورٌ", f: "moineau", i: "🐦", p: "عَصَافِيرُ" }, { a: "طَائِرٌ", f: "oiseau", i: "🕊️", p: "طُيُورٌ" },
    { a: "مَدِينَةٌ", f: "ville", i: "🏙️", p: "مُدُنٌ" }, { a: "ثَانَوِيَّةٌ", f: "lycée (école secondaire)" },
    { a: "مُجْتَهِدٌ", f: "travailleur, sérieux", i: "📚✍️", c: "الطَّالِبُ …", p: "مُجْتَهِدُونَ" },
    { a: "كَسْلَانُ", f: "paresseux", i: "🦥", c: "الطَّالِبُ …" }, { a: "غَضْبَانُ", f: "en colère", i: "😠", c: "الْمُدَرِّسُ …" },
    { a: "جَائِعٌ", f: "qui a faim", c: "أَنَا … ، أَيْنَ الْخُبْزُ ؟", t: "J'ai faim, où est le pain ?" },
    { a: "عَطْشَانُ", f: "qui a soif", c: "أَنَا … ، أَيْنَ الْمَاءُ ؟", t: "J'ai soif, où est l'eau ?" },
    { a: "شَبْعَانُ", f: "rassasié", c: "لَا، شُكْرًا، أَنَا ….", t: "Non merci, je suis rassasié." },
    { a: "حَادٌّ", f: "tranchant, aiguisé", c: "السِّكِّينُ ….", t: "Le couteau est aiguisé." },
    { a: "إِنْدُونِيسِيَا", f: "l'Indonésie", i: "🇮🇩" }, { a: "الْقَاهِرَةُ", f: "Le Caire", i: "🇪🇬🏙️" }
  ] },
{ n: 10, t: "Mon, ton, son ; j'ai ; ton père", k: "كِتَابِي",
  f: [
    ["Pronoms collés : ـِي (mon), ـكَ (ton), ـهُ (son, à lui), ـهَا (son, à elle)", "Le nom perd alors الْ et le tanwîn.", [["كِتَابِي", "mon livre"], ["كِتَابُكَ", "ton livre"], ["كِتَابُهُ", "son livre (à lui)"], ["كِتَابُهَا", "son livre (à elle)"]]],
    ["اسْمِي… = « je m'appelle… »", "", [["مَا اسْمُكَ ؟ اسْمِي حَامِدٌ.", "Comment t'appelles-tu ? Je m'appelle Hamid."]]],
    ["عِنْدَ + pronom = « avoir »", "عِنْدِي = j'ai, عِنْدَكَ = tu as, عِنْدَهُ = il a, عِنْدَهَا = elle a. Négation : لَيْسَ عِنْدِي.", [["هَلْ عِنْدَكَ قَلَمٌ ؟ نَعَمْ، عِنْدِي قَلَمٌ.", "As-tu un stylo ? Oui, j'ai un stylo."], ["لَيْسَ عِنْدِي سَيَّارَةٌ.", "Je n'ai pas de voiture."]]],
    ["أَبٌ et أَخٌ devant un autre mot : أَبُو، أَخُو", "Leur voyelle s'allonge : أَبُوكَ (ton père), أَخُوهُ (son frère) ; au cas indirect : مَعَ أَبِيكَ.", [["أَيْنَ أَبُوكَ ؟ هُوَ فِي الْبَيْتِ.", "Où est ton père ? Il est à la maison."], ["أَخُو حَامِدٍ طَبِيبٌ.", "Le frère de Hamid est médecin."]]],
    ["ذَهَبْتُ = « je suis allé » ; هَلْ = question oui / non", "", [["ذَهَبْتُ إِلَى الْمَسْجِدِ.", "Je suis allé à la mosquée."], ["هَلْ أَنْتَ طَالِبٌ ؟", "Es-tu étudiant ?"]]]
  ],
  v: [
    { a: "اسْمِي", f: "je m'appelle (mon nom)", c: "مَا اسْمُكَ ؟ … حَامِدٌ.", t: "Comment t'appelles-tu ? Je m'appelle Hamid." },
    { a: "عِنْدِي", f: "j'ai", c: "… قَلَمٌ وَكِتَابٌ.", t: "J'ai un stylo et un livre." },
    { a: "هَلْ", f: "est-ce que (question)", c: "… أَنْتَ طَالِبٌ ؟", t: "Es-tu étudiant ?" },
    { a: "ذَهَبْتُ", f: "je suis allé", c: "… إِلَى الْمَسْجِدِ.", t: "Je suis allé à la mosquée." },
    { a: "أَبٌ", f: "père", i: "👨‍👧", p: "آبَاءٌ" }, { a: "أَخٌ", f: "frère", c: "… حَامِدٍ طَبِيبٌ.", t: "Le frère de Hamid est médecin.", p: "إِخْوَةٌ" },
    { a: "زَوْجٌ", f: "mari", c: "… فَاطِمَةَ طَبِيبٌ.", t: "Le mari de Fatima est médecin." },
    { a: "طِفْلٌ", f: "enfant, bébé", i: "👶", p: "أَطْفَالٌ" }, { a: "زَمِيلٌ", f: "camarade, collègue", i: "🧑‍🎓🧑‍🎓", p: "زُمَلَاءُ" },
    { a: "وَاحِدٌ", f: "un (1)", i: "1️⃣" },
    { a: "الْأُرْدِيَّةُ", f: "l'ourdou (langue)", i: "🇵🇰🗣️" }, { a: "الْيَابَانِيَّةُ", f: "le japonais (langue)", i: "🇯🇵🗣️" },
    { a: "الْكُوَيْتُ", f: "le Koweït", i: "🇰🇼" }, { a: "الرِّيَاضُ", f: "Riyad", i: "🇸🇦🏙️" }
  ] },
{ n: 11, t: "Dedans (فِيهِ / فِيهَا), j'aime, révision", k: "فِيهِ",
  f: [
    ["فِيهِ / فِيهَا = « dedans », « il y a (dedans) »", "فِي + ـهُ / ـهَا.", [["الْغُرْفَةُ فِيهَا سَرِيرٌ.", "Dans la chambre, il y a un lit."], ["الْبَيْتُ فِيهِ حَدِيقَةٌ.", "La maison a un jardin."]]],
    ["أُحِبُّ (j'aime), تُحِبُّ (tu aimes)", "", [["أُحِبُّ الْعَرَبِيَّةَ.", "J'aime l'arabe."], ["هَلْ تُحِبُّ الشَّايَ ؟", "Aimes-tu le thé ?"]]],
    ["خَرَجَتْ = « elle est sortie »", "Au passé, le verbe d'un sujet féminin prend ـَتْ.", [["خَرَجَتْ آمِنَةُ مِنَ الْفَصْلِ.", "Amina est sortie de la classe."]]],
    ["Révision", "Démonstratifs, annexion, pronoms collés, عِنْدَ : tout se combine.", [["هَذَا بَيْتُ الْمُدَرِّسِ، وَفِيهِ حَدِيقَةٌ جَمِيلَةٌ.", "C'est la maison du professeur, et elle a un beau jardin."]]]
  ],
  v: [
    { a: "فِيهِ", f: "dedans (masc.), il y a", c: "الْبَيْتُ … حَدِيقَةٌ.", t: "La maison a un jardin." },
    { a: "فِيهَا", f: "dedans (fém.), il y a", c: "الْغُرْفَةُ … سَرِيرٌ.", t: "Dans la chambre, il y a un lit." },
    { a: "أُحِبُّ", f: "j'aime", c: "… الشَّايَ.", t: "J'aime le thé." },
    { a: "تُحِبُّ", f: "tu aimes", c: "هَلْ … الْقَهْوَةَ ؟", t: "Aimes-tu le café ?" },
    { a: "خَرَجَتْ", f: "elle est sortie", c: "… آمِنَةُ مِنَ الْبَيْتِ.", t: "Amina est sortie de la maison." },
    { a: "نَبِيٌّ", f: "prophète", p: "أَنْبِيَاءُ" }
  ] },
{ n: 12, t: "Tu (féminin), elle est allée, الَّتِي, premiers pluriels", k: "ذَهَبَتْ",
  f: [
    ["أَنْتِ = « tu » à une femme ; ـكِ = « ton » (à une femme)", "", [["مِنْ أَيْنَ أَنْتِ يَا مَرْيَمُ ؟", "D'où viens-tu, Maryam ?"], ["أَيْنَ كِتَابُكِ ؟", "Où est ton livre ? (à une femme)"]]],
    ["Le passé de ذَهَبَ au singulier", "ذَهَبَ (il), ذَهَبَتْ (elle), ذَهَبْتَ (tu, m.), ذَهَبْتِ (tu, f.), ذَهَبْتُ (je).", [["ذَهَبَتِ الْبِنْتُ إِلَى الْمَدْرَسَةِ.", "La fille est allée à l'école."], ["أَيْنَ ذَهَبْتِ ؟", "Où es-tu allée ?"]]],
    ["الَّتِي = « qui, que » (féminin)", "", [["الْمُدَرِّسَةُ الَّتِي فِي الْفَصْلِ مِنْ سُورِيَا.", "L'enseignante qui est dans la classe vient de Syrie."]]],
    ["Saluer", "السَّلَامُ عَلَيْكُمْ — كَيْفَ حَالُكَ ؟ — بِخَيْرٍ، وَالْحَمْدُ لِلَّهِ.", [["كَيْفَ حَالُكَ ؟", "Comment vas-tu ?"], ["أَنَا بِخَيْرٍ، وَالْحَمْدُ لِلَّهِ.", "Je vais bien, louange à Allah."]]],
    ["Pluriels « brisés » : le mot change de forme", "On les apprend avec le mot : أَبٌ → آبَاءٌ، أُمٌّ → أُمَّهَاتٌ، عَالِمٌ → عُلَمَاءُ، قَوِيٌّ → أَقْوِيَاءُ، ضَعِيفٌ → ضُعَفَاءُ، وَزِيرٌ → وُزَرَاءُ.", []],
    ["بَعْدَ = « après »", "", [["بَعْدَ الصَّلَاةِ", "après la prière"]]]
  ],
  v: [
    { a: "أَنْتِ", f: "tu, toi (à une femme)", c: "مِنْ أَيْنَ … يَا مَرْيَمُ ؟", t: "D'où viens-tu, Maryam ?" },
    { a: "ذَهَبَتْ", f: "elle est allée", c: "… فَاطِمَةُ إِلَى الْمَسْجِدِ.", t: "Fatima est allée à la mosquée." },
    { a: "ذَهَبْتَ", f: "tu es allé", c: "أَيْنَ … يَا عَلِيُّ ؟", t: "Où es-tu allé, Ali ?" },
    { a: "الَّتِي", f: "qui, que (fém.)", c: "الْمُدَرِّسَةُ … فِي الْفَصْلِ مِنْ سُورِيَا.", t: "L'enseignante qui est dans la classe vient de Syrie." },
    { a: "كَيْفَ حَالُكَ", f: "comment vas-tu ?", c: "السَّلَامُ عَلَيْكُمْ، … ؟", t: "Salam ʿalaykoum, comment vas-tu ?" },
    { a: "بِخَيْرٍ", f: "bien (je vais bien)", i: "👍", c: "أَنَا … ، وَالْحَمْدُ لِلَّهِ." },
    { a: "السَّلَامُ عَلَيْكُمْ", f: "que la paix soit sur vous", i: "👋" },
    { a: "بَعْدَ", f: "après", c: "… الصَّلَاةِ", t: "après la prière" },
    { a: "مُدِيرَةٌ", f: "directrice", i: "👩‍💼" }, { a: "فَتَاةٌ", f: "jeune fille", i: "🧕", p: "فَتَيَاتٌ" },
    { a: "شَجَرَةٌ", f: "arbre", i: "🌳", p: "أَشْجَارٌ" }, { a: "قَوِيٌّ", f: "fort", i: "💪", p: "أَقْوِيَاءُ" },
    { a: "ضَعِيفٌ", f: "faible", c: "الرَّجُلُ قَوِيٌّ وَالْوَلَدُ ….", t: "L'homme est fort et le garçon est faible.", p: "ضُعَفَاءُ" },
    { a: "عَالِمٌ", f: "savant", p: "عُلَمَاءُ" }, { a: "مُفَتِّشٌ", f: "inspecteur" }, { a: "مُتَوَسِّطَةٌ", f: "collège (école)" },
    { a: "عَمَّةٌ", f: "tante (sœur du père)", p: "عَمَّاتٌ" }, { a: "خَالَةٌ", f: "tante (sœur de la mère)", p: "خَالَاتٌ" },
    { a: "سَيِّدٌ", f: "monsieur" }, { a: "سَيِّدَةٌ", f: "madame" },
    { a: "سُورِيَا", f: "la Syrie", i: "🇸🇾" }, { a: "مَالِيزِيَا", f: "la Malaisie", i: "🇲🇾" }, { a: "السُّعُودِيَّةُ", f: "l'Arabie saoudite", i: "🇸🇦" }
  ] },
{ n: 13, t: "Les pluriels ; ceux-ci, ceux-là ; ils, elles", k: "هَؤُلَاءِ",
  f: [
    ["Pluriel masculin en ـُونَ", "Pour beaucoup de mots de personnes : مُسْلِمٌ → مُسْلِمُونَ، مُدَرِّسٌ → مُدَرِّسُونَ. Après une préposition : ـِينَ (لِلْمُسْلِمِينَ).", [["هَؤُلَاءِ مُدَرِّسُونَ.", "Ce sont des enseignants."], ["الْمُسْلِمُونَ فِي الْمَسْجِدِ.", "Les musulmans sont à la mosquée."]]],
    ["Pluriel féminin en ـَاتٌ", "مُدَرِّسَةٌ → مُدَرِّسَاتٌ، مُمَرِّضَةٌ → مُمَرِّضَاتٌ.", [["هَؤُلَاءِ مُمَرِّضَاتٌ.", "Ce sont des infirmières."]]],
    ["Pluriels brisés", "طَالِبٌ → طُلَّابٌ، رَجُلٌ → رِجَالٌ، وَلَدٌ → أَوْلَادٌ، كِتَابٌ → كُتُبٌ، قَلَمٌ → أَقْلَامٌ، نَجْمٌ → نُجُومٌ، صَدِيقٌ → أَصْدِقَاءُ.", [["الطُّلَّابُ فِي الْفَصْلِ.", "Les étudiants sont dans la classe."]]],
    ["هَؤُلَاءِ (ceux-ci) et أُولَئِكَ (ceux-là)", "Pour un pluriel de personnes, hommes ou femmes.", [["هَؤُلَاءِ طُلَّابٌ وَأُولَئِكَ مُدَرِّسُونَ.", "Ceux-ci sont des étudiants et ceux-là des enseignants."]]],
    ["هُمْ (ils), هُنَّ (elles) ; ذَهَبُوا (ils sont allés), ذَهَبْنَ (elles sont allées)", "", [["أَيْنَ الطُّلَّابُ ؟ هُمْ فِي الْمَكْتَبَةِ.", "Où sont les étudiants ? Ils sont à la bibliothèque."], ["ذَهَبْنَ إِلَى الْمَدْرَسَةِ.", "Elles sont allées à l'école."]]],
    ["بَعْضٌ = « certains, une partie »", "", [["بَعْضُهُمْ فِي الْفَصْلِ.", "Certains d'entre eux sont dans la classe."]]]
  ],
  v: [
    { a: "هَؤُلَاءِ", f: "ceux-ci, celles-ci (personnes)", c: "… طُلَّابٌ وَأُولَئِكَ مُدَرِّسُونَ.", t: "Ceux-ci sont des étudiants et ceux-là des enseignants." },
    { a: "أُولَئِكَ", f: "ceux-là, celles-là (personnes)", c: "هَؤُلَاءِ طُلَّابٌ وَ… مُدَرِّسُونَ.", t: "Ceux-ci sont des étudiants et ceux-là des enseignants." },
    { a: "هُمْ", f: "ils, eux", c: "أَيْنَ الطُّلَّابُ ؟ … فِي الْمَكْتَبَةِ.", t: "Où sont les étudiants ? Ils sont à la bibliothèque." },
    { a: "هُنَّ", f: "elles", c: "أَيْنَ الْبَنَاتُ ؟ … فِي الْمَدْرَسَةِ.", t: "Où sont les filles ? Elles sont à l'école." },
    { a: "بَعْضٌ", f: "certains, une partie", c: "… هُمْ فِي الْفَصْلِ.", t: "Certains d'entre eux sont dans la classe." },
    { a: "طُلَّابٌ", f: "des étudiants", i: "👨‍🎓👩‍🎓👨‍🎓" }, { a: "رِجَالٌ", f: "des hommes", i: "👨👨👨" },
    { a: "أَوْلَادٌ", f: "des garçons, des enfants", i: "👦👦👦" }, { a: "كُتُبٌ", f: "des livres", i: "📚" },
    { a: "نُجُومٌ", f: "des étoiles", i: "✨⭐✨" }, { a: "شَابٌّ", f: "jeune homme", i: "🧑", p: "شُبَّانٌ" },
    { a: "مُهَنْدِسٌ", f: "ingénieur", i: "👷", p: "مُهَنْدِسُونَ" }, { a: "حَاجٌّ", f: "pèlerin", i: "🕋🚶", p: "حُجَّاجٌ" },
    { a: "مَلْعَبٌ", f: "terrain de sport, stade", i: "🏟️" }, { a: "جَبَلٌ", f: "montagne", i: "⛰️", p: "جِبَالٌ" },
    { a: "قَرْيَةٌ", f: "village", i: "🏘️", p: "قُرًى" }, { a: "نَاسٌ", f: "les gens", i: "👥" },
    { a: "مَطْعَمٌ", f: "restaurant", i: "🍽️", p: "مَطَاعِمُ" }, { a: "حَقْلٌ", f: "champ", i: "🌾", p: "حُقُولٌ" },
    { a: "امْرَأَةٌ", f: "femme", i: "👩", p: "نِسَاءٌ" }, { a: "شَيْخٌ", f: "vieil homme, cheikh", i: "👴", p: "شُيُوخٌ" },
    { a: "زَوْجَةٌ", f: "épouse" }, { a: "ابْتِدَائِيَّةٌ", f: "école primaire" },
    { a: "تُرْكِيَا", f: "la Turquie", i: "🇹🇷" }
  ] },
{ n: 14, t: "Nous, vous ; notre, votre ; quel ?", k: "نَحْنُ",
  f: [
    ["نَحْنُ (nous), أَنْتُمْ (vous, hommes)", "Collés : ـنَا (notre), ـكُمْ (votre).", [["نَحْنُ مُسْلِمُونَ.", "Nous sommes musulmans."], ["مِنْ أَيْنَ أَنْتُمْ ؟", "D'où venez-vous ?"], ["بَيْتُنَا قَرِيبٌ مِنَ الْمَسْجِدِ.", "Notre maison est près de la mosquée."]]],
    ["ذَهَبْنَا (nous sommes allés), ذَهَبْتُمْ (vous êtes allés)", "", [["ذَهَبْنَا إِلَى الْمَطَارِ.", "Nous sommes allés à l'aéroport."]]],
    ["Une phrase à retenir", "Elle révise ـنَا.", [["اللَّهُ رَبُّنَا", "Allah est notre Seigneur"], ["الْإِسْلَامُ دِينُنَا", "L'islam est notre religion"], ["مُحَمَّدٌ نَبِيُّنَا ﷺ", "Mohammed est notre Prophète ﷺ"]]],
    ["أَيُّ = « quel ? » + nom au cas indirect", "", [["فِي أَيِّ كُلِّيَّةٍ أَنْتَ ؟", "Dans quelle faculté es-tu ?"]]],
    ["Noms étrangers et la plupart des noms de prophètes : sans tanwîn", "إِبْرَاهِيمُ، إِسْمَاعِيلُ، لَنْدَنُ، بَارِيسُ… avec une fatha au cas indirect (مِنْ بَارِيسَ). Les noms courts comme نُوحٌ et لُوطٌ gardent le tanwîn.", [["ذَهَبْتُ إِلَى بَارِيسَ.", "Je suis allé à Paris."]]]
  ],
  v: [
    { a: "نَحْنُ", f: "nous", c: "… مُسْلِمُونَ.", t: "Nous sommes musulmans." },
    { a: "أَنْتُمْ", f: "vous (hommes)", c: "مِنْ أَيْنَ … ؟", t: "D'où venez-vous ?" },
    { a: "ذَهَبْنَا", f: "nous sommes allés", c: "… إِلَى الْمَطَارِ.", t: "Nous sommes allés à l'aéroport." },
    { a: "ذَهَبْتُمْ", f: "vous êtes allés", c: "أَيْنَ … ؟", t: "Où êtes-vous allés ?" },
    { a: "أَيُّ", f: "quel ?", c: "فِي … كُلِّيَّةٍ أَنْتَ ؟", t: "Dans quelle faculté es-tu ?" },
    { a: "بَلَدٌ", f: "pays", i: "🗺️", p: "بِلَادٌ" }, { a: "مَطَارٌ", f: "aéroport", i: "🛫" },
    { a: "كُلِّيَّةٌ", f: "faculté", i: "🎓", p: "كُلِّيَّاتٌ" }, { a: "كُلِّيَّةُ الطِّبِّ", f: "faculté de médecine", i: "🎓🩺" },
    { a: "كُلِّيَّةُ الْهَنْدَسَةِ", f: "faculté d'ingénierie", i: "🎓📐" }, { a: "كُلِّيَّةُ التِّجَارَةِ", f: "faculté de commerce", i: "🎓💼" },
    { a: "كُلِّيَّةُ الشَّرِيعَةِ", f: "faculté de charia" }, { a: "دِينٌ", f: "religion" }, { a: "رَبٌّ", f: "Seigneur" },
    { a: "شَهْرٌ", f: "mois", i: "🗓️", p: "شُهُورٌ" }, { a: "قِبْلَةٌ", f: "qibla (direction de la prière)", i: "🕋🧭" },
    { a: "مَحْكَمَةٌ", f: "tribunal", i: "⚖️" }, { a: "بُسْتَانٌ", f: "verger, jardin", i: "🌳🍎" },
    { a: "حَفِيدٌ", f: "petit-fils" }, { a: "نَصْرَانِيٌّ", f: "chrétien" }, { a: "السَّبْتُ", f: "samedi" },
    { a: "بَارِيسُ", f: "Paris", i: "🗼" }, { a: "بَاكِسْتَانُ", f: "le Pakistan", i: "🇵🇰" }, { a: "الْيُونَانُ", f: "la Grèce", i: "🇬🇷" },
    { a: "شَفَاهُ اللَّهُ", f: "qu'Allah le guérisse" }
  ] },
{ n: 15, t: "Vous (femmes) ; avant / après ; comment ?, quand ?", k: "مَتَى",
  f: [
    ["أَنْتُنَّ (vous, femmes) ; ـكُنَّ (votre, à des femmes) ; ذَهَبْتُنَّ", "", [["أَيْنَ ذَهَبْتُنَّ ؟", "Où êtes-vous allées ?"]]],
    ["Le passé de ذَهَبَ au complet", "ذَهَبَ، ذَهَبَتْ، ذَهَبُوا، ذَهَبْنَ — ذَهَبْتَ، ذَهَبْتِ، ذَهَبْتُمْ، ذَهَبْتُنَّ — ذَهَبْتُ، ذَهَبْنَا.", []],
    ["قَبْلَ (avant) / بَعْدَ (après)", "", [["قَبْلَ الدَّرْسِ", "avant le cours"], ["بَعْدَ الصَّلَاةِ", "après la prière"]]],
    ["كَيْفَ ؟ (comment ?) / مَتَى ؟ (quand ?)", "", [["مَتَى رَجَعْتَ مِنَ الْقَاهِرَةِ ؟", "Quand es-tu rentré du Caire ?"], ["كَيْفَ الدَّرْسُ ؟", "Comment est le cours ?"]]]
  ],
  v: [
    { a: "قَبْلَ", f: "avant", c: "… الدَّرْسِ", t: "avant le cours" },
    { a: "مَتَى", f: "quand ?", c: "… رَجَعْتَ مِنَ الْقَاهِرَةِ ؟", t: "Quand es-tu rentré du Caire ?" },
    { a: "كَيْفَ", f: "comment ?", c: "… الدَّرْسُ ؟", t: "Comment est le cours ?" },
    { a: "أَنْتُنَّ", f: "vous (femmes)", c: "مِنْ أَيْنَ … ؟", t: "D'où venez-vous ? (à des femmes)" },
    { a: "رَجَعَ", f: "il est revenu", i: "↩️", c: "… الْمُدَرِّسُ إِلَى الْبَيْتِ." },
    { a: "أَذَانٌ", f: "appel à la prière", i: "🕌🔊" }, { a: "دَرْسٌ", f: "leçon, cours", i: "📖✏️", p: "دُرُوسٌ" },
    { a: "امْتِحَانٌ", f: "examen", i: "📝" }, { a: "أُسْبُوعٌ", f: "semaine", i: "📅", p: "أَسَابِيعُ" }
  ] },
{ n: 16, t: "Pluriel de choses = féminin singulier", k: "هَذِهِ بُيُوتٌ",
  f: [
    ["Un pluriel de choses ou d'animaux se traite comme un féminin singulier", "هَذِهِ بُيُوتٌ (ce sont des maisons), الْبُيُوتُ جَمِيلَةٌ, et on reprend par هِيَ.", [["هَذِهِ بُيُوتٌ.", "Ce sont des maisons."], ["هَذِهِ الْكِلَابُ صَغِيرَةٌ.", "Ces chiens sont petits."], ["أَيْنَ الدَّفَاتِرُ ؟ هِيَ عَلَى الْمَكْتَبِ.", "Où sont les cahiers ? Ils sont sur le bureau."]]],
    ["Pour des personnes : le vrai pluriel", "هَؤُلَاءِ طُلَّابٌ (des étudiants) — mais هَذِهِ كُتُبٌ (des livres).", []]
  ],
  v: [
    { a: "بُيُوتٌ", f: "des maisons", i: "🏠🏠🏠" }, { a: "أَبْوَابٌ", f: "des portes", i: "🚪🚪🚪" },
    { a: "كِلَابٌ", f: "des chiens", i: "🐕🐕🐕" }, { a: "حَمِيرٌ", f: "des ânes", i: "🫏🫏🫏" },
    { a: "أَسِرَّةٌ", f: "des lits", i: "🛏️🛏️🛏️" }, { a: "دَفَاتِرُ", f: "des cahiers", i: "📓📓📓" },
    { a: "سَاعَاتٌ", f: "des montres", i: "⌚⌚⌚" }, { a: "سَيَّارَاتٌ", f: "des voitures", i: "🚗🚙🚕" },
    { a: "دَرَّاجَاتٌ", f: "des vélos", i: "🚲🚲🚲" }, { a: "دُرُوسٌ", f: "des leçons" },
    { a: "نَهْرٌ", f: "fleuve, rivière", i: "🏞️", p: "أَنْهَارٌ" }, { a: "بَحْرٌ", f: "mer", i: "🌊", p: "بِحَارٌ" },
    { a: "فُنْدُقٌ", f: "hôtel", i: "🏨", p: "فَنَادِقُ" }, { a: "طَائِرَةٌ", f: "avion", i: "✈️", p: "طَائِرَاتٌ" },
    { a: "بَلْجِيكَا", f: "la Belgique", i: "🇧🇪" }
  ] },
{ n: 17, t: "L'adjectif d'un pluriel de choses", k: "كُتُبٌ كَثِيرَةٌ",
  f: [
    ["Adjectif d'un pluriel de choses : au féminin singulier", "كُتُبٌ جَدِيدَةٌ (des livres neufs), الشَّوَارِعُ الْوَاسِعَةُ (les rues larges).", [["عِنْدِي كُتُبٌ كَثِيرَةٌ.", "J'ai beaucoup de livres."], ["هَذِهِ قُمْصَانٌ رَخِيصَةٌ.", "Ce sont des chemises bon marché."]]],
    ["كَثِيرٌ = « nombreux, beaucoup »", "", [["فِي الْمَدِينَةِ مَسَاجِدُ كَثِيرَةٌ.", "Dans la ville, il y a beaucoup de mosquées."]]]
  ],
  v: [
    { a: "كَثِيرٌ", f: "nombreux, beaucoup", c: "عِنْدِي كُتُبٌ ….", t: "J'ai beaucoup de livres." },
    { a: "رَخِيصٌ", f: "bon marché", c: "هَذَا الْقَمِيصُ ….", t: "Cette chemise est bon marché." },
    { a: "شَرِكَةٌ", f: "entreprise, société", i: "🏢", p: "شَرِكَاتٌ" }, { a: "مُدِيرُ الشَّرِكَةِ", f: "le directeur de l'entreprise", i: "🏢👨‍💼" },
    { a: "قُمْصَانٌ", f: "des chemises", i: "👕👕👕" }, { a: "لُغَاتٌ", f: "des langues", i: "🗣️🗣️🗣️" },
    { a: "مَفْتُوحَةٌ", f: "ouverte", i: "🔓", c: "الْمَكْتَبَةُ …" }, { a: "مَكْسُورَةٌ", f: "cassée", c: "الْمِلْعَقَةُ ….", t: "La cuillère est cassée." }
  ] },
{ n: 18, t: "Le duel, combien ?", k: "كِتَابَانِ",
  f: [
    ["Le duel : ـَانِ / ـَيْنِ", "Deux : كِتَابٌ → كِتَابَانِ (sujet), كِتَابَيْنِ (après une préposition ou en complément). ـة devient ـتَانِ : سَاعَةٌ → سَاعَتَانِ.", [["عِنْدِي كِتَابَانِ.", "J'ai deux livres."], ["فِي الْغُرْفَةِ نَافِذَتَانِ.", "Dans la chambre, il y a deux fenêtres."]]],
    ["هَذَانِ / هَاتَانِ (ces deux), هُمَا (eux deux)", "", [["هَذَانِ طَالِبَانِ.", "Ce sont deux étudiants."], ["هَاتَانِ مُمَرِّضَتَانِ.", "Ce sont deux infirmières."]]],
    ["كَمْ ؟ = « combien ? » + nom singulier en ـًا", "", [["كَمْ كِتَابًا عِنْدَكَ ؟", "Combien de livres as-tu ?"], ["كَمْ أَخًا لَكَ ؟", "Combien de frères as-tu ?"]]],
    ["En annexion, le duel perd son ن", "كِتَابَا الطَّالِبِ = les deux livres de l'étudiant.", []]
  ],
  v: [
    { a: "كَمْ", f: "combien ?", c: "… كِتَابًا عِنْدَكَ ؟", t: "Combien de livres as-tu ?" },
    { a: "هَذَانِ", f: "ces deux (masc.)", c: "… طَالِبَانِ.", t: "Ce sont deux étudiants." },
    { a: "هَاتَانِ", f: "ces deux (fém.)", c: "… مُمَرِّضَتَانِ.", t: "Ce sont deux infirmières." },
    { a: "هُمَا", f: "eux deux, elles deux", c: "أَيْنَ الطَّالِبَانِ ؟ … فِي الْفَصْلِ.", t: "Où sont les deux étudiants ? Ils sont dans la classe." },
    { a: "كِتَابَانِ", f: "deux livres", i: "📕📗" }, { a: "أَخَوَانِ", f: "deux frères", i: "👦👦" },
    { a: "رِيَالٌ", f: "riyal (monnaie)", i: "💵", p: "رِيَالَاتٌ" }, { a: "تِجَارَةٌ", f: "commerce", i: "💼" },
    { a: "رَكْعَةٌ", f: "rakʿa (unité de prière)", p: "رَكَعَاتٌ" }, { a: "عَجَلَةٌ", f: "roue", i: "🛞", p: "عَجَلَاتٌ" },
    { a: "عِيدٌ", f: "fête", i: "🎉", p: "أَعْيَادٌ" }, { a: "عِيدُ الْفِطْرِ", f: "l'Aïd al-Fitr", i: "🌙🎉" },
    { a: "عِيدُ الْأَضْحَى", f: "l'Aïd al-Adha", i: "🐑🎉" }, { a: "سَنَةٌ", f: "année", i: "📆", p: "سَنَوَاتٌ" },
    { a: "مِسْطَرَةٌ", f: "règle (pour tracer)", i: "📏", p: "مَسَاطِرُ" }, { a: "مِنْطَقَةٌ", f: "région", i: "📍" }
  ] },
{ n: 19, t: "Les nombres de 3 à 10 (masculin), chaque / tout", k: "ثَلَاثَةُ كُتُبٍ",
  f: [
    ["3 à 10 avec un nom masculin : le nombre prend ـة", "Accord « inversé » ; le nom compté est au pluriel, au cas indirect : ثَلَاثَةُ كُتُبٍ (3 livres).", [["ثَلَاثَةُ طُلَّابٍ", "trois étudiants"], ["خَمْسَةُ أَيَّامٍ", "cinq jours"], ["عَشَرَةُ رِيَالَاتٍ", "dix riyals"]]],
    ["1 et 2 : après le nom, comme un adjectif", "كِتَابٌ وَاحِدٌ (un seul livre), كِتَابَانِ اثْنَانِ (deux livres).", []],
    ["كُلٌّ = « chaque, tout »", "كُلُّ طَالِبٍ (chaque étudiant), كُلُّ الطُّلَّابِ (tous les étudiants), كُلُّهُمْ (eux tous).", [["كُلُّ طَالِبٍ عِنْدَهُ كِتَابٌ.", "Chaque étudiant a un livre."], ["كُلُّنَا مُسْلِمُونَ.", "Nous sommes tous musulmans."]]],
    ["شُكْرًا (merci) ; كَمْ ثَمَنُ… ؟ (combien coûte… ?)", "", [["كَمْ ثَمَنُ هَذَا الْقَمِيصِ ؟", "Combien coûte cette chemise ?"]]]
  ],
  v: [
    { a: "اثْنَانِ", f: "deux (2)", i: "2️⃣" }, { a: "ثَلَاثَةٌ", f: "trois (3, avec un nom masc.)", i: "3️⃣" },
    { a: "أَرْبَعَةٌ", f: "quatre (4)", i: "4️⃣" }, { a: "خَمْسَةٌ", f: "cinq (5)", i: "5️⃣" },
    { a: "سِتَّةٌ", f: "six (6)", i: "6️⃣" }, { a: "سَبْعَةٌ", f: "sept (7)", i: "7️⃣" },
    { a: "ثَمَانِيَةٌ", f: "huit (8)", i: "8️⃣" }, { a: "تِسْعَةٌ", f: "neuf (9)", i: "9️⃣" }, { a: "عَشَرَةٌ", f: "dix (10)", i: "🔟" },
    { a: "ثَلَاثَةُ كُتُبٍ", f: "trois livres", i: "📕📗📘" }, { a: "خَمْسَةُ أَقْلَامٍ", f: "cinq stylos", i: "🖊️🖊️🖊️🖊️🖊️" },
    { a: "كُلٌّ", f: "chaque, tout", c: "… طَالِبٍ عِنْدَهُ كِتَابٌ.", t: "Chaque étudiant a un livre." },
    { a: "شُكْرًا", f: "merci", i: "🙏" }, { a: "سُؤَالٌ", f: "question", i: "❓", p: "أَسْئِلَةٌ" },
    { a: "ثَمَنٌ", f: "prix", i: "🏷️", c: "كَمْ … هَذَا الْقَمِيصِ ؟" }, { a: "نِصْفٌ", f: "moitié", i: "🌓" },
    { a: "حَافِلَةٌ", f: "bus", i: "🚌", p: "حَافِلَاتٌ" }, { a: "رَاكِبٌ", f: "passager", i: "🧍🚌", p: "رُكَّابٌ" },
    { a: "جَيْبٌ", f: "poche", p: "جُيُوبٌ" }, { a: "مُخْتَلِفٌ", f: "différent" }, { a: "يَوْمٌ", f: "jour", p: "أَيَّامٌ" },
    { a: "أُورُوبَّا", f: "l'Europe", i: "🇪🇺" }
  ] },
{ n: 20, t: "Les nombres de 3 à 10 (féminin)", k: "ثَلَاثُ بَنَاتٍ",
  f: [
    ["3 à 10 avec un nom féminin : le nombre perd ـة", "ثَلَاثُ بَنَاتٍ (3 filles), خَمْسُ مُدَرِّسَاتٍ, عَشْرُ غُرَفٍ.", [["ثَلَاثُ بَنَاتٍ", "trois filles"], ["أَرْبَعُ أَخَوَاتٍ", "quatre sœurs"], ["ثَمَانِي غُرَفٍ", "huit pièces"]]],
    ["La règle en une ligne", "Le nombre prend le genre « inverse » du singulier du nom : ثَلَاثَةُ رِجَالٍ — ثَلَاثُ نِسَاءٍ.", []]
  ],
  v: [
    { a: "ثَلَاثُ بَنَاتٍ", f: "trois filles", i: "👧👧👧" }, { a: "أَرْبَعُ بَقَرَاتٍ", f: "quatre vaches", i: "🐄🐄🐄🐄" },
    { a: "خَمْسُ سَيَّارَاتٍ", f: "cinq voitures", i: "🚗🚗🚗🚗🚗" }, { a: "سِتَّةُ بُيُوتٍ", f: "six maisons", i: "🏠🏠🏠🏠🏠🏠" },
    { a: "وَاحِدَةٌ", f: "une (1, fém.)", c: "عِنْدِي سَيَّارَةٌ ….", t: "J'ai une seule voiture." },
    { a: "اثْنَتَانِ", f: "deux (2, fém.)", c: "عِنْدِي أُخْتَانِ ….", t: "J'ai deux sœurs." },
    { a: "كَلِمَةٌ", f: "mot", i: "🔤", p: "كَلِمَاتٌ" }, { a: "مَجَلَّةٌ", f: "magazine, revue", i: "📰", p: "مَجَلَّاتٌ" },
    { a: "رِسَالَةٌ", f: "lettre (courrier)", i: "✉️", p: "رَسَائِلُ" }
  ] },
{ n: 21, t: "Les noms sans tanwîn (diptotes), ou, mais", k: "أَحْمَدُ",
  f: [
    ["Les noms « diptotes » (mamnûʿ min aṣ-ṣarf)", "Pas de tanwîn, et une fatha au cas indirect (quand ils n'ont pas الْ) : أَحْمَدُ، يُوسُفُ، مَكَاتِبُ، كَرَاسِيُّ، مَسَاجِدُ.", [["ذَهَبْتُ مَعَ أَحْمَدَ.", "Je suis allé avec Ahmad."], ["فِي الْفَصْلِ مَكَاتِبُ كَثِيرَةٌ.", "Dans la classe, il y a beaucoup de bureaux."]]],
    ["Les pluriels en مَفَاعِلُ / مَفَاعِيلُ sont diptotes", "مَكْتَبٌ → مَكَاتِبُ، مَسْجِدٌ → مَسَاجِدُ، مِفْتَاحٌ → مَفَاتِيحُ.", []],
    ["أَمْ = « ou » (dans une question)", "", [["أَأَنْتَ طَالِبٌ أَمْ مُدَرِّسٌ ؟", "Es-tu étudiant ou enseignant ?"]]],
    ["لَكِنَّ = « mais » + nom en ـَ", "", [["الْبَيْتُ قَدِيمٌ لَكِنَّ الْحَدِيقَةَ جَمِيلَةٌ.", "La maison est ancienne mais le jardin est beau."]]],
    ["كَثِيرًا = « beaucoup » (après un verbe)", "", [["أُحِبُّهُ كَثِيرًا.", "Je l'aime beaucoup."]]]
  ],
  v: [
    { a: "أَمْ", f: "ou (dans une question)", c: "أَأَنْتَ طَالِبٌ … مُدَرِّسٌ ؟", t: "Es-tu étudiant ou enseignant ?" },
    { a: "لَكِنَّ", f: "mais", c: "الْبَيْتُ قَدِيمٌ … الْحَدِيقَةَ جَمِيلَةٌ.", t: "La maison est ancienne mais le jardin est beau." },
    { a: "كَثِيرًا", f: "beaucoup (adverbe)", c: "أُحِبُّهُ ….", t: "Je l'aime beaucoup." },
    { a: "نُحِبُّ", f: "nous aimons", c: "… الْعَرَبِيَّةَ.", t: "Nous aimons l'arabe." },
    { a: "لَوْنٌ", f: "couleur", i: "🎨", p: "أَلْوَانٌ" }, { a: "كَرَاسِيُّ", f: "des chaises", i: "🪑🪑🪑" },
    { a: "وَاسِعٌ", f: "spacieux, large", c: "الْفَصْلُ ….", t: "La classe est spacieuse." },
    { a: "صَالِحٌ", f: "pieux, vertueux" },
    { a: "أَفْرِيقِيَا", f: "l'Afrique", i: "🌍" }, { a: "آسِيَا", f: "l'Asie", i: "🌏" },
    { a: "غَانَا", f: "le Ghana", i: "🇬🇭" }, { a: "نَيْجِيرِيَا", f: "le Nigeria", i: "🇳🇬" }
  ] },
{ n: 22, t: "Les couleurs, plus grand, il a dit", k: "أَحْمَرُ",
  f: [
    ["Les couleurs : أَفْعَلُ (masc.) / فَعْلَاءُ (fém.)", "أَحْمَرُ / حَمْرَاءُ (rouge), أَزْرَقُ / زَرْقَاءُ (bleu), أَخْضَرُ / خَضْرَاءُ (vert), أَصْفَرُ / صَفْرَاءُ (jaune), أَسْوَدُ / سَوْدَاءُ (noir), أَبْيَضُ / بَيْضَاءُ (blanc). Toutes sans tanwîn.", [["قَمِيصٌ أَبْيَضُ", "une chemise blanche"], ["سَيَّارَةٌ حَمْرَاءُ", "une voiture rouge"]]],
    ["Le comparatif أَفْعَلُ + مِنْ", "أَكْبَرُ مِنْ = plus grand que.", [["حَامِدٌ أَكْبَرُ مِنْ أَخِيهِ.", "Hamid est plus âgé que son frère."]]],
    ["Adjectifs en فَعْلَانُ : sans tanwîn", "عَطْشَانُ، شَبْعَانُ، غَضْبَانُ، كَسْلَانُ.", []],
    ["قَالَ (il a dit) / قَالَتْ (elle a dit) ; قَلِيلٌ (peu)", "", [["قَالَ الْمُدَرِّسُ : الدَّرْسُ سَهْلٌ.", "Le professeur a dit : le cours est facile."]]]
  ],
  v: [
    { a: "أَحْمَرُ", f: "rouge (fém. حَمْرَاءُ)", i: "🟥" }, { a: "أَزْرَقُ", f: "bleu (fém. زَرْقَاءُ)", i: "🟦" },
    { a: "أَخْضَرُ", f: "vert (fém. خَضْرَاءُ)", i: "🟩" }, { a: "أَصْفَرُ", f: "jaune (fém. صَفْرَاءُ)", i: "🟨" },
    { a: "أَسْوَدُ", f: "noir (fém. سَوْدَاءُ)", i: "⬛" }, { a: "أَبْيَضُ", f: "blanc (fém. بَيْضَاءُ)", i: "⬜" },
    { a: "سَيَّارَةٌ حَمْرَاءُ", f: "une voiture rouge", i: "🚗" },
    { a: "أَكْبَرُ", f: "plus grand", c: "حَامِدٌ … مِنْ أَخِيهِ.", t: "Hamid est plus âgé que son frère." },
    { a: "قَالَ", f: "il a dit", i: "💬", c: "… الْمُدَرِّسُ : الدَّرْسُ سَهْلٌ." },
    { a: "قَالَتْ", f: "elle a dit", c: "… الْمُدَرِّسَةُ : أَيْنَ الْكِتَابُ ؟", t: "L'enseignante a dit : où est le livre ?" },
    { a: "قَلِيلٌ", f: "peu, peu nombreux", c: "الطُّلَّابُ فِي الْفَصْلِ ….", t: "Les étudiants sont peu nombreux dans la classe." },
    { a: "دَقِيقَةٌ", f: "minute", i: "⏱️", p: "دَقَائِقُ" }, { a: "مَكَّةُ", f: "La Mecque", i: "🕋🏙️" }
  ] },
{ n: 23, t: "Donne-moi ; révision du tome 1", k: "هَاتِ",
  f: [
    ["هَاتِ = « donne(-moi) », « apporte »", "", [["هَاتِ الْكِتَابَ.", "Donne-moi le livre."]]],
    ["Récap : les noms sans tanwîn", "Prénoms féminins, noms étrangers et de prophètes (sauf les courts), couleurs, adjectifs en ـَانُ, pluriels en مَفَاعِلُ : pas de tanwîn, et une fatha au cas indirect.", [["مِنْ مَكَّةَ", "de La Mecque"], ["فِي مَسَاجِدَ كَثِيرَةٍ", "dans beaucoup de mosquées"]]]
  ],
  v: [
    { a: "هَاتِ", f: "donne(-moi), apporte", i: "🤲", c: "… الْكِتَابَ." }
  ] }
];

// Genre des mots du tome 1, pour savoir ce qui s'accorde avec eux (هَذَا / هَذِهِ، هُوَ / هِيَ، l'adjectif en ـة…).
// m = masculin, f = féminin, mf = les deux se disent. Pas marqués : pays et villes, pluriels, verbes, petits mots.
const GENRE = {
  m: [
    "بَيْتٌ", "مَسْجِدٌ", "بَابٌ", "كِتَابٌ", "قَلَمٌ", "مِفْتَاحٌ", "مَكْتَبٌ", "سَرِيرٌ", "كُرْسِيٌّ", "طَبِيبٌ",
    "وَلَدٌ", "طَالِبٌ", "رَجُلٌ", "تَاجِرٌ", "مُدَرِّسٌ", "قَمِيصٌ", "نَجْمٌ", "دِيكٌ", "حِمَارٌ", "كَلْبٌ",
    "قِطٌّ", "حِصَانٌ", "جَمَلٌ", "مِنْدِيلٌ", "حَجَرٌ", "لَبَنٌ", "سُكَّرٌ", "إِمَامٌ", "الْقَمَرُ", "الْمَاءُ",
    "الْخُبْزُ", "اللَّحْمُ", "السَّمَكُ", "التُّفَّاحُ", "الدَّفْتَرُ", "الْوَرَقُ", "الدُّكَّانُ", "الْوَجْهُ", "الرَّأْسُ", "الْفَمُ",
    "الظُّفُرُ", "الصَّابُونُ", "الذَّهَبُ", "الْهَوَاءُ", "الثَّوْبُ", "الصَّدِيقُ", "الْفَجْرُ", "الظُّهْرُ", "الْعَصْرُ", "الْمَغْرِبُ",
    "الْعِشَاءُ", "الْغَدَاءُ", "الضَّيْفُ", "الصَّدْرُ", "الظَّهْرُ", "الْقُرْآنُ", "الرَّسُولُ", "مَطْبَخٌ", "حَمَّامٌ", "مِرْحَاضٌ",
    "فَصْلٌ", "مُدِيرٌ", "اسْمٌ", "أُسْتَاذٌ", "وَزِيرٌ", "ابْنٌ", "عَمٌّ", "خَالٌ", "شَارِعٌ", "أَنْفٌ",
    "شَايٌ", "فَلَّاحٌ", "مُسْلِمٌ", "مُؤَذِّنٌ", "مُسْتَشْفًى", "مِحْرَابٌ", "فِنْجَانٌ", "مُسْتَوْصَفٌ", "عُصْفُورٌ", "طَائِرٌ",
    "أَبٌ", "أَخٌ", "زَوْجٌ", "طِفْلٌ", "زَمِيلٌ", "نَبِيٌّ", "عَالِمٌ", "مُفَتِّشٌ", "سَيِّدٌ", "شَابٌّ",
    "مُهَنْدِسٌ", "حَاجٌّ", "مَلْعَبٌ", "جَبَلٌ", "مَطْعَمٌ", "حَقْلٌ", "شَيْخٌ", "بَلَدٌ", "مَطَارٌ", "دِينٌ",
    "رَبٌّ", "شَهْرٌ", "بُسْتَانٌ", "حَفِيدٌ", "نَصْرَانِيٌّ", "السَّبْتُ", "أَذَانٌ", "دَرْسٌ", "امْتِحَانٌ", "أُسْبُوعٌ",
    "نَهْرٌ", "بَحْرٌ", "فُنْدُقٌ", "مُدِيرُ الشَّرِكَةِ", "رِيَالٌ", "عِيدٌ", "عِيدُ الْفِطْرِ", "عِيدُ الْأَضْحَى", "سُؤَالٌ", "ثَمَنٌ",
    "نِصْفٌ", "رَاكِبٌ", "جَيْبٌ", "يَوْمٌ", "لَوْنٌ"
  ],
  f: [
    "الشَّمْسُ", "الْعَيْنُ", "الْيَدُ", "الزَّهْرَةُ", "الْحَدِيقَةُ", "الْكَعْبَةُ", "الصَّلَاةُ", "غُرْفَةٌ", "مَدْرَسَةٌ", "جَامِعَةٌ",
    "سَاعَةٌ", "السَّمَاءُ", "سَيَّارَةٌ", "بِنْتٌ", "حَقِيبَةٌ", "يَدٌ", "عَيْنٌ", "أُذُنٌ", "رِجْلٌ", "أُمٌّ",
    "أُخْتٌ", "طَبِيبَةٌ", "سَيَّارَةٌ جَدِيدَةٌ", "دَرَّاجَةٌ", "مِلْعَقَةٌ", "قِدْرٌ", "ثَلَّاجَةٌ", "مِكْوَاةٌ", "نَافِذَةٌ", "قَهْوَةٌ",
    "بَقَرَةٌ", "مُمَرِّضَةٌ", "دَجَاجَةٌ", "نَاقَةٌ", "بَطَّةٌ", "بَيْضَةٌ", "حَدِيقَةٌ", "مُدَرِّسَةٌ", "سَبُّورَةٌ", "لُغَةٌ",
    "الْعَرَبِيَّةُ", "الْإِنْجِلِيزِيَّةُ", "مَكْتَبَةٌ", "مِرْوَحَةٌ", "فَاكِهَةٌ", "مَدِينَةٌ", "ثَانَوِيَّةٌ", "الْأُرْدِيَّةُ", "الْيَابَانِيَّةُ", "مُدِيرَةٌ",
    "فَتَاةٌ", "شَجَرَةٌ", "مُتَوَسِّطَةٌ", "عَمَّةٌ", "خَالَةٌ", "سَيِّدَةٌ", "قَرْيَةٌ", "امْرَأَةٌ", "زَوْجَةٌ", "ابْتِدَائِيَّةٌ",
    "كُلِّيَّةٌ", "كُلِّيَّةُ الطِّبِّ", "كُلِّيَّةُ الْهَنْدَسَةِ", "كُلِّيَّةُ التِّجَارَةِ", "كُلِّيَّةُ الشَّرِيعَةِ", "قِبْلَةٌ", "مَحْكَمَةٌ", "طَائِرَةٌ", "شَرِكَةٌ", "تِجَارَةٌ",
    "رَكْعَةٌ", "عَجَلَةٌ", "سَنَةٌ", "مِسْطَرَةٌ", "مِنْطَقَةٌ", "حَافِلَةٌ", "كَلِمَةٌ", "مَجَلَّةٌ", "رِسَالَةٌ", "سَيَّارَةٌ حَمْرَاءُ",
    "دَقِيقَةٌ"
  ],
  mf: [
    "الْإِصْبَعُ", "سُوقٌ", "سِكِّينٌ"
  ]
};
// adjectifs : [masculin, féminin] (ils prennent le genre du nom qu'ils décrivent)
const ADJ = [
    ["كَبِيرٌ", "كَبِيرَةٌ"], ["صَغِيرٌ", "صَغِيرَةٌ"], ["جَدِيدٌ", "جَدِيدَةٌ"], ["قَدِيمٌ", "قَدِيمَةٌ"], ["مَكْسُورٌ", "مَكْسُورَةٌ"],
    ["مَفْتُوحٌ", "مَفْتُوحَةٌ"], ["جَالِسٌ", "جَالِسَةٌ"], ["وَاقِفٌ", "وَاقِفَةٌ"], ["بَارِدٌ", "بَارِدَةٌ"], ["حَارٌّ", "حَارَّةٌ"],
    ["قَرِيبٌ", "قَرِيبَةٌ"], ["بَعِيدٌ", "بَعِيدَةٌ"], ["ثَقِيلٌ", "ثَقِيلَةٌ"], ["خَفِيفٌ", "خَفِيفَةٌ"], ["نَظِيفٌ", "نَظِيفَةٌ"],
    ["وَسِخٌ", "وَسِخَةٌ"], ["طَوِيلٌ", "طَوِيلَةٌ"], ["قَصِيرٌ", "قَصِيرَةٌ"], ["غَنِيٌّ", "غَنِيَّةٌ"], ["فَقِيرٌ", "فَقِيرَةٌ"],
    ["مَرِيضٌ", "مَرِيضَةٌ"], ["جَمِيلٌ", "جَمِيلَةٌ"], ["حُلْوٌ", "حُلْوَةٌ"], ["لَذِيذٌ", "لَذِيذَةٌ"], ["مُغْلَقٌ", "مُغْلَقَةٌ"],
    ["مُنِيرٌ", "مُنِيرَةٌ"], ["مَشْهُورٌ", "مَشْهُورَةٌ"], ["صَعْبٌ", "صَعْبَةٌ"], ["سَهْلٌ", "سَهْلَةٌ"], ["مُجْتَهِدٌ", "مُجْتَهِدَةٌ"],
    ["كَسْلَانُ", "كَسْلَى"], ["غَضْبَانُ", "غَضْبَى"], ["جَائِعٌ", "جَائِعَةٌ"], ["عَطْشَانُ", "عَطْشَى"], ["شَبْعَانُ", "شَبْعَى"],
    ["حَادٌّ", "حَادَّةٌ"], ["وَاحِدٌ", "وَاحِدَةٌ"], ["قَوِيٌّ", "قَوِيَّةٌ"], ["ضَعِيفٌ", "ضَعِيفَةٌ"], ["كَثِيرٌ", "كَثِيرَةٌ"],
    ["رَخِيصٌ", "رَخِيصَةٌ"], ["مُخْتَلِفٌ", "مُخْتَلِفَةٌ"], ["وَاسِعٌ", "وَاسِعَةٌ"], ["صَالِحٌ", "صَالِحَةٌ"], ["أَحْمَرُ", "حَمْرَاءُ"],
    ["أَزْرَقُ", "زَرْقَاءُ"], ["أَخْضَرُ", "خَضْرَاءُ"], ["أَصْفَرُ", "صَفْرَاءُ"], ["أَسْوَدُ", "سَوْدَاءُ"], ["أَبْيَضُ", "بَيْضَاءُ"],
    ["قَلِيلٌ", "قَلِيلَةٌ"]
  ];
// noms de personnes (et quelques animaux) : le mot de l'autre genre
const AUTRE = {
    "طَبِيبٌ": "طَبِيبَةٌ", "وَلَدٌ": "بِنْتٌ", "طَالِبٌ": "طَالِبَةٌ", "رَجُلٌ": "امْرَأَةٌ", "تَاجِرٌ": "تَاجِرَةٌ",
    "مُدَرِّسٌ": "مُدَرِّسَةٌ", "دِيكٌ": "دَجَاجَةٌ", "قِطٌّ": "قِطَّةٌ", "جَمَلٌ": "نَاقَةٌ", "الصَّدِيقُ": "الصَّدِيقَةُ",
    "مُدِيرٌ": "مُدِيرَةٌ", "أُسْتَاذٌ": "أُسْتَاذَةٌ", "وَزِيرٌ": "وَزِيرَةٌ", "ابْنٌ": "بِنْتٌ", "بِنْتٌ": "وَلَدٌ",
    "عَمٌّ": "عَمَّةٌ", "خَالٌ": "خَالَةٌ", "أُمٌّ": "أَبٌ", "أُخْتٌ": "أَخٌ", "طَبِيبَةٌ": "طَبِيبٌ",
    "فَلَّاحٌ": "فَلَّاحَةٌ", "مُسْلِمٌ": "مُسْلِمَةٌ", "مُمَرِّضَةٌ": "مُمَرِّضٌ", "دَجَاجَةٌ": "دِيكٌ", "نَاقَةٌ": "جَمَلٌ",
    "مُدَرِّسَةٌ": "مُدَرِّسٌ", "أَبٌ": "أُمٌّ", "أَخٌ": "أُخْتٌ", "زَوْجٌ": "زَوْجَةٌ", "طِفْلٌ": "طِفْلَةٌ",
    "زَمِيلٌ": "زَمِيلَةٌ", "مُدِيرَةٌ": "مُدِيرٌ", "فَتَاةٌ": "فَتًى", "عَالِمٌ": "عَالِمَةٌ", "مُفَتِّشٌ": "مُفَتِّشَةٌ",
    "عَمَّةٌ": "عَمٌّ", "خَالَةٌ": "خَالٌ", "سَيِّدٌ": "سَيِّدَةٌ", "سَيِّدَةٌ": "سَيِّدٌ", "شَابٌّ": "شَابَّةٌ",
    "مُهَنْدِسٌ": "مُهَنْدِسَةٌ", "حَاجٌّ": "حَاجَّةٌ", "امْرَأَةٌ": "رَجُلٌ", "زَوْجَةٌ": "زَوْجٌ", "حَفِيدٌ": "حَفِيدَةٌ",
    "نَصْرَانِيٌّ": "نَصْرَانِيَّةٌ", "رَاكِبٌ": "رَاكِبَةٌ"
  };
(() => {
  const g = new Map(), adj = new Map();
  for (const k of ["m", "f", "mf"]) for (const w of GENRE[k]) g.set(w, k);
  for (const p of ADJ) { adj.set(p[0], p); adj.set(p[1], p); }
  for (const L of T1) for (const v of L.v) {
    if (g.has(v.a)) { v.g = g.get(v.a); if (AUTRE[v.a]) v.x = AUTRE[v.a]; }
    else if (adj.has(v.a)) { v.g = "adj"; v.fm = adj.get(v.a); }
  }
})();

window.MEDINE = { 1: T1, SVG, TOMES: { 1: 23, 2: 31, 3: 34 } };
})();
