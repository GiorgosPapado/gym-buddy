// Serbian (Latin script). Machine-drafted: not yet reviewed by a native speaker, so the locale stays beta (see review.js).
import ui from './ui.js';
import content from './content.js';
import routines from './routines.js';
import knees from './exercises/knees.js';
import back from './exercises/back.js';
import shoulders from './exercises/shoulders.js';
import core from './exercises/core.js';
import other from './exercises/other.js';

export default { ui, content, routines, exercises: { ...knees, ...back, ...shoulders, ...core, ...other } };
