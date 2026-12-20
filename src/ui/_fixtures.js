// Development fixtures in the real exercise schema (Greek). Real data lives in src/data.
const base = {
  level: 'beginner', perSide: false, restSec: 30, tempo: null, repsPerCycle: 1, props: [], animation: null,
  view: 'threeQuarter', muscles: { primary: [], secondary: [] }, safety: '', easier: '', harder: '',
};
export const EXERCISES = [
  {
    ...base, id: 'glute-bridge', name: 'Γέφυρα γλουτών', areas: ['hips', 'back'], equipment: ['mat'], kind: 'reps',
    prescription: { sets: 3, reps: 12 }, tempo: { down: 2, hold: 1, up: 2 },
    summary: 'Ενδυναμώνει τους γλουτούς και τη μέση.',
    muscles: { primary: ['Γλουτοί'], secondary: ['Οπίσθιοι μηρών'] },
    setup: 'Ξάπλωσε ανάσκελα, με λυγισμένα γόνατα και πέλματα στο πάτωμα.',
    steps: ['Σφίξε την κοιλιά.', 'Σήκωσε τη λεκάνη μέχρι να σχηματίσεις ευθεία γραμμή.', 'Κατέβα αργά.'],
    cues: ['Σπρώξε με τις φτέρνες.', 'Σφίξε τους γλουτούς στην κορυφή.', 'Κράτα την κοιλιά σφιχτή.'],
    mistakes: ['Υπερέκταση της μέσης.'], safety: 'Σταμάτα αν νιώσεις πόνο στη μέση.',
    easier: 'Μικρότερο εύρος κίνησης.', harder: 'Γέφυρα με ένα πόδι.',
    phases: [{ at: 0, label: 'Ετοιμασία', say: null }, { at: 0.4, label: 'Σήκωμα', say: 'Σήκωσε' }, { at: 0.7, label: 'Κάτω', say: null }],
    position: 'floor',
  },
  {
    ...base, id: 'plank', name: 'Σανίδα', areas: ['waist', 'fullbody'], equipment: ['none'], kind: 'hold', level: 'intermediate',
    prescription: { sets: 3, holdSec: 30 }, view: 'side', summary: 'Στατική άσκηση για τον κορμό.',
    muscles: { primary: ['Κοιλιακοί'], secondary: ['Ώμοι'] },
    setup: 'Στήριξε τους αγκώνες κάτω από τους ώμους.', steps: ['Ίσιωσε το σώμα.', 'Κράτα τη θέση.'],
    cues: ['Μην πέφτει η λεκάνη.', 'Ανάσα ήρεμη.'], mistakes: ['Ψηλή λεκάνη.'],
    phases: [{ at: 0, label: 'Κράτα', say: null }], position: 'floor',
  },
  {
    ...base, id: 'side-lunge', name: 'Πλάγιο προσκύνημα', areas: ['legs', 'knees'], equipment: ['dumbbells', 'none'], kind: 'reps',
    perSide: true, repsPerCycle: 1, prescription: { sets: 2, reps: 8 }, restSec: 20,
    summary: 'Δουλεύει τους μηρούς και τους γλουτούς.', muscles: { primary: ['Τετρακέφαλος'], secondary: ['Γλουτοί'] },
    setup: 'Όρθιος με τα πόδια ανοιχτά.', steps: ['Βήμα στο πλάι.', 'Κάθισε προς τα πίσω.', 'Επιστροφή.'],
    cues: ['Στήθος ψηλά.', 'Γόνατο πάνω από το δάχτυλο.'], mistakes: ['Γόνατο προς τα μέσα.'],
    phases: [{ at: 0, label: 'Βήμα', say: null }, { at: 0.5, label: 'Κάθισμα', say: null }], position: 'standing',
  },
];
export const AREAS = [
  { id: 'hips', label: 'Ισχία', icon: '🍑', blurb: 'Γλουτοί και ισχία' },
  { id: 'back', label: 'Πλάτη', icon: '🧍', blurb: 'Μέση και πλάτη' },
  { id: 'waist', label: 'Κορμός', icon: '🔥', blurb: 'Κοιλιακοί' },
  { id: 'legs', label: 'Πόδια', icon: '🦵', blurb: 'Μηροί και γάμπες' },
  { id: 'knees', label: 'Γόνατα', icon: '🦿', blurb: 'Σταθερότητα γονάτων' },
  { id: 'fullbody', label: 'Ολόκληρο σώμα', icon: '⚡', blurb: 'Συνολική άσκηση' },
];
export const EQUIPMENT = [
  { id: 'none', label: 'Χωρίς', icon: '🙌' }, { id: 'band', label: 'Λάστιχο', icon: '🎗️' },
  { id: 'dumbbells', label: 'Βαράκια', icon: '🏋️' }, { id: 'mat', label: 'Στρώμα', icon: '🧘' },
];
export const ROUTINES = [
  { id: 'quick-core', name: 'Γρήγορος κορμός', icon: '🔥', area: 'waist', goal: 'Σταθερός κορμός', minutes: 8, level: 'beginner',
    items: [{ exerciseId: 'glute-bridge', sets: 2, reps: 8, restSec: 10 }, { exerciseId: 'plank', sets: 2, holdSec: 20, restSec: 10 }, { exerciseId: 'side-lunge' }] },
];
export const byId = (id) => EXERCISES.find((e) => e.id === id) || null;
export const byArea = (a) => EXERCISES.filter((e) => e.areas.includes(a));
export const filter = ({ area, equipment, level, q } = {}) => EXERCISES.filter((e) =>
  (!area || e.areas.includes(area)) && (!equipment || e.equipment.includes(equipment)) && (!level || e.level === level) &&
  (!q || e.name.toLowerCase().includes(String(q).toLowerCase())));
export const fixtureData = { EXERCISES, AREAS, EQUIPMENT, ROUTINES, byId, byArea, filter };
