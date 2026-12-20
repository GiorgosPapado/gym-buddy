# i18n glossary

English is the source language. Translations (es, de, el) keep the meaning, use these fixed terms, and avoid the banned wording. `tests/wording.test.js` enforces the banned list on every file under `src/i18n/locales/<lang>/`. The es and de columns are starting suggestions; the owner confirms them.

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

Safety wording stays the same in every language: general guidance, not medical advice; stop if it hurts; after an injury or surgery get clearance from a doctor or physiotherapist first. Word for word keys: `content.safety.*`, `content.cuff.*`.

## Banned wording (no rehab, treatment, diagnosis or healing claims)

| Language | Banned (stems) |
|---|---|
| English | rehab, treat/treatment, heal, cure, patient, diagnos-, therapy/therapist, ACL |
| Español | rehabilita-, tratamiento/tratar, curar/curación/sanar, paciente, LCA, diagnóstic-, terapia/terapéutic- |
| Deutsch | rehabilit-, behandl-, heilen/Heilung, Patient, VKB, diagnos-, Therapie/Therapeut |
| Ελληνικά | αποκατάσταση, θεραπεία/θεραπευτικ- (but "φυσικοθεραπευτής" is allowed in the clearance caution), ασθενής, διάγνωση, ACL |

"physiotherapist" / "fisioterapeuta" / "Physiotherapeut" is allowed only inside the clearance caution (the English list bans `therapist` as a stand-alone word, not "physiotherapist").

## Style

- Address the user directly and calmly. Short imperative cues (at most 6 words); spoken phase words at most 3 words.
- Keep numbers and units as digits (for example "2 kg") in en, es and de text; Greek keeps the word forms used by the voice.
- Never add a translation of a safety line without recording a human review in `src/i18n/review.js`; until then the language shows "(beta)".
