# i18n glossary

English is the source language. Translations (es, de, el, sr) keep the meaning, use these fixed terms, and avoid the banned wording. `tests/wording.test.js` enforces the banned list on every file under `src/i18n/locales/<lang>/`. The es and de columns are starting suggestions; the owner confirms them.

## Fixed terms

| English | Español | Deutsch | Ελληνικά |
|---|---|---|---|
| workout / routine | entrenamiento / rutina | Training / Routine | προπόνηση / ρουτίνα |
| exercise | ejercicio | Übung | άσκηση |
| set | serie | Satz | σετ |
| rep(etition) | repetición | Wiederholung | επανάληψη |
| rest | descanso | Pause | διάλειμμα |
| warm-up | calentamiento | Aufwärmen | προθέρμανση |
| hold | mantén | halten | κράτα |
| cuff weights | tobilleras / muñequeras lastradas | Gewichtsmanschetten | βαράκια |
| core | core / zona media | Rumpf | κορμός |
| general fitness | forma física general | allgemeine Fitness | γενική φυσική κατάσταση |
| coach | entrenador / coach | Coach | προπονητής |

### Serbian (Latin script, ekavian, informal "ti")

Machine-drafted. Rows marked "?" need the owner's confirmation.

| English | Srpski |
|---|---|
| workout / routine | trening / rutina |
| exercise | vežba |
| set | serija |
| rep(etition) | ponavljanje |
| rest | pauza |
| warm-up | zagrevanje |
| hold | zadrži |
| cuff weights | tegovi na čičak (?), spoken "tegovi" |
| dumbbell / resistance band | bučica / elastična traka |
| core | trup (?) |
| glutes / hamstrings | zadnjica / zadnja loža |
| brace your abs | zategni stomak |
| squeeze | stegni |
| hip hinge | pregib u kukovima (?) |
| goblet squat | pehar čučanj (?) |
| hip extension (standing) / hip abduction | zanoženje / odnoženje |
| dead bug / bird dog | mrtva buba (?) / ptica-pas (?) |
| Pallof press | Palof potisak (?) |
| clamshell | školjka (?) |
| general fitness | opšta fizička forma; "opšte fitnes smernice" (?) |
| coach | trener |

Counts are written as "label: number" (for example "vežbe: 5") so that no noun agreement is needed.

Safety wording stays the same in every language: general guidance, not medical advice; stop if it hurts; after an injury or surgery get clearance from a doctor or physiotherapist first. Word for word keys: `content.safety.*`, `content.cuff.*`.

### Spanish terms chosen for the locale files

Neutral Spanish (Spain and Latin America), tú form: coach (not "entrenador"), core, pesas lastradas (cuff weights in the UI and voice; tobilleras / muñequeras lastradas when the limb matters), banda elástica, mancuernas, colchoneta, escalón, escápulas, cadera, zona lumbar, gemelos, isquiotibiales, visto bueno (clearance).

### German terms chosen for the locale files

Informal "du". Machine-drafted: Gesäß (glutes), hintere Oberschenkel (hamstrings), Rumpf (core), Bauch anspannen (brace your abs), Widerstandsband, Kurzhantel, Gewichtsmanschetten, Fußgelenk, Hüftbeuge (hip hinge), Freigabe (clearance), Wdh. (reps, UI only), Vierfüßlerstand (all fours). In the clearance caution "physiotherapist" is written "Physio", because the wording test rejects "Physiotherapeut" (the note below the banned table would allow it; the owner decides).

## Banned wording (no rehab, treatment, diagnosis or healing claims)

| Language | Banned (stems) |
|---|---|
| English | rehab, treat/treatment, heal, cure, patient, diagnos-, therapy/therapist, ACL |
| Español | rehabilita-, tratamiento/tratar, curar/curación/sanar, paciente, LCA, diagnóstic-, terapia/terapéutic- |
| Deutsch | rehabilit-, behandl-, heilen/Heilung, Patient, VKB, diagnos-, Therapie/Therapeut |
| Ελληνικά | αποκατάσταση, θεραπεία/θεραπευτικ- (but "φυσικοθεραπευτής" is allowed in the clearance caution), ασθενής, διάγνωση, ACL |
| Srpski | rehab-, tretman, leč-/izleč-, isceli/zaceli, pacijent, dijagno-, terapij-/terapeut ("fizioterapeut" is allowed in the clearance caution), ACL, PUL |

"physiotherapist" / "fisioterapeuta" / "Physiotherapeut" is allowed only inside the clearance caution (the English list bans `therapist` as a stand-alone word, not "physiotherapist").

## Style

- Address the user directly and calmly. Short imperative cues (at most 6 words); spoken phase words at most 3 words.
- Keep numbers and units as digits (for example "2 kg") in en, es and de text; Greek keeps the word forms used by the voice.
- Never add a translation of a safety line without recording a human review in `src/i18n/review.js`; until then the language shows "(beta)".
