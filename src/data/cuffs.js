// Ankle/wrist cuff weights: one fixed pair, moved between ankles and wrists.
// The load is always CUFF.kg; there is no weight setting. Greek texts are shown in the UI / detail screen.
export const CUFF = { kg: 2, color: '#16171a' };

/** Cuff wall thickness (m): clearance used by animations for limbs resting on the mat. */
export const CUFF_THICK = 0.02;

/** Valid values of an exercise's `cuffsOn`. */
export const CUFF_POSITIONS = ['ankles', 'wrists'];

/** Appended to `safety` of every cuff exercise. */
export const CUFF_SAFETY = 'Αν νιώσεις πόνο στο γόνατο ή στη μέση, σταμάτα και ρώτα τον γιατρό σου αν επιμένει.';
/** Also appended to `safety` of every ankle-cuff exercise. */
export const CUFF_ACL = 'Αν έχεις ευαίσθητες αρθρώσεις ή πρόσφατο τραυματισμό, πρόσεχε στους αστραγάλους και ρώτα τον γιατρό σου πριν βάλεις βαράκια.';
/** Appended to side-lying-external-rotation (wrist cuffs are heavy for the rotator cuff). */
export const CUFF_HEAVY = '2 κιλά είναι βαρύ, ξεκίνα χωρίς βαράκια.';
export const CUFF_PROGRESS = 'Ξεκίνα χωρίς βαράκια. Μετά από 2 συνεδρίες χωρίς πόνο, με όλα τα σετ εύκολα, βάλε τα βαράκια με τις μισές επαναλήψεις. Πρόσθεσε 2 επαναλήψεις ανά συνεδρία μέχρι τη συνταγή με βαράκια και μετά κάνε πιο αργή την κάθοδο.';
export const CUFF_DISCLAIMER = 'Γενικές οδηγίες, όχι ιατρική συμβουλή. Μετά από τραυματισμό ή χειρουργείο, πάρε πρώτα έγκριση από τον γιατρό ή τον φυσικοθεραπευτή σου.';
