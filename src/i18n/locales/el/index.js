import ui from './ui.js';
import content from './content.js';
import routines from './routines.js';
import knees from './exercises/knees.js';
import back from './exercises/back.js';
import core from './exercises/core.js';
import shoulders from './exercises/shoulders.js';
import other from './exercises/other.js';

export default { ui, content, routines, exercises: { ...knees, ...back, ...core, ...shoulders, ...other } };
